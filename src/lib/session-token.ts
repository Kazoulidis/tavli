import { SignJWT, jwtVerify } from "jose";
import type { Role } from "@/db/schema";

// Kept free of server-only/DB imports so proxy.ts can use it too.

export const SESSION_COOKIE = "tavli_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

/** `pv`: a fingerprint of the password the session was signed in with (see passwordStamp in auth.ts). */
export type SessionPayload = { sub: string; role: Role; pv: string | null };

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_SECRET must be set in production");
    }
    return new TextEncoder().encode("tavli-dev-secret-do-not-use-in-production");
  }
  return new TextEncoder().encode(value);
}

export async function signSession(userId: number, role: Role, pv: string) {
  return new SignJWT({ role, pv })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(secret());
}

export async function verifySession(token: string | undefined) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.sub) return null;
    return { sub: payload.sub, role: payload.role as Role, pv: typeof payload.pv === "string" ? payload.pv : null } satisfies SessionPayload;
  } catch {
    return null;
  }
}

export function publicReadEnabled() {
  return ["1", "true", "yes"].includes((process.env.PUBLIC_READ ?? "").toLowerCase());
}
