import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { servedPhotoType } from "@/lib/photo-type";
import { getApiActor, json } from "@/lib/api-auth";

/** A player's photo for the Android app, looked up by sync id. */
export async function GET(req: Request, ctx: RouteContext<"/api/avatars/[uid]">) {
  if (!(await getApiActor(req))) return json({ error: "Sign in again." }, 401);
  const { uid } = await ctx.params;
  const row = getDb()
    .select({ mime: schema.avatars.mime, data: schema.avatars.data, version: schema.users.avatarVersion })
    .from(schema.avatars)
    .innerJoin(schema.users, eq(schema.users.id, schema.avatars.userId))
    .where(eq(schema.users.uid, uid))
    .get();
  if (!row) return json({ error: "No photo." }, 404);
  return new Response(new Uint8Array(row.data), {
    headers: { "Content-Type": servedPhotoType(row.mime), "X-Avatar-Version": String(row.version ?? 0), "Cache-Control": "no-store" },
  });
}
