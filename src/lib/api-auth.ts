import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Role, User } from "@/db/schema";
import { passwordStamp } from "./auth";
import { authSecret } from "./auth-secret";

/**
 * Bearer tokens for the Android app. Separate from the browser's session cookie
 * (different audience), long-lived because a phone may stay offline for weeks,
 * and checked against the database on every request, so a demoted or deleted
 * account loses access immediately.
 */

const AUDIENCE = "tavli-app";
const TOKEN_DAYS = 365;

const secret = authSecret;

export async function signApiToken(userId: number, passwordHash: string | null) {
  // Tied to the password like the website's session (see passwordStamp).
  return new SignJWT({ pv: passwordStamp(passwordHash) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_DAYS}d`)
    .sign(secret());
}

export type ApiActor = { id: number; uid: string; name: string; role: Role };

/** What the app keeps about its own account: here the last name is always included. */
export const meJson = (u: User) => ({
  uid: u.uid,
  name: u.name,
  role: u.role,
  firstName: u.firstName,
  lastName: u.lastName,
  lastNamePublic: u.lastNamePublic,
  username: u.username,
  number: u.id,
  usernameNotice: u.usernameNotice,
  hasLogin: true,
  avatarVersion: u.avatarVersion,
  askJoin: u.askJoin,
  askFinal: u.askFinal,
  askPoints: u.askPoints,
  askMatch: u.askMatch,
});

export async function getApiActor(req: Request): Promise<ApiActor | null> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"], audience: AUDIENCE });
    const user = getDb()
      .select({ id: schema.users.id, uid: schema.users.uid, name: schema.users.name, role: schema.users.role, passwordHash: schema.users.passwordHash })
      .from(schema.users)
      .where(eq(schema.users.id, Number(payload.sub)))
      .get();
    if (!user?.uid || typeof payload.pv !== "string" || passwordStamp(user.passwordHash) !== payload.pv) return null;
    return { id: user.id, uid: user.uid, name: user.name, role: user.role };
  } catch {
    return null;
  }
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
