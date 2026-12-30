import test from "node:test";
import assert from "node:assert/strict";
import { mustAgree, NO_CHOICES, openWaiting, rulesFor, worseFor } from "../src/lib/approvals.ts";

const points = { ...NO_CHOICES, askPoints: true };
const final = { ...NO_CHOICES, askFinal: true };
const same = { ...NO_CHOICES, askMatch: true };
const match = (a: { points: boolean; final: boolean }, b: { points: boolean; final: boolean }) => ({
  player1Id: 1, player2Id: 2, player1AskPoints: a.points, player2AskPoints: b.points, player1AskFinal: a.final, player2AskFinal: b.final,
});

test("nothing is asked unless someone wants it, and the opponent's choices only count with the fourth one on", () => {
  assert.deepEqual(rulesFor(NO_CHOICES, { ...points, askFinal: true }), { points: false, final: false });
  assert.deepEqual(rulesFor(same, points), { points: true, final: false });
  assert.deepEqual(rulesFor(same, final), { points: false, final: true });
  // Both follow the other, and neither asks for anything.
  assert.deepEqual(rulesFor(same, same), { points: false, final: false });
  // Being asked to join is each person's own business.
  assert.deepEqual(rulesFor(same, { ...NO_CHOICES, askJoin: true }), { points: false, final: false });
});

test("a change is bad for whoever ends up further behind", () => {
  const m = { player1Id: 1, player2Id: 2 };
  const r = (winnerId: number, points: number) => ({ winnerId, points });
  assert.deepEqual(worseFor(m, null, r(1, 2)), [2]);
  assert.deepEqual(worseFor(m, r(1, 1), null), [1]);
  assert.deepEqual(worseFor(m, r(1, 1), r(1, 3)), [2]);
  assert.deepEqual(worseFor(m, r(1, 1), r(2, 1)), [1]);
  assert.deepEqual(worseFor(m, r(2, 2), r(2, 2)), []);
});

test("who must agree: the player it is bad for, anyone who approves final scores, never whoever enters it", () => {
  const both = match({ points: true, final: true }, { points: true, final: true });
  assert.deepEqual(mustAgree(both, [2], false, 1), [2]);
  assert.deepEqual(mustAgree(both, [2], false, 2), []); // their own entry is their approval
  assert.deepEqual(mustAgree(both, [2], true, 2), [1]);
  assert.deepEqual(mustAgree(both, [2], true, 9), [1, 2]); // a referee
  assert.deepEqual(mustAgree(match({ points: false, final: false }, { points: false, final: true }), [2], false, 1), []);
  assert.deepEqual(mustAgree(both, [], true, null), [1, 2]); // left open for an hour
});

test("an answered question no longer waits", () => {
  const w = { id: "x", kind: "round", at: 1, asked: 1, by: 1, ask: [2] };
  assert.equal(openWaiting({ waiting: JSON.stringify(w) })?.id, "x");
  assert.equal(openWaiting({ waiting: JSON.stringify({ ...w, closedAt: 5 }) }), null);
  assert.equal(openWaiting({ waiting: null }), null);
});
