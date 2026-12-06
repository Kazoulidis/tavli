import { GREEK, GREEK_PATTERNS } from "./greek";

/**
 * The website in English (the default) or Greek. Texts stay in English in the
 * code, wrapped in t("…") or t("Round {0}", n); the Greek is looked up in
 * greek.ts, and anything missing there shows in English. tests/greek.test.ts
 * fails when a t("…") text has no Greek. Server components get t from
 * getT() (lib/auth), client components from useT() (components/i18n).
 */

export const LANGS = ["en", "el"] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_COOKIE = "tavli_lang";
export const parseLang = (value: unknown): Lang => (value === "el" ? "el" : "en");

const TZ = process.env.NEXT_PUBLIC_TZ || process.env.TZ || undefined;

const fill = (text: string, args: unknown[]) =>
  args.length ? text.replace(/\{(\d)\}/g, (all, i) => (Number(i) < args.length ? String(args[Number(i)]) : all)) : text;

/** English text → Greek, or a rule/server message with values in it matched by GREEK_PATTERNS. */
export function greek(text: string): string {
  const hit = GREEK[text];
  if (hit !== undefined) return hit;
  for (const [pattern, replacement] of GREEK_PATTERNS) {
    if (pattern.test(text)) return text.replace(pattern, replacement);
  }
  return text;
}

export type T = {
  (text: string, ...args: unknown[]): string;
  lang: Lang;
  /** "3 matches" / "3 αγώνες"; the plural is `${one}s` unless given. */
  plural(n: number, one: string, many?: string): string;
  /** "18 Oct 2026, 21:05" in the server's timezone. */
  date(d: Date | number | null | undefined): string;
  /** Formats with Intl in this language (months, weekdays). */
  dateWith(d: Date | number, options: Intl.DateTimeFormatOptions): string;
};

const dateFormats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(lang: Lang, options: Intl.DateTimeFormatOptions) {
  const key = lang + JSON.stringify(options);
  let f = dateFormats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(lang === "el" ? "el-GR" : "en-GB", { timeZone: TZ, ...options });
    dateFormats.set(key, f);
  }
  return f;
}

const DATE_TIME: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

export function translator(lang: Lang): T {
  const tr = (text: string) => (lang === "el" ? greek(text) : text);
  const t = ((text: string, ...args: unknown[]) => fill(tr(text), args)) as T;
  t.lang = lang;
  t.plural = (n, one, many = `${one}s`) => `${n} ${tr(n === 1 ? one : many)}`;
  t.date = (d) => (d == null ? "—" : dateFormat(lang, DATE_TIME).format(typeof d === "number" ? new Date(d) : d));
  t.dateWith = (d, options) => dateFormat(lang, options).format(typeof d === "number" ? new Date(d) : d);
  return t;
}
