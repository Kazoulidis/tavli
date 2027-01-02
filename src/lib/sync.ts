import "server-only";
import { eq, gt, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb, schema } from "@/db";
import type { Role } from "@/db/schema";
import { UserError } from "@/lib/action-result";
import { changeCursor } from "@/lib/changes";
import { expireStaleMatches, reviveExpiredMatch } from "@/lib/match-expiry";
import {
  insertPlayer,
  opAddPastMatch,
  opAddRound,
  opAnswerWaiting,
  opCancelWaiting,
  opCreateMatch,
  opDeleteMatch,
  opDeleteRound,
  opExtendMatch,
  opFinishMatch,
  opLogRound,
  opReopenMatch,
  opResumeMatch,
  opSetNextGame,
  opSetPaused,
  opUndoLastRound,
  opUpdateMatch,
  opUpdateRound,
  samePerson,
  typedName,
  userByUid,
  type Tx,
} from "@/lib/match-ops";
import type { ApiActor } from "@/lib/api-auth";
import { parseWaiting, type Waiting } from "@/lib/approvals";
import { mayInviteFor } from "@/lib/links";
import { needsNames } from "@/lib/user-ops";
import { lastNameRequired } from "@/lib/settings";
import { auditMatch, auditPastMatch, auditRound } from "@/lib/admin-history";

/**
 * Sync protocol for the Android app.
 *
 * Pull: the phone asks for every change after cursor N (a change_log seq) and
 * gets the current state of those rows plus deletions. Cursor 0 is a full copy.
 *
 * Push: the phone uploads the actions it recorded (with its own ids and the
 * time each happened), in order. Each is replayed through the same operations
 * the website uses, so permissions and rules are identical. Every command has
 * a unique id; a retried upload returns the stored result instead of applying
 * it twice.
 */

const { users, matches, rounds, avatars, changeLog, appliedCommands, syncAliases } = schema;

export const SYNC_VERSION = 1;

// ---------------------------------------------------------------- pull

const u1 = alias(users, "u1");
const u2 = alias(users, "u2");
const uw = alias(users, "uw");
const uc = alias(users, "uc");

/** What someone wants to be asked; without an account, or as a guest, there is nobody to answer. */
export const choicesJson = (u: typeof users.$inferSelect) => {
  const on = !!u.passwordHash && u.role !== "guest";
  return { askJoin: on && u.askJoin, askFinal: on && u.askFinal, askPoints: on && u.askPoints, askMatch: on && u.askMatch };
};

/** A match's question with people by sync id, as phones know them. */
function waitingJson(w: Waiting, uidOf: (id: number | null | undefined) => string | null) {
  const { by, ask, winnerId, refusedBy, ...rest } = w;
  return { ...rest, byUid: uidOf(by), askUids: ask.map(uidOf).filter((u) => u !== null), winnerUid: uidOf(winnerId), refusedByUid: uidOf(refusedBy) };
}

/**
 * People as `viewer`'s phone gets them. A private last name never leaves the server; the marks for "no account
 * yet" and "names missing" only go to those who can do something about them.
 */
function userRows(viewer: ApiActor, where?: ReturnType<typeof inArray>) {
  const needLast = lastNameRequired();
  return getDb()
    .select()
    .from(users)
    .where(where)
    .all()
    .map((u) => ({
      uid: u.uid,
      name: u.name,
      firstName: u.firstName,
      lastName: u.lastNamePublic ? u.lastName : null,
      username: u.username,
      number: u.id,
      role: u.role,
      hasLogin: !!u.passwordHash,
      avatarVersion: u.avatarVersion,
      // So a phone without signal knows the rules of a match it starts.
      ...choicesJson(u),
      mayInvite: mayInviteFor(viewer, u),
      needsAccount: mayInviteFor(viewer, u) && !u.noAccount,
      needsNames: viewer.role === "admin" && needsNames(u, needLast),
    }));
}

function matchRows(where?: ReturnType<typeof inArray>) {
  const uids = new Map(getDb().select({ id: users.id, uid: users.uid }).from(users).all().map((u) => [u.id, u.uid]));
  const uidOf = (id: number | null | undefined) => uids.get(id ?? -1) ?? null;
  return getDb()
    .select({
      m: matches,
      player1Uid: u1.uid,
      player2Uid: u2.uid,
      winnerUid: uw.uid,
      createdByUid: uc.uid,
    })
    .from(matches)
    .innerJoin(u1, eq(u1.id, matches.player1Id))
    .innerJoin(u2, eq(u2.id, matches.player2Id))
    .leftJoin(uw, eq(uw.id, matches.winnerId))
    .leftJoin(uc, eq(uc.id, matches.createdById))
    .where(where)
    .all()
    .map(({ m, ...refs }) => ({ m, w: parseWaiting(m.waiting), refs }))
    .map(({ m, w, refs }) => ({
      uid: m.uid,
      ...refs,
      status: m.status,
      targetScore: m.targetScore,
      player1Score: m.player1Score,
      player2Score: m.player2Score,
      player1Rounds: m.player1Rounds,
      player2Rounds: m.player2Rounds,
      roundsPlayed: m.roundsPlayed,
      startedAt: m.startedAt.getTime(),
      endedAt: m.endedAt?.getTime() ?? null,
      durationSeconds: m.durationSeconds,
      pausedAt: m.pausedAt?.getTime() ?? null,
      pausedMs: m.pausedMs,
      roundStartedAt: m.roundStartedAt.getTime(),
      roundPausedMs: m.roundPausedMs,
      nextGameType: m.nextGameType,
      inTurn: m.inTurn,
      player1AskPoints: m.player1AskPoints,
      player2AskPoints: m.player2AskPoints,
      player1AskFinal: m.player1AskFinal,
      player2AskFinal: m.player2AskFinal,
      waiting: w && waitingJson(w, uidOf),
      createdAt: m.createdAt.getTime(),
    }));
}

function roundRows(where?: ReturnType<typeof inArray>) {
  return getDb()
    .select({ r: rounds, matchUid: matches.uid, winnerUid: users.uid })
    .from(rounds)
    .innerJoin(matches, eq(matches.id, rounds.matchId))
    .innerJoin(users, eq(users.id, rounds.winnerId))
    .where(where)
    .all()
    .map(({ r, matchUid, winnerUid }) => ({
      uid: r.uid,
      matchUid,
      roundNumber: r.roundNumber,
      gameType: r.gameType,
      winnerUid,
      points: r.points,
      startedAt: r.startedAt.getTime(),
      endedAt: r.endedAt.getTime(),
      durationSeconds: r.durationSeconds,
    }));
}

export function pull(viewer: ApiActor, since: number) {
  expireStaleMatches();
  const db = getDb();
  const cursor = changeCursor();
  // A cursor ahead of the server means the server's data was replaced (restored
  // or rebuilt): start over with a full copy.
  const full = since <= 0 || since > cursor;
  const base = { version: SYNC_VERSION, cursor, full, serverNow: Date.now(), lastNameRequired: lastNameRequired() };
  if (full) {
    return { ...base, users: userRows(viewer), matches: matchRows(), rounds: roundRows(), deleted: [] as { tbl: string; uid: string }[], avatars: [] as string[] };
  }

  const changes = db.select().from(changeLog).where(gt(changeLog.seq, since)).all();
  const touched: Record<string, Set<string>> = { users: new Set(), matches: new Set(), rounds: new Set(), avatars: new Set() };
  for (const c of changes) touched[c.tbl]?.add(c.uid);

  const list = (t: string) => [...touched[t]];
  const usersOut = touched.users.size ? userRows(viewer, inArray(users.uid, list("users"))) : [];
  const matchesOut = touched.matches.size ? matchRows(inArray(matches.uid, list("matches"))) : [];
  const roundsOut = touched.rounds.size ? roundRows(inArray(rounds.uid, list("rounds"))) : [];
  // Anything touched that no longer exists was deleted.
  const present = { users: new Set(usersOut.map((r) => r.uid)), matches: new Set(matchesOut.map((r) => r.uid)), rounds: new Set(roundsOut.map((r) => r.uid)) };
  const deleted: { tbl: string; uid: string }[] = [];
  for (const t of ["users", "matches", "rounds"] as const) {
    for (const uid of touched[t]) if (!present[t].has(uid)) deleted.push({ tbl: t, uid });
  }
  return { ...base, users: usersOut, matches: matchesOut, rounds: roundsOut, deleted, avatars: list("avatars") };
}

// ---------------------------------------------------------------- push

export type Command = { id: string; type: string; at?: number } & Record<string, unknown>;
type Result = { id: string; ok: true } | { id: string; ok: false; error: string };

const RANK: Record<Role, number> = { guest: 0, referee: 1, player: 1, admin: 2 };

function need(actor: ApiActor, role: Role) {
  if (RANK[actor.role] < RANK[role]) throw new UserError("You do not have permission to do that.");
}

function idOf(tx: Tx, table: typeof users | typeof matches | typeof rounds, uid: unknown, label: string) {
  if (typeof uid !== "string" || !uid) throw new UserError(`${label} is missing.`);
  const find = (u: string) => tx.select({ id: table.id }).from(table).where(eq(table.uid, u)).get();
  const row = table === users ? userByUid(tx, uid) : find(uid);
  if (!row) throw new UserError(`${label} not found on the server.`);
  return row.id;
}
const userId = (tx: Tx, uid: unknown) => idOf(tx, users, uid, "Player");
const matchId = (tx: Tx, uid: unknown) => idOf(tx, matches, uid, "Match");
const roundId = (tx: Tx, uid: unknown) => idOf(tx, rounds, uid, "Round");
const uidOrUndefined = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const num = (v: unknown) => (typeof v === "number" ? v : Number(v));
const numOrNull = (v: unknown) => (v === null || v === undefined || v === "" ? null : num(v));

const MAX_PHOTO_BYTES = 600 * 1024;

/** Live-match actions a phone may have recorded offline after the server gave up on the match. */
const PLAY_ACTIONS = new Set(["logRound", "setPaused", "setNextGame", "finishMatch", "undoLastRound", "answerWaiting", "cancelWaiting"]);

function apply(tx: Tx, actor: ApiActor, c: Command, now: number) {
  if (PLAY_ACTIONS.has(c.type) && typeof c.matchUid === "string" && RANK[actor.role] >= RANK.player) {
    reviveExpiredMatch(tx, c.matchUid, now);
  }
  switch (c.type) {
    case "createPlayer": {
      need(actor, "player");
      const uid = uidOrUndefined(c.playerUid);
      const who = typedName({ firstName: c.firstName, lastName: c.lastName, name: c.name });
      // `isNew`: the phone showed someone with that name, and was told this is another person.
      const id = (c.isNew === true ? null : samePerson(tx, who)) ?? insertPlayer(tx, who, actor.id, uid);
      // Same name already on the server: keep that player and remember the phone's id for them.
      const actual = tx.select({ uid: users.uid }).from(users).where(eq(users.id, id)).get()?.uid;
      if (uid && actual && actual !== uid) {
        tx.insert(syncAliases).values({ alias: uid, tbl: "users", uid: actual }).onConflictDoNothing().run();
      }
      return;
    }
    case "createMatch":
      need(actor, "player");
      opCreateMatch(
        tx,
        actor,
        {
          uid: uidOrUndefined(c.matchUid),
          player1Id: userId(tx, c.player1Uid),
          player2Id: userId(tx, c.player2Uid),
          targetScore: numOrNull(c.targetScore),
          gameType: c.gameType,
          inTurn: c.inTurn === true,
          waitingId: c.id,
        },
        now,
      );
      return;
    case "logRound":
      need(actor, "player");
      opLogRound(
        tx,
        actor,
        {
          matchId: matchId(tx, c.matchUid),
          uid: uidOrUndefined(c.roundUid),
          winnerId: userId(tx, c.winnerUid),
          points: c.points,
          gameType: c.gameType,
          expectedRounds: num(c.expectedRounds),
          waitingId: c.id,
        },
        now,
      );
      return;
    case "setPaused":
      need(actor, "player");
      opSetPaused(tx, matchId(tx, c.matchUid), c.paused === true, now);
      return;
    case "setNextGame":
      need(actor, "player");
      opSetNextGame(tx, matchId(tx, c.matchUid), c.gameType, c.inTurn);
      return;
    case "finishMatch":
      need(actor, "player");
      opFinishMatch(tx, actor, matchId(tx, c.matchUid), now, c.id);
      return;
    case "undoLastRound":
      need(actor, "player");
      opUndoLastRound(tx, actor, matchId(tx, c.matchUid), num(c.expectedRounds), now, c.id);
      return;
    case "answerWaiting":
      need(actor, "player");
      opAnswerWaiting(
        tx,
        actor,
        { matchId: matchId(tx, c.matchUid), waitingId: String(c.waitingId), approve: c.approve === true, asAdmin: c.asAdmin === true },
        now,
      );
      return;
    case "cancelWaiting":
      need(actor, "player");
      opCancelWaiting(tx, actor, matchId(tx, c.matchUid), String(c.waitingId), now);
      return;
    case "resumeMatch":
      need(actor, "player");
      opResumeMatch(tx, actor, matchId(tx, c.matchUid), now);
      return;
    case "extendMatch":
      need(actor, "player");
      opExtendMatch(tx, actor, matchId(tx, c.matchUid), num(c.target), now);
      return;
    case "updateRound": {
      need(actor, "player");
      const id = roundId(tx, c.roundUid);
      auditRound(tx, actor, id, "Edited round", () =>
        opUpdateRound(tx, actor, {
          roundId: id,
          winnerId: userId(tx, c.winnerUid),
          points: c.points,
          gameType: c.gameType,
          durationSeconds: numOrNull(c.durationSeconds),
          waitingId: c.id,
        }, now),
      );
      return;
    }
    case "deleteRound": {
      need(actor, "player");
      const id = roundId(tx, c.roundUid);
      auditRound(tx, actor, id, "Deleted round", () => opDeleteRound(tx, actor, id, now, c.id));
      return;
    }
    case "addRound": {
      need(actor, "admin");
      const id = matchId(tx, c.matchUid);
      auditMatch(tx, actor, id, "Added a missed round", () => opAddRound(
        tx,
        {
          matchId: id,
          uid: uidOrUndefined(c.roundUid),
          position: numOrNull(c.position),
          winnerId: userId(tx, c.winnerUid),
          points: c.points,
          gameType: c.gameType,
          durationSeconds: num(c.durationSeconds),
        },
        now,
      ));
      return;
    }
    case "updateMatch": {
      need(actor, "admin");
      const end = numOrNull(c.endedAt);
      const id = matchId(tx, c.matchUid);
      auditMatch(tx, actor, id, "Changed match details", () =>
        opUpdateMatch(tx, {
          matchId: id,
          startedAt: new Date(num(c.startedAt)),
          endedAt: end === null ? null : new Date(end),
          durationSeconds: num(c.durationSeconds),
          targetScore: numOrNull(c.targetScore),
        }),
      );
      return;
    }
    case "deleteMatch": {
      need(actor, "admin");
      const id = matchId(tx, c.matchUid);
      auditMatch(tx, actor, id, "Deleted match", () => opDeleteMatch(tx, id));
      return;
    }
    case "reopenMatch": {
      need(actor, "admin");
      const id = matchId(tx, c.matchUid);
      auditMatch(tx, actor, id, "Re-opened match", () => opReopenMatch(tx, id, now));
      return;
    }
    case "addPastMatch": {
      need(actor, "admin");
      const end = numOrNull(c.endedAt);
      const list = Array.isArray(c.rounds) ? (c.rounds as Record<string, unknown>[]) : [];
      auditPastMatch(tx, actor, () => opAddPastMatch(
        tx,
        actor,
        {
          uid: uidOrUndefined(c.matchUid),
          player1Id: userId(tx, c.player1Uid),
          player2Id: userId(tx, c.player2Uid),
          targetScore: numOrNull(c.targetScore),
          startedAt: new Date(num(c.startedAt)),
          endedAt: end === null ? null : new Date(end),
          rounds: list.map((r) => ({
            uid: uidOrUndefined(r.roundUid),
            winner: num(r.winner) as 1 | 2,
            points: r.points,
            gameType: r.gameType,
            durationSeconds: num(r.durationSeconds),
          })),
        },
        now,
      ));
      return;
    }
    case "setAvatar": {
      need(actor, "player");
      const id = userId(tx, c.playerUid);
      const mime = String(c.mime ?? "");
      if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) throw new UserError("Use a JPEG, PNG or WebP picture.");
      const data = Buffer.from(String(c.data ?? ""), "base64");
      if (data.length === 0 || data.length > MAX_PHOTO_BYTES) throw new UserError("That picture is too large.");
      const u = tx.select({ v: users.avatarVersion }).from(users).where(eq(users.id, id)).get()!;
      const at = new Date(now);
      tx.insert(avatars)
        .values({ userId: id, mime, data, updatedAt: at })
        .onConflictDoUpdate({ target: avatars.userId, set: { mime, data, updatedAt: at } })
        .run();
      tx.update(users).set({ avatarVersion: (u.v ?? 0) + 1 }).where(eq(users.id, id)).run();
      return;
    }
    case "removeAvatar": {
      need(actor, "player");
      const id = userId(tx, c.playerUid);
      tx.delete(avatars).where(eq(avatars.userId, id)).run();
      tx.update(users).set({ avatarVersion: null }).where(eq(users.id, id)).run();
      return;
    }
    default:
      throw new UserError(`Unknown action "${c.type}". Update the app.`);
  }
}

/**
 * Applies a batch of phone actions in order. `clientNow` is the phone's clock
 * when it sent the batch; the difference to the server clock corrects each
 * action's recorded time, so a phone whose clock is off still logs true durations.
 */
export function push(actor: ApiActor, clientNow: number, commands: Command[]) {
  const db = getDb();
  const serverNow = Date.now();
  const skew = Number.isFinite(clientNow) ? serverNow - clientNow : 0;
  const results: Result[] = [];

  for (const c of commands) {
    if (typeof c?.id !== "string" || !c.id) {
      results.push({ id: String(c?.id ?? ""), ok: false, error: "Action without an id." });
      continue;
    }
    const seen = db.select().from(appliedCommands).where(eq(appliedCommands.id, c.id)).get();
    if (seen) {
      results.push(JSON.parse(seen.result) as Result);
      continue;
    }
    // When it happened, on the server's clock; never in the future.
    const recorded = (typeof c.at === "number" ? c.at : clientNow) + skew;
    const at = Number.isFinite(recorded) ? Math.min(serverNow, recorded) : serverNow;
    let result: Result;
    try {
      db.transaction((tx) => {
        apply(tx, actor, c, at);
        tx.insert(appliedCommands).values({ id: c.id, appliedAt: serverNow, result: JSON.stringify({ id: c.id, ok: true }) }).run();
      });
      result = { id: c.id, ok: true };
    } catch (e) {
      // Anything unexpected is refused too, never thrown: one bad action must not block the phone's queue.
      if (!(e instanceof UserError)) console.error(`sync: ${c.type} ${c.id} failed`, e);
      result = { id: c.id, ok: false, error: e instanceof UserError ? e.message : "The server could not apply this action." };
      // Rejections are remembered too, so a retry gets the same answer.
      db.insert(appliedCommands).values({ id: c.id, appliedAt: serverNow, result: JSON.stringify(result) }).run();
    }
    results.push(result);
  }
  // Abandoned-match rules run after the phone's own actions, which may have kept a match going.
  expireStaleMatches();
  return { results };
}
