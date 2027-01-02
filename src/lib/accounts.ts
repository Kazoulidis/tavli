import "server-only";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { UserError } from "./action-result";
import { INVITE_DEAD, readLink, RESET_DEAD, spendLink } from "./links";
import { refreshRulesOf } from "./match-ops";
import { parseTag, tidyName } from "./names";
import { joinLimit, loginAttempt, loginSucceeded } from "./rate-limit";
import { lastNameRequired, registrationOpen } from "./settings";
import { needsSetup } from "./setup";
import { cleanNames } from "./user-ops";

/**
 * Signing in and making an account, shared by the website's forms and the Android app's endpoints.
 * An account is made on /setup (the first admin), by registering (when an admin has that switched on),
 * or with an invite link, which always works.
 */

const { users } = schema;

export const REGISTRATION_CLOSED =
  "Registration is closed on this server. To join, ask someone who already plays here for an invite link: they can make one in their account settings.";

export function checkPassword(password: string, confirm: string) {
  if (password.length < 8) throw new UserError("Passwords need at least 8 characters.");
  if (password !== confirm) throw new UserError("The two passwords do not match.");
}

// ---------------------------------------------------------------- signing in

export type Credentials = {
  /** The usual way: both names, or the first one for someone without a last name. */
  firstName?: string;
  lastName?: string;
  /** Or a username, with or without the number: "antonis", "Antonis#00001". */
  username?: string;
  /** The number, when asked for. */
  number?: string;
  password: string;
};

let DUMMY_HASH: string | undefined;

/** Accounts the typed name could mean. Several people may share a full name or a first name. */
function candidates(c: Credentials) {
  const db = getDb();
  const asked = c.number?.replace(/\D/g, "");
  let number = asked ? Number(asked) : null;
  let who;
  if (c.username !== undefined) {
    const tag = parseTag(c.username);
    number ??= tag.number;
    if (!tag.username) return [];
    // Stored in lowercase, but a backup from an early version may have brought in capitals.
    who = sql`lower(${users.username}) = ${tag.username}`;
  } else {
    const first = tidyName(c.firstName), last = tidyName(c.lastName);
    if (!first) return [];
    // Someone without a last name leaves it empty; that never finds people who have one.
    who = and(sql`fold_name(${users.firstName}) = fold_name(${first})`, last ? sql`fold_name(${users.lastName}) = fold_name(${last})` : isNull(users.lastName));
  }
  return db.select().from(users).where(and(isNotNull(users.passwordHash), who, number === null ? undefined : eq(users.id, number))).all();
}

export type SignIn = { user: User } | { error: string; locked?: boolean; needNumber?: boolean };

/**
 * Tries the password on everyone the name could mean and signs in to the one it fits. Only when it fits
 * more than one is the number asked for; the answer never says that a namesake exists otherwise.
 */
export async function signIn(c: Credentials, address: string): Promise<SignIn> {
  const people = candidates(c);
  const typed = (c.username ?? `${tidyName(c.firstName)} ${tidyName(c.lastName)}`).trim().toLowerCase();
  const keys = people.length ? people.map((p) => String(p.id)) : [`?${typed}`];
  const locked = loginAttempt(address, keys);
  if (locked) return { error: locked, locked: true };

  const fits: User[] = [];
  for (const p of people) if (await bcrypt.compare(c.password, p.passwordHash!)) fits.push(p);
  // A name nobody has takes as long as a wrong password, so timing does not tell which names exist.
  if (!people.length) await bcrypt.compare(c.password, (DUMMY_HASH ??= bcrypt.hashSync("no-such-user", 10)));

  if (fits.length === 1) {
    loginSucceeded(address, keys, String(fits[0].id));
    return { user: fits[0] };
  }
  if (fits.length > 1) {
    loginSucceeded(address, keys, null);
    return { error: "Enter your number too. With a username you can also type both, like Maria#00001.", needNumber: true };
  }
  return { error: c.username === undefined ? "Wrong name or password." : "Wrong username or password." };
}

/** Must the sign-in form have a last name? Not while someone with an account has none. */
export const signInNeedsLastName = () =>
  lastNameRequired() &&
  !getDb().select({ id: users.id }).from(users).where(and(isNotNull(users.passwordHash), isNotNull(users.firstName), isNull(users.lastName))).get();

/** Does anyone still sign in with a username from before 1.8, because their names are not filled in yet? */
export const someNeedUsername = () =>
  !!getDb().select({ id: users.id }).from(users).where(and(isNotNull(users.passwordHash), sql`${users.firstName} is null`)).get();

// ---------------------------------------------------------------- making an account

export type NewAccount = { firstName: string; lastName: string; password: string; confirm: string };

/** The first admin. `guard` runs just before the write, in case two people sent the form at once. */
export async function createFirstAdmin(input: NewAccount, guard: () => void) {
  const names = cleanNames(input.firstName, input.lastName);
  checkPassword(input.password, input.confirm);
  const passwordHash = await bcrypt.hash(input.password, 10);
  return getDb().transaction((tx) => {
    guard();
    return tx.insert(users).values({ ...names, passwordHash, role: "admin", joinedAt: new Date() }).returning().get();
  });
}

/**
 * Registers someone, with an invite link or (when that is switched on) without. An invite for a player who is
 * already here gives that player the account, so their matches stay theirs.
 */
export async function register(input: NewAccount, link: { token?: string | null; ticket?: string | null }, address: string) {
  if (needsSetup()) throw new UserError("This server is not set up yet.");
  const invite = await readLink("invite", link.token, link.ticket);
  if (link.token && !invite) throw new UserError(INVITE_DEAD);
  if (!invite && !registrationOpen()) throw new UserError(REGISTRATION_CLOSED);
  const names = cleanNames(input.firstName, input.lastName);
  checkPassword(input.password, input.confirm);

  if (!invite) {
    const wait = joinLimit().retryAfter(address);
    if (wait) throw new UserError("Too many new accounts from this address. Try again in an hour.");
    // Counted before the slow part, so many forms sent at once cannot all pass.
    joinLimit().fail(address);
  }
  // Hashing is the only slow step; every check that matters runs again after it, with the write.
  const passwordHash = await bcrypt.hash(input.password, 10);
  return getDb().transaction((tx) => {
    const values = { ...names, passwordHash, joinedAt: new Date(), noAccount: false, usernameNotice: false };
    if (!invite) return tx.insert(users).values({ ...values, role: "player" }).returning().get();
    if (!spendLink(tx, invite.id)) throw new UserError(INVITE_DEAD);
    const joined = { ...values, invitedById: invite.createdById };
    if (!invite.person) return tx.insert(users).values({ ...joined, role: invite.role }).returning().get();
    const claimed = tx.update(users).set(joined).where(and(eq(users.id, invite.person.id), sql`${users.passwordHash} is null`)).returning().get();
    if (!claimed) throw new UserError(INVITE_DEAD);
    refreshRulesOf(tx, claimed.id); // they can be asked now, also in a match being played
    return claimed;
  });
}

/** Sets a new password with a link from an admin. Signs every other device out, as any new password does. */
export async function resetPassword(password: string, confirm: string, link: { token?: string | null; ticket?: string | null }) {
  const reset = await readLink("reset", link.token, link.ticket);
  if (!reset?.person) throw new UserError(RESET_DEAD);
  checkPassword(password, confirm);
  const passwordHash = await bcrypt.hash(password, 10);
  const id = reset.person.id;
  return getDb().transaction((tx) => {
    if (!spendLink(tx, reset.id)) throw new UserError(RESET_DEAD);
    const user = tx.update(users).set({ passwordHash }).where(and(eq(users.id, id), isNotNull(users.passwordHash))).returning().get();
    if (!user) throw new UserError(RESET_DEAD);
    return user;
  });
}
