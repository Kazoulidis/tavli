import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db";

const state = globalThis as unknown as { __tavliSetUp?: boolean };

/**
 * True until someone has created the first admin on /setup. A new server has
 * no accounts at all (there is no default login), so every page sends the
 * first visitor to /setup. Once an admin with a password exists this stays
 * false for the life of the process.
 */
export function needsSetup() {
  if (state.__tavliSetUp) return false;
  const { users } = schema;
  const admin = getDb()
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), isNotNull(users.passwordHash)))
    .get();
  if (admin) state.__tavliSetUp = true;
  return !admin;
}

export function markSetUp() {
  state.__tavliSetUp = true;
}
