import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getApiActor, json, type ApiActor } from "@/lib/api-auth";
import { UserError } from "@/lib/action-result";
import { cancelLink, inviteUse, makeInvite, mayInviteFor, openInvites } from "@/lib/links";
import { linkForApp } from "@/lib/link-for-app";
import { userByUid } from "@/lib/match-ops";

/** The signed-in person's open invite links, and how much of the server's limits they have used (null: no limits). */
const state = (actor: ApiActor) => ({ open: openInvites(actor).map(({ id, expiresAt, role, forName }) => ({ id, expiresAt, role, forName })), use: inviteUse(actor), now: Date.now() });

export async function GET(req: Request) {
  const actor = await getApiActor(req);
  return actor ? json(state(actor)) : json({ error: "Sign in again." }, 401);
}

/** { action: "make", base, forUid?, role?, replaces? }, { action: "cancel", id } or { action: "noAccount", uid, on }. */
export async function POST(req: Request) {
  const actor = await getApiActor(req);
  if (!actor) return json({ error: "Sign in again." }, 401);
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: "Send JSON." }, 400);
  }
  const db = getDb();
  const idOf = (uid: unknown) => {
    const id = typeof uid === "string" ? userByUid(db, uid)?.id : undefined;
    if (id === undefined) throw new UserError("Person not found.");
    return id;
  };
  try {
    switch (b.action) {
      case "make": {
        const link = makeInvite(actor, {
          role: b.role ?? undefined,
          forId: b.forUid ? idOf(b.forUid) : null,
          replaces: typeof b.replaces === "number" ? b.replaces : null,
        });
        return json({ link: linkForApp(link, "/join?invite=", b.base, req), ...state(actor) });
      }
      case "cancel":
        cancelLink(actor, Number(b.id));
        return json(state(actor));
      case "noAccount": {
        const id = idOf(b.uid);
        const person = db.select().from(schema.users).where(eq(schema.users.id, id)).get()!;
        if (!mayInviteFor(actor, person)) throw new UserError("Only the person who added this player, or an admin, can do that.");
        db.update(schema.users).set({ noAccount: b.on === true }).where(eq(schema.users.id, id)).run();
        return json(state(actor));
      }
      default:
        return json({ error: "Unknown action." }, 400);
    }
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    throw e;
  }
}
