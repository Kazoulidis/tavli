import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NAME_MAX, foldName, numberText, parseTag, shortName, splitName, tagOf, tidyName, usernameFrom } from "../src/lib/names.ts";
import { searchByUsername, type PickablePlayer } from "../src/lib/pick-players.ts";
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

// The Android app runs the same cases (NamesTest.kt).
const cases = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "fixtures", "name-cases.json"), "utf8"));

test("usernames are the first name in plain letters", () => {
  for (const [first, username] of Object.entries(cases.usernames)) assert.equal(usernameFrom(first), username, first);
});

test("people are shown by their first name and one letter", () => {
  for (const [first, last, shown] of cases.short) assert.equal(shortName(first, last), shown);
});

test("a name typed as a whole splits at its last word", () => {
  for (const [whole, first, last] of cases.split) assert.deepEqual(splitName(whole), { first, last });
});

test("numbers have five digits and simply grow after that", () => {
  assert.equal(numberText(1), "00001");
  assert.equal(numberText(123456), "123456");
  assert.equal(tagOf("antonis", 1), "Antonis#00001");
  assert.equal(tagOf("old.name", 2), "Old.name#00002");
  assert.equal(tagOf(null, 12), "#00012");
});

test("a typed username may carry its number", () => {
  assert.deepEqual(parseTag("Antonis"), { username: "antonis", number: null });
  assert.deepEqual(parseTag(" antonis#00001 "), { username: "antonis", number: 1 });
  assert.deepEqual(parseTag("ANTONIS#00001"), { username: "antonis", number: 1 });
  assert.deepEqual(parseTag("Αντώνης #12"), { username: "antonis", number: 12 });
  assert.deepEqual(parseTag("old.name_1"), { username: "old.name_1", number: null });
  assert.deepEqual(parseTag(""), { username: "", number: null });
});

test("players are found by username in capitals or not", () => {
  const player = (id: number, username: string): PickablePlayer =>
    ({ id, name: username, publicLastName: null, tag: tagOf(username, id), avatar: null, together: 0, lastMet: 0, me: false });
  const all = [player(1, "antonis"), player(2, "antonis"), player(3, "maria")];
  const found = (typed: string) => searchByUsername(all, typed).map((p) => p.id);
  for (const typed of ["ant", "Ant", "ANTONIS", "Αντώνης", "antonis#"]) assert.deepEqual(found(typed), [1, 2], typed);
  assert.deepEqual(found("Antonis#00002"), [2]);
  assert.deepEqual(found("#3"), [3]);
});
