/**
 * Elo ratings, replayed from every finished match in the order they ended.
 * Derived data like the other stats: editing or deleting an old match simply
 * changes the replay, so ratings can never drift from the match history.
 *
 * A match's score blends who won with by how much: half is the result (a win
 * 1, a draw 0.5, a loss 0) and half the share of the points (gammons count 2
 * and backgammons 3, so they push it up). A 5–0 win scores 1, a 5–4 win
 * (1 + 5/9) ÷ 2 ≈ 0.78, a 4–5 loss ≈ 0.22. Pure point share made a close win
 * score barely over half, so winning often cost rating; the blend keeps the
 * margin while a win stays a win.
 *
 * The rating moves by K × (score − expected score), where the expected score
 * comes from the rating gap: beating a stronger player gains a lot, beating a
 * weaker one little. A big favourite who scrapes through did worse than
 * expected, but a win never costs rating: then nobody's rating moves.
 * Everyone starts at 1500, and new players move faster (K 40 for their first
 * 10 matches, then 20) so a newcomer reaches their level quickly and settled
 * ratings stay steady.
 *
 * Longer matches say more about skill than short ones, where the dice decide
 * more, so K is also weighted by the match's length (as FIBS does): by
 * √(points played ÷ 5). A 5-point match counts normally, a 1–0 about 45%, a
 * long open-ended match more, up to twice (20 points played), and a match
 * nobody scored in not at all.
 *
 * The Android app has a line-for-line port (domain/Elo.kt); both are checked
 * against tests/fixtures/elo-cases.json, so keep them in step.
 */

export const ELO_START = 1500;
export const ELO_K_NEW = 40;
export const ELO_K = 20;
/** Matches a player plays with the faster K. */
export const ELO_PROVISIONAL = 10;
/** Points played in a match that counts at full K. */
export const ELO_REFERENCE_POINTS = 5;
/** The most a long match can weigh, relative to the reference length. */
export const ELO_MAX_WEIGHT = 2;

/** How much a match counts, by its length: √(points played ÷ 5), at most 2. */
export const lengthWeight = (score1: number, score2: number) =>
  Math.min(ELO_MAX_WEIGHT, Math.sqrt((score1 + score2) / ELO_REFERENCE_POINTS));

/** The winner did so much worse than expected of them that the win would cost rating. */
const winWouldCost = (score1: number, score2: number, expected1: number) =>
  (score1 - score2) * (matchScore(score1, score2) - expected1) < 0;

export type EloMatch<Id> = {
  /** Used only to break ties between matches that ended at the same moment. */
  uid: string;
  player1: Id;
  player2: Id;
  /** Points each player scored in the match. */
  score1: number;
  score2: number;
  endedAt: number;
};

/** Player 1's share of the points (0.5 when nobody scored). */
export const pointShare = (score1: number, score2: number) => (score1 + score2 > 0 ? score1 / (score1 + score2) : 0.5);

/** Player 1's match score: half the result (1, 0.5 or 0), half their share of the points. */
export const matchScore = (score1: number, score2: number) =>
  ((score1 > score2 ? 1 : score1 < score2 ? 0 : 0.5) + pointShare(score1, score2)) / 2;

export type EloChange = { before: number; after: number };

export type EloRating = {
  rating: number;
  peak: number;
  /** Rated (finished) matches. */
  played: number;
  /** Rating after each of the player's matches, oldest first. */
  history: { matchUid: string; at: number; rating: number }[];
};

/** Expected score of a player rated `a` against one rated `b` (100 points ahead ≈ 0.64). */
export const expectedScore = (a: number, b: number) => 1 / (1 + Math.pow(10, (b - a) / 400));

const kFor = (played: number) => (played < ELO_PROVISIONAL ? ELO_K_NEW : ELO_K);

export function computeElo<Id>(list: EloMatch<Id>[]) {
  const ordered = [...list].sort((x, y) => x.endedAt - y.endedAt || (x.uid < y.uid ? -1 : x.uid > y.uid ? 1 : 0));
  const players = new Map<Id, EloRating>();
  /** Per match: each player's rating before and after it. */
  const matches = new Map<string, Map<Id, EloChange>>();
  const get = (id: Id) => {
    let r = players.get(id);
    if (!r) players.set(id, (r = { rating: ELO_START, peak: ELO_START, played: 0, history: [] }));
    return r;
  };

  for (const m of ordered) {
    const a = get(m.player1);
    const b = get(m.player2);
    const scoreA = matchScore(m.score1, m.score2);
    const expectedA = expectedScore(a.rating, b.rating);
    const weight = winWouldCost(m.score1, m.score2, expectedA) ? 0 : lengthWeight(m.score1, m.score2);
    const newA = a.rating + kFor(a.played) * weight * (scoreA - expectedA);
    const newB = b.rating + kFor(b.played) * weight * (1 - scoreA - (1 - expectedA));
    matches.set(
      m.uid,
      new Map([
        [m.player1, { before: a.rating, after: newA }],
        [m.player2, { before: b.rating, after: newB }],
      ]),
    );
    for (const [r, next] of [[a, newA], [b, newB]] as const) {
      r.rating = next;
      r.peak = Math.max(r.peak, next);
      r.played++;
      r.history.push({ matchUid: m.uid, at: m.endedAt, rating: next });
    }
  }
  return { players, matches };
}

// ---------------------------------------------------------------- per game type

/**
 * A rating per game (Portes, Plakoto, Fevga). A match mixes all three, so these
 * are replayed round by round instead: each round is one game of its type, won
 * or lost, and a gammon moves the ratings twice as far as a single win, a
 * backgammon three times. Rounds are many and each is mostly dice, so K is much
 * smaller than for matches (24 and 12 until 1.9.1, which let lucky runs decide).
 */
export const ROUND_K_NEW = 16;
export const ROUND_K = 8;
/** Rounds of one game a player plays with the faster K. */
export const ROUND_PROVISIONAL = 20;

export type EloRound<Id, Game extends string> = {
  uid: string;
  game: Game;
  player1: Id;
  player2: Id;
  winner: Id;
  points: number;
  endedAt: number;
};

export function computeGameElo<Id, Game extends string>(list: EloRound<Id, Game>[]) {
  const ordered = [...list].sort((x, y) => x.endedAt - y.endedAt || (x.uid < y.uid ? -1 : x.uid > y.uid ? 1 : 0));
  const games = new Map<Game, Map<Id, { rating: number; played: number }>>();
  for (const r of ordered) {
    let table = games.get(r.game);
    if (!table) games.set(r.game, (table = new Map()));
    const a = table.get(r.player1) ?? { rating: ELO_START, played: 0 };
    const b = table.get(r.player2) ?? { rating: ELO_START, played: 0 };
    const scoreA = r.winner === r.player1 ? 1 : 0;
    const expectedA = expectedScore(a.rating, b.rating);
    const k = (played: number) => (played < ROUND_PROVISIONAL ? ROUND_K_NEW : ROUND_K) * r.points;
    table.set(r.player1, { rating: a.rating + k(a.played) * (scoreA - expectedA), played: a.played + 1 });
    table.set(r.player2, { rating: b.rating + k(b.played) * (1 - scoreA - (1 - expectedA)), played: b.played + 1 });
  }
  return games;
}

/** Ratings are kept exact and only rounded for display. */
export const eloText = (rating: number) => String(Math.round(rating));

/** Few matches so far, so the rating can still be far off. Shown as "1520?". */
export const isProvisional = (played: number) => played < ELO_PROVISIONAL;

/** "+12" / "−8" / "±0" for a rating change, rounded the way the two ratings are shown. */
export function eloDelta(c: EloChange) {
  const d = Math.round(c.after) - Math.round(c.before);
  return d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "±0";
}
