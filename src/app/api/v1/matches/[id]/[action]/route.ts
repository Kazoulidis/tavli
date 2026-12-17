import { getDb } from "@/db";
import { loadMatch, opFinishMatch, opSetNextGame, opSetPaused, opUndoLastRound } from "@/lib/match-ops";
import { ApiError, bodyOf, handle, matchIdOf, oneMatch } from "@/lib/api-v1";

/**
 * POST /pause, /continue, /finish, /undo (takes back the last round; { expect } as for rounds),
 * /game { game: "portes" | "plakoto" | "fevga" } (what the next round is played as).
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
        case "game":
          if (loadMatch(tx, matchId).status !== "active") throw new ApiError(400, "This match is already finished.");
          opSetNextGame(tx, matchId, b.game);
          return false;
        case "finish":
          return opFinishMatch(tx, matchId, now);
        case "undo": {
          const played = loadMatch(tx, matchId).roundsPlayed;
          if (b.expect !== undefined && Number(b.expect) !== played) throw new ApiError(409, "The match changed in the meantime: read it again.");
          opUndoLastRound(tx, actor!, matchId, played, now);
          return false;
        }
        default:
          throw new ApiError(404, `No action "${action}". Use pause, continue, game, undo or finish.`);
      }
    });
    // Finishing a match with no rounds removes it: there is nothing to keep.
    return discarded ? { match: null, removed: true } : { match: oneMatch(matchId) };
  });
}
