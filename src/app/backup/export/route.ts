import { getViewer, isAdmin } from "@/lib/auth";
import { getApiActor } from "@/lib/api-auth";
import { exportAll } from "@/lib/backup";
import { dayKey } from "@/lib/format";

/** Admin-only download of everything as one JSON file: signed in on the website, or the app's token. */
export async function GET(req: Request) {
  const apiActor = req.headers.has("authorization") ? await getApiActor(req) : null;
  const allowed = apiActor ? apiActor.role === "admin" : isAdmin(await getViewer());
  if (!allowed) return new Response("Forbidden", { status: 403 });
  const day = dayKey(new Date());
  return new Response(JSON.stringify(exportAll(), null, 1), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="tavli-backup-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
