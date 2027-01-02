import type { Round } from "@/db/schema";
import { openWaiting, stopsClock } from "@/lib/approvals";
import type { getMatch } from "@/lib/stats";
import type { LiveMatch } from "./live-tracker";

/** What the board and table mode show of a match. */
export function liveMatchOf(m: NonNullable<ReturnType<typeof getMatch>>["match"], rounds: Round[]): LiveMatch {
  const waiting = openWaiting(m);
  const last = rounds[rounds.length - 1];
  return {
    id: m.id,
    player1: { id: m.player1Id, name: m.player1Name, avatar: m.player1Avatar, score: m.player1Score, rounds: m.player1Rounds },
    player2: { id: m.player2Id, name: m.player2Name, avatar: m.player2Avatar, score: m.player2Score, rounds: m.player2Rounds },
    roundsPlayed: m.roundsPlayed,
    targetScore: m.targetScore,
    nextGameType: m.nextGameType,
    inTurn: m.inTurn,
    waiting: waiting && {
      stopped: stopsClock(waiting),
      // While a round waits to be approved, the next one is being played already.
      roundMs: waiting.kind === "round" && !waiting.ends ? waiting.at - m.roundStartedAt.getTime() - (waiting.roundPausedMs ?? 0) : null,
    },
    timer: {
      startedAt: m.startedAt.getTime(),
      endedAt: m.endedAt?.getTime() ?? null,
      pausedAt: m.pausedAt?.getTime() ?? null,
      pausedMs: m.pausedMs,
      roundStartedAt: m.roundStartedAt.getTime(),
      roundPausedMs: m.roundPausedMs,
    },
    lastRound: last
      ? { number: last.roundNumber, winnerName: last.winnerId === m.player1Id ? m.player1Name : m.player2Name, points: last.points, gameType: last.gameType }
      : null,
  };
}
