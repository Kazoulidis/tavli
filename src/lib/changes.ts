import "server-only";
import { max } from "drizzle-orm";
import { getDb, schema } from "@/db";

/**
 * The change log's number (see change_log in the schema): SQLite triggers move it on with every change to
 * people, matches, rounds and photos. The same number therefore means the same data.
 */
export function changeCursor() {
  return getDb().select({ n: max(schema.changeLog.seq) }).from(schema.changeLog).get()?.n ?? 0;
}

/**
 * Keeps what `make` worked out from people, matches and rounds until any of them changes. Statistics replay the
 * whole match history, which is a waste to repeat for every page view. The kept value is shared between
 * requests, so callers must not modify it.
 */
export function keepUntilChange<K, V>(make: (key: K) => V): (key: K) => V {
  const kept = new Map<K, V>();
  let at = -1;
  return (key) => {
    const cursor = changeCursor();
    if (cursor !== at) {
      kept.clear();
      at = cursor;
    }
    if (!kept.has(key)) kept.set(key, make(key));
    return kept.get(key)!;
  };
}

const CHECK_MS = 1_000;
let stopping: boolean | undefined;

/** Resolves with the cursor as soon as it differs from `since`, or after `holdMs` with the same one. */
export async function waitForChange(req: Request, since: number, holdMs: number) {
  if (stopping === undefined) {
    stopping = false;
    // The server is stopping: answer everyone, or stopping the container would wait for them.
    process.once("SIGTERM", () => {
      stopping = true;
    });
  }
  const until = Date.now() + holdMs;
  let cursor = changeCursor();
  // Any difference counts: a lower cursor means the server's data was replaced.
  while (cursor === since && Date.now() < until && !req.signal.aborted && !stopping) {
    await new Promise((done) => setTimeout(done, CHECK_MS));
    cursor = changeCursor();
  }
  return cursor;
}
