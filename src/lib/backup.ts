import "server-only";
import fs from "node:fs";
import path from "node:path";
import { getDb, schema } from "@/db";
import pkg from "../../package.json";
import { eq, sql } from "drizzle-orm";
import { rebuildAllStats } from "./match-service";
import { insertPlayer, samePerson, typedName, userByUid } from "./match-ops";
import { backupDir } from "./auto-backup";
import { BACKUP_FORMAT, BACKUP_VERSION, BackupError, parseBackup } from "./backup-format";

/**
 * Whole-app backup as one JSON document: people (with password hashes, so
 * logins survive a restore), photos (base64), matches and rounds. Head-to-head
 * totals are derived data and are rebuilt after a restore instead. The file
 * format itself, and how older files are upgraded, lives in backup-format.ts.
 */

export { BackupError };

const { users, avatars, matches, rounds, opponentStats } = schema;

const ms = (d: Date | null) => (d ? d.getTime() : null);

export function exportAll() {
  const db = getDb();
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    appVersion: pkg.version,
    exportedAt: new Date().toISOString(),
    users: db.select().from(users).all().map((u) => ({ ...u, createdAt: ms(u.createdAt), joinedAt: ms(u.joinedAt) })),
    avatars: db
      .select()
      .from(avatars)
      .all()
      .map((a) => ({ userId: a.userId, mime: a.mime, data: a.data.toString("base64"), updatedAt: ms(a.updatedAt) })),
    matches: db
      .select()
      .from(matches)
      .all()
      .map((m) => ({
        ...m,
        startedAt: ms(m.startedAt),
        endedAt: ms(m.endedAt),
        pausedAt: ms(m.pausedAt),
        roundStartedAt: ms(m.roundStartedAt),
        createdAt: ms(m.createdAt),
      })),
    rounds: db
      .select()
      .from(rounds)
      .all()
      .map((r) => ({ ...r, startedAt: ms(r.startedAt), endedAt: ms(r.endedAt), createdAt: ms(r.createdAt) })),
    settings: db.select().from(schema.settings).all(),
  };
}

/** Copies the current data next to the database before it is replaced. */
function saveSafetyCopy() {
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `before-restore-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(file, JSON.stringify(exportAll()));
  return file;
}

/** Replaces everything with the backup's contents. All or nothing. */
export function restoreAll(doc: unknown) {
  // Validates first (and upgrades older formats), so a bad file never touches the data.
  const parsed = parseBackup(doc);
  const userRows = parsed.users as (typeof users.$inferInsert)[];
  const avatarRows = parsed.avatars as (typeof avatars.$inferInsert)[];
  const matchRows = parsed.matches as (typeof matches.$inferInsert)[];
  const roundRows = parsed.rounds as (typeof rounds.$inferInsert)[];

  const safetyCopy = saveSafetyCopy();
  const db = getDb();
  try {
    db.transaction((tx) => {
      // People refer to each other (who invited whom), so references are checked once everyone is in.
      tx.run(sql`pragma defer_foreign_keys = on`);
      tx.delete(opponentStats).run();
      // Undo history describes the data being replaced, so it cannot apply to the restored data.
      tx.delete(schema.adminChanges).run();
      // API keys are not in backups; they belong to the accounts being replaced.
      tx.delete(schema.apiKeys).run();
      // Expired matches name people by the ids being replaced.
      tx.delete(schema.expiredMatches).run();
      tx.delete(rounds).run();
      tx.delete(matches).run();
      tx.delete(avatars).run();
      tx.delete(users).run();
      // Insert in small batches to stay well under SQLite's variable limit.
      const insert = <T,>(rows: T[], fn: (batch: T[]) => void) => {
        for (let i = 0; i < rows.length; i += 50) fn(rows.slice(i, i + 50));
      };
      insert(userRows, (b) => tx.insert(users).values(b).run());
      insert(avatarRows, (b) => tx.insert(avatars).values(b).run());
      insert(matchRows, (b) => tx.insert(matches).values(b).run());
      insert(roundRows, (b) => tx.insert(rounds).values(b).run());
      if (parsed.settings.length) {
        tx.delete(schema.settings).run();
        tx.insert(schema.settings).values(parsed.settings as (typeof schema.settings.$inferInsert)[]).run();
      }
    });
  } catch (e) {
    // Constraint failures (a round pointing at a missing match, the same id twice…) roll everything back.
    throw new BackupError(`The backup is inconsistent and was not restored: ${(e as Error).message}`);
  }
  rebuildAllStats();
  return {
    safetyCopy,
    fromAppVersion: parsed.appVersion,
    counts: { users: userRows.length, matches: matchRows.length, rounds: roundRows.length, photos: avatarRows.length },
  };
}

const omit = (row: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(Object.entries(row).filter(([k]) => !keys.includes(k)));

/**
 * Adds a backup's matches to the server without touching anything already
 * there: the way to bring matches recorded in the Android app's offline mode
 * onto the server. Players are matched by sync id, then by whole name (when only
 * one person has it); unknown players are created without an account. Matches and rounds the server already
 * has (same sync id) are skipped, so merging the same file twice is harmless.
 */
export function mergeBackup(doc: unknown, actorId: number) {
  const parsed = parseBackup(doc, { requireAdmin: false });
  const db = getDb();
  const counts = { playersCreated: 0, playersMatched: 0, matchesAdded: 0, matchesSkipped: 0, photos: 0 };
  try {
    db.transaction((tx) => {
      const userId = new Map<number, number>();
      for (const u of parsed.users) {
        const fileId = u.id as number;
        const uid = u.uid as string;
        const who = typedName({ firstName: u.firstName, lastName: u.lastName, name: u.name });
        const named = samePerson(tx, who);
        // Two people with one name in the file are two people here as well.
        const existing = userByUid(tx, uid)?.id ?? ([...userId.values()].includes(named ?? -1) ? null : named);
        if (existing) {
          userId.set(fileId, existing);
          counts.playersMatched++;
        } else {
          const id = insertPlayer(tx, who, actorId, uid);
          userId.set(fileId, id);
          counts.playersCreated++;
        }
      }
      const mapUser = (v: unknown) => (v === null || v === undefined ? null : userId.get(v as number) ?? null);

      for (const a of parsed.avatars) {
        const id = mapUser(a.userId);
        if (id === null) continue;
        const u = tx.select({ v: users.avatarVersion }).from(users).where(eq(users.id, id)).get();
        if (u?.v != null) continue; // the server's own photo wins
        tx.insert(avatars).values({ userId: id, mime: a.mime as string, data: a.data as Buffer, updatedAt: a.updatedAt as Date }).onConflictDoNothing().run();
        tx.update(users).set({ avatarVersion: 1 }).where(eq(users.id, id)).run();
        counts.photos++;
      }

      const matchId = new Map<number, number>();
      for (const m of parsed.matches) {
        if (tx.select({ id: matches.id }).from(matches).where(eq(matches.uid, m.uid as string)).get()) {
          counts.matchesSkipped++;
          continue;
        }
        const p1 = mapUser(m.player1Id), p2 = mapUser(m.player2Id);
        if (p1 === null || p2 === null) throw new BackupError("A match refers to a player missing from the file.");
        const rest = omit(m, ["id", "player1Id", "player2Id", "winnerId", "createdById"]);
        const id = tx
          .insert(matches)
          .values({ ...(rest as typeof matches.$inferInsert), player1Id: p1, player2Id: p2, winnerId: mapUser(m.winnerId), createdById: null,
            // Questions and rules name people by the other server's numbers, and those people are not asked here.
            waiting: null, player1AskPoints: false, player2AskPoints: false, player1AskFinal: false, player2AskFinal: false })
          .returning()
          .get().id;
        matchId.set(m.id as number, id);
        counts.matchesAdded++;
      }
      for (const r of parsed.rounds) {
        const mid = matchId.get(r.matchId as number);
        if (mid === undefined) continue; // belongs to a skipped match
        const winner = mapUser(r.winnerId);
        if (winner === null) throw new BackupError("A round refers to a player missing from the file.");
        const rest = omit(r, ["id", "matchId", "winnerId"]);
        tx.insert(rounds).values({ ...(rest as typeof rounds.$inferInsert), matchId: mid, winnerId: winner }).run();
      }
    });
  } catch (e) {
    if (e instanceof BackupError) throw e;
    throw new BackupError(`The backup could not be merged: ${(e as Error).message}`);
  }
  rebuildAllStats();
  return counts;
}
