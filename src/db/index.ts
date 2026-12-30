import "server-only";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema";
import { foldName } from "../lib/names";
import pkg from "../../package.json";
import { backupBeforeUpdate } from "./before-update";

export type DB = BetterSQLite3Database<typeof schema>;

const globalForDb = globalThis as unknown as { __tavliDb?: DB };

function init(): DB {
  const file = path.resolve(/*turbopackIgnore: true*/ process.env.DATABASE_PATH ?? "./data/tavli.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });

  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  // Name comparisons that understand Greek; see foldName.
  sqlite.function("fold_name", { deterministic: true }, (v: unknown) => (typeof v === "string" ? foldName(v) : v));

  const db = drizzle(sqlite, { schema });
  const migrationsFolder = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "drizzle");
  backupBeforeUpdate(sqlite, file, migrationsFolder, pkg.version);
  migrate(db, { migrationsFolder });
  return db;
}

export function getDb(): DB {
  globalForDb.__tavliDb ??= init();
  return globalForDb.__tavliDb;
}

export { schema };
