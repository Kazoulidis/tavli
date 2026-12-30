import "server-only";
import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { GameType } from "./constants";
import { isFinal, parseWaiting, type Waiting } from "./approvals";
import type { Viewer } from "./auth";
import { getMatch, type MatchRow } from "./stats";

/** What a match waits for, with everything a page needs to say it (components/approvals.tsx). */
export type Question = {
  id: string;
  matchId: number;
  kind: Waiting["kind"];
  /** Settles the final score. */
  final: boolean;
  byId: number | null;
  by: string | null;
  ask: { id: number; name: string }[];
  /** The two players and their points, in display order. */
  players: [string, string];
  score: [number, number];
  /** The score once everyone agrees; null when it does not change. */
  after: [number, number] | null;
  target: number | null;
  /** The round it is about, and what it would be (or, for an undo, what it was). */
  round: number;
  winner: string | null;
  points: number;
  game: GameType | null;
  /** An edited round as it is now. */
  was: { winner: string; points: number } | null;
  closed: boolean;
  refusedBy: string | null;
};

type RoundRow = NonNullable<ReturnType<typeof getMatch>>["rounds"][number];

export function questionOf(m: MatchRow, rounds: RoundRow[]): Question | null {
  const w = parseWaiting(m.waiting);
  if (!w) return null;
  const ids = [...new Set([w.by, w.refusedBy, ...w.ask].filter((id): id is number => typeof id === "number"))];
  const people = ids.length ? getDb().select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, ids)).all() : [];
  const names = new Map([...people.map((p) => [p.id, p.name] as const), [m.player1Id, m.player1Name] as const, [m.player2Id, m.player2Name] as const]);
  const name = (id: number | null | undefined) => (id == null ? null : (names.get(id) ?? null));

  const old = w.kind === "undo" || w.kind === "edit" ? rounds.find((r) => r.uid === w.roundUid) : undefined;
  const now = w.kind === "round" || w.kind === "edit" ? { winnerId: w.winnerId!, points: w.points! } : null;
  const score: [number, number] = [m.player1Score, m.player2Score];
  const after: [number, number] = [...score];
  const add = (r: { winnerId: number; points: number }, sign: number) => (after[r.winnerId === m.player1Id ? 0 : 1] += sign * r.points);
  if (old) add(old, -1);
  if (now) add(now, 1);
  const shown = now ?? old;
  return {
    id: w.id,
    matchId: m.id,
    kind: w.kind,
    final: isFinal(w),
    byId: w.by,
    by: name(w.by),
    ask: w.ask.map((id) => ({ id, name: name(id) ?? "?" })),
    players: [m.player1Name, m.player2Name],
    score,
    after: shown ? after : null,
    target: m.targetScore,
    round: old?.roundNumber ?? m.roundsPlayed + 1,
    winner: shown ? name(shown.winnerId) : null,
    points: shown?.points ?? 0,
    game: w.gameType ?? old?.gameType ?? null,
    was: w.kind === "edit" && old ? { winner: name(old.winnerId) ?? "?", points: old.points } : null,
    closed: !!w.closedAt,
    refusedBy: name(w.refusedBy),
  };
}

const { matches } = schema;
const by = sql`json_extract(${matches.waiting}, '$.by')`;

/** For the pop-up: what this person has to answer, and the answers to what they entered themselves. */
export function questionsFor(userId: number): Question[] {
  const rows = getDb()
    .select({ id: matches.id, waiting: matches.waiting })
    .from(matches)
    .where(and(isNotNull(matches.waiting), or(eq(matches.player1Id, userId), eq(matches.player2Id, userId), eq(by, userId))))
    .all();
  return rows.flatMap((r) => {
    const w = parseWaiting(r.waiting)!;
    if (w.closedAt ? w.by !== userId : !w.ask.includes(userId)) return [];
    const found = getMatch(r.id);
    const q = found && questionOf(found.match, found.rounds);
    return q ? [q] : [];
  });
}

/** Whether a page should keep looking for questions: most people never have any. */
export function mayHaveQuestions(viewer: Viewer | null) {
  if (!viewer?.id) return false;
  if (viewer.asks) return true;
  const mine = or(eq(matches.player1Id, viewer.id), eq(matches.player2Id, viewer.id));
  const asked = or(matches.player1AskPoints, matches.player2AskPoints, matches.player1AskFinal, matches.player2AskFinal);
  return !!getDb()
    .select({ id: matches.id })
    .from(matches)
    .where(or(and(eq(matches.status, "active"), mine, asked), and(isNotNull(matches.waiting), or(mine, eq(by, viewer.id)))))
    .get();
}
