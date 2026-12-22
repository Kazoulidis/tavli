import "server-only";
import { and, count, eq, ne, or, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDb, schema } from "@/db";
import { ROLES, type Role } from "@/db/schema";
import { rebuildAllStats } from "@/lib/match-service";
import { UserError } from "@/lib/action-result";
import { nameFromUsername } from "@/lib/format";
import { describeUser, matchesTouching, recordAdminChange } from "@/lib/admin-history";
import { byName } from "@/lib/stats";
import { N_ } from "./n.ts";
import { NAME_MAX, tidyName } from "./names.ts";

/**
 * Admin user management, shared by the website's Admin Panel (server actions)
 * and the Android app (src/app/api/admin). Failures the admin can fix throw
 * UserError with a message to show.
 */

const { users, matches, rounds, avatars, syncAliases } = schema;

/**
 * Everyone has a display name (shown everywhere, unique ignoring case). People who
 * sign in also have a username: lowercase, used only to sign in.
 */
export type UserInput = { name: string; username: string | null; password: string; role: unknown };

const USERNAME = /^[a-z0-9._-]{2,32}$/;
export const USERNAME_RULE = N_("Usernames are 2–32 characters: lowercase letters, digits, dot, dash, underscore.");

/** Lowercases and checks a username; null when empty. */
export function cleanUsername(value: string | null | undefined) {
  const username = value?.trim().toLowerCase() || null;
  if (username && !USERNAME.test(username)) throw new UserError(USERNAME_RULE);
  return username;
}

/** Tidies a display name; an empty one becomes the capitalised username, if there is one. */
export function cleanName(value: string | null | undefined, username: string | null) {
  const name = tidyName(value) || (username ? nameFromUsername(username) : "");
  if (!name) throw new UserError("Give the person a display name.");
  if (name.length > NAME_MAX) throw new UserError("Display names are at most 40 characters.");
  return name;
}

export function parseRole(value: unknown): Role {
  if (typeof value === "string" && (ROLES as readonly string[]).includes(value)) return value as Role;
  throw new UserError("Unknown role.");
}

function credentials(input: UserInput) {
  const username = cleanUsername(input.username);
  const password = input.password ?? "";
  if (password && password.length < 8) throw new UserError("Passwords need at least 8 characters.");
  return { username, password };
}

export function assertUnique(name: string, username: string | null, exceptId?: number) {
  const db = getDb();
  const nameClash = db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        sql`fold_name(${users.name}) = fold_name(${name})`,
        exceptId ? ne(users.id, exceptId) : undefined,
      ),
    )
    .get();
  if (nameClash) {
    throw new UserError(
      `There is already someone called "${name}". If it is the same person, merge them in the Admin Panel.`,
    );
  }
  if (username) {
    const userClash = db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.username, username), exceptId ? ne(users.id, exceptId) : undefined))
      .get();
    if (userClash) throw new UserError(`The username "${username}" is taken.`);
  }
}

/** Everyone, alphabetically, with their login and how many matches they played. */
export function listPeople() {
  const db = getDb();
  return db
    .select()
    .from(users)
    .orderBy(byName)
    .all()
    .map((u) => ({
      id: u.id,
      uid: u.uid,
      name: u.name,
      username: u.username,
      role: u.role,
      hasPassword: !!u.passwordHash,
      matches: db
        .select({ n: count() })
        .from(matches)
        .where(or(eq(matches.player1Id, u.id), eq(matches.player2Id, u.id)))
        .get()!.n,
    }));
}

export async function createUser(actorId: number, input: UserInput) {
  const r = parseRole(input.role);
  const { username, password } = credentials(input);
  const name = cleanName(input.name, username);
  if (username && !password) throw new UserError("Set a password for the login.");
  if (!username && r !== "player") {
    throw new UserError("Admins and guests sign in, so they need a username and password.");
  }
  // Hashed before the check, so nobody can take the name or username between the check and the write.
  const passwordHash = username ? await bcrypt.hash(password, 10) : null;
  assertUnique(name, username);
  getDb().transaction((tx) =>
    recordAdminChange(
      tx,
      actorId,
      `Added ${name}`,
      {},
      () => tx.insert(users).values({ name, role: r, username, passwordHash }).returning({ id: users.id }).get().id,
      (id) => ({ users: [id] }),
    ),
  );
}

export async function updateUser(viewerId: number, id: number, input: UserInput) {
  const r = parseRole(input.role);
  const { username, password } = credentials(input);
  const name = cleanName(input.name, username);
  // Before anything is read, so nothing can change between the checks below and the write.
  const newHash = username && password ? await bcrypt.hash(password, 10) : null;

  const db = getDb();
  const current = db.select().from(users).where(eq(users.id, id)).get();
  if (!current) throw new UserError("User not found.");
  if (id === viewerId && r !== "admin") {
    throw new UserError("You cannot remove your own admin role.");
  }
  if (username && !password && !current.passwordHash) {
    throw new UserError("Set a password to enable this login.");
  }
  if (!username && r !== "player") {
    throw new UserError("Admins and guests sign in, so they need a username.");
  }
  assertUnique(name, username, id);
  // Clearing the username turns the account back into a profile-only player.
  const passwordHash = !username ? null : (newHash ?? current.passwordHash);

  db.transaction((tx) =>
    recordAdminChange(tx, viewerId, `Edited ${current.name}`, { users: [id] }, () =>
      tx.update(users)
        .set({ name, role: r, username, passwordHash })
        .where(eq(users.id, id))
        .run(),
    ),
  );
}

export function deleteUser(viewerId: number, id: number) {
  if (id === viewerId) throw new UserError("You cannot delete your own account.");
  const db = getDb();
  const played = db
    .select({ n: count() })
    .from(matches)
    .where(or(eq(matches.player1Id, id), eq(matches.player2Id, id)))
    .get()!.n;
  const wonRounds = db.select({ n: count() }).from(rounds).where(eq(rounds.winnerId, id)).get()!.n;
  if (played > 0 || wonRounds > 0) {
    throw new UserError("This player has match history. Delete their matches first, or keep the profile.");
  }
  db.transaction((tx) =>
    recordAdminChange(tx, viewerId, `Deleted ${describeUser(tx, id)}`, { users: [id], matches: matchesTouching(tx, id) }, () => {
      tx.update(matches).set({ createdById: null }).where(eq(matches.createdById, id)).run();
      tx.delete(users).where(eq(users.id, id)).run();
    }),
  );
}

const ROLE_RANK: Record<Role, number> = { guest: 0, referee: 1, player: 1, admin: 2 };

/**
 * Folds a duplicate person into the one being kept: every match, round win and
 * match created moves over, then the duplicate is deleted and all stats are
 * rebuilt. If only the duplicate had a login, the kept person takes it over;
 * the kept person's display name stays.
 */
export function mergePlayers(viewerId: number, fromId: number, intoId: number) {
  if (fromId === intoId) throw new UserError("Pick two different people.");
  if (fromId === viewerId) throw new UserError("You cannot merge away the account you are signed in with.");

  const db = getDb();
  db.transaction((tx) => recordAdminChange(
    tx,
    viewerId,
    `Merged ${describeUser(tx, fromId)} into ${describeUser(tx, intoId)}`,
    { users: [fromId, intoId], matches: matchesTouching(tx, fromId) },
    () => {
    const from = tx.select().from(users).where(eq(users.id, fromId)).get();
    const into = tx.select().from(users).where(eq(users.id, intoId)).get();
    if (!from || !into) throw new UserError("Person not found.");

    const between = tx
      .select({ n: count() })
      .from(matches)
      .where(
        or(
          and(eq(matches.player1Id, fromId), eq(matches.player2Id, intoId)),
          and(eq(matches.player1Id, intoId), eq(matches.player2Id, fromId)),
        ),
      )
      .get()!.n;
    if (between > 0) {
      throw new UserError(
        `${from.name} and ${into.name} have ${between} match${between === 1 ? "" : "es"} against each other, which cannot belong to one person. Delete ${between === 1 ? "it" : "them"} first (Admin tools on the match page).`,
      );
    }

    tx.update(matches).set({ player1Id: intoId }).where(eq(matches.player1Id, fromId)).run();
    tx.update(matches).set({ player2Id: intoId }).where(eq(matches.player2Id, fromId)).run();
    tx.update(matches).set({ winnerId: intoId }).where(eq(matches.winnerId, fromId)).run();
    tx.update(matches).set({ createdById: intoId }).where(eq(matches.createdById, fromId)).run();
    tx.update(rounds).set({ winnerId: intoId }).where(eq(rounds.winnerId, fromId)).run();

    // Keep the duplicate's photo only if the kept person has none.
    if (!into.avatarVersion && from.avatarVersion) {
      tx.update(avatars).set({ userId: intoId }).where(eq(avatars.userId, fromId)).run();
    }
    tx.delete(users).where(eq(users.id, fromId)).run();
    // A phone may still hold matches it recorded for the duplicate; they belong to the kept person now.
    if (from.uid && into.uid) {
      tx.insert(syncAliases)
        .values({ alias: from.uid, tbl: "users", uid: into.uid })
        .onConflictDoUpdate({ target: syncAliases.alias, set: { uid: into.uid } })
        .run();
    }

    const takeLogin = !into.username && !!from.username;
    tx.update(users)
      .set({
        role: ROLE_RANK[from.role] > ROLE_RANK[into.role] ? from.role : into.role,
        ...(takeLogin
          ? { username: from.username, passwordHash: from.passwordHash }
          : {}),
        ...(!into.avatarVersion && from.avatarVersion ? { avatarVersion: from.avatarVersion } : {}),
      })
      .where(eq(users.id, intoId))
      .run();
    },
  ));
  rebuildAllStats();
}
