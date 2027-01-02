// Plain constants, importable from client components without pulling in drizzle.
import { N_ } from "./n.ts";

export const ROLES = ["admin", "player", "referee", "guest"] as const;
export type Role = (typeof ROLES)[number];
/** English role names, shown through t(). */
export const ROLE_NAME: Record<Role, string> = { admin: N_("Admin"), player: N_("Player"), referee: N_("Referee"), guest: N_("Guest") };

/**
 * Roles that appear as players. A referee can start and score matches like a
 * player but never plays, so (like guests) they stay out of player lists.
 */
export const PLAYER_ROLES = ["admin", "player"] as const satisfies readonly Role[];
export const isPlayerRole = (role: Role) => (PLAYER_ROLES as readonly Role[]).includes(role);

export const GAME_TYPES = ["portes", "plakoto", "fevga"] as const;
export type GameType = (typeof GAME_TYPES)[number];
/** The game after this one when they take turns: Portes, Plakoto, Fevga, and again. */
export const gameAfter = (g: GameType): GameType => GAME_TYPES[(GAME_TYPES.indexOf(g) + 1) % GAME_TYPES.length];

export const MATCH_STATUSES = ["active", "completed"] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

/** How long after a match ends its players may undo the last round or resume it. */
export const UNDO_WINDOW_MS = 2 * 60_000;
/** How long after a match with a target ends its players may extend it to a higher target. */
export const EXTEND_WINDOW_MS = 15 * 60_000;
/** How long after a match ends it offers a rematch; later, a stray tap in the history could start one. */
export const REMATCH_WINDOW_MS = 60 * 60_000;
