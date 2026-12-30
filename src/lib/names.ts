/**
 * The rules on people's names, shared by every way a person is created or renamed: registering,
 * invites, the Admin Panel, the Account page, quick-adding a player on New match, and a phone's sync.
 * The Android app has the same rules in domain/Names.kt; tests/fixtures/name-cases.json checks both.
 *
 * Everyone has a first name, and a last name unless an admin made that optional. The last name is private:
 * everywhere else people are shown as "Antonis K.", or as "Antonis" without one. The username is always the
 * first name in plain letters, and the person's number tells two of them apart, as in "Antonis#00001". It is
 * stored in lowercase and shown with a capital; upper and lower case never matter when it is typed.
 */

/** Longest name shown (accounts from before 1.8 have one free display name). */
export const NAME_MAX = 40;
/** Longest first name, and longest last name. */
export const NAME_PART_MAX = 40;

/** Trims a name and collapses runs of spaces, tabs or newlines into one space. */
export function tidyName(value: string | null | undefined) {
  return (value ?? "").trim().replace(/\s+/g, " ");
}

/**
 * The form two names are compared in: lowercase, accents removed. So "ΜΑΡΙΑ", "Μαρία"
 * and "μαρια" are the same (Greek capitals are usually written without accents),
 * as are "Jose" and "José". SQLite's own lower() only folds A–Z, so the database calls
 * this as fold_name() (registered in src/db/index.ts).
 */
export function foldName(value: string) {
  // ς and σ are one letter: "ΓΙΩΡΓΟΣ" lowercases to either, depending on what follows it.
  return value.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().replace(/ς/g, "σ");
}

const TONOS: Record<string, string> = { Ά: "Α", Έ: "Ε", Ή: "Η", Ί: "Ι", Ό: "Ο", Ύ: "Υ", Ώ: "Ω" };

/** "Antonis" and "Kazoulidis" → "Antonis K.": the only form other people see. */
export function shortName(first: string, last: string) {
  const letter = ([...last.normalize("NFC")][0] ?? "").toUpperCase();
  return letter ? `${first} ${TONOS[letter] ?? letter}.` : first;
}

const PAIRS: [RegExp, string][] = [
  [/ου/g, "ou"], [/αι/g, "ai"], [/ει/g, "ei"], [/οι/g, "oi"], [/υι/g, "yi"],
  [/([αεη])υ(?=[θκξπστφχψ]|$)/g, "$1f"], [/([αεη])υ/g, "$1v"],
  [/γγ/g, "ng"], [/γξ/g, "nx"], [/γχ/g, "nch"], [/^μπ/g, "b"],
];
const LETTERS: Record<string, string> = {
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th", ι: "i", κ: "k", λ: "l", μ: "m", ν: "n", ξ: "x",
  ο: "o", π: "p", ρ: "r", σ: "s", τ: "t", υ: "y", φ: "f", χ: "ch", ψ: "ps", ω: "o",
  ß: "ss", æ: "ae", œ: "oe", ø: "o", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i",
};

/** A first name in plain letters: "Antonis" → "antonis", "Αντώνης" → "antonis", "Άννα Μαρία" → "annamaria". */
export function usernameFrom(first: string) {
  let s = foldName(first);
  for (const [re, to] of PAIRS) s = s.replace(re, to);
  s = [...s].map((c) => LETTERS[c] ?? c).join("").replace(/[^a-z0-9]/g, "").slice(0, 32);
  // A name in a script this table does not know still needs something to sign in with.
  return s || "player";
}

/** A person's number as it is shown: 1 → "00001". */
export const numberText = (id: number) => String(id).padStart(5, "0");

/** A username as it is shown: "antonis" → "Antonis". */
export const shownUsername = (username: string) => username.charAt(0).toUpperCase() + username.slice(1);

/** "Antonis#00001", or "#00012" for someone without a username yet. */
export const tagOf = (username: string | null | undefined, id: number) => `${shownUsername(username ?? "")}#${numberText(id)}`;

/** Reads what someone typed as a username: "antonis", "Antonis#00001" or "Αντώνης #1". */
export function parseTag(typed: string): { username: string; number: number | null } {
  const [, name = "", digits] = /^\s*([^#]*?)\s*(?:#\s*(\d{1,9})\s*)?$/.exec(typed) ?? [];
  const plain = name.toLowerCase();
  // Usernames from before 1.8 may hold dots, dashes and underscores.
  return { username: /^[a-z0-9._-]*$/.test(plain) ? plain : usernameFrom(name), number: digits ? Number(digits) : null };
}

/** Splits one name typed as a whole: the last word is the last name. One word has no last name. */
export function splitName(whole: string): { first: string; last: string } {
  const words = tidyName(whole).split(" ");
  return words.length < 2 ? { first: words[0] ?? "", last: "" } : { first: words.slice(0, -1).join(" "), last: words.at(-1)! };
}
