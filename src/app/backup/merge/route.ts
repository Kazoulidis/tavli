import { getViewer, isAdmin, isCrossSite } from "@/lib/auth";
import { getApiActor } from "@/lib/api-auth";
import { BackupError, mergeBackup } from "@/lib/backup";

/**
 * Adds a backup's matches to the server's own, e.g. matches recorded offline in
 * the Android app. Admins only: signed in on the website, or the app's token.
 */
export async function POST(req: Request) {
  const apiActor = req.headers.has("authorization") ? await getApiActor(req) : null;
  const viewer = req.headers.has("authorization") ? null : await getViewer();
  const actorId = apiActor ? (apiActor.role === "admin" ? apiActor.id : null) : isAdmin(viewer) ? viewer!.id : null;
  if (actorId === null) return Response.json({ error: "Only an admin can merge a backup." }, { status: 403 });
  if (isCrossSite(req)) {
    return Response.json({ error: "Cross-site request refused." }, { status: 403 });
  }
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Choose a backup file first." }, { status: 400 });
    let doc: unknown;
    try {
      doc = JSON.parse(await file.text());
    } catch {
      return Response.json({ error: "That file is not valid JSON." }, { status: 400 });
    }
    return Response.json({ ok: true, ...mergeBackup(doc, actorId) });
  } catch (e) {
    if (e instanceof BackupError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
