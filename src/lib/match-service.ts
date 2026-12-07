import "server-only";
import { and, asc, eq, inArray, lt, or } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { Match } from "@/db/schema";
import { roundElapsedMs } from "./timer";

const { matches, rounds, opponentStats, expiredMatches } = schema;

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0] | DB;

/** Recomputes a match's cached totals (and winner, if completed) from its rounds. */
export function recomputeMatch(tx: Tx, matchId: number): Match | undefined {
  const match = tx.select().from(matches).where(eq(matches.id, matchId)).get();
  if (!match) return undefined;
  const list = tx.select().from(rounds).where(eq(rounds.matchId, matchId)).all();

  let p1Score = 0, p2Score = 0, p1Rounds = 0, p2Rounds = 0;
  for (const r of list) {
    if (r.winnerId === match.player1Id) {
      p1Score += r.points;
      p1Rounds += 1;
    } else if (r.winnerId === match.player2Id) {
      p2Score += r.points;
      p2Rounds += 1;
    }
  }

  let winnerId: number | null = null;
  if (match.status === "completed") {
    if (p1Score > p2Score) winnerId = match.player1Id;
    else if (p2Score > p1Score) winnerId = match.player2Id;
  }

  return tx
    .update(matches)
    .set({
      player1Score: p1Score,
      player2Score: p2Score,
      player1Rounds: p1Rounds,
      player2Rounds: p2Rounds,
      roundsPlayed: list.length,
      winnerId,
    })
    .where(eq(matches.id, matchId))
    .returning()
    .get();
}

/** Longest and current run of consecutive wins, ignoring nulls as streak breakers. */
export function streaks(winners: (number | null)[], playerId: number) {
  let longest = 0, run = 0;
  for (const w of winners) {
    run = w === playerId ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return { longest, current: run };
}

/**
 * Best and current point streak: points scored in a row, from consecutive won
 * rounds, before the opponent scores. Rounds must be in playing order; the run
 * carries on from one match into the next.
 */
export function pointStreaks(roundsInOrder: { winnerId: number; points: number }[], playerId: number) {
  let longest = 0, run = 0;
  for (const r of roundsInOrder) {
    run = r.winnerId === playerId ? run + r.points : 0;
    longest = Math.max(longest, run);
  }
  return { longest, current: run };
}

/** Rebuilds the head-to-head cache row for one pair from completed matches. */
export function recomputePair(tx: Tx, x: number, y: number) {
  const [a, b] = x < y ? [x, y] : [y, x];
  const list = tx
    .select()
    .from(matches)
    .where(
      and(
        eq(matches.status, "completed"),
        or(
          and(eq(matches.player1Id, a), eq(matches.player2Id, b)),
          and(eq(matches.player1Id, b), eq(matches.player2Id, a)),
        ),
      ),
    )
    .orderBy(asc(matches.endedAt), asc(matches.id))
    .all();

  if (list.length === 0) {
    tx.delete(opponentStats)
      .where(and(eq(opponentStats.playerAId, a), eq(opponentStats.playerBId, b)))
      .run();
    return;
  }

  const ids = list.map((m) => m.id);
  // Playing order: matches as finished, then rounds by number.
  const order = new Map(ids.map((id, i) => [id, i]));
  const roundRows = tx
    .select({ matchId: rounds.matchId, roundNumber: rounds.roundNumber, winnerId: rounds.winnerId, points: rounds.points })
    .from(rounds)
    .where(inArray(rounds.matchId, ids))
    .all()
    .sort((x, y) => order.get(x.matchId)! - order.get(y.matchId)! || x.roundNumber - y.roundNumber);

  const side = (m: Match, id: number) =>
    m.player1Id === id
      ? { score: m.player1Score, rounds: m.player1Rounds }
      : { score: m.player2Score, rounds: m.player2Rounds };

  const winners = list.map((m) => m.winnerId);
  const sa = streaks(winners, a);
  const sb = streaks(winners, b);
  const last = winners[winners.length - 1];

  const row = {
    playerAId: a,
    playerBId: b,
    matchesPlayed: list.length,
    playerAMatchWins: winners.filter((w) => w === a).length,
    playerBMatchWins: winners.filter((w) => w === b).length,
    roundsPlayed: list.reduce((n, m) => n + m.roundsPlayed, 0),
    playerARoundsWon: list.reduce((n, m) => n + side(m, a).rounds, 0),
    playerBRoundsWon: list.reduce((n, m) => n + side(m, b).rounds, 0),
    playerAScore: list.reduce((n, m) => n + side(m, a).score, 0),
    playerBScore: list.reduce((n, m) => n + side(m, b).score, 0),
    playerAGammons: roundRows.filter((r) => r.winnerId === a && r.points === 2).length,
    playerBGammons: roundRows.filter((r) => r.winnerId === b && r.points === 2).length,
    playerABackgammons: roundRows.filter((r) => r.winnerId === a && r.points === 3).length,
    playerBBackgammons: roundRows.filter((r) => r.winnerId === b && r.points === 3).length,
    // Best streaks count points in a row; the current streak below stays in matches.
    playerALongestStreak: pointStreaks(roundRows, a).longest,
    playerBLongestStreak: pointStreaks(roundRows, b).longest,
    currentStreakPlayerId: last ?? null,
    currentStreak: last === a ? sa.current : last === b ? sb.current : 0,
    totalDurationSeconds: list.reduce((n, m) => n + (m.durationSeconds ?? 0), 0),
    lastPlayedAt: list[list.length - 1].endedAt,
    updatedAt: new Date(),
  };

  tx.insert(opponentStats)
    .values(row)
    .onConflictDoUpdate({ target: [opponentStats.playerAId, opponentStats.playerBId], set: row })
    .run();
}

/** Full rebuild of every cached total. Cheap at hobby scale; run at startup. */
export function rebuildAllStats() {
  const db = getDb();
  db.transaction((tx) => {
    const all = tx.select({ id: matches.id }).from(matches).all();
    for (const m of all) recomputeMatch(tx, m.id);

    tx.delete(opponentStats).run();
    const pairs = new Set<string>();
    for (const m of tx
      .select({ p1: matches.player1Id, p2: matches.player2Id })
      .from(matches)
      .where(eq(matches.status, "completed"))
      .all()) {
      const [a, b] = m.p1 < m.p2 ? [m.p1, m.p2] : [m.p2, m.p1];
      pairs.add(`${a}:${b}`);
    }
    for (const key of pairs) {
      const [a, b] = key.split(":").map(Number);
      recomputePair(tx, a, b);
    }
  });
}

/** A round running longer than this (pauses excluded) is treated as abandoned. */
export const MAX_ROUND_MS = 60 * 60_000;
/** A match left paused longer than this is treated as abandoned too. */
export const MAX_PAUSE_MS = 12 * 60 * 60_000;

/**
 * Finishes every live match whose current round has run past MAX_ROUND_MS, or
 * that has sat paused for longer than MAX_PAUSE_MS.
 * That round is thrown away: the match ends at the moment the previous round
 * was logged, at the score it had then. A match with no rounds is deleted.
 * Runs on every page load and action, so no background job is needed.
 */
export function expireStaleMatches(now = Date.now()) {
  const db = getDb();
  db.delete(expiredMatches).where(lt(expiredMatches.at, now - EXPIRED_KEEP_MS)).run();
  const live = db.select().from(matches).where(eq(matches.status, "active")).all();
  for (const m of live) {
    const t = {
      startedAt: m.startedAt.getTime(),
      endedAt: null,
      pausedAt: m.pausedAt?.getTime() ?? null,
      pausedMs: m.pausedMs,
      roundStartedAt: m.roundStartedAt.getTime(),
      roundPausedMs: m.roundPausedMs,
    };
    const pausedTooLong = t.pausedAt !== null && now - t.pausedAt > MAX_PAUSE_MS;
    if (roundElapsedMs(t, now) <= MAX_ROUND_MS && !pausedTooLong) continue;

    db.transaction((tx) => {
      // Remember how it was, in case a phone that lost signal is still playing it.
      if (m.uid) {
        const saved = { row: JSON.stringify(m), endedAt: m.roundsPlayed === 0 ? null : t.roundStartedAt, at: now };
        tx.insert(expiredMatches).values({ uid: m.uid, ...saved }).onConflictDoUpdate({ target: expiredMatches.uid, set: saved }).run();
      }
      if (m.roundsPlayed === 0) {
        tx.delete(matches).where(eq(matches.id, m.id)).run();
        return;
      }
      // Pauses taken before the abandoned round started still count as pauses.
      const pausedBefore = Math.max(0, m.pausedMs - m.roundPausedMs);
      tx.update(matches)
        .set({
          status: "completed",
          endedAt: m.roundStartedAt,
          durationSeconds: Math.max(0, Math.round((t.roundStartedAt - t.startedAt - pausedBefore) / 1000)),
          pausedAt: null,
          pausedMs: pausedBefore,
          roundPausedMs: 0,
        })
        .where(eq(matches.id, m.id))
        .run();
      recomputeMatch(tx, m.id);
      recomputePair(tx, m.player1Id, m.player2Id);
    });
  }
}

const EXPIRED_KEEP_MS = 30 * 24 * 60 * 60_000;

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
  const stillGoing =
    at >= timer.roundStartedAt &&
    roundElapsedMs(timer, at) <= MAX_ROUND_MS &&
    !(timer.pausedAt !== null && at - timer.pausedAt > MAX_PAUSE_MS);
  if (!stillGoing) return;

  const live = {
    status: "active" as const,
    endedAt: null,
    durationSeconds: null,
    winnerId: null,
    pausedAt: timer.pausedAt === null ? null : new Date(timer.pausedAt),
    pausedMs: timer.pausedMs,
    roundStartedAt: new Date(timer.roundStartedAt),
    roundPausedMs: timer.roundPausedMs,
  };
  const current = tx.select().from(matches).where(eq(matches.uid, uid)).get();
  if (saved.endedAt === null) {
    if (current) return; // already back
    tx.insert(matches)
      .values({
        ...live,
        uid,
        player1Id: Number(before.player1Id),
        player2Id: Number(before.player2Id),
        targetScore: before.targetScore === null ? null : Number(before.targetScore),
        startedAt: new Date(timer.startedAt),
        nextGameType: before.nextGameType as Match["nextGameType"],
        createdById: before.createdById === null ? null : Number(before.createdById),
        createdAt: new Date(ms(before.createdAt) ?? timer.startedAt),
      })
      .run();
  } else {
    // Only while it is exactly as the expiry left it: an admin's later fix wins.
    if (!current || current.status !== "completed" || current.endedAt?.getTime() !== saved.endedAt) return;
    tx.update(matches).set(live).where(eq(matches.id, current.id)).run();
    recomputeMatch(tx, current.id);
    recomputePair(tx, current.player1Id, current.player2Id);
  }
  tx.delete(expiredMatches).where(eq(expiredMatches.uid, uid)).run();
}
