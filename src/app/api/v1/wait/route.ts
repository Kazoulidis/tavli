import { handle } from "@/lib/api-v1";
import { waitForChange } from "@/lib/changes";

/** Kept under a minute: reverse proxies usually give up on a silent request after 60 seconds. */
const HOLD_SECONDS = 45;

/**
 * GET ?since=<cursor>: answers { cursor } as soon as anything changes (a score, a new match), or with the same
 * cursor after at most `?seconds=` (default and maximum 45). Start with since=0, then pass back the cursor you
 * got. A scoreboard can keep one of these open instead of asking over and over.
 */
export function GET(req: Request) {
  return handle(req, "read", async () => {
    const q = new URL(req.url).searchParams;
    const since = Number(q.get("since") ?? 0) || 0;
    const seconds = Math.min(HOLD_SECONDS, Math.max(0, Number(q.get("seconds") ?? HOLD_SECONDS) || 0));
    return { cursor: await waitForChange(req, since, seconds * 1000) };
  });
}
