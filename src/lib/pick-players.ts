import { foldName, parseTag } from "./names.ts";

/**
 * Who a player picker offers. The Android app does the same (domain/PickPlayers.kt).
 */

export type PickablePlayer = {
  id: number;
  name: string;
  /** Only when its owner shows it; otherwise people are found by its first letter, which everyone sees. */
  publicLastName: string | null;
  tag: string;
  avatar: number | null;
  /** Matches with the viewer, and when the latest one started. */
  together: number;
  lastMet: number;
  me: boolean;
};

const EACH = 4;

/** Before any searching: the viewer, the 4 they played last, the 4 they play most, and others while there is room. */
export function pickerSections(players: PickablePlayer[]) {
  const others = players.filter((p) => !p.me);
  const met = others.filter((p) => p.together > 0);
  const recent = [...met].sort((a, b) => b.lastMet - a.lastMet).slice(0, EACH);
  const top = met.filter((p) => !recent.includes(p)).sort((a, b) => b.together - a.together || b.lastMet - a.lastMet).slice(0, EACH);
  const rest = others.filter((p) => !recent.includes(p) && !top.includes(p)).slice(0, 2 * EACH - recent.length - top.length);
  return { me: players.filter((p) => p.me), recent, top, rest };
}

/** By first and last name; either may be empty, and a first name may be half typed. */
export function searchByName(players: PickablePlayer[], first: string, last: string) {
  const f = foldName(first).trim(), l = foldName(last).trim();
  return players.filter((p) => {
    const words = foldName(p.name).split(" ");
    // "Antonis K." ends with the letter; an account from before 1.8 may show any name.
    const letter = /^\p{L}\.$/u.test(words.at(-1) ?? "") ? words.at(-1)![0] : null;
    const firstName = (letter ? words.slice(0, -1) : words).join(" ");
    const lastFits = !l || (p.publicLastName ? foldName(p.publicLastName).startsWith(l) : letter ? l[0] === letter : firstName.includes(` ${l}`));
    return (!f || firstName.startsWith(f) || firstName.includes(` ${f}`)) && lastFits;
  });
}

/** By username, half typed or with its number: "ant", "Antonis#00001", "#1". */
export function searchByUsername(players: PickablePlayer[], typed: string) {
  const { username, number } = parseTag(typed.replace(/#\s*$/, ""));
  return players.filter((p) => p.tag.toLowerCase().startsWith(username) && (number === null || p.id === number));
}
