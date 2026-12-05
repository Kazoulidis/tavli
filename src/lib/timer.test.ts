import { test } from "node:test";
import assert from "node:assert/strict";
import { matchElapsedMs, roundElapsedMs, settlePause, type TimerState } from "./timer.ts";

const base: TimerState = {
  startedAt: 0,
  endedAt: null,
  pausedAt: null,
  pausedMs: 0,
  roundStartedAt: 0,
  roundPausedMs: 0,
};

test("running clocks count wall time", () => {
  assert.equal(matchElapsedMs(base, 90_000), 90_000);
  assert.equal(roundElapsedMs(base, 90_000), 90_000);
});

test("an open pause freezes both clocks", () => {
  const t = { ...base, pausedAt: 60_000 };
  assert.equal(matchElapsedMs(t, 200_000), 60_000);
  assert.equal(roundElapsedMs(t, 200_000), 60_000);
});

test("a round boundary while paused keeps the next round at zero", () => {
  // Paused at 60s, round logged at 100s while still paused.
  const settled = settlePause({ ...base, pausedAt: 60_000 }, 100_000);
  assert.equal(settled.pausedMs, 40_000);
  const next = { ...settled, roundStartedAt: 100_000, roundPausedMs: 0 };
  assert.equal(roundElapsedMs(next, 130_000), 0); // still paused
  assert.equal(matchElapsedMs(next, 130_000), 60_000);
  // Resume at 130s, look at 150s.
  const resumed = { ...next, pausedAt: null, pausedMs: next.pausedMs + 30_000, roundPausedMs: 30_000 };
  assert.equal(roundElapsedMs(resumed, 150_000), 20_000);
  assert.equal(matchElapsedMs(resumed, 150_000), 80_000);
});

test("a finished match stops counting", () => {
  const t = { ...base, endedAt: 500_000, pausedMs: 100_000 };
  assert.equal(matchElapsedMs(t, 9_999_999), 400_000);
  assert.equal(roundElapsedMs(t, 9_999_999), 0);
});
