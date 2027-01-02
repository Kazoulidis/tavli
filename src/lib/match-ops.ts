import "server-only";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { schema, type DB } from "@/db";
import { GAME_TYPES, type GameType, type Match, type Round } from "@/db/schema";
import { EXTEND_WINDOW_MS, UNDO_WINDOW_MS, PLAYER_ROLES, gameAfter, isPlayerRole, type Role } from "@/lib/constants";
import { UserError } from "@/lib/action-result";
import { recomputeMatch, recomputePair } from "@/lib/match-service";
import { cleanNames } from "@/lib/clean-names";
import { NAME_MAX, splitName, tagOf, tidyName } from "@/lib/names";
import { matchElapsedMs, settlePause, type TimerState } from "@/lib/timer";
import { isFinal, mustAgree, NO_CHOICES, openWaiting, parseWaiting, rulesFor, stopsClock, worseFor, type ApprovalChoices, type Waiting } from "@/lib/approvals";

/**
 * Every change to matches and rounds, written once and shared by the website's
 * server actions and the Android app's sync uploads. Each operation runs inside
 * the caller's transaction and takes `now` explicitly, so an action recorded on
 * a phone while offline is replayed at the moment it really happened.
 */

const { matches, rounds, syncAliases, users } = schema;

export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0] | DB;
export type Actor = { id: number; role: Role };

const isAdmin = (a: Actor) => a.role === "admin";

export const toTimer = (m: Match): TimerState => ({
  startedAt: m.startedAt.getTime(),
  endedAt: m.endedAt?.getTime() ?? null,
  pausedAt: m.pausedAt?.getTime() ?? null,
  pausedMs: m.pausedMs,
  roundStartedAt: m.roundStartedAt.getTime(),
  roundPausedMs: m.roundPausedMs,
});

export function gameType(value: unknown): GameType {
  if (typeof value === "string" && (GAME_TYPES as readonly string[]).includes(value)) {
    return value as GameType;
  }
  throw new UserError("Pick Portes, Plakoto or Fevga.");
}

export function points(value: unknown) {
  const n = Number(value);
  if (n !== 1 && n !== 2 && n !== 3) {
    throw new UserError("Points must be 1 (normal), 2 (gammon) or 3 (backgammon).");
  }
  return n as 1 | 2 | 3;
}

export function loadMatch(tx: Tx, id: number) {
  const m = tx.select().from(matches).where(eq(matches.id, id)).get();
  if (!m) throw new UserError("Match not found.");
  return m;
}

export function loadRound(tx: Tx, id: number) {
  const r = tx.select().from(rounds).where(eq(rounds.id, id)).get();
  if (!r) throw new UserError("Round not found.");
  return r;
}

function assertPlayerOf(m: Match, userId: number) {
  if (userId !== m.player1Id && userId !== m.player2Id) {
    throw new UserError("The winner must be one of the two players.");
  }
}

/** Marks a match finished at `now`, freezing its clock. Caller recomputes totals. */
function complete(tx: Tx, m: Match, now: number) {
  const t = settlePause(toTimer(m), now);
  tx.update(matches)
    .set({
      status: "completed",
      endedAt: new Date(now),
      durationSeconds: Math.round(matchElapsedMs({ ...t, pausedAt: null }, now) / 1000),
      pausedAt: null,
      pausedMs: t.pausedMs,
      waiting: null,
    })
    .where(eq(matches.id, m.id))
    .run();
}

export function afterEdit(tx: Tx, matchId: number) {
  const m = recomputeMatch(tx, matchId);
  if (m) recomputePair(tx, m.player1Id, m.player2Id);
}

/** Players may correct rounds while their match is live; admins always. */
function assertCanEdit(actor: Actor, m: Match) {
  if (isAdmin(actor) || m.status === "active") return;
  throw new UserError("Only an admin can change a finished match.");
}

/**
 * Deletes a round and renumbers the rest. Deleting the latest round of a live
 * match also hands its playing time back to the round clock and restores its
 * game, so an undo leaves the clocks as if the tap never happened.
 */
function removeRound(tx: Tx, r: Round, m: Match) {
  tx.delete(rounds).where(eq(rounds.id, r.id)).run();
  const later = tx
    .select()
    .from(rounds)
    .where(and(eq(rounds.matchId, r.matchId), gt(rounds.roundNumber, r.roundNumber)))
    .orderBy(asc(rounds.roundNumber))
    .all();
  // Two passes dodge the unique (match, number) index.
  for (const l of later) {
    tx.update(rounds).set({ roundNumber: -l.roundNumber }).where(eq(rounds.id, l.id)).run();
  }
  for (const l of later) {
    tx.update(rounds).set({ roundNumber: l.roundNumber - 1 }).where(eq(rounds.id, l.id)).run();
  }
  if (m.status === "active" && later.length === 0) {
    const roundPausedMs =
      m.roundPausedMs + (m.roundStartedAt.getTime() - r.startedAt.getTime()) - r.durationSeconds * 1000;
    tx.update(matches)
      .set({ roundStartedAt: r.startedAt, roundPausedMs: Math.max(0, roundPausedMs), nextGameType: r.gameType })
      .where(eq(matches.id, m.id))
      .run();
  }
}

/** Puts a finished match back in play, by its players' rules of now; the time since it ended counts as a pause. */
function reopen(tx: Tx, m: Match, now: number): Match {
  const gap = Math.max(0, now - (m.endedAt?.getTime() ?? now));
  const live = tx
    .update(matches)
    .set({
      status: "active",
      endedAt: null,
      durationSeconds: null,
      winnerId: null,
      pausedAt: null,
      pausedMs: m.pausedMs + gap,
      roundPausedMs: m.roundPausedMs + gap,
    })
    .where(eq(matches.id, m.id))
    .returning()
    .get();
  return refreshRules(tx, live);
}

// ---------------------------------------------------------------- approvals

const newId = () => crypto.randomUUID();

/** One question at a time: until it is answered, nothing else about the score may change. */
function assertNothingWaiting(m: Match) {
  const w = parseWaiting(m.waiting);
  if (w && !w.closedAt) throw new UserError("Something in this match is still waiting for an answer.");
  if (w?.kind === "join") throw new UserError("This match did not start.");
}

/** Counts a pause that is still on up to `now`, so `now` can be the end of a round while the match stays paused. */
function settleClock(tx: Tx, m: Match, now: number): Match {
  if (!m.pausedAt) return m;
  const t = settlePause(toTimer(m), now);
  return tx
    .update(matches)
    .set({ pausedAt: new Date(t.pausedAt!), pausedMs: t.pausedMs, roundPausedMs: t.roundPausedMs })
    .where(eq(matches.id, m.id))
    .returning()
    .get();
}

function setWaiting(tx: Tx, m: Match, w: Waiting | null) {
  tx.update(matches).set({ waiting: w && JSON.stringify(w) }).where(eq(matches.id, m.id)).run();
}

/** Puts a question to the players in `ask`. `at` is when it happened, which on a phone may be a while ago. */
export function askPlayers(tx: Tx, m: Match, w: Omit<Waiting, "id" | "asked"> & { id?: string }) {
  const full: Waiting = { ...w, id: w.id ?? newId(), asked: Date.now() };
  // The board is done, so the clock stops at that moment, also when it was paused already.
  if (stopsClock(full)) tx.update(matches).set({ pausedAt: new Date(w.at) }).where(eq(matches.id, m.id)).run();
  setWaiting(tx, m, full);
}

/** The clock runs again; the time a question kept it still counts as a pause. */
function restartClock(tx: Tx, m: Match, now: number) {
  if (!m.pausedAt) return;
  const gap = Math.max(0, now - m.pausedAt.getTime());
  tx.update(matches)
    .set({ pausedAt: null, pausedMs: m.pausedMs + gap, roundPausedMs: m.roundPausedMs + gap })
    .where(eq(matches.id, m.id))
    .run();
}

/**
 * Drops a question: someone said no (`refusedBy`), or nobody answered in time (null). The match goes on without
 * the change, and the question stays on it, closed, so that whoever entered it hears what happened.
 */
export function closeWaiting(tx: Tx, m: Match, w: Waiting, refusedBy: number | null, now: number) {
  if (isFinal(w)) restartClock(tx, m, now);
  // An abandoned match was ended by nobody, so there is nobody to tell.
  setWaiting(tx, m, w.by === null ? null : { ...w, closedAt: now, refusedBy });
}

/** Everyone agreed: does what was waiting. */
export function applyWaiting(tx: Tx, m: Match, w: Waiting, now: number) {
  switch (w.kind) {
    case "join": // The match starts now, not when it was asked for.
      tx.update(matches)
        .set({ startedAt: new Date(now), roundStartedAt: new Date(now), pausedAt: null, pausedMs: 0, roundPausedMs: 0, waiting: null })
        .where(eq(matches.id, m.id))
        .run();
      return;
    case "round":
      enterRound(tx, m, { uid: w.roundUid, winnerId: w.winnerId!, points: w.points!, gameType: w.gameType!, at: w.at, roundPausedMs: w.roundPausedMs ?? 0, ends: w.ends });
      return;
    case "finish":
      complete(tx, m, w.at);
      afterEdit(tx, m.id);
      return;
    case "undo":
    case "edit": {
      setWaiting(tx, m, null);
      const r = tx.select().from(rounds).where(and(eq(rounds.matchId, m.id), eq(rounds.uid, w.roundUid ?? ""))).get();
      if (!r) return; // gone already
      if (w.kind === "undo") takeBack(tx, m, r, now);
      else changeRound(tx, r, { winnerId: w.winnerId!, points: w.points!, gameType: w.gameType!, durationSeconds: w.durationSeconds });
    }
  }
}

/** The answer of someone who was asked. `asAdmin`: an admin settles it for everyone. */
export function opAnswerWaiting(
  tx: Tx,
  actor: Actor,
  input: { matchId: number; waitingId: string; approve: boolean; asAdmin?: boolean },
  now: number,
) {
  const m = loadMatch(tx, input.matchId);
  const w = openWaiting(m);
  if (!w || w.id !== input.waitingId) throw new UserError("That question has been answered already.");
  const all = !!input.asAdmin && isAdmin(actor);
  if (!all && !w.ask.includes(actor.id)) throw new UserError("This question is for someone else.");
  if (!input.approve) return closeWaiting(tx, m, w, actor.id, now);
  const ask = all ? [] : w.ask.filter((id) => id !== actor.id);
  if (ask.length) setWaiting(tx, m, { ...w, ask });
  else applyWaiting(tx, m, w, now);
}

/** Whoever entered it takes it back, or has read the answer. Returns true when that removes the match (nobody joined). */
export function opCancelWaiting(tx: Tx, actor: Actor, matchId: number, waitingId: string, now: number) {
  const m = loadMatch(tx, matchId);
  const w = parseWaiting(m.waiting);
  if (!w || w.id !== waitingId) throw new UserError("That question has been answered already.");
  if (w.by !== actor.id && !isAdmin(actor)) throw new UserError("Only whoever entered it can cancel it.");
  if (w.kind === "join") {
    tx.delete(matches).where(eq(matches.id, m.id)).run();
    return true;
  }
  if (!w.closedAt && isFinal(w)) restartClock(tx, m, now);
  setWaiting(tx, m, null);
  return false;
}

// ---------------------------------------------------------------- players

/**
 * A person by sync id. An id the server knows under another one (a phone made a player who already existed, or
 * two people were merged) leads to that person, also through several such steps.
 */
export function userByUid(tx: Tx, uid: string) {
  let at = uid;
  for (let step = 0; step < 10; step++) {
    const row = tx.select({ id: users.id }).from(users).where(eq(users.uid, at)).get();
    if (row) return row;
    const alias = tx.select({ uid: syncAliases.uid }).from(syncAliases).where(eq(syncAliases.alias, at)).get();
    if (!alias) return undefined;
    at = alias.uid;
  }
  return undefined;
}

export type TypedName = { firstName: string | null; lastName: string | null; name: string; username: string | null };

/**
 * A player's name as it reaches us: both names, or (from a phone with an app older than 1.8, or an old
 * backup) one whole name. A single word, or "Antonis K.", has no last name we could store, so that player
 * keeps it as their display name and the Admin Panel asks for the rest. A first name alone is always taken here:
 * a phone may not know yet that last names are required again, and its match should not be lost.
 */
export function typedName(input: { firstName?: unknown; lastName?: unknown; name?: unknown }): TypedName {
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  if (text(input.firstName) || text(input.lastName)) return cleanNames(text(input.firstName), text(input.lastName), false);
  // Older app versions allowed longer names; shorten them rather than lose the matches that follow.
  const name = tidyName(text(input.name)).slice(0, NAME_MAX).trim();
  if (!name) throw new UserError("Type a name for the new player.");
  const { first, last } = splitName(name);
  if (/^\p{L}\p{M}*\p{L}/u.test(last) && /\p{L}/u.test(first)) return cleanNames(first, last);
  return { firstName: null, lastName: null, name, username: null };
}

const plays = inArray(users.role, PLAYER_ROLES);
const isNamed = (first: string, last: string | null) =>
  and(sql`fold_name(${users.firstName}) = fold_name(${first})`, last ? sql`fold_name(${users.lastName}) = fold_name(${last})` : isNull(users.lastName));
/** Accounts from before 1.8 whose one name is this. */
const isCalled = (name: string) => and(isNull(users.firstName), sql`fold_name(${users.name}) = fold_name(${name})`);

/** Both names, or the one there is. */
export const wholeOf = (who: TypedName) => (who.firstName && who.lastName ? `${who.firstName} ${who.lastName}` : who.name);

/** The one player with exactly this name, or null when there is none, or more than one. */
export function samePerson(tx: Tx, who: TypedName): number | null {
  const { first, last } = splitName(who.name);
  const same = who.firstName
    ? or(isNamed(who.firstName, who.lastName), isCalled(wholeOf(who)))
    : or(isCalled(who.name), isNamed(who.name, null), last ? isNamed(first, last) : undefined);
  const found = tx.select({ id: users.id }).from(users).where(and(plays, same)).limit(2).all();
  return found.length === 1 ? found[0].id : null;
}

/** Players the typed person may already be: the same whole name, or someone known only by that first name. */
export function maybeSamePerson(tx: Tx, who: TypedName) {
  if (!who.firstName) return [];
  return tx
    .select({ id: users.id, name: users.name, username: users.username })
    .from(users)
    .where(and(plays, or(isNamed(who.firstName, who.lastName), isNamed(who.firstName, null), isCalled(who.firstName), isCalled(wholeOf(who)))))
    .all()
    .map((u) => ({ id: u.id, name: u.name, tag: tagOf(u.username, u.id) }));
}

/** A new player without an account, remembered as added by `addedById` (who may then invite them). */
export function insertPlayer(tx: Tx, who: TypedName, addedById: number | null, uid?: string) {
  return tx.insert(users).values({ ...who, role: "player", addedById, ...(uid ? { uid } : {}) }).returning().get().id;
}

export function assertPlayer(tx: Tx, id: number) {
  const u = tx.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, id)).get();
  if (!u) throw new UserError("Player not found.");
  if (!isPlayerRole(u.role)) throw new UserError("Referees and guests cannot play in a match.");
  return u.id;
}

// ---------------------------------------------------------------- live match

export function opCreateMatch(
  tx: Tx,
  actor: Actor,
  input: { uid?: string; player1Id: number; player2Id: number; targetScore: number | null; gameType: unknown; inTurn?: boolean; waitingId?: string },
  now: number,
) {
  const target = input.targetScore;
  if (target !== null && (!Number.isInteger(target) || target < 1 || target > 99)) {
    throw new UserError("Target score must be between 1 and 99.");
  }
  const first = gameType(input.gameType);
  assertPlayer(tx, input.player1Id);
  assertPlayer(tx, input.player2Id);
  if (input.player1Id === input.player2Id) throw new UserError("Pick two different players.");
  const one = choicesOf(tx, input.player1Id), two = choicesOf(tx, input.player2Id);
  const m = tx
    .insert(matches)
    .values({
      ...(input.uid ? { uid: input.uid } : {}),
      player1Id: input.player1Id,
      player2Id: input.player2Id,
      targetScore: target,
      startedAt: new Date(now),
      roundStartedAt: new Date(now),
      nextGameType: first,
      inTurn: input.inTurn === true,
      createdById: actor.id,
      ...ruleColumns(one, two),
    })
    .returning()
    .get();
  const ask = [
    ...(one.askJoin ? [input.player1Id] : []),
    ...(two.askJoin ? [input.player2Id] : []),
  ].filter((id) => id !== actor.id);
  if (ask.length) askPlayers(tx, m, { id: input.waitingId, kind: "join", at: now, by: actor.id, ask });
  return m.id;
}

/** What a player wants to be asked. Someone without an account, or a guest, could never answer. */
export function choicesOf(tx: Tx, id: number) {
  const u = tx
    .select({ askJoin: users.askJoin, askFinal: users.askFinal, askPoints: users.askPoints, askMatch: users.askMatch, hash: users.passwordHash, role: users.role })
    .from(users)
    .where(eq(users.id, id))
    .get();
  return u?.hash && u.role !== "guest" ? u : NO_CHOICES;
}

/** The two players' rules as a match keeps them. */
function ruleColumns(one: ApprovalChoices, two: ApprovalChoices) {
  const rules1 = rulesFor(one, two), rules2 = rulesFor(two, one);
  return { player1AskPoints: rules1.points, player2AskPoints: rules2.points, player1AskFinal: rules1.final, player2AskFinal: rules2.final };
}

/** Gives a match the rules its players' choices make now. */
export function refreshRules(tx: Tx, m: Match): Match {
  const rules = ruleColumns(choicesOf(tx, m.player1Id), choicesOf(tx, m.player2Id));
  return tx.update(matches).set(rules).where(eq(matches.id, m.id)).returning().get();
}

/** The same for every match someone is in that is still going, or has an open question. */
export function refreshRulesOf(tx: Tx, userId: number): Match[] {
  return tx
    .select()
    .from(matches)
    .where(and(or(eq(matches.player1Id, userId), eq(matches.player2Id, userId)), or(eq(matches.status, "active"), isNotNull(matches.waiting))))
    .all()
    .map((m) => refreshRules(tx, m));
}

/**
 * Someone changed what they want to be asked, or can no longer answer: their live matches follow. A question they
 * would no longer get counts as agreed by them. Only by them: an opponent who uses the same rules keeps a question
 * already put to them, or whoever entered a point could switch it through. A request to join stays too, as that
 * match has not started. `before`: their choices until now.
 */
export function opChoicesChanged(tx: Tx, userId: number, before: ApprovalChoices, now: number) {
  const mine = choicesOf(tx, userId);
  for (const m of refreshRulesOf(tx, userId)) {
    const w = openWaiting(m);
    if (!w || w.kind === "join" || !w.ask.includes(userId)) continue;
    const old = w.kind === "undo" || w.kind === "edit"
      ? (tx.select().from(rounds).where(and(eq(rounds.matchId, m.id), eq(rounds.uid, w.roundUid ?? ""))).get() ?? null)
      : null;
    const next = w.kind === "round" || w.kind === "edit" ? { winnerId: w.winnerId!, points: w.points! } : null;
    // A question that came from the opponent's settings stays while they still go by those.
    const first = m.player1Id === userId;
    const points = (first ? m.player1AskPoints : m.player2AskPoints) || (mine.askMatch && !before.askPoints);
    const final = (first ? m.player1AskFinal : m.player2AskFinal) || (mine.askMatch && !before.askFinal);
    const rules = first ? { ...m, player1AskPoints: points, player1AskFinal: final } : { ...m, player2AskPoints: points, player2AskFinal: final };
    if (mustAgree(rules, worseFor(m, old, next), isFinal(w), w.by).includes(userId)) continue;
    const ask = w.ask.filter((id) => id !== userId);
    if (ask.length) setWaiting(tx, m, { ...w, ask });
    else applyWaiting(tx, m, w, now);
  }
}

/**
 * Another match with the same players, target and first game. When the two already have a match on (a second phone
 * asked for the rematch too), that one is the answer.
 */
export function opRematch(tx: Tx, actor: Actor, matchId: number, now: number) {
  const m = loadMatch(tx, matchId);
  const pair = [m.player1Id, m.player2Id];
  const live = tx
    .select()
    .from(matches)
    .where(and(eq(matches.status, "active"), inArray(matches.player1Id, pair), inArray(matches.player2Id, pair)))
    .all()
    // Not one that is over but for the final score, nor one that was turned down.
    .find((x) => {
      const w = parseWaiting(x.waiting);
      return !w || (w.closedAt ? w.kind !== "join" : !isFinal(w));
    });
  if (live) return live.id;
  const first = tx.select().from(rounds).where(eq(rounds.matchId, matchId)).orderBy(asc(rounds.roundNumber)).get();
  return opCreateMatch(
    tx,
    actor,
    { player1Id: m.player1Id, player2Id: m.player2Id, targetScore: m.targetScore, gameType: first?.gameType ?? "portes", inTurn: m.inTurn },
    now,
  );
}

export function opLogRound(
  tx: Tx,
  actor: Actor,
  input: { matchId: number; uid?: string; winnerId: number; points: unknown; gameType: unknown; expectedRounds: number; waitingId?: string },
  now: number,
) {
  const pts = points(input.points);
  const game = gameType(input.gameType);
  const loaded = loadMatch(tx, input.matchId);
  if (loaded.status !== "active") throw new UserError("This match is already finished.");
  assertNothingWaiting(loaded);
  if (loaded.roundsPlayed !== input.expectedRounds) {
    throw new UserError("Someone else just logged a round. The board has been refreshed.");
  }
  assertPlayerOf(loaded, input.winnerId);

  const m = settleClock(tx, loaded, now);
  const round = { winnerId: input.winnerId, points: pts, gameType: game, roundPausedMs: m.roundPausedMs };
  const score = pts + (input.winnerId === m.player1Id ? m.player1Score : m.player2Score);
  const ends = !!m.targetScore && Math.max(score, m.player1Score, m.player2Score) >= m.targetScore;
  const ask = mustAgree(m, worseFor(m, null, round), ends, actor.id);
  if (ask.length) {
    askPlayers(tx, m, { id: input.waitingId, kind: "round", at: now, by: actor.id, ask, ...round, roundUid: input.uid ?? newId(), ends });
  } else {
    enterRound(tx, m, { ...round, uid: input.uid, at: now });
  }
}

/** Adds the round that ended at `at`, and finishes the match when that was the last one. */
function enterRound(
  tx: Tx,
  m: Match,
  r: { uid?: string; winnerId: number; points: number; gameType: GameType; at: number; roundPausedMs: number; ends?: boolean },
) {
  tx.insert(rounds)
    .values({
      ...(r.uid ? { uid: r.uid } : {}),
      matchId: m.id,
      roundNumber: m.roundsPlayed + 1,
      gameType: r.gameType,
      winnerId: r.winnerId,
      points: r.points,
      startedAt: m.roundStartedAt,
      endedAt: new Date(r.at),
      durationSeconds: Math.round(Math.max(0, r.at - m.roundStartedAt.getTime() - r.roundPausedMs) / 1000),
    })
    .run();

  // The end of this round is the start of the next.
  tx.update(matches)
    .set({
      roundStartedAt: new Date(r.at),
      // Pauses since then, while the round waited to be approved, belong to the next one.
      roundPausedMs: Math.max(0, m.roundPausedMs - r.roundPausedMs),
      // The next in turn after what was played, or else Portes; the players switch it when they play something else.
      nextGameType: m.inTurn ? gameAfter(r.gameType) : "portes",
      waiting: null,
    })
    .where(eq(matches.id, m.id))
    .run();

  const updated = recomputeMatch(tx, m.id)!;
  const target = updated.targetScore;
  if (r.ends || (target && Math.max(updated.player1Score, updated.player2Score) >= target)) {
    complete(tx, updated, r.at);
    afterEdit(tx, m.id);
  }
}

export function opSetPaused(tx: Tx, matchId: number, paused: boolean, now: number) {
  const m = loadMatch(tx, matchId);
  if (m.status !== "active") throw new UserError("This match is already finished.");
  const w = parseWaiting(m.waiting);
  if (w && stopsClock(w)) assertNothingWaiting(m);
  if (paused && !m.pausedAt) {
    tx.update(matches).set({ pausedAt: new Date(now) }).where(eq(matches.id, m.id)).run();
  } else if (!paused && m.pausedAt) {
    const gap = Math.max(0, now - m.pausedAt.getTime());
    tx.update(matches)
      .set({ pausedAt: null, pausedMs: m.pausedMs + gap, roundPausedMs: m.roundPausedMs + gap })
      .where(eq(matches.id, m.id))
      .run();
  }
}

/** What the next round is played as, and (when given) whether the games take turns from there. */
export function opSetNextGame(tx: Tx, matchId: number, game: unknown, inTurn?: unknown) {
  const g = gameType(game);
  assertNothingWaiting(loadMatch(tx, matchId));
  tx.update(matches)
    .set({ nextGameType: g, ...(typeof inTurn === "boolean" ? { inTurn } : {}) })
    .where(and(eq(matches.id, matchId), eq(matches.status, "active")))
    .run();
}

/**
 * Ends the match now. A level score is a draw. A match with no rounds is
 * simply discarded, since there is nothing to keep. Returns true if discarded.
 */
export function opFinishMatch(tx: Tx, actor: Actor, matchId: number, now: number, waitingId?: string) {
  const m = loadMatch(tx, matchId);
  if (m.status !== "active") throw new UserError("This match is already finished.");
  assertNothingWaiting(m);
  if (m.roundsPlayed === 0) {
    tx.delete(matches).where(eq(matches.id, m.id)).run();
    return true;
  }
  const ask = mustAgree(m, [], true, actor.id);
  if (ask.length) {
    askPlayers(tx, settleClock(tx, m, now), { id: waitingId, kind: "finish", at: now, by: actor.id, ask });
    return false;
  }
  complete(tx, m, now);
  afterEdit(tx, m.id);
  return false;
}

/** Undo for a mis-tap: removes the latest round, re-opening a match it just finished. */
export function opUndoLastRound(tx: Tx, actor: Actor, matchId: number, expectedRounds: number, now: number, waitingId?: string) {
  const m = loadMatch(tx, matchId);
  assertNothingWaiting(m);
  if (m.roundsPlayed !== expectedRounds || m.roundsPlayed === 0) {
    throw new UserError("The rounds changed in the meantime. The board has been refreshed.");
  }
  if (m.status === "completed") {
    const recent = m.endedAt && now - m.endedAt.getTime() < UNDO_WINDOW_MS;
    if (!recent && !isAdmin(actor)) throw new UserError("Too late to undo; ask an admin.");
  }
  const last = tx.select().from(rounds).where(eq(rounds.matchId, m.id)).orderBy(desc(rounds.roundNumber)).get()!;
  // A finished match does not follow its players' choices; taking it up again does.
  askOrTakeBack(tx, actor, m.status === "completed" ? refreshRules(tx, m) : m, last, now, waitingId);
}

/** Removes a round, unless the player who loses its points wants to be asked first. */
function askOrTakeBack(tx: Tx, actor: Actor, m: Match, r: Round, now: number, waitingId?: string) {
  const ask = mustAgree(m, worseFor(m, r, null), false, actor.id);
  if (ask.length) askPlayers(tx, m, { id: waitingId, kind: "undo", at: now, by: actor.id, ask, roundUid: r.uid! });
  else takeBack(tx, m, r, now);
}

function takeBack(tx: Tx, m: Match, r: Round, now: number) {
  removeRound(tx, r, m.status === "completed" ? reopen(tx, m, now) : m);
  setWaiting(tx, m, null);
  afterEdit(tx, m.id);
}

/** Takes back a Finish tapped by mistake: the match continues with all its rounds. */
export function opResumeMatch(tx: Tx, actor: Actor, matchId: number, now: number) {
  const m = loadMatch(tx, matchId);
  if (m.status !== "completed") throw new UserError("This match is still going.");
  assertNothingWaiting(m);
  const recent = m.endedAt && now - m.endedAt.getTime() < UNDO_WINDOW_MS;
  if (!recent && !isAdmin(actor)) throw new UserError("Too late to resume; ask an admin.");
  reopen(tx, m, now);
  afterEdit(tx, m.id);
}

/** Continues a finished "first to N" match to a higher target; the break counts as a pause. */
export function opExtendMatch(tx: Tx, actor: Actor, matchId: number, newTarget: number, now: number) {
  const m = loadMatch(tx, matchId);
  if (m.status !== "completed" || !m.targetScore) {
    throw new UserError("Only a finished match with a target can be extended.");
  }
  assertNothingWaiting(m);
  const recent = m.endedAt && now - m.endedAt.getTime() < EXTEND_WINDOW_MS;
  if (!recent && !isAdmin(actor)) throw new UserError("Too late to extend this match; start a new one.");
  const leading = Math.max(m.player1Score, m.player2Score);
  if (!Number.isInteger(newTarget) || newTarget <= leading || newTarget > 99) {
    throw new UserError(`The new target must be more than ${leading} (and at most 99).`);
  }
  reopen(tx, m, now);
  tx.update(matches).set({ targetScore: newTarget }).where(eq(matches.id, m.id)).run();
  afterEdit(tx, m.id);
}

// ---------------------------------------------------------------- round corrections

/** Edits a round; only admins may change its duration. Returns the match id. */
export function opUpdateRound(
  tx: Tx,
  actor: Actor,
  input: { roundId: number; winnerId: number; points: unknown; gameType: unknown; durationSeconds?: number | null; waitingId?: string },
  now: number,
) {
  const pts = points(input.points);
  const game = gameType(input.gameType);
  const r = loadRound(tx, input.roundId);
  const m = loadMatch(tx, r.matchId);
  assertCanEdit(actor, m);
  assertNothingWaiting(m);
  assertPlayerOf(m, input.winnerId);
  const editDuration = isAdmin(actor) && input.durationSeconds != null;
  if (editDuration && (!Number.isInteger(input.durationSeconds) || input.durationSeconds! < 0)) {
    throw new UserError("Check the round duration.");
  }
  const next = { winnerId: input.winnerId, points: pts, gameType: game, durationSeconds: editDuration ? input.durationSeconds : null };
  // A finished match is an admin's correction, which nobody is asked about.
  const ask = m.status === "active" ? mustAgree(m, worseFor(m, r, next), false, actor.id) : [];
  if (ask.length) askPlayers(tx, m, { id: input.waitingId, kind: "edit", at: now, by: actor.id, ask, roundUid: r.uid!, ...next });
  else changeRound(tx, r, next);
  return m.id;
}

function changeRound(tx: Tx, r: Round, next: { winnerId: number; points: number; gameType: GameType; durationSeconds?: number | null }) {
  const { durationSeconds, ...rest } = next;
  tx.update(rounds)
    .set({ ...rest, ...(durationSeconds != null ? { durationSeconds } : {}) })
    .where(eq(rounds.id, r.id))
    .run();
  afterEdit(tx, r.matchId);
}

/** Deletes a round. Returns the match id. */
export function opDeleteRound(tx: Tx, actor: Actor, roundId: number, now: number, waitingId?: string) {
  const r = loadRound(tx, roundId);
  const m = loadMatch(tx, r.matchId);
  assertCanEdit(actor, m);
  assertNothingWaiting(m);
  if (m.status === "active") {
    askOrTakeBack(tx, actor, m, r, now, waitingId);
  } else {
    removeRound(tx, r, m);
    afterEdit(tx, m.id);
  }
  return m.id;
}

// ---------------------------------------------------------------- admin overrides

/** Inserts a missed round at `position` (default: last), moving later rounds up. */
export function opAddRound(
  tx: Tx,
  input: {
    matchId: number;
    uid?: string;
    position: number | null;
    winnerId: number;
    points: unknown;
    gameType: unknown;
    durationSeconds: number;
  },
  now: number,
) {
  const pts = points(input.points);
  const game = gameType(input.gameType);
  const m = loadMatch(tx, input.matchId);
  assertNothingWaiting(m);
  assertPlayerOf(m, input.winnerId);
  if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 0) {
    throw new UserError("Check the round duration.");
  }
  const list = tx.select().from(rounds).where(eq(rounds.matchId, m.id)).orderBy(asc(rounds.roundNumber)).all();
  const number = input.position ?? list.length + 1;
  if (number < 1 || number > list.length + 1) {
    throw new UserError(`The round number must be between 1 and ${list.length + 1}.`);
  }
  // Make room: the round at this position and every later one move up by one.
  // Two passes, so the unique (match, number) index never sees a clash.
  const later = list.filter((r) => r.roundNumber >= number);
  for (const r of later) {
    tx.update(rounds).set({ roundNumber: -r.roundNumber }).where(eq(rounds.id, r.id)).run();
  }
  for (const r of later) {
    tx.update(rounds).set({ roundNumber: r.roundNumber + 1 }).where(eq(rounds.id, r.id)).run();
  }
  // A slot in time between its neighbours, so time-ordered views stay sensible.
  const before = list.find((r) => r.roundNumber === number - 1);
  const at = later[0]?.startedAt ?? before?.endedAt ?? m.endedAt ?? new Date(now);
  tx.insert(rounds)
    .values({
      ...(input.uid ? { uid: input.uid } : {}),
      matchId: m.id,
      roundNumber: number,
      gameType: game,
      winnerId: input.winnerId,
      points: pts,
      startedAt: at,
      endedAt: at,
      durationSeconds: input.durationSeconds,
    })
    .run();
  // The missed round's time was never counted, so it joins the match's playing time.
  if (m.status === "completed" && m.durationSeconds !== null) {
    tx.update(matches)
      .set({ durationSeconds: m.durationSeconds + input.durationSeconds })
      .where(eq(matches.id, m.id))
      .run();
  }
  afterEdit(tx, m.id);
}

export function opUpdateMatch(
  tx: Tx,
  input: {
    matchId: number;
    startedAt: Date;
    endedAt: Date | null;
    durationSeconds: number;
    targetScore: number | null;
  },
) {
  if (input.endedAt && input.endedAt < input.startedAt) throw new UserError("End time is before the start time.");
  const target = input.targetScore;
  if (target !== null && (!Number.isInteger(target) || target < 1 || target > 99)) {
    throw new UserError("Target score must be between 1 and 99.");
  }
  if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 0) {
    throw new UserError("Check the playing time.");
  }
  if (Number.isNaN(input.startedAt.getTime()) || (input.endedAt && Number.isNaN(input.endedAt.getTime()))) {
    throw new UserError("Start time is not a valid date.");
  }
  const m = loadMatch(tx, input.matchId);
  assertNothingWaiting(m);
  const completed = m.status === "completed";
  if (completed && !input.endedAt) throw new UserError("A finished match needs an end time.");
  tx.update(matches)
    .set({
      startedAt: input.startedAt,
      targetScore: input.targetScore,
      ...(completed ? { endedAt: input.endedAt, durationSeconds: input.durationSeconds } : {}),
    })
    .where(eq(matches.id, m.id))
    .run();
  afterEdit(tx, m.id);
}

export function opDeleteMatch(tx: Tx, matchId: number) {
  const m = loadMatch(tx, matchId);
  tx.delete(matches).where(eq(matches.id, m.id)).run();
  recomputePair(tx, m.player1Id, m.player2Id);
}

/** Re-opens a finished match so play can continue, with a fresh round clock. */
export function opReopenMatch(tx: Tx, matchId: number, now: number) {
  const m = loadMatch(tx, matchId);
  if (m.status !== "completed") throw new UserError("Match is not finished.");
  assertNothingWaiting(m);
  reopen(tx, m, now);
  tx.update(matches)
    .set({ roundStartedAt: new Date(now), roundPausedMs: 0 })
    .where(eq(matches.id, m.id))
    .run();
  afterEdit(tx, m.id);
}

/**
 * Records a match played without the app. Rounds are laid end to end from the
 * start time, and the playing time is the sum of their durations.
 */
export function opAddPastMatch(
  tx: Tx,
  actor: Actor,
  input: {
    uid?: string;
    player1Id: number;
    player2Id: number;
    targetScore: number | null;
    startedAt: Date;
    endedAt: Date | null;
    rounds: { uid?: string; winner: 1 | 2; points: unknown; gameType: unknown; durationSeconds: number }[];
  },
  now: number,
) {
  if (input.rounds.length === 0) throw new UserError("Add at least one round.");
  const roundRows = input.rounds.map((r, i) => {
    if (r.winner !== 1 && r.winner !== 2) throw new UserError(`Round ${i + 1}: pick the winner.`);
    if (!Number.isInteger(r.durationSeconds) || r.durationSeconds < 0 || r.durationSeconds > 24 * 3600) {
      throw new UserError(`Round ${i + 1}: check the duration.`);
    }
    return { uid: r.uid, winner: r.winner, points: points(r.points), gameType: gameType(r.gameType), durationSeconds: r.durationSeconds };
  });
  const start = input.startedAt;
  const playingSeconds = roundRows.reduce((n, r) => n + r.durationSeconds, 0);
  const end = input.endedAt ?? new Date(start.getTime() + playingSeconds * 1000);
  if (end.getTime() < start.getTime() + playingSeconds * 1000) {
    throw new UserError("The end time is earlier than the start plus the rounds' playing time.");
  }
  if (end.getTime() > now + 60_000) throw new UserError("A past match cannot end in the future.");
  const target = input.targetScore;
  if (target !== null && (!Number.isInteger(target) || target < 1 || target > 99)) {
    throw new UserError("Target score must be between 1 and 99.");
  }
  const p1 = assertPlayer(tx, input.player1Id);
  const p2 = assertPlayer(tx, input.player2Id);
  if (p1 === p2) throw new UserError("Pick two different players.");

  const id = tx
    .insert(matches)
    .values({
      ...(input.uid ? { uid: input.uid } : {}),
      player1Id: p1,
      player2Id: p2,
      status: "completed",
      targetScore: target,
      startedAt: start,
      endedAt: end,
      durationSeconds: playingSeconds,
      roundStartedAt: end,
      createdById: actor.id,
    })
    .returning()
    .get().id;
  let t = start.getTime();
  roundRows.forEach((r, i) => {
    tx.insert(rounds)
      .values({
        ...(r.uid ? { uid: r.uid } : {}),
        matchId: id,
        roundNumber: i + 1,
        gameType: r.gameType,
        winnerId: r.winner === 1 ? p1 : p2,
        points: r.points,
        startedAt: new Date(t),
        endedAt: new Date(t + r.durationSeconds * 1000),
        durationSeconds: r.durationSeconds,
      })
      .run();
    t += r.durationSeconds * 1000;
  });
  afterEdit(tx, id);
  return id;
}
