import { getViewer, isAdmin, isCrossSite, endSession } from "@/lib/auth";
import { BackupError, restoreAll } from "@/lib/backup";

// A route handler rather than a server action: backups with photos can be
// several megabytes, past the server-action body limit.

const json = (body: unknown, status = 200) => Response.json(body, { status });

export async function POST(req: Request) {
  if (!isAdmin(await getViewer())) return json({ error: "Only an admin can restore a backup." }, 403);
  // The session cookie is SameSite=Lax, but check the origin too since this replaces everything.
  if (isCrossSite(req)) {
    return json({ error: "Cross-site request refused." }, 403);
  }

  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return json({ error: "Choose a backup file first." }, 400);
    let doc: unknown;
    try {
      doc = JSON.parse(await file.text());
    } catch {
      return json({ error: "That file is not valid JSON." }, 400);
    }
    const result = restoreAll(doc);
    // Accounts were replaced, so whoever is signed in must sign in again.
    await endSession();
    return json({ ok: true, ...result.counts });
  } catch (e) {
    if (e instanceof BackupError) return json({ error: e.message }, 400);
    throw e;
  }
}
