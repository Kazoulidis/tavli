import { getDb } from "@/db";
import { loadMatch, opLogRound } from "@/lib/match-ops";
import { ApiError, bodyOf, handle, matchIdOf, oneMatch, playerIdOf } from "@/lib/api-v1";
import { getMatch } from "@/lib/stats";

/**
 * POST { winner, points?, game?, expect? }: scores a round. `winner` is a player's id, or 1 or 2 for the
 * first or second player as the match lists them. `points` 1 (default), 2 (gammon) or 3 (backgammon);
 * `game` defaults to the one the match shows. `expect`, the rounds played the client last saw, refuses a
 * press that was meant for an older board (a double press, or two scorekeepers).
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(req, "score", async (actor) => {
    const b = await bodyOf(req);
    const matchId = matchIdOf(id);
    getDb().transaction((tx) => {
      const m = loadMatch(tx, matchId);
      let winnerId: number;
      if (b.winner === 1 || b.winner === 2 || b.winner === "1" || b.winner === "2") {
        // As listed: alphabetical, which may differ from the order the match was started in.
        const shown = getMatch(matchId)!.match;
        winnerId = Number(b.winner) === 1 ? shown.player1Id : shown.player2Id;
      } else {
        winnerId = playerIdOf(b.winner);
      }
      if (b.expect !== undefined && Number(b.expect) !== m.roundsPlayed) {
        throw new ApiError(409, "The match changed in the meantime: read it again.");
      }
      opLogRound(tx, actor!, { matchId, winnerId, points: b.points ?? 1, gameType: b.game ?? m.nextGameType, expectedRounds: m.roundsPlayed }, Date.now());
    });
    return { match: oneMatch(matchId) };
  });
}
