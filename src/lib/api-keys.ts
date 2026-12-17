import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { API_KEY_SCOPES, type ApiKeyScope } from "@/db/schema";

// Only admins make keys (src/app/actions/api-keys.ts), and a key works only while its owner is one.
import { UserError } from "./action-result";

const { apiKeys } = schema;

/** Every key starts with this, so it is recognisable in a config file (and by secret scanners). */
export const KEY_PREFIX = "tvl_";
const NAME_MAX = 40;
const KEYS_MAX = 20;
/** Writing "last used" on every request of a scoreboard that polls would be a write a second; once a minute is plenty. */
const TOUCH_MS = 60_000;

const hashOf = (key: string) => createHash("sha256").update(key).digest("hex");

export function parseScope(value: unknown): ApiKeyScope {
  if (typeof value === "string" && (API_KEY_SCOPES as readonly string[]).includes(value)) return value as ApiKeyScope;
  throw new UserError("Choose what the key may do.");
}

/** Makes a key for the user and returns it. This is the only time the key itself exists outside the program using it. */
export function createApiKey(userId: number, name: string, scope: ApiKeyScope, now = Date.now()) {
  const label = name.replace(/\s+/g, " ").trim();
  if (!label) throw new UserError("Give the key a name, such as the device it is for.");
  if (label.length > NAME_MAX) throw new UserError("Key names are at most 40 characters.");
  const db = getDb();
  if (db.select({ id: apiKeys.id }).from(apiKeys).where(eq(apiKeys.userId, userId)).all().length >= KEYS_MAX) {
    throw new UserError("You can have at most 20 keys. Delete one you no longer use.");
  }
  // 24 random bytes: far beyond guessing, and short enough to type into a device.
  const key = KEY_PREFIX + randomBytes(24).toString("base64url");
  db.insert(apiKeys).values({ userId, name: label, scope, hash: hashOf(key), prefix: key.slice(0, KEY_PREFIX.length + 6), createdAt: now }).run();
  return key;
}

export function listApiKeys(userId: number) {
  return getDb()
    .select({ id: apiKeys.id, name: apiKeys.name, scope: apiKeys.scope, prefix: apiKeys.prefix, createdAt: apiKeys.createdAt, lastUsedAt: apiKeys.lastUsedAt })
    .from(apiKeys)
    .where(eq(apiKeys.userId, userId))
    .orderBy(desc(apiKeys.createdAt))
    .all();
}

/** Only the owner's own keys. */
export function deleteApiKey(userId: number, id: number) {
  getDb().delete(apiKeys).where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId))).run();
}

/** The key's owner and rights, or null for an unknown or deleted key, or one whose owner is no longer an admin. */
export function findApiKey(key: string, now = Date.now()) {
  if (!key.startsWith(KEY_PREFIX)) return null;
  const db = getDb();
  const row = db
    .select({ id: apiKeys.id, scope: apiKeys.scope, lastUsedAt: apiKeys.lastUsedAt, userId: schema.users.id, uid: schema.users.uid, name: schema.users.name, role: schema.users.role })
    .from(apiKeys)
    .innerJoin(schema.users, eq(schema.users.id, apiKeys.userId))
    .where(eq(apiKeys.hash, hashOf(key)))
    .get();
  if (!row?.uid || row.role !== "admin") return null;
  if (row.lastUsedAt === null || now - row.lastUsedAt > TOUCH_MS) {
    db.update(apiKeys).set({ lastUsedAt: now }).where(eq(apiKeys.id, row.id)).run();
  }
  return { id: row.userId, uid: row.uid, name: row.name, role: row.role, scope: row.scope };
}
