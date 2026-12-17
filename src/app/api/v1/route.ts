import pkg from "../../../../package.json";
import { API_VERSION, handle } from "@/lib/api-v1";

/** GET: which server this is, and who the key belongs to. A cheap way for a device to test its key. */
export function GET(req: Request) {
  return handle(req, "read", (actor) => ({
    api: API_VERSION,
    server: pkg.version,
    me: actor ? { id: actor.uid, name: actor.name, role: actor.role, scope: actor.scope } : null,
  }));
}
