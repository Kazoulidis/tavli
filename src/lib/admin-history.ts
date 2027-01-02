import "server-only";
import { desc, eq, inArray, lt, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { UserError } from "./action-result";
import { rebuildAllStats } from "./match-service";
import { loadMatch, loadRound, refreshRules, refreshRulesOf, type Actor, type Tx } from "./match-ops";

/**
 * Undo for admin corrections. Each admin edit records the rows it could touch
 * (people, their photos, matches and their rounds) as they were just before
 * and just after. Undoing puts the "before" rows back, but only while those
 * rows are still exactly as the edit left them: if anything has changed them
 * since (a newer correction, a resumed match), the newer change must be undone
 * first, so an undo never overwrites later play.
 *
 * Rows are kept raw (column names, stored values), and compared by the columns
 * they were saved with, so this keeps working as columns are added. Puts back what a change created by deleting it, and what
 * it deleted by re-inserting it with the same ids, so phones pick it up again.
 */

const { adminChanges, users, matches } = schema;

/** How many changes are kept; older ones can no longer be undone. */
const KEEP = 200;

export type Scope = { users: number[]; matches: number[] };
type Row = Record<string, unknown>;
type Snapshot = { users: Row[]; avatars: Row[]; matches: Row[]; rounds: Row[] };

const ids = (list: number[]) => sql.join(list.map((v) => sql`${v}`), sql`, `);
const rows = (tx: Tx, query: SQL) => tx.all<Row>(query);

function snapshot(tx: Tx, scope: Scope): Snapshot {
  const u = scope.users, m = scope.matches;
  return {
    users: u.length ? rows(tx, sql`select * from users where id in (${ids(u)}) order by id`) : [],
    avatars: u.length ? rows(tx, sql`select * from avatars where user_id in (${ids(u)}) order by user_id`) : [],
    matches: m.length ? rows(tx, sql`select * from matches where id in (${ids(m)}) order by id`) : [],
    rounds: m.length ? rows(tx, sql`select * from rounds where match_id in (${ids(m)}) order by id`) : [],
  };
}

// Photos are bytes; JSON keeps them as base64.
const encode = (s: Snapshot) =>
  JSON.stringify(s, (_k, v) => (v && typeof v === "object" && v.type === "Buffer" && Array.isArray(v.data) ? { $b64: Buffer.from(v.data).toString("base64") } : v));
const decode = (text: string): Snapshot =>
  JSON.parse(text, (_k, v) => (v && typeof v === "object" && typeof v.$b64 === "string" ? Buffer.from(v.$b64, "base64") : v));

/** These follow the players' choices, also during a match, so they are no reason to refuse an undo, and are renewed by it. */
const FOLLOWS = new Set(["player1_ask_points", "player2_ask_points", "player1_ask_final", "player2_ask_final"]);
const withoutRules = (s: Snapshot): Snapshot => ({
  ...s,
  matches: s.matches.map((m) => Object.fromEntries(Object.entries(m).filter(([k]) => !FOLLOWS.has(k)))),
});

/** Are the recorded rows still what is stored? Columns added by an update since are ignored. */
function unchanged(recorded: Snapshot, stored: Snapshot) {
  const like = (old: Row[], current: Row[]) =>
    current.map((row, i) => (old[i] ? Object.fromEntries(Object.keys(old[i]).filter((k) => k in row).map((k) => [k, row[k]])) : row));
  const comparable = Object.fromEntries(
    (Object.keys(recorded) as (keyof Snapshot)[]).map((t) => [t, like(recorded[t], stored[t])]),
  ) as Snapshot;
  return encode(comparable) === encode(recorded);
}

function insertRow(tx: Tx, table: string, row: Row) {
  const cols = Object.keys(row);
  tx.run(sql`insert into ${sql.identifier(table)} (${sql.join(cols.map((c) => sql.identifier(c)), sql`, `)}) values (${sql.join(cols.map((c) => sql`${row[c]}`), sql`, `)})`);
}

function updateRow(tx: Tx, table: string, row: Row) {
  const cols = Object.keys(row).filter((c) => c !== "id");
  tx.run(sql`update ${sql.identifier(table)} set ${sql.join(cols.map((c) => sql`${sql.identifier(c)} = ${row[c]}`), sql`, `)} where id = ${row.id}`);
}

const union = (a: number[], b: number[]) => [...new Set([...a, ...b])];

/**
 * Runs an admin correction and records it. `scope` names the rows it may
 * change; `created` names rows it made (known only afterwards, e.g. a new match).
 */
export function recordAdminChange<T>(
  tx: Tx,
  actorId: number | null,
  summary: string | ((result: T) => string),
  scope: Partial<Scope>,
  run: () => T,
  created?: (result: T) => Partial<Scope>,
): T {
  const first: Scope = { users: scope.users ?? [], matches: scope.matches ?? [] };
  const before = snapshot(tx, first);
  const result = run();
  const extra = created?.(result) ?? {};
  const full: Scope = { users: union(first.users, extra.users ?? []), matches: union(first.matches, extra.matches ?? []) };
  const after = snapshot(tx, full);
  const actor = actorId ? tx.select({ name: users.name }).from(users).where(eq(users.id, actorId)).get()?.name : null;
  tx.insert(adminChanges)
    .values({
      at: Date.now(),
      actorName: actor ?? "An admin",
      summary: typeof summary === "function" ? summary(result) : summary,
      scope: JSON.stringify(full),
      before: encode(before),
      after: encode(after),
    })
    .run();
  const cutoff = tx.select({ id: adminChanges.id }).from(adminChanges).orderBy(desc(adminChanges.id)).limit(1).offset(KEEP).get();
  if (cutoff) tx.delete(adminChanges).where(lt(adminChanges.id, cutoff.id + 1)).run();
  return result;
}

export function listAdminChanges(limit = 50) {
  return getDb()
    .select({
      id: adminChanges.id,
      at: adminChanges.at,
      actorName: adminChanges.actorName,
      summary: adminChanges.summary,
      revertedAt: adminChanges.revertedAt,
      revertedBy: adminChanges.revertedBy,
    })
    .from(adminChanges)
    .orderBy(desc(adminChanges.id))
    .limit(limit)
    .all();
}

/** Empties the list. What it recorded stays as it is, but can no longer be undone. */
export function clearAdminChanges() {
  getDb().delete(adminChanges).run();
}

/** Puts an admin change's rows back as they were before it. */
export function revertAdminChange(id: number, actorId: number) {
  try {
    revert(id, actorId);
  } catch (e) {
    // Rolled back. The rows clash with something that has happened since.
    const code = (e as { code?: string }).code ?? "";
    if (code.startsWith("SQLITE_CONSTRAINT")) throw new UserError("This change cannot be undone any more: the data has moved on since.");
    throw e;
  }
  rebuildAllStats();
}

function revert(id: number, actorId: number) {
  const db = getDb();
  db.transaction((tx) => {
    // People can refer to each other (who invited whom), so references are checked once everyone is back.
    tx.run(sql`pragma defer_foreign_keys = on`);
    const c = tx.select().from(adminChanges).where(eq(adminChanges.id, id)).get();
    if (!c) throw new UserError("That change is no longer in the history.");
    if (c.revertedAt) throw new UserError("That change was already undone.");
    const scope = JSON.parse(c.scope) as Scope;
    if (!unchanged(withoutRules(decode(c.after)), withoutRules(snapshot(tx, scope)))) {
      throw new UserError("These matches or people have changed since. Undo the newer changes first.");
    }
    const before = decode(c.before);
    const keepUsers = new Set(before.users.map((u) => u.id as number));

    // Matches first (their rounds go with them), then people the change created,
    // unless they have played or scored since: removing them would take that with them.
    if (scope.matches.length) tx.delete(matches).where(inArray(matches.id, scope.matches)).run();
    const createdUsers = scope.users.filter((u) => !keepUsers.has(u));
    for (const u of createdUsers) {
      const since = tx.get<{ n: number }>(
        sql`select count(*) as n from matches where player1_id = ${u} or player2_id = ${u} or created_by_id = ${u}`,
      )!.n;
      if (since > 0) throw new UserError(`${describeUser(tx, u)} has played or scored a match since, so this cannot be undone.`);
    }
    if (createdUsers.length) tx.delete(users).where(inArray(users.id, createdUsers)).run();
    // People: back to how they were, then the ones the change deleted re-created. In that
    // order, because a merge can hand the deleted person's name and login to the one kept.
    const restored = before.users.map((u) => ({ u, exists: !!tx.select({ id: users.id }).from(users).where(eq(users.id, u.id as number)).get() }));
    for (const { u } of restored.filter((r) => r.exists)) updateRow(tx, "users", u);
    for (const { u } of restored.filter((r) => !r.exists)) insertRow(tx, "users", u);
    if (scope.users.length) tx.run(sql`delete from avatars where user_id in (${ids(scope.users)})`);
    for (const a of before.avatars) insertRow(tx, "avatars", a);
    for (const m of before.matches) insertRow(tx, "matches", m);
    for (const r of before.rounds) insertRow(tx, "rounds", r);
    for (const m of before.matches) if (m.status === "active") refreshRules(tx, loadMatch(tx, m.id as number));
    for (const u of before.users) refreshRulesOf(tx, u.id as number);

    const by = tx.select({ name: users.name }).from(users).where(eq(users.id, actorId)).get()?.name ?? "An admin";
    tx.update(adminChanges).set({ revertedAt: Date.now(), revertedBy: by }).where(eq(adminChanges.id, id)).run();
  });
}

// ---------------------------------------------------------------- descriptions

/** "Antonis vs Vasilis, 5–3 on 12 Sep 2026" for change summaries. */
export function describeMatch(tx: Tx, matchId: number) {
  const m = tx.select().from(matches).where(eq(matches.id, matchId)).get();
  if (!m) return "a match";
  const name = (id: number) => tx.select({ n: users.name }).from(users).where(eq(users.id, id)).get()?.n ?? "?";
  const day = m.startedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `${name(m.player1Id)} vs ${name(m.player2Id)}, ${m.player1Score}–${m.player2Score} on ${day}`;
}

export function describeUser(tx: Tx, userId: number) {
  const u = tx.select({ name: users.name, first: users.firstName, last: users.lastName }).from(users).where(eq(users.id, userId)).get();
  if (!u) return "someone";
  // Only admins read these, and "Antonis K." may be two people.
  return u.first && u.last ? `${u.first} ${u.last}` : u.name;
}

// ---------------------------------------------------------------- the corrections that are recorded

/**
 * Corrections to a match. Admin-only edits are always recorded; round edits
 * and deletes only when an admin makes them on a finished match (players fixing
 * a live match is ordinary scoring, not a correction).
 */
export function auditMatch<T>(tx: Tx, actor: Actor, matchId: number, verb: string, run: () => T, always = true): T {
  const m = loadMatch(tx, matchId);
  if (!always && (actor.role !== "admin" || m.status !== "completed")) return run();
  return recordAdminChange(tx, actor.id, `${verb}: ${describeMatch(tx, matchId)}`, { matches: [matchId] }, run);
}

export function auditRound<T>(tx: Tx, actor: Actor, roundId: number, verb: string, run: () => T): T {
  const r = loadRound(tx, roundId);
  return auditMatch(tx, actor, r.matchId, `${verb} ${r.roundNumber}`, run, false);
}

/** A past match, and any player typed in for it that did not exist yet. */
export function auditPastMatch(tx: Tx, actor: Actor, run: () => number): number {
  const lastUser = tx.get<{ n: number | null }>(sql`select max(id) as n from users`)?.n ?? 0;
  return recordAdminChange(
    tx,
    actor.id,
    (id) => `Added a past match: ${describeMatch(tx, id)}`,
    {},
    run,
    (id) => {
      const m = tx.select().from(matches).where(eq(matches.id, id)).get()!;
      return { matches: [id], users: [m.player1Id, m.player2Id].filter((u) => u > lastUser) };
    },
  );
}

/** Matches a person played or scored, for the scope of a merge. */
export function matchesTouching(tx: Tx, userId: number) {
  return tx
    .select({ id: matches.id })
    .from(matches)
    .where(sql`${matches.player1Id} = ${userId} or ${matches.player2Id} = ${userId} or ${matches.createdById} = ${userId}`)
    .all()
    .map((m) => m.id);
}
