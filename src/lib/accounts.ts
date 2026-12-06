import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDb, schema } from "@/db";
import type { Role } from "@/db/schema";
import { UserError } from "./action-result";
import { authSecret } from "./auth-secret";
import { assertUnique, cleanName, cleanUsername, USERNAME_RULE } from "./user-ops";

/**
 * Ways in besides an admin typing a password for someone:
 *  - open sign-up on /join, when the server runs with ALLOW_SIGNUPS=true;
 *  - invite links from the Admin Panel, which always work. An invite either
 *    adds a new person with the role the admin picked, or (a "claim") gives an
 *    existing player profile without a login its own username and password.
 * Invites are signed tokens that expire after INVITE_DAYS. A new-person invite
 * works for anyone holding the link until then (handy for a group chat); a
 * claim stops working once the profile has a login.
 */

const { users } = schema;
const AUDIENCE = "tavli-invite";
export const INVITE_DAYS = 7;
/** Roles an invite or sign-up may give. Admins are only made by another admin. */
export const JOIN_ROLES = ["player", "referee", "guest"] as const satisfies readonly Role[];
export type JoinRole = (typeof JOIN_ROLES)[number];

export function signupsOpen() {
  return ["1", "true", "yes"].includes((process.env.ALLOW_SIGNUPS ?? "").toLowerCase());
}

export type Invite = { role: JoinRole; claim: { id: number; name: string } | null; expires: number };

export async function makeInvite(role: JoinRole, claimId: number | null) {
  if (claimId !== null) {
    const person = getDb().select().from(users).where(eq(users.id, claimId)).get();
    if (!person) throw new UserError("Person not found.");
    if (person.passwordHash) throw new UserError("This person can already sign in.");
  }
  return new SignJWT({ role, ...(claimId !== null ? { claim: claimId } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${INVITE_DAYS}d`)
    .sign(authSecret());
}

/** The invite behind a link, or null when it is forged, expired or already used (claims). */
export async function readInvite(token: string | null | undefined): Promise<Invite | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, authSecret(), { algorithms: ["HS256"], audience: AUDIENCE });
    const role = (JOIN_ROLES as readonly string[]).includes(String(payload.role)) ? (payload.role as JoinRole) : null;
    if (!role || !payload.exp) return null;
    let claim: Invite["claim"] = null;
    if (typeof payload.claim === "number") {
      const person = getDb().select().from(users).where(eq(users.id, payload.claim)).get();
      if (!person || person.passwordHash) return null;
      claim = { id: person.id, name: person.name };
    }
    return { role, claim, expires: payload.exp * 1000 };
  } catch {
    return null;
  }
}

export type NewLogin = { name: string; username: string; password: string; confirm: string };

export function checkNewLogin(input: NewLogin) {
  const username = cleanUsername(input.username);
  if (!username) throw new UserError(USERNAME_RULE);
  if (input.password.length < 8) throw new UserError("Passwords need at least 8 characters.");
  if (input.password !== input.confirm) throw new UserError("The two passwords do not match.");
  return username;
}

/**
 * Creates an account (or gives a claimed profile its login) and returns it,
 * ready for startSession. A claimed profile keeps its display name unless a
 * new one is given.
 */
export async function createLogin(input: NewLogin, role: Role, claimId: number | null = null) {
  const username = checkNewLogin(input);
  const claimed = claimId !== null ? getDb().select({ name: users.name }).from(users).where(eq(users.id, claimId)).get() : undefined;
  const name = cleanName(input.name || claimed?.name, username);
  assertUnique(name, username, claimId ?? undefined);
  const passwordHash = await bcrypt.hash(input.password, 10);
  const db = getDb();
  if (claimId !== null) {
    return db
      .update(users)
      .set({ name, username, passwordHash, role, passwordIsDefault: false })
      .where(eq(users.id, claimId))
      .returning()
      .get();
  }
  return db.insert(users).values({ name, username, passwordHash, role }).returning().get();
}
