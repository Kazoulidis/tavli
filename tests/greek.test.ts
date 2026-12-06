import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { GREEK, GREEK_PATTERNS } from "../src/lib/greek.ts";

// Every English text the website shows has Greek (see src/lib/i18n.ts), and the Greek keeps the values.

const root = path.resolve(import.meta.dirname, "..", "src");
const files = fs
  .readdirSync(root, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.(ts|tsx)$/.test(f) && !/(^|[\\/])(greek|i18n)\.ts$/.test(f) && !f.endsWith(".test.ts"))
  .map((f) => fs.readFileSync(path.join(root, f), "utf8"));

const STR = String.raw`"((?:[^"\\]|\\.)*)"`;
const unescape = (s: string) => s.replace(/\\(.)/g, "$1");
const translated = (s: string) => s in GREEK || GREEK_PATTERNS.some(([re]) => re.test(s));

function keys() {
  const found = new Set<string>();
  for (const src of files) {
    // t("…"), N_("…") (a text that reaches t() later through a variable) and t.plural(n, "one", "many")
    for (const m of src.matchAll(new RegExp(String.raw`\b(?:t|N_)\(\s*${STR}`, "g"))) found.add(unescape(m[1]));
    for (const m of src.matchAll(new RegExp(String.raw`\bt\.plural\([^,]+,\s*${STR}(?:,\s*${STR})?`, "g"))) {
      found.add(unescape(m[1]));
      found.add(m[2] !== undefined ? unescape(m[2]) : unescape(m[1]) + "s");
    }
    // Error messages the forms show through t(state.error); those with ${…} need a GREEK_PATTERNS entry.
    for (const m of src.matchAll(new RegExp(String.raw`new (?:UserError|AuthError|BackupError)\(\s*${STR}`, "g"))) {
      found.add(unescape(m[1]));
    }
  }
  return found;
}

test("every website text has Greek", () => {
  const all = keys();
  assert.ok(all.size > 300, `scan found only ${all.size} texts; has the code layout changed?`);
  const missing = [...all].filter((k) => !translated(k));
  assert.deepEqual(missing, [], "No Greek for:\n" + missing.join("\n"));
});

test("the Greek keeps every placeholder", () => {
  const ph = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort().join();
  const broken = Object.entries(GREEK).filter(([en, el]) => ph(en) !== ph(el));
  assert.deepEqual(broken, []);
});
