import { sql } from "drizzle-orm";
import {
  blob,
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

import { GAME_TYPES, MATCH_STATUSES, ROLES } from "../lib/constants";

export { GAME_TYPES, MATCH_STATUSES, ROLES };
export type { GameType, MatchStatus, Role } from "../lib/constants";

/**
 * Sync identity. Integer ids stay the local primary keys; `uid` is the stable,
 * device-independent id the Android app uses, so phones can create rows offline.
 * The column is nullable only because SQLite cannot add a NOT NULL column with a
 * computed default; triggers fill it for any row inserted without one.
 */
const uid = () => text("uid").unique().$defaultFn(() => crypto.randomUUID());

/**
 * Everyone the app knows about. A user without a password is a player profile
 * only (someone who plays but never signs in). The id doubles as the person's
 * public number (#00001) and is never reused. See src/lib/names.ts for the
 * rules on names and src/lib/people.ts for the code that writes them.
 */
export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  uid: uid(),
  /**
   * How everyone sees this person: "Antonis K.", worked out from the first and last name. Accounts from
   * before 1.8 keep their old display name until an admin (or they) fill in the two names. Not unique.
   */
  name: text("name").notNull(),
  /** Null on accounts from before 1.8 that still need their names filled in. */
  firstName: text("first_name"),
  /** Null with a first name: they left it out, which an admin can allow. Leaves the server only for admins, for the person themselves, or when lastNamePublic. */
  lastName: text("last_name"),
  lastNamePublic: integer("last_name_public", { mode: "boolean" }).notNull().default(false),
  /** The first name in plain lowercase letters ("antonis"); shown with the number, as Antonis#00001. */
  username: text("username"),
  passwordHash: text("password_hash"),
  role: text("role", { enum: ROLES }).notNull().default("player"),
  /** Who typed this player in when starting a match; they and the admins see a "no account yet" mark. */
  addedById: integer("added_by_id").references((): AnySQLiteColumn => users.id, { onDelete: "set null" }),
  /** Someone said this player does not need an account, which removes that mark. */
  noAccount: integer("no_account", { mode: "boolean" }).notNull().default(false),
  /** Whose invite link this person used. */
  invitedById: integer("invited_by_id").references((): AnySQLiteColumn => users.id, { onDelete: "set null" }),
  /** When they made their own account (null: an admin made it, or it is older than 1.8). */
  joinedAt: integer("joined_at", { mode: "timestamp_ms" }),
  /** Their username changed since they last signed in, so the website tells them once. */
  usernameNotice: integer("username_notice", { mode: "boolean" }).notNull().default(false),
  /** Bumped on every photo change; null = no photo. Used to cache-bust /avatars/:id. */
  avatarVersion: integer("avatar_version"),
  // What this person wants to be asked first; see src/lib/approvals.ts. Only counts for someone with an account.
  askJoin: integer("ask_join", { mode: "boolean" }).notNull().default(false),
  askFinal: integer("ask_final", { mode: "boolean" }).notNull().default(false),
  askPoints: integer("ask_points", { mode: "boolean" }).notNull().default(false),
  askMatch: integer("ask_match", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});

/**
 * Timer model (all instants are epoch milliseconds):
 *  - match elapsed = (endedAt ?? now) - startedAt - pausedMs - (pausedAt ? now - pausedAt : 0)
 *  - round elapsed = now - roundStartedAt - roundPausedMs - (pausedAt ? now - pausedAt : 0)
 * Logging a round stamps its end at `now`, and that instant becomes the next
 * round's `roundStartedAt`.
 */
export const matches = sqliteTable(
  "matches",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    uid: uid(),
    player1Id: integer("player1_id")
      .notNull()
      .references(() => users.id),
    player2Id: integer("player2_id")
      .notNull()
      .references(() => users.id),
    status: text("status", { enum: MATCH_STATUSES }).notNull().default("active"),
    /** Optional "first to N points"; reaching it finishes the match. */
    targetScore: integer("target_score"),
    winnerId: integer("winner_id").references(() => users.id),

    // Cached totals, rebuilt from rounds by recomputeMatch().
    player1Score: integer("player1_score").notNull().default(0),
    player2Score: integer("player2_score").notNull().default(0),
    player1Rounds: integer("player1_rounds").notNull().default(0),
    player2Rounds: integer("player2_rounds").notNull().default(0),
    roundsPlayed: integer("rounds_played").notNull().default(0),

    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
    /** Final playing time, excluding pauses. Set on completion; admin-editable. */
    durationSeconds: integer("duration_seconds"),

    // Live timer state.
    pausedAt: integer("paused_at", { mode: "timestamp_ms" }),
    pausedMs: integer("paused_ms").notNull().default(0),
    roundStartedAt: integer("round_started_at", { mode: "timestamp_ms" }).notNull(),
    roundPausedMs: integer("round_paused_ms").notNull().default(0),
    nextGameType: text("next_game_type", { enum: GAME_TYPES })
      .notNull()
      .default("portes"),
    /** The games take turns (Portes, Plakoto, Fevga); otherwise every new round starts as Portes. */
    inTurn: integer("in_turn", { mode: "boolean" }).notNull().default(false),

    // What each player has to agree to, fixed when the match starts (src/lib/approvals.ts).
    player1AskPoints: integer("player1_ask_points", { mode: "boolean" }).notNull().default(false),
    player2AskPoints: integer("player2_ask_points", { mode: "boolean" }).notNull().default(false),
    player1AskFinal: integer("player1_ask_final", { mode: "boolean" }).notNull().default(false),
    player2AskFinal: integer("player2_ask_final", { mode: "boolean" }).notNull().default(false),
    /**
     * What the match is waiting for someone to agree to, as JSON (Waiting in src/lib/approvals.ts), or an answer
     * its scorer has yet to read. A match that only waits for its final score is still "active", with its clock
     * stopped, so nothing counts it as finished, phones with an older app included.
     */
    waiting: text("waiting"),

    createdById: integer("created_by_id").references(() => users.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (t) => [
    index("matches_player1_idx").on(t.player1Id),
    index("matches_player2_idx").on(t.player2Id),
    index("matches_status_idx").on(t.status),
    check("matches_distinct_players", sql`${t.player1Id} <> ${t.player2Id}`),
  ],
);

export const rounds = sqliteTable(
  "rounds",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    uid: uid(),
    matchId: integer("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    roundNumber: integer("round_number").notNull(),
    gameType: text("game_type", { enum: GAME_TYPES }).notNull(),
    winnerId: integer("winner_id")
      .notNull()
      .references(() => users.id),
    /** 1 = normal win, 2 = gammon (loser bore off nothing), 3 = backgammon (gammon with a checker still in the winner's home board or on the bar). */
    points: integer("points").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }).notNull(),
    durationSeconds: integer("duration_seconds").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (t) => [
    uniqueIndex("rounds_match_number_idx").on(t.matchId, t.roundNumber),
    index("rounds_winner_idx").on(t.winnerId),
    check("rounds_points_valid", sql`${t.points} in (1, 2, 3)`),
  ],
);

/**
 * Head-to-head cache for one unordered pair, always stored with
 * playerAId < playerBId. Derived entirely from completed matches by
 * recomputePair(), so it can be rebuilt at any time.
 */
export const opponentStats = sqliteTable(
  "opponent_stats",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    playerAId: integer("player_a_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    playerBId: integer("player_b_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    matchesPlayed: integer("matches_played").notNull().default(0),
    playerAMatchWins: integer("player_a_match_wins").notNull().default(0),
    playerBMatchWins: integer("player_b_match_wins").notNull().default(0),
    roundsPlayed: integer("rounds_played").notNull().default(0),
    playerARoundsWon: integer("player_a_rounds_won").notNull().default(0),
    playerBRoundsWon: integer("player_b_rounds_won").notNull().default(0),
    playerAScore: integer("player_a_score").notNull().default(0),
    playerBScore: integer("player_b_score").notNull().default(0),
    playerAGammons: integer("player_a_gammons").notNull().default(0),
    playerBGammons: integer("player_b_gammons").notNull().default(0),
    playerABackgammons: integer("player_a_backgammons").notNull().default(0),
    playerBBackgammons: integer("player_b_backgammons").notNull().default(0),
    /** Most points scored in a row (consecutive won rounds) in this matchup. */
    playerALongestStreak: integer("player_a_longest_streak").notNull().default(0),
    playerBLongestStreak: integer("player_b_longest_streak").notNull().default(0),
    /** Who holds the running streak right now (null after a draw or with no matches). */
    currentStreakPlayerId: integer("current_streak_player_id"),
    currentStreak: integer("current_streak").notNull().default(0),
    totalDurationSeconds: integer("total_duration_seconds").notNull().default(0),
    lastPlayedAt: integer("last_played_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    uniqueIndex("opponent_stats_pair_idx").on(t.playerAId, t.playerBId),
    check("opponent_stats_ordered", sql`${t.playerAId} < ${t.playerBId}`),
  ],
);

/** Profile photos, kept apart from users so ordinary user queries never load image bytes. */
export const avatars = sqliteTable("avatars", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * Every insert, change or delete of a synced row (users, matches, rounds,
 * avatars), written by SQLite triggers so no code path can forget it. Phones
 * pull "everything after seq N".
 */
export const changeLog = sqliteTable(
  "change_log",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    tbl: text("tbl").notNull(),
    uid: text("uid").notNull(),
    op: text("op", { enum: ["upsert", "delete"] }).notNull(),
    at: integer("at").notNull(),
  },
  (t) => [index("change_log_uid_idx").on(t.tbl, t.uid)],
);

/**
 * When a phone creates a player offline whose name already exists on the
 * server, the server keeps its existing player and records the phone's id here,
 * so the phone's later actions for that id still find the right person.
 */
export const syncAliases = sqliteTable("sync_aliases", {
  alias: text("alias").primaryKey(),
  tbl: text("tbl").notNull(),
  uid: text("uid").notNull(),
});

/**
 * Live matches the server finished or deleted as abandoned (see expireStaleMatches),
 * with their state from just before. A phone that kept playing without signal may
 * upload rounds for one later; the server then puts the match back as it was.
 * Kept for 30 days.
 */
export const expiredMatches = sqliteTable("expired_matches", {
  uid: text("uid").primaryKey(),
  /** The match row before it expired, as JSON (times in epoch ms). */
  row: text("row").notNull(),
  /** The end time the expiry gave it; null when the match was deleted (it had no rounds). */
  endedAt: integer("ended_at"),
  at: integer("at").notNull(),
});

/** Phone commands already applied, so a retried upload is never applied twice. */
export const appliedCommands = sqliteTable("applied_commands", {
  id: text("id").primaryKey(),
  appliedAt: integer("applied_at").notNull(),
  /** JSON result returned the first time, replayed on a retry. */
  result: text("result").notNull(),
});

/**
 * Admin corrections (deleted or edited matches, merged or edited people), with
 * the affected rows as they were before and after, so the Admin Panel can undo
 * one. Raw rows as JSON; see src/lib/admin-history.ts.
 */
export const adminChanges = sqliteTable("admin_changes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  at: integer("at").notNull(),
  actorName: text("actor_name").notNull(),
  summary: text("summary").notNull(),
  /** Which rows the change touched: { users: number[], matches: number[] }. */
  scope: text("scope").notNull(),
  before: text("before").notNull(),
  after: text("after").notNull(),
  revertedAt: integer("reverted_at"),
  revertedBy: text("reverted_by"),
});

/**
 * Keys for other programs (a scoreboard, an app for another phone): each acts as its owner, with
 * "read" (view only) or "score" (also run live matches) rights. Only a SHA-256 of the key is kept;
 * the key itself is shown once, when it is made. See src/lib/api-keys.ts and docs/api.md.
 */
export const API_KEY_SCOPES = ["read", "score"] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const apiKeys = sqliteTable(
  "api_keys",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    scope: text("scope", { enum: API_KEY_SCOPES }).notNull(),
    /** Hex SHA-256 of the whole key. */
    hash: text("hash").notNull().unique(),
    /** The first characters of the key, so its owner can tell keys apart. */
    prefix: text("prefix").notNull(),
    createdAt: integer("created_at").notNull(),
    lastUsedAt: integer("last_used_at"),
  },
  (t) => [index("api_keys_user_idx").on(t.userId)],
);

/**
 * Links that work once, for a few minutes: an invite to make an account, or (from an admin) a new
 * password for someone who forgot theirs. Only a SHA-256 of the token is kept. See src/lib/links.ts.
 */
export const LINK_KINDS = ["invite", "reset"] as const;

export const links = sqliteTable(
  "links",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind", { enum: LINK_KINDS }).notNull(),
    hash: text("hash").notNull().unique(),
    createdById: integer("created_by_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The role a new person gets. */
    role: text("role", { enum: ROLES }).notNull().default("player"),
    /** The existing player an invite is for, or the account a reset is for. */
    forId: integer("for_id").references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    usedAt: integer("used_at"),
    cancelledAt: integer("cancelled_at"),
  },
  (t) => [index("links_created_by_idx").on(t.createdById)],
);

/** Choices an admin makes in the Admin Panel, as JSON. See src/lib/settings.ts. */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export type User = typeof users.$inferSelect;
export type Match = typeof matches.$inferSelect;
export type Round = typeof rounds.$inferSelect;
export type OpponentStats = typeof opponentStats.$inferSelect;
