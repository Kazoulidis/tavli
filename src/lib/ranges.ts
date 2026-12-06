import { N_ } from "./n.ts";
/**
 * Time ranges for the leaderboard and player stats: all time, this calendar
 * year or this calendar month (in the server's timezone). Within a range, stats
 * count only matches that finished in it, and Elo becomes a season rating:
 * everyone starts again at 1500 and only that period's matches are replayed.
 */

export const RANGES = ["all", "year", "month"] as const;
export type Range = (typeof RANGES)[number];

export const RANGE_LABEL: Record<Range, string> = { all: N_("All time"), year: N_("This year"), month: N_("This month") };

export function parseRange(value: unknown): Range {
  return RANGES.includes(value as Range) ? (value as Range) : "all";
}

/** First moment of the range, or null for all time. */
export function rangeStart(range: Range, now = new Date()): number | null {
  if (range === "year") return new Date(now.getFullYear(), 0, 1).getTime();
  if (range === "month") return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  return null;
}
