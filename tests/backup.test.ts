// Guards that backups keep restoring as the app changes.
//  - Every backup ever saved under tests/fixtures must still parse.
//  - Every database column must be covered by the backup format.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { BACKUP_VERSION, BackupError, DERIVED_TABLES, FIELDS, parseBackup } from "../src/lib/backup-format.ts";

const root = path.resolve(import.meta.dirname, "..");
const fixtures = path.join(root, "tests", "fixtures");
const read = (name: string) => JSON.parse(fs.readFileSync(path.join(fixtures, name), "utf8"));

test("every saved backup fixture still restores", () => {
  const files = fs.readdirSync(fixtures).filter((f) => /^backup-v\d+\.json$/.test(f));
  assert.ok(files.length > 0, "keep at least one fixture");
  for (const f of files) {
    const parsed = parseBackup(read(f));
    assert.ok(parsed.users.length > 0, `${f}: users`);
  }
  // When the format version goes up, save a backup from the new version as a fixture too.
  assert.ok(
    files.includes(`backup-v${BACKUP_VERSION}.json`),
    `add tests/fixtures/backup-v${BACKUP_VERSION}.json (a backup made by the current version)`,
  );
});

test("the v1 fixture comes back intact", () => {
  const p = parseBackup(read("backup-v1.json"));
  assert.equal(p.users.length, 2);
  assert.equal(p.matches.length, 2);
  assert.equal(p.rounds.length, 3);
  assert.equal(p.avatars.length, 1);
  assert.ok(Buffer.isBuffer(p.avatars[0].data) && (p.avatars[0].data as Buffer).length > 0);
  assert.ok(p.matches[0].startedAt instanceof Date);
  assert.equal(p.matches[1].endedAt, null);
  assert.equal(p.appVersion, "0.1.0");
});

test("older files missing optional fields get defaults", () => {
  const p = parseBackup({
    format: "tavli-backup",
    version: 1,
    users: [{ id: 1, name: "Admin", username: "admin", passwordHash: "x", role: "admin" }],
    matches: [{ id: 1, player1Id: 1, player2Id: 2, status: "completed", startedAt: 1000, endedAt: 5000 }],
    rounds: [
      { id: 1, matchId: 1, roundNumber: 1, gameType: "portes", winnerId: 1, points: 1, startedAt: 1000, endedAt: 5000, durationSeconds: 4 },
    ],
  });
  assert.equal(p.users[0].passwordIsDefault, false);
  assert.equal(p.users[0].avatarVersion, null);
  assert.equal(p.matches[0].pausedMs, 0);
  assert.equal(p.matches[0].nextGameType, "portes");
  assert.equal((p.matches[0].roundStartedAt as Date).getTime(), 5000);
  assert.equal((p.matches[0].createdAt as Date).getTime(), 1000);
  assert.equal((p.rounds[0].createdAt as Date).getTime(), 5000);
  assert.deepEqual(p.avatars, []);
});

test("dates may be ISO strings as well as epoch milliseconds", () => {
  const doc = read("backup-v1.json");
  doc.matches[0].startedAt = new Date(doc.matches[0].startedAt).toISOString();
  const p = parseBackup(doc);
  assert.equal((p.matches[0].startedAt as Date).getTime(), read("backup-v1.json").matches[0].startedAt);
});

test("a backup from a newer app is refused with a clear message", () => {
  const doc = { ...read("backup-v1.json"), version: BACKUP_VERSION + 1 };
  assert.throws(() => parseBackup(doc), (e: Error) => e instanceof BackupError && /newer version of Tavli/.test(e.message));
});

test("bad files are rejected before anything is touched", () => {
  assert.throws(() => parseBackup({ hello: 1 }), BackupError);
  const noAdmin = read("backup-v1.json");
  noAdmin.users = noAdmin.users.filter((u: { role: string }) => u.role !== "admin");
  assert.throws(() => parseBackup(noAdmin), /no admin/);
  const broken = read("backup-v1.json");
  delete broken.rounds[0].winnerId;
  assert.throws(() => parseBackup(broken), /missing "winnerId"/);
  const wrongType = read("backup-v1.json");
  wrongType.rounds[0].gameType = "chess";
  assert.throws(() => parseBackup(wrongType), /rounds\.gameType/);
});

test("the backup format covers every column of the latest migration", () => {
  const journal = JSON.parse(fs.readFileSync(path.join(root, "drizzle", "meta", "_journal.json"), "utf8"));
  const last = journal.entries.at(-1).idx;
  const snapshot = JSON.parse(
    fs.readFileSync(path.join(root, "drizzle", "meta", `${String(last).padStart(4, "0")}_snapshot.json`), "utf8"),
  );
  for (const [table, def] of Object.entries(snapshot.tables) as [string, { columns: Record<string, unknown> }][]) {
    if (DERIVED_TABLES.includes(table)) continue;
    const fields = (FIELDS as Record<string, Record<string, { column: string }>>)[table];
    assert.ok(fields, `table "${table}" is not in the backup format (add it to FIELDS or DERIVED_TABLES)`);
    const covered = new Set(Object.values(fields).map((f) => f.column));
    for (const column of Object.keys(def.columns)) {
      assert.ok(covered.has(column), `column ${table}.${column} is not in the backup format; add it to FIELDS with a default`);
    }
  }
});
