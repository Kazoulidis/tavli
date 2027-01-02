import { getDb } from "@/db";
import { parseWaiting } from "@/lib/approvals";
import { loadMatch, opCancelWaiting, opFinishMatch, opSetNextGame, opSetPaused, opUndoLastRound } from "@/lib/match-ops";
import { ApiError, bodyOf, handle, matchIdOf, oneMatch } from "@/lib/api-v1";

/**
 * POST /pause, /continue, /finish, /undo (takes back the last round; { expect } as for rounds),
 * /cancel (takes back what this key's owner entered and a player has yet to approve, or clears a refusal; see docs/api.md),
 * /game { game?: "portes" | "plakoto" | "fevga", inTurn?: boolean } (what the next round is played as, and whether the games take turns).
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string; action: string }> }) {
  const { id, action } = await ctx.params;
  return handle(req, "score", async (actor) => {
    const b = await bodyOf(req);
    const matchId = matchIdOf(id);
    const now = Date.now();
    const discarded = getDb().transaction((tx) => {
      switch (action) {
        case "pause":
          opSetPaused(tx, matchId, true, now);
          return false;
        case "continue":
          opSetPaused(tx, matchId, false, now);
          return false;
        case "game": {
          const m = loadMatch(tx, matchId);
          if (m.status !== "active") throw new ApiError(400, "This match is already finished.");
          if (b.inTurn !== undefined && typeof b.inTurn !== "boolean") throw new ApiError(400, "inTurn is true or false.");
          // Only whether they take turns may be sent too: the game then stays.
          opSetNextGame(tx, matchId, b.game ?? (b.inTurn === undefined ? undefined : m.nextGameType), b.inTurn);
          return false;
        }
        case "finish":
          return opFinishMatch(tx, actor!, matchId, now);
        case "undo": {
          const played = loadMatch(tx, matchId).roundsPlayed;
          if (b.expect !== undefined && Number(b.expect) !== played) throw new ApiError(409, "The match changed in the meantime: read it again.");
          opUndoLastRound(tx, actor!, matchId, played, now);
          return false;
        }
        case "cancel": {
          const w = parseWaiting(loadMatch(tx, matchId).waiting); // also one that was refused, once that is read
          if (!w) throw new ApiError(400, "Nothing in this match is waiting for an answer.");
          return opCancelWaiting(tx, actor!, matchId, w.id, now);
        }
        default:
          throw new ApiError(404, `No action "${action}". Use pause, continue, game, undo, finish or cancel.`);
      }
    });
    // Finishing a match with no rounds, or cancelling one nobody has joined yet, removes it.
    return discarded ? { match: null, removed: true } : { match: oneMatch(matchId) };
  });
}
