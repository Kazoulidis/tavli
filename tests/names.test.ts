import { test } from "node:test";
import assert from "node:assert/strict";
import { NAME_MAX, foldName, tidyName } from "../src/lib/names.ts";
import { sameSitePath } from "../src/lib/safe-path.ts";

test("display names are trimmed to single spaces", () => {
  assert.equal(tidyName("  Kyra   Maria \t"), "Kyra Maria");
  assert.equal(tidyName("Line\nbreak"), "Line break");
  assert.equal(tidyName(null), "");
  assert.equal(tidyName("   "), "");
});

test("the name limit matches the Android app", () => {
  assert.equal(NAME_MAX, 40);
});

test("names compare without case or accents, Greek included", () => {
  assert.equal(foldName("ΜΑΡΙΑ"), foldName("Μαρία"));
  assert.equal(foldName("ΜΑΡΊΑ"), foldName("μαρια"));
  assert.equal(foldName("ΓΙΩΡΓΟΣ"), foldName("Γιώργος"));
  assert.equal(foldName("José"), foldName("JOSE"));
  assert.notEqual(foldName("Μαρία"), foldName("Μαρίνα"));
});

test("after sign-in, only paths on this site are followed", () => {
  assert.equal(sameSitePath("/players/4?range=year#elo"), "/players/4?range=year#elo");
  assert.equal(sameSitePath("/"), "/");
  for (const bad of ["//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example", "evil", ""]) {
    assert.equal(sameSitePath(bad), "/", JSON.stringify(bad));
  }
});
