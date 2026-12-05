import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb, schema } from "@/db";
import { GAME_TYPES, type GameType, type Match, type Round } from "@/db/schema";
import { PLAYER_ROLES } from "@/lib/constants";
import { pointStreaks } from "./match-service";
import { dayKey } from "./format";
import { computeElo, computeGameElo, ELO_START, type EloChange, type EloRating } from "./elo";

const { users, matches, rounds, opponentStats } = schema;

export type Result = "W" | "L" | "D";

export type GameBreakdown = Record<GameType, { played: number; won: number; gammons: number; backgammons: number }>;

export type PlayerStats = {
  id: number;
  name: string;
  avatarVersion: number | null;
  matchesPlayed: number;
  matchesWon: number;
  matchesLost: number;
  matchesDrawn: number;
  roundsPlayed: number;
  roundsWon: number;
  gammonsWon: number;
  gammonsConceded: number;
  backgammonsWon: number;
  backgammonsConceded: number;
  pointsFor: number;
  pointsAgainst: number;
  /** Most points scored in a row (consecutive won rounds), across matches. */
  bestPointStreak: number;
  currentPointStreak: number;
  currentStreak: { result: Result; length: number } | null;
  form: Result[];
  byGame: GameBreakdown;
  totalPlaySeconds: number;
  avgMatchSeconds: number | null;
  avgRoundSeconds: number | null;
  lastPlayedAt: Date | null;
  activeMatches: number;
  /** Elo rating (see elo.ts); 1500 before the first finished match. */
  elo: EloRating;
  /** How the player's latest finished match moved their rating. */
  eloLast: EloChange | null;
  /** Round-by-round rating per game type (see computeGameElo). */
  gameElo: Record<GameType, { rating: number; played: number }>;
};

const emptyBreakdown = (): GameBreakdown =>
  Object.fromEntries(GAME_TYPES.map((g) => [g, { played: 0, won: 0, gammons: 0, backgammons: 0 }])) as GameBreakdown;

function resultFor(m: Match, id: number): Result {
  return m.winnerId === null ? "D" : m.winnerId === id ? "W" : "L";
}

/** Finished matches, oldest first, that ended at or after `since` (all of them for null). */
const finishedSince = cache((since: number | null) =>
  getDb()
    .select()
    .from(matches)
    .where(eq(matches.status, "completed"))
    .orderBy(asc(matches.endedAt), asc(matches.id))
    .all()
    .filter((m) => since === null || (m.endedAt?.getTime() ?? 0) >= since),
);

/**
 * Elo ratings and per-match rating changes, replayed from every finished
 * match, or (with `since`) only from that period's: a season rating.
 */
export const getElo = cache((since: number | null = null) =>
  computeElo(
    finishedSince(since).map((m) => ({
      uid: m.uid!,
      player1: m.player1Id,
      player2: m.player2Id,
      score1: m.player1Score,
      score2: m.player2Score,
      endedAt: m.endedAt?.getTime() ?? 0,
    })),
  ),
);

/** Per game type, round by round, over the same matches. */
export const getGameElo = cache((since: number | null = null) => {
  const done = finishedSince(since);
  const byId = new Map(done.map((m) => [m.id, m]));
  const list = done.length ? getDb().select().from(rounds).where(inArray(rounds.matchId, [...byId.keys()])).all() : [];
  return computeGameElo(
    list.map((r) => {
      const m = byId.get(r.matchId)!;
      return { uid: r.uid!, game: r.gameType, player1: m.player1Id, player2: m.player2Id, winner: r.winnerId, points: r.points, endedAt: r.endedAt.getTime() };
    }),
  );
});

/** A player's rating, or the starting one if they have no finished match. */
export function eloOf(id: number, since: number | null = null): EloRating {
  return getElo(since).players.get(id) ?? { rating: ELO_START, peak: ELO_START, played: 0, history: [] };
}

/** Both players' rating before and after a finished match. */
export function eloChangesFor(matchUid: string | null, since: number | null = null) {
  return matchUid ? getElo(since).matches.get(matchUid) ?? null : null;
}

/**
 * Stats for every non-guest user, computed in one pass over completed
 * matches. Only finished matches count, so a live match never skews numbers.
 * With `since`, only matches that finished from then on (see ranges.ts).
 */
export const getAllPlayerStats = cache((since: number | null = null): Map<number, PlayerStats> => {
  const db = getDb();
  const people = db
    .select({ id: users.id, name: users.name, avatarVersion: users.avatarVersion })
    .from(users)
    .where(inArray(users.role, PLAYER_ROLES))
    .orderBy(asc(users.name))
    .all();
  const done = finishedSince(since);
  const gameElo = getGameElo(since);
  const active = db
    .select({ p1: matches.player1Id, p2: matches.player2Id })
    .from(matches)
    .where(eq(matches.status, "active"))
    .all();
  const doneIds = new Set(done.map((m) => m.id));
  const roundList = db.select().from(rounds).all().filter((r) => doneIds.has(r.matchId));
  const roundsByMatch = new Map<number, Round[]>();
  for (const r of roundList) {
    const list = roundsByMatch.get(r.matchId) ?? [];
    list.push(r);
    roundsByMatch.set(r.matchId, list);
  }

  const out = new Map<number, PlayerStats>();
  for (const p of people) {
    const mine = done.filter((m) => m.player1Id === p.id || m.player2Id === p.id);
    const results = mine.map((m) => resultFor(m, p.id));
    const byGame = emptyBreakdown();
    let roundsPlayed = 0, roundsWon = 0, gammonsWon = 0, gammonsConceded = 0;
    let backgammonsWon = 0, backgammonsConceded = 0;
    let pointsFor = 0, pointsAgainst = 0, roundSeconds = 0;

    for (const m of mine) {
      const isP1 = m.player1Id === p.id;
      pointsFor += isP1 ? m.player1Score : m.player2Score;
      pointsAgainst += isP1 ? m.player2Score : m.player1Score;
      for (const r of roundsByMatch.get(m.id) ?? []) {
        roundsPlayed++;
        roundSeconds += r.durationSeconds;
        byGame[r.gameType].played++;
        if (r.winnerId === p.id) {
          roundsWon++;
          byGame[r.gameType].won++;
          if (r.points === 2) {
            gammonsWon++;
            byGame[r.gameType].gammons++;
          } else if (r.points === 3) {
            backgammonsWon++;
            byGame[r.gameType].backgammons++;
          }
        } else if (r.points === 2) {
          gammonsConceded++;
        } else if (r.points === 3) {
          backgammonsConceded++;
        }
      }
    }

    const pointRun = pointStreaks(
      mine.flatMap((m) => [...(roundsByMatch.get(m.id) ?? [])].sort((x, y) => x.roundNumber - y.roundNumber)),
      p.id,
    );

    let currentStreak: PlayerStats["currentStreak"] = null;
    if (results.length) {
      const last = results[results.length - 1];
      let n = 0;
      for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++;
      currentStreak = { result: last, length: n };
    }
    const elo = eloOf(p.id, since);
    const lastMatch = elo.history.at(-1);
    const totalPlaySeconds = mine.reduce((n, m) => n + (m.durationSeconds ?? 0), 0);

    out.set(p.id, {
      id: p.id,
      name: p.name,
      avatarVersion: p.avatarVersion,
      matchesPlayed: mine.length,
      matchesWon: results.filter((r) => r === "W").length,
      matchesLost: results.filter((r) => r === "L").length,
      matchesDrawn: results.filter((r) => r === "D").length,
      roundsPlayed,
      roundsWon,
      gammonsWon,
      gammonsConceded,
      backgammonsWon,
      backgammonsConceded,
      pointsFor,
      pointsAgainst,
      bestPointStreak: pointRun.longest,
      currentPointStreak: pointRun.current,
      currentStreak,
      form: results.slice(-10).reverse(),
      byGame,
      totalPlaySeconds,
      avgMatchSeconds: mine.length ? totalPlaySeconds / mine.length : null,
      avgRoundSeconds: roundsPlayed ? roundSeconds / roundsPlayed : null,
      lastPlayedAt: mine.length ? mine[mine.length - 1].endedAt : null,
      activeMatches: active.filter((a) => a.p1 === p.id || a.p2 === p.id).length,
      elo,
      eloLast: (lastMatch && eloChangesFor(lastMatch.matchUid, since)?.get(p.id)) ?? null,
      gameElo: Object.fromEntries(
        GAME_TYPES.map((g) => [g, gameElo.get(g)?.get(p.id) ?? { rating: ELO_START, played: 0 }]),
      ) as PlayerStats["gameElo"],
    });
  }
  return out;
});

/** Highest Elo first, then most wins, win % (draws left out), round wins, name. */
export function getLeaderboard(since: number | null = null) {
  return [...getAllPlayerStats(since).values()].sort(
    (a, b) =>
      b.elo.rating - a.elo.rating ||
      b.matchesWon - a.matchesWon ||
      winRate(b) - winRate(a) ||
      b.roundsWon - a.roundsWon ||
      a.name.localeCompare(b.name),
  );
}

/** Wins out of decided matches: a draw counts neither for nor against. */
export const winRate = (s: Pick<PlayerStats, "matchesWon" | "matchesLost">) =>
  s.matchesWon + s.matchesLost ? s.matchesWon / (s.matchesWon + s.matchesLost) : 0;

// ---------------------------------------------------------------- matches

// ---------------------------------------------------------------- display order

const nameOrder = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

/**
 * Pairings always read alphabetically ("Antonis vs Vasilis"), whoever was
 * entered first. Swaps every "<one>…" field with its "<two>…" twin, so it
 * keeps working as columns are added. Display only: ids stay attached to their
 * own scores, and nothing is written back.
 */
function alphabetical<T extends Record<string, unknown>>(row: T, one: string, two: string, nameKey: string): T {
  const first = String(row[`${one}${nameKey}`]);
  const second = String(row[`${two}${nameKey}`]);
  if (nameOrder(first, second) <= 0) return row;
  const out: Record<string, unknown> = { ...row };
  for (const key of Object.keys(row)) {
    if (key.startsWith(one)) {
      const twin = two + key.slice(one.length);
      out[key] = row[twin];
      out[twin] = row[key];
    }
  }
  return out as T;
}

const p1 = alias(users, "p1");
const p2 = alias(users, "p2");

export type MatchRow = Match & {
  player1Name: string;
  player2Name: string;
  player1Avatar: number | null;
  player2Avatar: number | null;
};

const matchColumns = {
  m: matches,
  player1Name: p1.name,
  player2Name: p2.name,
  player1Avatar: p1.avatarVersion,
  player2Avatar: p2.avatarVersion,
};

export function listMatches(opts: { playerId?: number; status?: "active" | "completed"; limit?: number } = {}) {
  const where = and(
    opts.status ? eq(matches.status, opts.status) : undefined,
    opts.playerId
      ? or(eq(matches.player1Id, opts.playerId), eq(matches.player2Id, opts.playerId))
      : undefined,
  );
  const rows = getDb()
    .select(matchColumns)
    .from(matches)
    .innerJoin(p1, eq(p1.id, matches.player1Id))
    .innerJoin(p2, eq(p2.id, matches.player2Id))
    .where(where)
    .orderBy(desc(matches.startedAt), desc(matches.id))
    .limit(opts.limit ?? 500)
    .all();
  return rows.map(({ m, ...names }) => alphabetical<MatchRow>({ ...m, ...names }, "player1", "player2", "Name"));
}

export function getMatch(id: number) {
  const row = getDb()
    .select(matchColumns)
    .from(matches)
    .innerJoin(p1, eq(p1.id, matches.player1Id))
    .innerJoin(p2, eq(p2.id, matches.player2Id))
    .where(eq(matches.id, id))
    .get();
  if (!row) return null;
  const roundList = getDb()
    .select()
    .from(rounds)
    .where(eq(rounds.matchId, id))
    .orderBy(asc(rounds.roundNumber))
    .all();
  const { m, ...names } = row;
  return {
    match: alphabetical<MatchRow>({ ...m, ...names } as MatchRow, "player1", "player2", "Name"),
    rounds: roundList,
  };
}

// ---------------------------------------------------------------- head to head

const pa = alias(users, "pa");
const pb = alias(users, "pb");

export function listPairs(playerId?: number) {
  return getDb()
    .select({
      s: opponentStats,
      playerAName: pa.name,
      playerBName: pb.name,
      playerAAvatar: pa.avatarVersion,
      playerBAvatar: pb.avatarVersion,
    })
    .from(opponentStats)
    .innerJoin(pa, eq(pa.id, opponentStats.playerAId))
    .innerJoin(pb, eq(pb.id, opponentStats.playerBId))
    .where(
      playerId
        ? or(eq(opponentStats.playerAId, playerId), eq(opponentStats.playerBId, playerId))
        : undefined,
    )
    .orderBy(desc(opponentStats.matchesPlayed), desc(opponentStats.lastPlayedAt))
    .all()
    .map(({ s, ...names }) => alphabetical({ ...s, ...names }, "playerA", "playerB", "Name"));
}

export type PairRow = ReturnType<typeof listPairs>[number];

export function getPair(x: number, y: number) {
  const db = getDb();
  const people = db.select().from(users).where(inArray(users.id, [x, y])).all();
  if (people.length !== 2) return null;
  // "A" is whoever comes first alphabetically, matching every other pairing on screen.
  const [playerA, playerB] = people.sort((p, q) => nameOrder(p.name, q.name));
  const [a, b] = [playerA.id, playerB.id];

  const stats =
    listPairs(a).find(
      (s) => (s.playerAId === a && s.playerBId === b) || (s.playerAId === b && s.playerBId === a),
    ) ?? null;
  const history = listMatches({}).filter(
    (m) =>
      (m.player1Id === a && m.player2Id === b) || (m.player1Id === b && m.player2Id === a),
  );
  const completedIds = history.filter((m) => m.status === "completed").map((m) => m.id);
  const byGame = { a: emptyBreakdown(), b: emptyBreakdown() };
  if (completedIds.length) {
    for (const r of db.select().from(rounds).where(inArray(rounds.matchId, completedIds)).all()) {
      for (const [key, id] of [["a", a], ["b", b]] as const) {
        byGame[key][r.gameType].played++;
        if (r.winnerId === id) {
          byGame[key][r.gameType].won++;
          if (r.points === 2) byGame[key][r.gameType].gammons++;
          if (r.points === 3) byGame[key][r.gameType].backgammons++;
        }
      }
    }
  }
  return { playerA, playerB, stats, history, byGame };
}

// ---------------------------------------------------------------- calendars

export type CalendarMatch = {
  id: number;
  day: string;
  status: "active" | "completed";
  p1: { id: number; name: string; score: number };
  p2: { id: number; name: string; score: number };
  winnerId: number | null;
  roundsPlayed: number;
  durationSeconds: number | null;
};

/** Matches reduced to what a calendar needs, keyed by the day they started. */
export function calendarMatches(filter: { playerId?: number; pair?: [number, number] } = {}): CalendarMatch[] {
  let rows = listMatches({ playerId: filter.playerId, limit: 100_000 });
  if (filter.pair) {
    const [a, b] = filter.pair;
    rows = rows.filter(
      (m) => (m.player1Id === a && m.player2Id === b) || (m.player1Id === b && m.player2Id === a),
    );
  }
  return rows.map((m) => ({
    id: m.id,
    day: dayKey(m.startedAt),
    status: m.status,
    p1: { id: m.player1Id, name: m.player1Name, score: m.player1Score },
    p2: { id: m.player2Id, name: m.player2Name, score: m.player2Score },
    winnerId: m.winnerId,
    roundsPlayed: m.roundsPlayed,
    durationSeconds: m.durationSeconds,
  }));
}
