import { getViewer, isAdmin } from "@/lib/auth";
import { getApiActor } from "@/lib/api-auth";
import { readBackupFile } from "@/lib/auto-backup";

/** Downloads one of the server's saved backups (daily or pre-restore). Admins only, website or app. */
export async function GET(req: Request, { params }: RouteContext<"/backup/files/[name]">) {
  const apiActor = req.headers.has("authorization") ? await getApiActor(req) : null;
  const allowed = apiActor ? apiActor.role === "admin" : isAdmin(await getViewer());
  if (!allowed) return new Response("Forbidden", { status: 403 });
  const { name } = await params;
  const data = readBackupFile(name);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="tavli-${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
