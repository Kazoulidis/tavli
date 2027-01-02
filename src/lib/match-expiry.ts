import "server-only";
import { eq, isNotNull, lt, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Match } from "@/db/schema";
import { FINAL_WAIT_MS, isFinal, JOIN_WAIT_MS, mustAgree, openWaiting, parseWaiting, type Waiting } from "./approvals";
import { applyWaiting, askPlayers, closeWaiting, refreshRules, toTimer, type Tx } from "./match-ops";
import { recomputeMatch, recomputePair } from "./match-service";
import { roundElapsedMs, type TimerState } from "./timer";

const { matches, expiredMatches, users } = schema;

/** A round running longer than this (pauses excluded) is treated as abandoned. */
export const MAX_ROUND_MS = 60 * 60_000;
/** A match left paused longer than this is treated as abandoned too. */
export const MAX_PAUSE_MS = 12 * 60 * 60_000;

/** The round being played now: after a round that still waits to be approved, the one that followed it. */
function playingMs(t: TimerState, w: Waiting | null, now: number) {
  const all = roundElapsedMs(t, now);
  return w?.kind === "round" ? Math.max(0, all - (w.at - t.roundStartedAt - (w.roundPausedMs ?? 0))) : all;
}

const isAbandoned = (t: TimerState, w: Waiting | null, now: number) =>
  playingMs(t, w, now) > MAX_ROUND_MS || (t.pausedAt !== null && now - t.pausedAt > MAX_PAUSE_MS);

/**
 * Finishes every live match whose current round has run past MAX_ROUND_MS, or
 * that has sat paused for longer than MAX_PAUSE_MS.
 * That round is thrown away: the match ends at the moment the previous round
 * was logged, at the score it had then. A match with no rounds is deleted.
 * Questions nobody answered in time are settled here too.
 * Runs on every page load and action, so no background job is needed.
 */
export function expireStaleMatches(now = Date.now()) {
  const db = getDb();
  db.delete(expiredMatches).where(lt(expiredMatches.at, now - EXPIRED_KEEP_MS)).run();
  for (const m of db.select().from(matches).where(or(eq(matches.status, "active"), isNotNull(matches.waiting))).all()) {
    const w = openWaiting(m);
    if (m.waiting && settleQuestion(m, w, now)) continue;
    if (m.status === "active" && isAbandoned(toTimer(m), w, now)) db.transaction((tx) => abandon(tx, m, w, now));
  }
}

/** The time limits of questions. True when the match has nothing else to expire for now. */
function settleQuestion(m: Match, w: Waiting | null, now: number) {
  const db = getDb();
  if (!w) {
    // Turned down, or lapsed: the match never started. It stays a while, so whoever asked can read why.
    const closed = parseWaiting(m.waiting);
    if (closed?.kind !== "join") return m.status !== "active";
    if (now - (closed.closedAt ?? 0) > JOIN_WAIT_MS) db.delete(matches).where(eq(matches.id, m.id)).run();
    return true;
  }
  if (w.kind === "join") {
    if (now - w.asked > JOIN_WAIT_MS) db.transaction((tx) => closeWaiting(tx, m, w, null, now));
    return true;
  }
  if (isFinal(w)) {
    if (now - w.asked > FINAL_WAIT_MS) db.transaction((tx) => applyWaiting(tx, m, w, now));
    return true;
  }
  if (m.status === "active") return false;
  if (now - w.asked > MAX_ROUND_MS) db.transaction((tx) => closeWaiting(tx, m, w, null, now)); // an undo just after the end
  return true;
}

function abandon(tx: Tx, m: Match, w: Waiting | null, now: number) {
  const lastRound = w?.kind === "round" ? w.at : m.roundStartedAt.getTime();
  const empty = m.roundsPlayed === 0 && w?.kind !== "round";
  // Remember how it was, in case a phone that lost signal is still playing it.
  if (m.uid) {
    const saved = { row: JSON.stringify(m), endedAt: empty ? null : lastRound, at: now };
    tx.insert(expiredMatches).values({ uid: m.uid, ...saved }).onConflictDoUpdate({ target: expiredMatches.uid, set: saved }).run();
  }
  if (empty) {
    tx.delete(matches).where(eq(matches.id, m.id)).run();
    return;
  }
  // Pauses taken before the abandoned round started still count as pauses.
  const pausedBefore = Math.max(0, m.pausedMs - (m.roundPausedMs - (w?.kind === "round" ? (w.roundPausedMs ?? 0) : 0)));
  if (w?.kind === "round") {
    // The last point was never answered. It is not lost: the same question now settles the final score too.
    tx.update(matches).set({ pausedMs: pausedBefore, roundPausedMs: w.roundPausedMs ?? 0 }).where(eq(matches.id, m.id)).run();
    askPlayers(tx, m, { ...w, ends: true, ask: [...new Set([...w.ask, ...mustAgree(m, [], true, w.by)])] });
    return;
  }
  const ask = mustAgree(m, [], true, null);
  if (ask.length) {
    tx.update(matches).set({ pausedMs: pausedBefore, roundPausedMs: 0 }).where(eq(matches.id, m.id)).run();
    askPlayers(tx, m, { kind: "finish", at: lastRound, by: null, ask });
    return;
  }
  tx.update(matches)
    .set({
      status: "completed",
      endedAt: m.roundStartedAt,
      durationSeconds: Math.max(0, Math.round((lastRound - m.startedAt.getTime() - pausedBefore) / 1000)),
      pausedAt: null,
      pausedMs: pausedBefore,
      roundPausedMs: 0,
      waiting: null,
    })
    .where(eq(matches.id, m.id))
    .run();
  recomputeMatch(tx, m.id);
  recomputePair(tx, m.player1Id, m.player2Id);
}

const EXPIRED_KEEP_MS = 30 * 24 * 60 * 60_000;

/** When a match ended at the board: finished, or only waiting for its final score. */
function endOf(m: Match) {
  if (m.status === "completed") return m.endedAt?.getTime() ?? null;
  const w = openWaiting(m);
  return w && isFinal(w) ? w.at : null;
}

/**
 * Undoes the abandoned-match rule for a match a phone kept playing offline. Called before a
 * phone's live-match action is applied, with the time the action happened (`at`). If the server
 * expired this match, nobody has changed it since, and by the phone's clock the match was still
 * going at `at`, the match is put back as it was just before it expired (re-created, if it had
 * no rounds and was deleted). Otherwise nothing changes and the action is judged as usual.
 */
export function reviveExpiredMatch(tx: Tx, uid: string, at: number) {
  const saved = tx.select().from(expiredMatches).where(eq(expiredMatches.uid, uid)).get();
  if (!saved) return;
  const before = JSON.parse(saved.row) as Record<string, unknown>;
  const ms = (v: unknown) => (v === null || v === undefined ? null : typeof v === "number" ? v : new Date(String(v)).getTime());
  const timer = {
    startedAt: ms(before.startedAt)!,
    endedAt: null,
    pausedAt: ms(before.pausedAt),
    pausedMs: Number(before.pausedMs),
    roundStartedAt: ms(before.roundStartedAt)!,
    roundPausedMs: Number(before.roundPausedMs),
  };
  const waiting = (before.waiting as string | null | undefined) ?? null;
  if (at < timer.roundStartedAt || isAbandoned(timer, openWaiting({ waiting }), at)) return;

  const live = {
    status: "active" as const,
    endedAt: null,
    durationSeconds: null,
    winnerId: null,
    pausedAt: timer.pausedAt === null ? null : new Date(timer.pausedAt),
    pausedMs: timer.pausedMs,
    roundStartedAt: new Date(timer.roundStartedAt),
    roundPausedMs: timer.roundPausedMs,
    waiting,
  };
  const current = tx.select().from(matches).where(eq(matches.uid, uid)).get();
  if (saved.endedAt === null) {
    if (current) return; // already back
    const here = (v: unknown) => v != null && !!tx.select({ id: users.id }).from(users).where(eq(users.id, Number(v))).get();
    if (!here(before.player1Id) || !here(before.player2Id)) return; // deleted since
    const back = tx.insert(matches)
      .values({
        ...live,
        uid,
        player1Id: Number(before.player1Id),
        player2Id: Number(before.player2Id),
        targetScore: before.targetScore === null ? null : Number(before.targetScore),
        startedAt: new Date(timer.startedAt),
        nextGameType: before.nextGameType as Match["nextGameType"],
        inTurn: before.inTurn === true,
        createdById: here(before.createdById) ? Number(before.createdById) : null,
        createdAt: new Date(ms(before.createdAt) ?? timer.startedAt),
      })
      .returning()
      .get();
    refreshRules(tx, back); // what the players want to be asked may have changed since
  } else {
    // Only while it is exactly as the expiry left it: an admin's later fix wins.
    if (!current || endOf(current) !== saved.endedAt) return;
    tx.update(matches).set(live).where(eq(matches.id, current.id)).run();
    recomputeMatch(tx, current.id);
    recomputePair(tx, current.player1Id, current.player2Id);
  }
  tx.delete(expiredMatches).where(eq(expiredMatches.uid, uid)).run();
}
