import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { servedPhotoType } from "@/lib/photo-type";
import { getViewer } from "@/lib/auth";

// Serves a player's photo. URLs carry ?v=<avatarVersion>, so a response can be
// cached forever: a new photo means a new URL.
export async function GET(_req: Request, ctx: RouteContext<"/avatars/[id]">) {
  if (!(await getViewer())) return new Response("Unauthorized", { status: 401 });
  const id = Number((await ctx.params).id);
  const row = Number.isInteger(id)
    ? getDb().select().from(schema.avatars).where(eq(schema.avatars.userId, id)).get()
    : undefined;
  if (!row) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: {
      "Content-Type": servedPhotoType(row.mime),
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
