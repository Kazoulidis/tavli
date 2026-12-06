"use client";

import Link from "next/link";
import { useT } from "./i18n";
import { RANGE_LABEL, RANGES, type Range } from "@/lib/ranges";

/** All time / This year / This month, as links that keep the page and set ?range=. */
export function RangeTabs({ path, value }: { path: string; value: Range }) {
  const t = useT();
  return (
    <div className="inline-flex rounded-xl border border-line bg-surface p-0.5 text-sm" role="tablist" aria-label={t("Time range")}>
      {RANGES.map((r) => (
        <Link
          key={r}
          href={r === "all" ? path : `${path}?range=${r}`}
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
