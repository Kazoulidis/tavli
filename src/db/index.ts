import "server-only";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import * as schema from "./schema";

export type DB = BetterSQLite3Database<typeof schema>;

const globalForDb = globalThis as unknown as { __tavliDb?: DB };

function init(): DB {
  const file = path.resolve(/*turbopackIgnore: true*/ process.env.DATABASE_PATH ?? "./data/tavli.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });

  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");

  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: path.resolve(/*turbopackIgnore: true*/ process.cwd(), "drizzle") });
  seedAdmin(db);
  return db;
}

/**
 * Creates the first admin (admin / admin) on an empty database. The UI keeps
 * nagging until both are changed from the Account page.
 */
function seedAdmin(db: DB) {
  const existing = db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.role, "admin"))
    .get();
  if (existing) return;

  db.insert(schema.users)
    .values({
      name: "Admin",
      username: "admin",
      passwordHash: bcrypt.hashSync("admin", 10),
      role: "admin",
      passwordIsDefault: true,
    })
    .run();
  console.log('[tavli] Created the initial admin account: username "admin", password "admin". Change it after signing in.');
}

export function getDb(): DB {
  globalForDb.__tavliDb ??= init();
  return globalForDb.__tavliDb;
}

export { schema };
