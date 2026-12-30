import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computeElo, computeGameElo, eloDelta, expectedScore, lengthWeight, matchScore, pointShare, type EloMatch } from "./elo.ts";

const m = (uid: string, player1: string, player2: string, score1: number, score2: number, endedAt: number): EloMatch<string> => ({
  uid, player1, player2, score1, score2, endedAt,
});

test("two newcomers: a whitewash moves them 20 each, at the faster K", () => {
  const { players, matches } = computeElo([m("x", "a", "b", 5, 0, 1)]);
  assert.equal(players.get("a")!.rating, 1520); // 1500 + 40 × (1 − 0.5)
  assert.equal(players.get("b")!.rating, 1480);
  assert.deepEqual(matches.get("x")!.get("b"), { before: 1500, after: 1480 });
  assert.equal(eloDelta(matches.get("x")!.get("a")!), "+20");
  assert.equal(eloDelta(matches.get("x")!.get("b")!), "−20");
});

test("a draw between equals changes nothing; against a stronger player it gains", () => {
  assert.equal(computeElo([m("x", "a", "b", 3, 3, 1)]).players.get("a")!.rating, 1500);
  const { players } = computeElo([m("1", "a", "c", 5, 0, 1), m("2", "a", "b", 3, 3, 2)]);
  assert.ok(players.get("b")!.rating > 1500, "drawing the higher-rated player gains rating");
});

test("an upset moves ratings more than an expected win", () => {
  const base = [m("1", "a", "c", 5, 0, 1), m("2", "a", "c", 5, 0, 2)]; // a is now well above b
  const expected = computeElo([...base, m("3", "a", "b", 5, 0, 3)]).matches.get("3")!.get("b")!;
  const upset = computeElo([...base, m("3", "a", "b", 0, 5, 3)]).matches.get("3")!.get("b")!;
  assert.ok(upset.after - upset.before > expected.before - expected.after);
});

test("K drops from 40 to 20 after a player's 10th match", () => {
  const list = Array.from({ length: 11 }, (_, i) => m(`m${i}`, "a", `new${i}`, 5, 0, i));
  const { matches } = computeElo(list);
  const tenth = matches.get("m9")!.get("a")!, eleventh = matches.get("m10")!.get("a")!;
  const k = (c: { before: number; after: number }) => (c.after - c.before) / (1 - expectedScore(c.before, 1500));
  assert.ok(Math.abs(k(tenth) - 40) < 1e-9);
  assert.ok(Math.abs(k(eleventh) - 20) < 1e-9);
});

test("a match scores half the result and half the point share", () => {
  assert.equal(matchScore(5, 0), 1);
  assert.ok(Math.abs(matchScore(5, 4) - (1 + 5 / 9) / 2) < 1e-12); // ≈ 0.78: a win stays a win
  assert.ok(Math.abs(matchScore(4, 5) - (4 / 9) / 2) < 1e-12); // ≈ 0.22
  assert.equal(matchScore(3, 3), 0.5);
  assert.equal(matchScore(0, 0), 0.5);
  assert.equal(pointShare(0, 0), 0.5);
  // The margin still counts: 5–4 moves the ratings less than 5–0.
  const close = computeElo([m("x", "a", "b", 5, 4, 1)]).players.get("a")!.rating;
  const wide = computeElo([m("x", "a", "b", 5, 0, 1)]).players.get("a")!.rating;
  // 9 points played weigh √(9/5) ≈ 1.34: 1500 + 40 × 1.34 × (0.78 − 0.5) ≈ 1514.9
  assert.ok(Math.abs(close - (1500 + 40 * Math.sqrt(9 / 5) * ((1 + 5 / 9) / 2 - 0.5))) < 1e-9);
  assert.ok(close > 1500 && close < wide);
  assert.equal(wide, 1520);
});

test("gammons and backgammons raise the score: the same rounds won with doubles beat single wins", () => {
  // Three rounds won to two in both: single wins make 3–2, a gammon and a backgammon among them make 6–2.
  assert.ok(matchScore(6, 2) > matchScore(3, 2));
  const singles = computeElo([m("x", "a", "b", 3, 2, 1)]).players.get("a")!.rating;
  const doubles = computeElo([m("x", "a", "b", 6, 2, 1)]).players.get("a")!.rating;
  assert.ok(doubles > singles);
});

test("the rating gap counts: beating a stronger player gains more than beating a weaker one", () => {
  // s is pushed up and w down by earlier matches against others; then newcomer a beats each 5–3.
  const setup = [m("1", "s", "x", 5, 0, 1), m("2", "s", "y", 5, 0, 2), m("3", "z", "w", 5, 0, 3), m("4", "v", "w", 5, 0, 4)];
  const vsStrong = computeElo([...setup, m("9", "a", "s", 5, 3, 9)]).matches.get("9")!;
  const vsWeak = computeElo([...setup, m("9", "a", "w", 5, 3, 9)]).matches.get("9")!;
  const gain = (c: { before: number; after: number }) => c.after - c.before;
  assert.ok(gain(vsStrong.get("a")!) > gain(vsWeak.get("a")!));
  // And the stronger player loses more for that defeat than the weaker one does.
  assert.ok(gain(vsStrong.get("s")!) < gain(vsWeak.get("w")!));
});

test("a win never costs rating: when a big favourite scrapes through, nobody's rating moves", () => {
  assert.ok(matchScore(5, 4) > expectedScore(1600, 1500)); // 100 ahead: 0.78 beats the expected 0.64
  assert.ok(matchScore(5, 4) < expectedScore(1750, 1500)); // 250 ahead: expected 0.81
  const many = Array.from({ length: 20 }, (_, i) => m(`a${String(i).padStart(2, "0")}`, "s", "w", 12, 0, i));
  const last = (score1: number, score2: number) => {
    const c = computeElo([...many, m("z", "s", "w", score1, score2, 99)]).matches.get("z")!;
    assert.ok(c.get("s")!.before - c.get("w")!.before > 250);
    return [c.get("s")!.after - c.get("s")!.before, c.get("w")!.after - c.get("w")!.before];
  };
  assert.deepEqual(last(5, 4), [0, 0]);
  assert.ok(last(5, 0)[0] > 0 && last(5, 0)[1] < 0, "a clear win still counts");
  assert.ok(last(4, 4)[0] < 0 && last(4, 4)[1] > 0, "and so does a draw");
  assert.ok(last(4, 5)[0] < 0 && last(4, 5)[1] > 0, "and a defeat");
  // The same with the favourite as the second player.
  const c = computeElo([...many, m("z", "w", "s", 4, 5, 99)]).matches.get("z")!;
  assert.equal(c.get("s")!.after, c.get("s")!.before);
});

test("match length: short matches count less, long ones more, up to twice", () => {
  assert.equal(lengthWeight(5, 0), 1); // the reference length
  assert.ok(Math.abs(lengthWeight(1, 0) - Math.sqrt(1 / 5)) < 1e-12); // ≈ 0.45
  assert.equal(lengthWeight(12, 8), 2); // 20 points played: the cap
  assert.equal(lengthWeight(30, 25), 2); // never more
  assert.equal(lengthWeight(0, 0), 0);
  // Both whitewashes, but a 1–0 moves the ratings far less than a 5–0.
  const short = computeElo([m("x", "a", "b", 1, 0, 1)]).players.get("a")!.rating;
  assert.ok(Math.abs(short - (1500 + 20 * Math.sqrt(1 / 5))) < 1e-9); // ≈ 1508.9, against 1520 for 5–0
});

test("a match nobody scored in changes nothing, even between unequal players", () => {
  const base = [m("1", "a", "c", 5, 0, 1)]; // a is now above b
  const after = computeElo([...base, m("2", "a", "b", 0, 0, 2)]);
  assert.equal(after.matches.get("2")!.get("a")!.after, after.matches.get("2")!.get("a")!.before);
  assert.equal(after.players.get("b")!.played, 1, "it still counts as a match played");
});

test("order comes from end time, not list order; same-moment ties go by uid", () => {
  const a = computeElo([m("2", "a", "b", 2, 5, 5), m("1", "a", "b", 5, 1, 5), m("0", "a", "b", 5, 3, 1)]);
  const b = computeElo([m("0", "a", "b", 5, 3, 1), m("1", "a", "b", 5, 1, 5), m("2", "a", "b", 2, 5, 5)]);
  assert.deepEqual(a.players, b.players);
  assert.deepEqual(a.players.get("a")!.history.map((h) => h.matchUid), ["0", "1", "2"]);
});

test("matches the shared fixture the Android app is also checked against", () => {
  const file = path.resolve(import.meta.dirname, "../../tests/fixtures/elo-cases.json");
  const fx = JSON.parse(fs.readFileSync(file, "utf8"));
  const { players, matches } = computeElo<string>([...fx.matches].reverse());
  for (const [id, want] of Object.entries<{ rating: number; peak: number; played: number }>(fx.players)) {
    const got = players.get(id)!;
    assert.ok(Math.abs(got.rating - want.rating) < 1e-9, `${id} rating`);
    assert.ok(Math.abs(got.peak - want.peak) < 1e-9, `${id} peak`);
    assert.equal(got.played, want.played);
  }
  for (const [uid, sides] of Object.entries<Record<string, { before: number; after: number }>>(fx.changes)) {
    for (const [id, want] of Object.entries(sides)) {
      assert.ok(Math.abs(matches.get(uid)!.get(id)!.after - want.after) < 1e-9, `${uid} ${id}`);
    }
  }
});

test("per-game ratings: each round counts in its own game, a gammon twice as much", () => {
  const r = (uid: string, game: string, winner: string, points: number) => ({ uid, game, player1: "a", player2: "b", winner, points, endedAt: Number(uid) });
  const games = computeGameElo([r("1", "portes", "a", 1), r("2", "plakoto", "b", 2)]);
  assert.equal(games.get("portes")!.get("a")!.rating, 1508); // 1500 + 16 × 0.5
  assert.equal(games.get("plakoto")!.get("b")!.rating, 1516); // a gammon: 2 × 16 × 0.5
  assert.equal(games.get("plakoto")!.get("a")!.played, 1);
  assert.equal(games.get("fevga"), undefined);
});

test("per-game ratings match the shared fixture", () => {
  const fx = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../tests/fixtures/elo-cases.json"), "utf8"));
  const games = computeGameElo<string, string>([...fx.rounds].reverse());
  for (const [g, table] of Object.entries<Record<string, { rating: number; played: number }>>(fx.games)) {
    for (const [id, want] of Object.entries(table)) {
      const got = games.get(g)!.get(id)!;
      assert.ok(Math.abs(got.rating - want.rating) < 1e-9, `${g} ${id}`);
      assert.equal(got.played, want.played);
    }
  }
});
