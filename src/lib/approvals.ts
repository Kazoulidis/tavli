// Who has to agree to what in a live match. Pure rules, no database: shared by match-ops.ts (which applies them)
// and the pages, and kept the same as the Android app's domain/Approvals.kt.
import type { GameType } from "./constants.ts";

/** A request to join a match lapses after this long without an answer. */
export const JOIN_WAIT_MS = 15 * 60_000;
/** A final score nobody answers counts as accepted after this long. */
export const FINAL_WAIT_MS = 24 * 60 * 60_000;

/** Someone's own choices, all off by default (Account page, or the app's Settings). */
export type ApprovalChoices = {
  /** Ask me before I'm added to a match. */
  askJoin: boolean;
  /** Ask me to approve the final score. */
  askFinal: boolean;
  /** Ask me to approve each point against me, and taking back one of mine. */
  askPoints: boolean;
  /** Use my opponent's choices for points and the final score when they are stricter. */
  askMatch: boolean;
};
export const NO_CHOICES: ApprovalChoices = { askJoin: false, askFinal: false, askPoints: false, askMatch: false };
export const asksAnything = (c: ApprovalChoices) => c.askJoin || c.askFinal || c.askPoints || c.askMatch;

/** What a match asks one of its players. Follows their choices while it is played (opChoicesChanged in match-ops.ts). */
export const rulesFor = (mine: ApprovalChoices, theirs: ApprovalChoices) => ({
  points: mine.askPoints || (mine.askMatch && theirs.askPoints),
  final: mine.askFinal || (mine.askMatch && theirs.askFinal),
});

export const WAITING_KINDS = ["join", "round", "undo", "edit", "finish"] as const;

/** The one thing a match is waiting for, kept as JSON in matches.waiting. People are user ids. */
export type Waiting = {
  id: string;
  kind: (typeof WAITING_KINDS)[number];
  /** When it happened at the table. */
  at: number;
  /** When the server could first ask; a phone without signal may upload much later. */
  asked: number;
  /** Who entered it; null when the match was left and ended by itself. */
  by: number | null;
  /** Who still has to agree. */
  ask: number[];
  // The round to add, or (edit) what a round becomes.
  winnerId?: number;
  points?: number;
  gameType?: GameType;
  /** The round to take back or change; for a new one, the id its phone gave it. */
  roundUid?: string;
  durationSeconds?: number | null;
  /** Pauses within the round being added, so later ones count for the next. */
  roundPausedMs?: number;
  /** The round also ends the match: one question for both. */
  ends?: boolean;
  /** Answered with no, or not in time. Kept only to tell whoever entered it. */
  closedAt?: number;
  /** Who said no; null when nobody answered. */
  refusedBy?: number | null;
};

export function parseWaiting(text: string | null | undefined): Waiting | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as Waiting;
  } catch {
    return null;
  }
}

type WithWaiting = { waiting: string | null };

/** What the match is waiting for right now, if anything. */
export function openWaiting(m: WithWaiting): Waiting | null {
  const w = parseWaiting(m.waiting);
  return w && !w.closedAt ? w : null;
}

/** The match is over at the board, and only the final score is still to be agreed. */
export const isFinal = (w: Waiting) => w.kind === "finish" || (w.kind === "round" && !!w.ends);
/** Not started, or over: the clocks stand still meanwhile. */
export const stopsClock = (w: Waiting) => w.kind === "join" || isFinal(w);

type Rules = {
  player1Id: number;
  player2Id: number;
  player1AskPoints: boolean;
  player2AskPoints: boolean;
  player1AskFinal: boolean;
  player2AskFinal: boolean;
};

/**
 * Who has to agree to a change. `worse` lists the players it is bad for: their opponent gains points, or they
 * lose some. `ends`: it settles the final score. Whoever enters it has agreed already.
 */
export function mustAgree(m: Rules, worse: number[], ends: boolean, actorId: number | null) {
  const sides = [
    { id: m.player1Id, points: m.player1AskPoints, final: m.player1AskFinal },
    { id: m.player2Id, points: m.player2AskPoints, final: m.player2AskFinal },
  ];
  return sides.filter((s) => s.id !== actorId && ((s.points && worse.includes(s.id)) || (ends && s.final))).map((s) => s.id);
}

type RoundLike = { winnerId: number; points: number } | null;

/** The players a round's change is bad for; null means there is no such round, before or after. */
export function worseFor(m: Pick<Rules, "player1Id" | "player2Id">, before: RoundLike, after: RoundLike) {
  // From player 1's side: what the round is worth to them.
  const worth = (r: RoundLike) => (r ? (r.winnerId === m.player1Id ? r.points : -r.points) : 0);
  const change = worth(after) - worth(before);
  return change < 0 ? [m.player1Id] : change > 0 ? [m.player2Id] : [];
}
