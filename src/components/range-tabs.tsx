"use client";

import Link from "next/link";
import { useT } from "./i18n";
import { RANGE_LABEL, RANGES, type Range } from "@/lib/ranges";

/**
 * All time / This year / This month, as links that keep the page and set ?range=, or another `param` where a page
 * has two of these; `other` is then what the second one is set to.
 */
export function RangeTabs({ path, value, param = "range", other }: { path: string; value: Range; param?: string; other?: { param: string; value: Range } }) {
  const t = useT();
  const href = (r: Range) => {
    const set = new URLSearchParams();
    if (r !== "all") set.set(param, r);
    if (other && other.value !== "all") set.set(other.param, other.value);
    return set.size ? `${path}?${set}` : path;
  };
  return (
    <div className="inline-flex rounded-xl border border-line bg-surface p-0.5 text-sm" role="tablist" aria-label={t("Time range")}>
      {RANGES.map((r) => (
        <Link
          key={r}
          href={href(r)}
          role="tab"
          aria-selected={r === value}
          scroll={false}
          className={`rounded-lg px-3 py-1 font-semibold whitespace-nowrap ${r === value ? "bg-felt-soft text-felt" : "text-muted hover:text-ink"}`}
        >
          {t(RANGE_LABEL[r])}
        </Link>
      ))}
    </div>
  );
}
