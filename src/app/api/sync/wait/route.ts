import { getApiActor, json } from "@/lib/api-auth";
import { changeCursor } from "@/lib/sync";
import { expireStaleMatches } from "@/lib/match-service";

/** Kept under a minute: reverse proxies usually give up on a silent request after 60 seconds. */
const HOLD_MS = 45_000;
const CHECK_MS = 1_000;

/** The server is stopping: answer everyone, or stopping the container would wait for them. */
let stopping = false;
process.once("SIGTERM", () => {
  stopping = true;
});

/**
 * GET ?since=<cursor>: answers { cursor } as soon as there is anything to pull, or with the same cursor after
 * 45 seconds. The Android app's live match notifications keep one of these open instead of asking over and over.
 */
export async function GET(req: Request) {
  const actor = await getApiActor(req);
  if (!actor) return json({ error: "Sign in again." }, 401);
  const since = Number(new URL(req.url).searchParams.get("since") ?? 0) || 0;
  // Abandoned matches end here too, or a phone that only waits would never hear that one is over.
  expireStaleMatches();
  const until = Date.now() + HOLD_MS;
  let cursor = changeCursor();
  // Any difference counts: a lower cursor means the server's data was replaced.
  while (cursor === since && Date.now() < until && !req.signal.aborted && !stopping) {
    await new Promise((done) => setTimeout(done, CHECK_MS));
    cursor = changeCursor();
  }
  return json({ cursor });
}
