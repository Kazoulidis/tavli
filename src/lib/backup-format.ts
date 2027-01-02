// Backup file format: reading, validating and upgrading backup documents.
// Kept free of database and Next.js imports so plain `node --test` can check it.
//
// Rules for future changes, so every old backup keeps restoring:
//  - New column: add it to FIELDS with a `def` (default) so files without it still load.
//    tests/backup.test.ts fails until every column in the latest migration is listed.
//  - Renamed or reshaped data: bump BACKUP_VERSION and add an UPGRADES step that turns a
//    version N document into N+1. Never edit an existing step.
//  - Files from a newer app are refused rather than half-read.

import { GAME_TYPES, MATCH_STATUSES, ROLES } from "./constants.ts";

export const BACKUP_FORMAT = "tavli-backup";
export const BACKUP_VERSION = 1;

export class BackupError extends Error {}

type Doc = Record<string, unknown>;
type Row = Record<string, unknown>;

/** UPGRADES[n] converts a version n document into version n + 1. */
const UPGRADES: Record<number, (doc: Doc) => Doc> = {
  // 1: (doc) => ({ ...doc, version: 2, ... }),
};

// ---------------------------------------------------------------- field specs

type Kind =
  | "int"
  | "int?"
  | "str"
  | "str?"
  | "bool"
  | "date"
  | "date?"
  | "base64"
  | { oneOf: readonly string[] };

type Field = {
  /** Database column, checked against the latest migration by the tests. */
  column: string;
  kind: Kind;
  /** Value for files that predate the field. Without one, the field is required. */
  def?: (row: Row) => unknown;
};

const now = () => Date.now();

/** Every column of every table a backup carries, keyed by the property name in the file. */
export const FIELDS = {
  users: {
    id: { column: "id", kind: "int" },
    // Sync ids; backups made before sync existed get fresh ones.
    uid: { column: "uid", kind: "str", def: () => crypto.randomUUID() },
    name: { column: "name", kind: "str" },
    // Null in files from before 1.8: those people keep their display name until an admin fills these in.
    firstName: { column: "first_name", kind: "str?", def: () => null },
    lastName: { column: "last_name", kind: "str?", def: () => null },
    lastNamePublic: { column: "last_name_public", kind: "bool", def: () => false },
    username: { column: "username", kind: "str?", def: () => null },
    passwordHash: { column: "password_hash", kind: "str?", def: () => null },
    role: { column: "role", kind: { oneOf: ROLES } },
    addedById: { column: "added_by_id", kind: "int?", def: () => null },
    noAccount: { column: "no_account", kind: "bool", def: () => false },
    invitedById: { column: "invited_by_id", kind: "int?", def: () => null },
    joinedAt: { column: "joined_at", kind: "date?", def: () => null },
    usernameNotice: { column: "username_notice", kind: "bool", def: () => false },
    avatarVersion: { column: "avatar_version", kind: "int?", def: () => null },
    askJoin: { column: "ask_join", kind: "bool", def: () => false },
    askFinal: { column: "ask_final", kind: "bool", def: () => false },
    askPoints: { column: "ask_points", kind: "bool", def: () => false },
    askMatch: { column: "ask_match", kind: "bool", def: () => false },
    createdAt: { column: "created_at", kind: "date", def: now },
  },
  avatars: {
    userId: { column: "user_id", kind: "int" },
    mime: { column: "mime", kind: "str" },
    data: { column: "data", kind: "base64" },
    updatedAt: { column: "updated_at", kind: "date", def: now },
  },
  matches: {
    id: { column: "id", kind: "int" },
    uid: { column: "uid", kind: "str", def: () => crypto.randomUUID() },
    player1Id: { column: "player1_id", kind: "int" },
    player2Id: { column: "player2_id", kind: "int" },
    status: { column: "status", kind: { oneOf: MATCH_STATUSES } },
    targetScore: { column: "target_score", kind: "int?", def: () => null },
    // Totals and the winner are rebuilt from the rounds after every restore.
    winnerId: { column: "winner_id", kind: "int?", def: () => null },
    player1Score: { column: "player1_score", kind: "int", def: () => 0 },
    player2Score: { column: "player2_score", kind: "int", def: () => 0 },
    player1Rounds: { column: "player1_rounds", kind: "int", def: () => 0 },
    player2Rounds: { column: "player2_rounds", kind: "int", def: () => 0 },
    roundsPlayed: { column: "rounds_played", kind: "int", def: () => 0 },
    startedAt: { column: "started_at", kind: "date" },
    endedAt: { column: "ended_at", kind: "date?", def: () => null },
    durationSeconds: { column: "duration_seconds", kind: "int?", def: () => null },
    pausedAt: { column: "paused_at", kind: "date?", def: () => null },
    pausedMs: { column: "paused_ms", kind: "int", def: () => 0 },
    roundStartedAt: { column: "round_started_at", kind: "date", def: (r) => r.endedAt ?? r.startedAt },
    roundPausedMs: { column: "round_paused_ms", kind: "int", def: () => 0 },
    nextGameType: { column: "next_game_type", kind: { oneOf: GAME_TYPES }, def: () => "portes" },
    inTurn: { column: "in_turn", kind: "bool", def: () => false },
    player1AskPoints: { column: "player1_ask_points", kind: "bool", def: () => false },
    player2AskPoints: { column: "player2_ask_points", kind: "bool", def: () => false },
    player1AskFinal: { column: "player1_ask_final", kind: "bool", def: () => false },
    player2AskFinal: { column: "player2_ask_final", kind: "bool", def: () => false },
    waiting: { column: "waiting", kind: "str?", def: () => null },
    createdById: { column: "created_by_id", kind: "int?", def: () => null },
    createdAt: { column: "created_at", kind: "date", def: (r) => r.startedAt },
  },
  rounds: {
    id: { column: "id", kind: "int" },
    uid: { column: "uid", kind: "str", def: () => crypto.randomUUID() },
    matchId: { column: "match_id", kind: "int" },
    roundNumber: { column: "round_number", kind: "int" },
    gameType: { column: "game_type", kind: { oneOf: GAME_TYPES } },
    winnerId: { column: "winner_id", kind: "int" },
    points: { column: "points", kind: "int" },
    startedAt: { column: "started_at", kind: "date" },
    endedAt: { column: "ended_at", kind: "date" },
    durationSeconds: { column: "duration_seconds", kind: "int" },
    createdAt: { column: "created_at", kind: "date", def: (r) => r.endedAt },
  },
  settings: {
    key: { column: "key", kind: "str" },
    value: { column: "value", kind: "str" },
  },
} satisfies Record<string, Record<string, Field>>;

/**
 * Tables left out on purpose: derived data rebuilt after a restore, sync bookkeeping, the admin undo history,
 * API keys (secrets: a restore removes them, and their owners make new ones), and invite and reset links
 * (they last minutes; who invited whom is kept with the people).
 */
export const DERIVED_TABLES = ["opponent_stats", "change_log", "applied_commands", "sync_aliases", "admin_changes", "expired_matches", "api_keys", "links"];

type Table = keyof typeof FIELDS;

// ---------------------------------------------------------------- parsing

function convert(table: string, key: string, kind: Kind, value: unknown): unknown {
  const bad = () => new BackupError(`Bad value for ${table}.${key}: ${JSON.stringify(value)?.slice(0, 40)}`);
  const nullable = typeof kind === "string" && kind.endsWith("?");
  if (value === null && nullable) return null;
  const base = typeof kind === "string" ? kind.replace("?", "") : kind;
  switch (base) {
    case "int":
      if (typeof value !== "number" || !Number.isInteger(value)) throw bad();
      return value;
    case "str":
      if (typeof value !== "string") throw bad();
      return value;
    case "bool":
      if (typeof value !== "boolean") throw bad();
      return value;
    case "date": {
      // Numbers are epoch ms; ISO strings are accepted too.
      const d = typeof value === "number" || typeof value === "string" ? new Date(value) : null;
      if (!d || Number.isNaN(d.getTime())) throw bad();
      return d;
    }
    case "base64":
      if (typeof value !== "string") throw bad();
      return Buffer.from(value, "base64");
    default:
      if (typeof value !== "string" || !(base as { oneOf: readonly string[] }).oneOf.includes(value)) throw bad();
      return value;
  }
}

function parseRows(doc: Doc, table: Table) {
  const list = doc[table];
  if (list === undefined) return [];
  if (!Array.isArray(list)) throw new BackupError(`"${table}" should be a list.`);
  const fields = FIELDS[table] as Record<string, Field>;
  return list.map((raw, i) => {
    if (typeof raw !== "object" || raw === null) throw new BackupError(`${table}[${i}] is not an object.`);
    const src = raw as Row;
    const out: Row = {};
    // Required fields first, so defaults can refer to them.
    const order = Object.entries(fields).sort(([, a], [, b]) => Number(!!a.def) - Number(!!b.def));
    for (const [key, f] of order) {
      if (src[key] === undefined) {
        if (!f.def) throw new BackupError(`${table}[${i}] is missing "${key}".`);
        out[key] = f.def(out);
        if (out[key] instanceof Date || out[key] === null) continue;
        out[key] = convert(table, key, f.kind, out[key]);
      } else {
        out[key] = convert(table, key, f.kind, src[key]);
      }
    }
    return out;
  });
}

/** Brings any supported older document up to the current version. */
export function upgrade(doc: Doc): Doc {
  let version = doc.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new BackupError("The backup has no valid format version.");
  }
  if (version > BACKUP_VERSION) {
    throw new BackupError(
      `This backup was made by a newer version of Tavli (backup format ${version}; this app reads up to ${BACKUP_VERSION}). Update Tavli first, then restore it.`,
    );
  }
  let current = doc;
  while (version < BACKUP_VERSION) {
    const step = UPGRADES[version];
    if (!step) throw new BackupError(`No upgrade from backup format ${version}.`);
    current = step(current);
    version++;
  }
  return current;
}

export type ParsedBackup = {
  users: Row[];
  avatars: Row[];
  matches: Row[];
  rounds: Row[];
  /** Admin Panel choices; empty in files from before 1.8, which then leave the server's own alone. */
  settings: Row[];
  appVersion: string | null;
  exportedAt: string | null;
};

/** Validates a backup document of any supported version and returns rows ready to insert. */
export function parseBackup(input: unknown, opts: { requireAdmin?: boolean } = {}): ParsedBackup {
  if (typeof input !== "object" || input === null || (input as Doc).format !== BACKUP_FORMAT) {
    throw new BackupError("That is not a Tavli backup file.");
  }
  const doc = upgrade(input as Doc);
  const parsed: ParsedBackup = {
    users: parseRows(doc, "users"),
    avatars: parseRows(doc, "avatars"),
    matches: parseRows(doc, "matches"),
    rounds: parseRows(doc, "rounds"),
    settings: parseRows(doc, "settings"),
    appVersion: typeof doc.appVersion === "string" ? doc.appVersion : null,
    exportedAt: typeof doc.exportedAt === "string" ? doc.exportedAt : null,
  };
  // A full restore replaces every account, so it must bring an admin; a merge keeps the server's own.
  if (opts.requireAdmin !== false && !parsed.users.some((u) => u.role === "admin" && u.passwordHash)) {
    throw new BackupError("The backup has no admin who can sign in, so restoring it would lock everyone out.");
  }
  return parsed;
}
