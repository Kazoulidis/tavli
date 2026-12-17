import { answer, handle } from "@/lib/api-v1";
import { changeCursor } from "@/lib/sync";

const HOLD_MS = 45_000;
const CHECK_MS = 1_000;

let stopping = false;
process.once("SIGTERM", () => {
  stopping = true;
});

/**
 * GET ?since=<cursor>: answers { cursor } as soon as anything changes (a score, a new match), or with the same
 * cursor after at most `?seconds=` (default and maximum 45). Start with since=0, then pass back the cursor you
 * got. A scoreboard can keep one of these open instead of asking over and over.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const since = Number(q.get("since") ?? 0) || 0;
  const hold = Math.min(45, Math.max(0, Number(q.get("seconds") ?? 45) || 0)) * 1000;
  const checked = await handle(req, "read", () => null);
  if (checked.status !== 200) return checked;
  const until = Date.now() + Math.min(hold, HOLD_MS);
  let cursor = changeCursor();
  while (cursor === since && Date.now() < until && !req.signal.aborted && !stopping) {
    await new Promise((done) => setTimeout(done, CHECK_MS));
    cursor = changeCursor();
  }
  return answer({ cursor });
}
