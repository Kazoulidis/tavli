import { getApiActor, json } from "@/lib/api-auth";
import { waitForChange } from "@/lib/changes";
import { expireStaleMatches } from "@/lib/match-service";

/** Kept under a minute: reverse proxies usually give up on a silent request after 60 seconds. */
const HOLD_MS = 45_000;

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
  return json({ cursor: await waitForChange(req, since, HOLD_MS) });
}
