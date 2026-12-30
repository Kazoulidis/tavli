import { SignJWT, jwtVerify } from "jose";
import type { Role } from "@/db/schema";
import { authSecret } from "./auth-secret";

// Kept free of server-only/DB imports so proxy.ts can use it too.

export const SESSION_COOKIE = "tavli_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

/** `pv`: a fingerprint of the password the session was signed in with (see passwordStamp in auth.ts). */
export type SessionPayload = { sub: string; role: Role; pv: string | null };

const secret = authSecret;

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
    // The app's tokens and link tickets are signed with the same key, but name what they are for.
    if (!payload.sub || payload.aud !== undefined) return null;
    return { sub: payload.sub, role: payload.role as Role, pv: typeof payload.pv === "string" ? payload.pv : null } satisfies SessionPayload;
  } catch {
    return null;
  }
}

export function publicReadEnabled() {
  return ["1", "true", "yes"].includes((process.env.PUBLIC_READ ?? "").toLowerCase());
}
