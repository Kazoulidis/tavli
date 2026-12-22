import { handle, playerList } from "@/lib/api-v1";
import { parseRange, rangeStart } from "@/lib/ranges";

/** GET ?season=year|month: every player, leaderboard order first. */
export function GET(req: Request) {
  return handle(req, "read", () => ({ players: playerList(rangeStart(parseRange(new URL(req.url).searchParams.get("season")))) }));
}
