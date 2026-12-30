import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getApiActor, json, meJson } from "@/lib/api-auth";
import { UserError } from "@/lib/action-result";
import { updateOwnApprovals, updateOwnNames } from "@/lib/user-ops";

/**
 * { firstName, lastName, lastNamePublic }: the signed-in person changes their own names. { seen: true }: they read that their username changed.
 * { approvals: { askJoin, askFinal, askPoints, askMatch } }: what they want to be asked in their matches.
 */
export async function POST(req: Request) {
  const actor = await getApiActor(req);
  if (!actor) return json({ error: "Sign in again." }, 401);
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: "Send JSON." }, 400);
  }
  try {
    if (b.seen === true) getDb().update(schema.users).set({ usernameNotice: false }).where(eq(schema.users.id, actor.id)).run();
    else if (b.approvals && typeof b.approvals === "object") {
      const c = b.approvals as Record<string, unknown>;
      updateOwnApprovals(actor.id, { askJoin: c.askJoin === true, askFinal: c.askFinal === true, askPoints: c.askPoints === true, askMatch: c.askMatch === true });
    } else updateOwnNames(actor.id, { firstName: String(b.firstName ?? ""), lastName: String(b.lastName ?? ""), lastNamePublic: b.lastNamePublic === true });
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    throw e;
  }
  return json({ user: meJson(getDb().select().from(schema.users).where(eq(schema.users.id, actor.id)).get()!) });
}
