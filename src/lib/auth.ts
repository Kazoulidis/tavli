import "server-only";
import { createHash } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { expireStaleMatches } from "./match-expiry";
import { asksAnything } from "./approvals";
import { needsSetup } from "./setup";
import { tagOf } from "./names";
import type { Role } from "@/db/schema";
import { LANG_COOKIE, parseLang, translator, type Lang } from "./i18n";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  publicReadEnabled,
  signSession,
  verifySession,
} from "./session-token";

export type Viewer = {
  id: number | null;
  name: string;
  role: Role;
  /** True for a not-signed-in visitor allowed in by PUBLIC_READ. */
  anonymous: boolean;
  /** Their username ("antonis#00001") when it changed and they have not been told yet. */
  usernameNotice?: string | null;
  /** Wants to be asked about something in their matches (src/lib/approvals.ts). */
  asks?: boolean;
};

/**
 * Sessions and app tokens carry a fingerprint of the password hash they were
 * signed in with, checked on every request. A new password, a removed login or
 * a restored database (where an id may now belong to someone else) therefore
 * signs out every existing session and app of that account.
 */
export function passwordStamp(passwordHash: string | null) {
  return passwordHash ? createHash("sha256").update(passwordHash).digest("base64url").slice(0, 16) : null;
}

// Referees share the player rank: they start and score matches, they just do not play in them.
const RANK: Record<Role, number> = { guest: 0, referee: 1, player: 1, admin: 2 };

export function hasRole(viewer: Viewer | null, role: Role) {
  return !!viewer && RANK[viewer.role] >= RANK[role];
}

export const canPlay = (v: Viewer | null) => hasRole(v, "player");
export const isAdmin = (v: Viewer | null) => hasRole(v, "admin");

/**
 * The current visitor. The role always comes from the database rather than
 * the token, so a role change or deleted account takes effect immediately.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await verifySession(token);
  if (session) {
    const user = getDb()
      .select({
        id: schema.users.id,
        name: schema.users.name,
        role: schema.users.role,
        passwordHash: schema.users.passwordHash,
        username: schema.users.username,
        notice: schema.users.usernameNotice,
        askJoin: schema.users.askJoin,
        askFinal: schema.users.askFinal,
        askPoints: schema.users.askPoints,
        askMatch: schema.users.askMatch,
      })
      .from(schema.users)
      .where(eq(schema.users.id, Number(session.sub)))
      .get();
    if (user && session.pv && passwordStamp(user.passwordHash) === session.pv) {
      return {
        id: user.id,
        name: user.name,
        role: user.role,
        anonymous: false,
        usernameNotice: user.notice ? tagOf(user.username, user.id) : null,
        asks: asksAnything(user),
      };
    }
  }
  if (publicReadEnabled()) {
    return { id: null, name: "Guest", role: "guest", anonymous: true };
  }
  return null;
});

/** For pages: redirects to login (or home) when the viewer lacks the role. */
export async function requirePage(role: Role = "guest"): Promise<Viewer> {
  if (needsSetup()) redirect("/setup");
  expireStaleMatches();
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (!hasRole(viewer, role)) redirect(viewer.anonymous ? "/login" : "/");
  return viewer;
}

export class AuthError extends Error {}

/** For server actions: throws instead of redirecting. */
export async function requireAction(role: Role): Promise<Viewer & { id: number }> {
  expireStaleMatches();
  const viewer = await getViewer();
  if (!viewer || viewer.id === null || !hasRole(viewer, role)) {
    throw new AuthError("You do not have permission to do that.");
  }
  return viewer as Viewer & { id: number };
}

export async function isHttps() {
  const h = await headers();
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (proto) return proto === "https";
  return (h.get("origin") ?? "").startsWith("https://");
}

/** True when a browser sent this request from another site. An unreadable Origin ("null") counts as another site. */
export function isCrossSite(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== req.headers.get("host");
  } catch {
    return true;
  }
}

export async function startSession(user: { id: number; role: Role; passwordHash: string | null }) {
  const stamp = passwordStamp(user.passwordHash);
  if (!stamp) throw new AuthError("This account has no login.");
  const token = await signSession(user.id, user.role, stamp);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: await isHttps(),
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

// ---------------------------------------------------------------- per-device preferences

export const ADMIN_TOOLS_COOKIE = "tavli_admin_tools";
export const THEME_COOKIE = "tavli_theme";

/** Admin overrides stay hidden until switched on from the Admin page on this device. */
export async function adminToolsOn(viewer: Viewer | null) {
  return isAdmin(viewer) && (await cookies()).get(ADMIN_TOOLS_COOKIE)?.value === "1";
}

/** English unless the visitor picked Greek (Account page, or the sign-in page). */
export async function getLang(): Promise<Lang> {
  return parseLang((await cookies()).get(LANG_COOKIE)?.value);
}

/** The translator for server components and actions. */
export async function getT() {
  return translator(await getLang());
}

export async function getTheme(): Promise<"light" | "dark"> {
  return (await cookies()).get(THEME_COOKIE)?.value === "dark" ? "dark" : "light";
}

export async function setPreferenceCookie(name: string, value: string | null) {
  const jar = await cookies();
  if (value === null) jar.delete(name);
  else
    jar.set(name, value, {
      httpOnly: true,
      sameSite: "lax",
      secure: await isHttps(),
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
}
