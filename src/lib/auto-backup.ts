import "server-only";
import fs from "node:fs";
import path from "node:path";
import { exportAll } from "./backup";
import { UserError } from "./action-result";
import { dayKey } from "./format";

/**
 * A full backup (the same file as Admin Panel → Download) written once a day
 * into data/backups next to the database, keeping the newest
 * TAVLI_AUTO_BACKUPS files (default 14; 0 switches it off). Runs inside the
 * app itself: checked at start and then every hour, so no cron or extra
 * container is needed and a restart never skips a day.
 */

const AUTO = /^auto-\d{4}-\d{2}-\d{2}\.json$/;
/** Files the Admin Panel may offer for download. */
const LISTED = /^(auto-\d{4}-\d{2}-\d{2}|before-(?:restore|update)-[\w-]+)\.json$/;

export const keepCount = () => {
  const n = Number(process.env.TAVLI_AUTO_BACKUPS ?? 14);
  return Number.isInteger(n) && n >= 0 ? n : 14;
};

export function backupDir() {
  const db = path.resolve(/*turbopackIgnore: true*/ process.env.DATABASE_PATH ?? "./data/tavli.db");
  return path.join(path.dirname(db), "backups");
}

/** Writes today's backup unless it exists (or `force`), then drops the oldest beyond the limit. */
export function runAutoBackup(force = false) {
  const keep = keepCount();
  if (keep === 0) return null;
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true });
  const name = `auto-${dayKey(new Date())}.json`;
  const file = path.join(dir, name);
  if (force || !fs.existsSync(file)) {
    // Written aside and renamed, so a crash never leaves a half-written backup.
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(exportAll()));
    fs.renameSync(`${file}.tmp`, file);
  }
  const autos = fs.readdirSync(dir).filter((f) => AUTO.test(f)).sort().reverse();
  for (const old of autos.slice(keep)) fs.rmSync(path.join(dir, old), { force: true });
  return name;
}

const globalForBackups = globalThis as unknown as { __tavliBackups?: NodeJS.Timeout; __tavliBackupDay?: string };

export function startAutoBackups() {
  if (globalForBackups.__tavliBackups || keepCount() === 0) return;
  const tick = () => {
    // Once a day: a backup an admin deletes today is not written again within the hour.
    const today = dayKey(new Date());
    if (globalForBackups.__tavliBackupDay === today) return;
    try {
      runAutoBackup();
      globalForBackups.__tavliBackupDay = today;
    } catch (e) {
      console.error("[tavli] Automatic backup failed:", e);
    }
  };
  tick();
  globalForBackups.__tavliBackups = setInterval(tick, 60 * 60 * 1000);
  globalForBackups.__tavliBackups.unref();
}

/** The daily backups and the copies saved before each restore and update, newest first. */
export function listBackupFiles() {
  const dir = backupDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => LISTED.test(f))
    .map((name) => {
      const st = fs.statSync(path.join(dir, name));
      return { name, size: st.size, at: st.mtimeMs, auto: AUTO.test(name), update: name.startsWith("before-update-") };
    })
    .sort((a, b) => b.at - a.at);
}

/** A listed backup's contents, or null for any other name. */
export function readBackupFile(name: string) {
  if (!LISTED.test(name)) return null;
  const file = path.join(backupDir(), name);
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

/** Deletes a listed backup for good. */
export function deleteBackupFile(name: string) {
  const file = path.join(backupDir(), name);
  if (!LISTED.test(name) || !fs.existsSync(file)) throw new UserError("That backup is no longer there.");
  fs.rmSync(file);
}
