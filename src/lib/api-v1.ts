import "server-only";
import { revalidatePath } from "next/cache";
import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { ApiKeyScope, Role } from "@/db/schema";
import { getApiActor } from "./api-auth";
import { findApiKey } from "./api-keys";
import { UserError } from "./action-result";
import { publicReadEnabled } from "./session-token";
import { getLeaderboard, getMatch, listMatches, type MatchRow } from "./stats";
import { matchElapsedMs, roundElapsedMs } from "./timer";
import { parseWaiting, type Waiting } from "./approvals";
import { tagOf } from "./names";
import { toTimer, userByUid } from "./match-ops";
import { expireStaleMatches } from "./match-expiry";
import type { Match, Round } from "@/db/schema";

/**
 * The API for other programs (docs/api.md): small JSON answers that a microcontroller or an old phone can
 * read. Ids are the same stable uids the Android app uses. Pairs are listed alphabetically, as everywhere.
 */

export const API_VERSION = 1;

/** Who is asking. A signed-in Android app (its token) may do everything a "score" key may. */
export type V1Actor = { id: number; uid: string; name: string; role: Role; scope: ApiKeyScope } | null;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const RANK: Record<Role, number> = { guest: 0, referee: 1, player: 1, admin: 2 };

async function actorOf(req: Request): Promise<V1Actor | undefined> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const key = findApiKey(token);
  if (key) return key;
  const app = await getApiActor(req);
  if (app) return { ...app, scope: "score" };
  return undefined; // a key or token that does not work: never treated as "no key"
}

/** Web pages elsewhere may read these too: see the headers in next.config.ts. */
export const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Runs one request: checks the key against what the request needs, then turns the expected failures into
 * { error } answers. Reading needs a key unless the server lets anyone read (PUBLIC_READ).
 */
export async function handle(req: Request, need: "read" | "score", fn: (actor: V1Actor) => unknown | Promise<unknown>) {
  try {
    const actor = await actorOf(req);
    if (actor === undefined) throw new ApiError(401, "That API key does not work: it was deleted, or its owner is no longer an admin.");
    if (actor === null && (need === "score" || !publicReadEnabled())) throw new ApiError(401, "Send an API key: Authorization: Bearer <key>.");
    if (need === "score") {
      if (actor!.scope !== "score") throw new ApiError(403, "This key may only read. Make one that may score.");
      if (RANK[actor!.role] < RANK.player) throw new ApiError(403, "Guests cannot score matches."); // an Android app's sign-in
    }
    // Abandoned matches end here too, so nobody reads one as live forever.
    expireStaleMatches();
    const body = await fn(actor);
    if (need === "score") revalidatePath("/", "layout");
    return answer(body);
  } catch (e) {
    if (e instanceof ApiError) return answer({ error: e.message }, e.status);
    if (e instanceof UserError) return answer({ error: e.message }, 400);
    console.error("api v1:", e);
    return answer({ error: "The server could not do that." }, 500);
  }
}

/** The JSON body of a request, as an object. */
export async function bodyOf(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (!text.trim()) return {};
  try {
    const v = JSON.parse(text);
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch {}
  throw new ApiError(400, "Send a JSON object.");
}

// ---------------------------------------------------------------- ids

/** uid → id for players, or a 404. */
export function playerIdOf(uid: unknown) {
  const row = typeof uid === "string" && uid ? userByUid(getDb(), uid) : undefined;
  if (!row) throw new ApiError(404, "No such player.");
  return row.id;
}

export function matchIdOf(uid: string) {
  const row = getDb().select({ id: schema.matches.id }).from(schema.matches).where(eq(schema.matches.uid, uid)).get();
  if (!row) throw new ApiError(404, "No such match.");
  return row.id;
}

function uidsOf(ids: number[]) {
  const list = ids.length ? getDb().select({ id: schema.users.id, uid: schema.users.uid }).from(schema.users).where(inArray(schema.users.id, ids)).all() : [];
  return new Map(list.map((u) => [u.id, u.uid ?? ""]));
}

// ---------------------------------------------------------------- shapes

const time = (d: Date | null) => (d ? d.getTime() : null);

/**
 * A match: the two players in display order, their points and rounds won, and the clock. `clock` is
 * worked out at `now` (also in the answer), so a client can keep it ticking itself while `running`.
 */
export function matchJson(m: MatchRow, list: Round[] | null, now = Date.now()) {
  const w = parseWaiting(m.waiting);
  const uids = uidsOf([m.player1Id, m.player2Id, ...(w?.ask ?? []), ...(w?.refusedBy ? [w.refusedBy] : [])]);
  const live = m.status === "active";
  const t = toTimer(m as Match);
  const out: Record<string, unknown> = {
    id: m.uid,
    status: live ? "live" : "finished",
    players: [
      { id: uids.get(m.player1Id), name: m.player1Name, points: m.player1Score, rounds: m.player1Rounds },
      { id: uids.get(m.player2Id), name: m.player2Name, points: m.player2Score, rounds: m.player2Rounds },
    ],
    target: m.targetScore,
    roundsPlayed: m.roundsPlayed,
    winner: m.winnerId ? (uids.get(m.winnerId) ?? null) : null,
    startedAt: time(m.startedAt),
    endedAt: time(m.endedAt),
    clock: {
      matchSeconds: Math.floor((live ? matchElapsedMs(t, now) : (m.durationSeconds ?? 0) * 1000) / 1000),
      roundSeconds: live ? Math.floor(roundElapsedMs(t, now) / 1000) : 0,
      running: live && !m.pausedAt,
    },
    now,
  };
  if (live) {
    out.paused = !!m.pausedAt;
    out.round = m.roundsPlayed + 1;
    out.game = m.nextGameType;
    out.inTurn = m.inTurn;
  }
  // Something a player has to approve first: until then nothing else can be scored.
  if (w && !w.closedAt) out.waiting = { for: w.ask.map((id) => uids.get(id) ?? null), ...changeJson(w, uids) };
  // It was turned down, or nobody answered: a match with a refused "join" never started.
  if (w?.closedAt) out.refused = { by: w.refusedBy ? (uids.get(w.refusedBy) ?? null) : null, at: w.closedAt, ...changeJson(w, uids) };
  if (list) {
    const ru = uidsOf([...new Set(list.map((r) => r.winnerId))]);
    out.roundList = list.map((r) => ({ n: r.roundNumber, winner: ru.get(r.winnerId), points: r.points, game: r.gameType, seconds: r.durationSeconds }));
  }
  return out;
}

/** What someone was asked to agree to. */
const changeJson = (w: Waiting, uids: Map<number, string>) => ({
  what: w.kind,
  ...(w.kind === "round" || w.kind === "edit" ? { winner: uids.get(w.winnerId!) ?? null, points: w.points, game: w.gameType } : {}),
  ...(w.kind === "round" ? { last: !!w.ends } : {}),
});

export function oneMatch(id: number, withRounds = true) {
  const found = getMatch(id);
  if (!found) throw new ApiError(404, "No such match.");
  return matchJson(found.match, withRounds ? found.rounds : null);
}

export function matchList(opts: { status?: "active" | "completed"; player?: string | null; limit?: number }) {
  const playerId = opts.player ? playerIdOf(opts.player) : undefined;
  return listMatches({ status: opts.status, playerId, limit: opts.limit }).map((m) => matchJson(m, null));
}

/** Everyone who plays, best first (the leaderboard). `since` starts a season. */
export function playerList(since: number | null) {
  const ranked = getLeaderboard(since);
  const uids = uidsOf(ranked.map((s) => s.id));
  const names = new Map(getDb().select({ id: schema.users.id, username: schema.users.username }).from(schema.users).all().map((u) => [u.id, u.username]));
  return ranked.map((s, i) => ({
    id: uids.get(s.id),
    name: s.name,
    // Two people may share a name; this is always different.
    username: tagOf(names.get(s.id), s.id),
    rank: i + 1,
    elo: Math.round(s.elo.rating),
    matches: { played: s.matchesPlayed, won: s.matchesWon, lost: s.matchesLost, drawn: s.matchesDrawn },
    rounds: { played: s.roundsPlayed, won: s.roundsWon },
    points: { for: s.pointsFor, against: s.pointsAgainst },
    live: s.activeMatches,
  }));
}
