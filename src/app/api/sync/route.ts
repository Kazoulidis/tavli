import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getApiActor, json, meJson } from "@/lib/api-auth";
import { pull, push, SYNC_VERSION, type Command } from "@/lib/sync";

/** GET ?since=<cursor>: everything changed after the cursor (0 = full copy). */
export async function GET(req: Request) {
  const actor = await getApiActor(req);
  if (!actor) return json({ error: "Sign in again." }, 401);
  const since = Number(new URL(req.url).searchParams.get("since") ?? 0) || 0;
  const me = getDb().select().from(schema.users).where(eq(schema.users.id, actor.id)).get()!;
  return json({ ...pull(actor, since), me: meJson(me) });
}

/** POST { version, clientNow, commands: [...] }: replays the phone's recorded actions in order. */
export async function POST(req: Request) {
  const actor = await getApiActor(req);
  if (!actor) return json({ error: "Sign in again." }, 401);
  let body: { version?: unknown; clientNow?: unknown; commands?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Send JSON." }, 400);
  }
  if (body.version !== SYNC_VERSION) {
    return json({ error: `This server speaks sync version ${SYNC_VERSION}; update the app.` }, 409);
  }
  if (!Array.isArray(body.commands)) return json({ error: "No commands." }, 400);
  return json(push(actor, Number(body.clientNow), body.commands as Command[]));
}
