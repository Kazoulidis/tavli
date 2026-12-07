import { test } from "node:test";
import assert from "node:assert/strict";
import { NAME_MAX, tidyName } from "../src/lib/names.ts";

test("display names are trimmed to single spaces", () => {
  assert.equal(tidyName("  Kyra   Maria \t"), "Kyra Maria");
  assert.equal(tidyName("Line\nbreak"), "Line break");
  assert.equal(tidyName(null), "");
  assert.equal(tidyName("   "), "");
});

test("the name limit matches the Android app", () => {
  assert.equal(NAME_MAX, 40);
});
