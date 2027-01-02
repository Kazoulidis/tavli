import { test } from "node:test";
import assert from "node:assert/strict";
import { GAME_TYPES, gameAfter } from "../src/lib/constants.ts";
import { roundRows } from "../src/lib/result-card.ts";

test("the games take turns and begin again", () => {
  assert.deepEqual([...GAME_TYPES].map(gameAfter), ["plakoto", "fevga", "portes"]);
});

test("the result picture has at most 12 rounds in a row, in even rows", () => {
  assert.deepEqual([0, 1, 12, 13, 25].map((n) => Object.values(roundRows(n))), [[0, 0], [1, 1], [1, 12], [2, 7], [3, 9]]);
});
