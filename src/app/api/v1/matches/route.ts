import { getDb } from "@/db";
import { opCreateMatch } from "@/lib/match-ops";
import { bodyOf, handle, matchList, oneMatch, playerIdOf } from "@/lib/api-v1";

/** GET ?status=live|finished&player=<id>&limit=<1-100>: newest first. Without status: both. */
export function GET(req: Request) {
  return handle(req, "read", () => {
    const q = new URL(req.url).searchParams;
    const s = q.get("status");
    const status = s === "live" ? "active" : s === "finished" ? "completed" : undefined;
    const limit = Math.min(100, Math.max(1, Number(q.get("limit")) || 20));
    return { matches: matchList({ status, player: q.get("player"), limit }) };
  });
}

/** POST { player1, player2, target?, game?, inTurn? }: starts a live match between two players (their ids). */
export function POST(req: Request) {
  return handle(req, "score", async (actor) => {
    const b = await bodyOf(req);
    const id = getDb().transaction((tx) =>
      opCreateMatch(
        tx,
        actor!,
        {
          player1Id: playerIdOf(b.player1),
          player2Id: playerIdOf(b.player2),
          targetScore: b.target === undefined || b.target === null ? null : Number(b.target),
          gameType: b.game ?? "portes",
          inTurn: b.inTurn === true,
        },
        Date.now(),
      ),
    );
    return { match: oneMatch(id) };
  });
}
