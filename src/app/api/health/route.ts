import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import pkg from "../../../../package.json";

export const dynamic = "force-dynamic";

/**
 * For container health checks and uptime monitors: 200 with the version when
 * the database answers, 503 when it does not. Needs no sign-in and reveals
 * nothing about the data.
 */
export function GET() {
  try {
    getDb().get(sql`select 1`);
    return Response.json({ status: "ok", version: pkg.version }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "error", version: pkg.version }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
