import type { GameType } from "@/db/schema";

export const GAME_LABELS: Record<GameType, string> = {
  portes: "Portes",
  plakoto: "Plakoto",
  fevga: "Fevga",
};

export const GAME_GREEK: Record<GameType, string> = {
  portes: "Πόρτες",
  plakoto: "Πλακωτό",
  fevga: "Φεύγα",
};

export function formatDuration(totalSeconds: number | null | undefined) {
  if (totalSeconds == null) return "—";
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, "0")}s`;
  return `${sec}s`;
}

export function formatClock(ms: number) {
  const s = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function pct(part: number, whole: number) {
  if (!whole) return "—";
  return `${Math.round((part / whole) * 1000) / 10}%`;
}

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: process.env.NEXT_PUBLIC_TZ || process.env.TZ || undefined,
});

export function formatDate(d: Date | number | null | undefined) {
  if (d == null) return "—";
  return dateFmt.format(typeof d === "number" ? new Date(d) : d);
}

/** Value for <input type="datetime-local"> in the server's timezone. */
export function toLocalInput(d: Date | null | undefined) {
  if (!d) return "";
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 19);
}

/** "1 match", "3 matches". */
export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** The display name suggested when none is given: "antonis" → "Antonis". */
export function nameFromUsername(username: string) {
  return username.charAt(0).toUpperCase() + username.slice(1);
}

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: process.env.NEXT_PUBLIC_TZ || process.env.TZ || undefined,
});

/** Calendar day ("2026-10-18") of an instant, in the server's timezone. */
export function dayKey(d: Date | number) {
  return dayFmt.format(typeof d === "number" ? new Date(d) : d);
}
