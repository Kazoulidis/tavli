import "server-only";
import { and, count, eq, isNotNull, isNull, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import bcrypt from "bcryptjs";
import { getDb, schema } from "@/db";
import { ROLES, type Role, type User } from "@/db/schema";
import { rebuildAllStats } from "@/lib/match-service";
import { UserError } from "@/lib/action-result";
import { describeUser, matchesTouching, recordAdminChange } from "@/lib/admin-history";
import { byName } from "@/lib/stats";
import { choicesOf, opChoicesChanged, refreshRulesOf, type Tx } from "./match-ops";
import { foldName } from "./names";
import { parseWaiting, type ApprovalChoices } from "./approvals";
import { cleanNames } from "./clean-names";
import { lastNameRequired } from "./settings";

export { cleanNames };

/**
 * Everything that names or manages people, shared by the website (server
 * actions) and the Android app (src/app/api). Failures the person can fix
 * throw UserError with a message to show.
 */

const { users, matches, rounds, avatars, syncAliases, expiredMatches } = schema;

/** Someone's whole name, for admins and the person themselves; the display name while there are no two names. */
export const fullName = (u: Pick<User, "name" | "firstName" | "lastName">) =>
  u.firstName && u.lastName ? `${u.firstName} ${u.lastName}` : u.name;

/**
 * Waiting for an admin to fill in a name: accounts from before 1.8, and people who left their last name out
 * while that was allowed, once it is required again. Pass `needLast` when asking about many people.
 */
export const needsNames = (u: Pick<User, "firstName" | "lastName">, needLast = lastNameRequired()) => !u.firstName || (needLast && !u.lastName);

export const countNeedingNames = () =>
  getDb().select({ n: count() }).from(users).where(lastNameRequired() ? or(isNull(users.firstName), isNull(users.lastName)) : isNull(users.firstName)).get()!.n;

export type UserInput = {
  firstName: string;
  lastName: string;
  /** Empty: no account yet, or keep the password there is. */
  password: string;
  role: unknown;
  /** Turns an account back into a player who cannot sign in. */
  removeLogin?: boolean;
};

export function parseRole(value: unknown): Role {
  if (typeof value === "string" && (ROLES as readonly string[]).includes(value)) return value as Role;
  throw new UserError("Unknown role.");
}

function checkInput(input: UserInput) {
  if (input.password && input.password.length < 8) throw new UserError("Passwords need at least 8 characters.");
  return { role: parseRole(input.role), names: cleanNames(input.firstName, input.lastName) };
}

/** Everyone, alphabetically, for the Admin Panel: whole names, accounts, matches, and who invited whom. */
export function listPeople() {
  const db = getDb();
  const inviter = alias(users, "inviter");
  const list = db.select({ u: users, inviter }).from(users).leftJoin(inviter, eq(inviter.id, users.invitedById)).orderBy(byName).all();
  const played = new Map<number, number>();
  for (const m of db.select({ a: matches.player1Id, b: matches.player2Id }).from(matches).all()) {
    for (const id of [m.a, m.b]) played.set(id, (played.get(id) ?? 0) + 1);
  }
  const needLast = lastNameRequired();
  return list.map(({ u, inviter: by }) => ({
    id: u.id,
    uid: u.uid,
    name: u.name,
    firstName: u.firstName,
    lastName: u.lastName,
    fullName: fullName(u),
    username: u.username,
    role: u.role,
    hasPassword: !!u.passwordHash,
    needsNames: needsNames(u, needLast),
    needsAccount: !u.passwordHash && u.role === "player" && !u.noAccount,
    matches: played.get(u.id) ?? 0,
    invitedBy: by ? fullName(by) : null,
    invited: list.filter((x) => x.u.invitedById === u.id).map((x) => fullName(x.u)),
  }));
}

export type PersonRow = ReturnType<typeof listPeople>[number];

export async function createUser(actorId: number, input: UserInput) {
  const { role, names } = checkInput(input);
  if (!input.password && role !== "player") throw new UserError("Only players can be without an account. Set a password.");
  const passwordHash = input.password ? await bcrypt.hash(input.password, 10) : null;
  getDb().transaction((tx) =>
    recordAdminChange(
      tx,
      actorId,
      `Added ${fullName(names)}`,
      {},
      () => tx.insert(users).values({ ...names, role, passwordHash, addedById: passwordHash ? null : actorId }).returning({ id: users.id }).get().id,
      (id) => ({ users: [id] }),
    ),
  );
}

export async function updateUser(viewerId: number, id: number, input: UserInput) {
  const { role, names } = checkInput(input);
  // Before anything is read, so nothing can change between the checks below and the write.
  const newHash = input.password && !input.removeLogin ? await bcrypt.hash(input.password, 10) : null;

  const db = getDb();
  const current = db.select().from(users).where(eq(users.id, id)).get();
  if (!current) throw new UserError("User not found.");
  if (id === viewerId && role !== "admin") throw new UserError("You cannot remove your own admin role.");
  if (id === viewerId && input.removeLogin) throw new UserError("You cannot remove your own account.");
  const passwordHash = input.removeLogin ? null : (newHash ?? current.passwordHash);
  if (!passwordHash && role !== "player") throw new UserError("Only players can be without an account. Set a password.");

  db.transaction((tx) => {
    const before = choicesOf(tx, id);
    recordAdminChange(tx, viewerId, `Edited ${fullName(current)}`, { users: [id] }, () =>
      tx.update(users)
        // Their username follows the first name, so they are told once what it is now.
        .set({ ...names, role, passwordHash, usernameNotice: !!passwordHash && (current.usernameNotice || names.username !== current.username) })
        .where(eq(users.id, id))
        .run(),
    );
    // Without an account, or as a guest, nobody could answer what a live match asks them.
    opChoicesChanged(tx, id, before, Date.now());
  });
}

/** Someone changes their own names, and whether their profile shows the last one. */
export function updateOwnNames(id: number, input: { firstName: string; lastName: string; lastNamePublic: boolean }) {
  const names = cleanNames(input.firstName, input.lastName);
  getDb().update(users).set({ ...names, lastNamePublic: input.lastNamePublic, usernameNotice: false }).where(eq(users.id, id)).run();
}

/** What someone wants to be asked in their matches. It counts at once, also in a match being played. */
export function updateOwnApprovals(id: number, c: ApprovalChoices) {
  getDb().transaction((tx) => {
    const before = choicesOf(tx, id);
    tx.update(users).set({ askJoin: c.askJoin, askFinal: c.askFinal, askPoints: c.askPoints, askMatch: c.askMatch }).where(eq(users.id, id)).run();
    opChoicesChanged(tx, id, before, Date.now());
  });
}

/** People whose row changes when this person is removed: those they added or invited. */
const relatedTo = (tx: Tx, id: number) =>
  tx.select({ id: users.id }).from(users).where(or(eq(users.addedById, id), eq(users.invitedById, id))).all().map((u) => u.id).filter((u) => u !== id);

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
    recordAdminChange(tx, viewerId, `Deleted ${describeUser(tx, id)}`, { users: [id, ...relatedTo(tx, id)], matches: matchesTouching(tx, id) }, () => {
      tx.update(matches).set({ createdById: null }).where(eq(matches.createdById, id)).run();
      tx.delete(users).where(eq(users.id, id)).run();
    }),
  );
}

const ROLE_RANK: Record<Role, number> = { guest: 0, referee: 1, player: 1, admin: 2 };

/**
 * Folds a duplicate person into the one being kept: every match, round win and
 * match created moves over, then the duplicate is deleted and all stats are
 * rebuilt. If only the duplicate had an account, the kept person takes it over.
 * The kept person's names stay, unless only the duplicate has both filled in.
 */
export function mergePlayers(viewerId: number, fromId: number, intoId: number) {
  if (fromId === intoId) throw new UserError("Pick two different people.");
  if (fromId === viewerId) throw new UserError("You cannot merge away the account you are signed in with.");

  const db = getDb();
  db.transaction((tx) => {
    recordAdminChange(
    tx,
    viewerId,
    `Merged ${describeUser(tx, fromId)} into ${describeUser(tx, intoId)}`,
    { users: [fromId, intoId, ...relatedTo(tx, fromId).filter((id) => id !== intoId)], matches: matchesTouching(tx, fromId) },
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
        `${fullName(from)} and ${fullName(into)} have ${between} match${between === 1 ? "" : "es"} against each other, which cannot belong to one person. Delete ${between === 1 ? "it" : "them"} first (Admin tools on the match page).`,
      );
    }

    tx.update(matches).set({ player1Id: intoId }).where(eq(matches.player1Id, fromId)).run();
    tx.update(matches).set({ player2Id: intoId }).where(eq(matches.player2Id, fromId)).run();
    tx.update(matches).set({ winnerId: intoId }).where(eq(matches.winnerId, fromId)).run();
    tx.update(matches).set({ createdById: intoId }).where(eq(matches.createdById, fromId)).run();
    tx.update(rounds).set({ winnerId: intoId }).where(eq(rounds.winnerId, fromId)).run();
    const swap = <T,>(v: T) => (v === (fromId as unknown) ? (intoId as T) : v);
    const moveWaiting = (text: string) => {
      const w = parseWaiting(text)!;
      return JSON.stringify({ ...w, by: swap(w.by), ask: w.ask.map(swap), winnerId: swap(w.winnerId), refusedBy: swap(w.refusedBy) });
    };
    for (const m of tx.select({ id: matches.id, waiting: matches.waiting }).from(matches).where(isNotNull(matches.waiting)).all()) {
      const moved = moveWaiting(m.waiting!);
      if (moved !== m.waiting) tx.update(matches).set({ waiting: moved }).where(eq(matches.id, m.id)).run();
    }

    // A match that ran out may still be brought back by a phone (reviveExpiredMatch).
    for (const x of tx.select().from(expiredMatches).all()) {
      const row = JSON.parse(x.row) as Record<string, unknown>;
      const text = JSON.stringify({
        ...row, player1Id: swap(row.player1Id), player2Id: swap(row.player2Id), createdById: swap(row.createdById),
        ...(typeof row.waiting === "string" ? { waiting: moveWaiting(row.waiting) } : {}),
      });
      if (text !== x.row) tx.update(expiredMatches).set({ row: text }).where(eq(expiredMatches.uid, x.uid)).run();
    }

    tx.update(users).set({ addedById: intoId }).where(and(eq(users.addedById, fromId), ne(users.id, intoId))).run();
    tx.update(users).set({ invitedById: intoId }).where(and(eq(users.invitedById, fromId), ne(users.id, intoId))).run();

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

    const takeLogin = !into.passwordHash && !!from.passwordHash;
    // Names the kept person does not have: all of them, or the last one of the same first name.
    const takeNames = into.firstName
      ? !into.lastName && !!from.lastName && foldName(into.firstName) === foldName(from.firstName ?? "")
      : !!from.firstName;
    const username = takeNames ? from.username : (into.username ?? from.username);
    tx.update(users)
      .set({
        role: ROLE_RANK[from.role] > ROLE_RANK[into.role] ? from.role : into.role,
        username,
        ...(takeNames ? { firstName: from.firstName, lastName: from.lastName, name: from.name, lastNamePublic: from.lastNamePublic } : {}),
        ...(takeLogin
          ? {
              passwordHash: from.passwordHash,
              askJoin: from.askJoin,
              askFinal: from.askFinal,
              askPoints: from.askPoints,
              askMatch: from.askMatch,
              joinedAt: from.joinedAt,
              invitedById: from.invitedById === intoId ? null : from.invitedById,
              // The number is now the kept person's.
              usernameNotice: true,
            }
          : {}),
        ...(!into.avatarVersion && from.avatarVersion ? { avatarVersion: from.avatarVersion } : {}),
      })
      .where(eq(users.id, intoId))
      .run();
    },
    );
    refreshRulesOf(tx, intoId); // the duplicate's live matches go by the kept person's choices
  });
  rebuildAllStats();
}
