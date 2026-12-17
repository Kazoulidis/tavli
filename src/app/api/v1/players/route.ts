import { handle, playerList } from "@/lib/api-v1";


/** GET ?season=year|month: every player, leaderboard order first. */
export function GET(req: Request) {
  return handle(req, "read", () => {
    const season = new URL(req.url).searchParams.get("season");
    const now = new Date();
    const since =
      season === "year" ? new Date(now.getFullYear(), 0, 1).getTime() :
      season === "month" ? new Date(now.getFullYear(), now.getMonth(), 1).getTime() :
      null;
    return { players: playerList(since) };
  });
}
