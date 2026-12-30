import "server-only";
import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { BACKUP_FORMAT, BACKUP_VERSION, FIELDS } from "../lib/backup-format";

/**
 * A full backup taken just before an update changes the database, in the same
 * format as Admin Panel → Download. It is read straight from the old tables,
 * so the version before the update can restore it too. If it cannot be
 * written, the update does not run: the error stops the start.
 */
export function backupBeforeUpdate(sqlite: Database.Database, databaseFile: string, migrationsFolder: string, newVersion: string) {
  const has = (table: string) => !!sqlite.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(table);
  if (!has("users") || !has("__drizzle_migrations")) return null; // a new, empty server
  const journal = JSON.parse(fs.readFileSync(path.join(migrationsFolder, "meta", "_journal.json"), "utf8")) as { entries: { when: number }[] };
  const { last } = sqlite.prepare("select max(created_at) as last from __drizzle_migrations").get() as { last: number | null };
  if (!journal.entries.some((e) => e.when > (last ?? 0))) return null;
  if (!sqlite.prepare("select 1 from users limit 1").get()) return null;

  const doc: Record<string, unknown> = { format: BACKUP_FORMAT, version: BACKUP_VERSION, appVersion: `before ${newVersion}`, exportedAt: new Date().toISOString() };
  for (const [table, fields] of Object.entries(FIELDS)) {
    if (!has(table)) continue;
    const columns = new Set((sqlite.pragma(`table_info("${table}")`) as { name: string }[]).map((c) => c.name));
    const known = Object.entries(fields as Record<string, { column: string; kind: unknown }>).filter(([, f]) => columns.has(f.column));
    doc[table] = (sqlite.prepare(`select * from "${table}"`).all() as Record<string, unknown>[]).map((row) =>
      Object.fromEntries(
        known.map(([key, f]) => {
          const v = row[f.column];
          return [key, Buffer.isBuffer(v) ? v.toString("base64") : f.kind === "bool" ? !!v : v];
        }),
      ),
    );
  }
  const dir = path.join(path.dirname(databaseFile), "backups");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `before-update-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(doc));
  fs.renameSync(`${file}.tmp`, file);
  console.log(`[tavli] Saved ${path.basename(file)} in data/backups before updating the database.`);
  return file;
}
