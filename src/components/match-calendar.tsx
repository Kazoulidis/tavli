"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { CalendarMatch } from "@/lib/stats";
import { formatDuration } from "@/lib/format";
import { useT } from "./i18n";

/**
 * Month calendar of matches. Days are coloured by outcome from a point of view:
 *  - player: green when they won more matches than they lost that day, red when the reverse
 *  - pair:   green when player A won more, brown when player B did
 *  - all:    just marks days with matches
 * Tapping a day lists its matches underneath.
 */
export type Perspective =
  | { kind: "all" }
  | { kind: "player"; id: number }
  | { kind: "pair"; a: { id: number; name: string }; b: { id: number; name: string } };

type Tone = "good" | "bad" | "other" | "even" | "busy";

const TONE_CLASS: Record<Tone, string> = {
  good: "bg-felt text-on-felt",
  bad: "bg-danger text-white",
  other: "bg-wood text-white",
  even: "bg-wood-soft text-wood",
  busy: "bg-felt-soft text-felt",
};


const pad = (n: number) => String(n).padStart(2, "0");

function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/** Day cells for a month, Monday first, with leading blanks. */
function monthGrid(month: string) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`),
  ];
}

function dayTone(list: CalendarMatch[], p: Perspective): Tone {
  if (p.kind === "all") return "busy";
  const done = list.filter((m) => m.status === "completed");
  let good = 0, bad = 0;
  for (const m of done) {
    if (m.winnerId === null) continue;
    const mine = p.kind === "player" ? p.id : p.a.id;
    if (m.winnerId === mine) good++;
    else bad++;
  }
  if (done.length === 0) return "busy";
  if (good === bad) return "even";
  return good > bad ? "good" : p.kind === "pair" ? "other" : "bad";
}

export function MatchCalendar({
  matches,
  perspective,
  today,
}: {
  matches: CalendarMatch[];
  perspective: Perspective;
  /** Today's date in the server's timezone, "YYYY-MM-DD". */
  today: string;
}) {
  const t = useT();
  // Monday 2024-01-01 onwards gives the weekday names; month names come from Intl in the page's language.
  const weekdays = Array.from({ length: 7 }, (_, i) => t.dateWith(Date.UTC(2024, 0, 1 + i, 12), { weekday: "short", timeZone: "UTC" }));
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarMatch[]>();
    for (const m of matches) map.set(m.day, [...(map.get(m.day) ?? []), m]);
    return map;
  }, [matches]);

  const latest = matches.reduce<string | null>((max, m) => (max && max > m.day ? max : m.day), null);
  const [month, setMonth] = useState((latest ?? today).slice(0, 7));
  const [selected, setSelected] = useState<string | null>(latest);
  const [y, m] = month.split("-").map(Number);
  const monthCount = matches.filter((x) => x.day.startsWith(month)).length;
  const dayList = selected ? byDay.get(selected) ?? [] : [];

  const legend: [Tone, string][] =
    perspective.kind === "player"
      ? [["good", t("Won more")], ["bad", t("Lost more")], ["even", t("Even")], ["busy", t("Still playing")]]
      : perspective.kind === "pair"
        ? [["good", t("{0} won more", perspective.a.name)], ["other", t("{0} won more", perspective.b.name)], ["even", t("Even")], ["busy", t("Still playing")]]
        : [["busy", t("Matches played")]];

  return (
    <div className="card p-3 sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button className="btn-secondary w-11 px-0" onClick={() => setMonth(shiftMonth(month, -1))} aria-label={t("Previous month")}>
          ‹
        </button>
        <div className="text-center">
          <div className="font-bold first-letter:uppercase">{t.dateWith(Date.UTC(y, m - 1, 15), { month: "long", year: "numeric", timeZone: "UTC" })}</div>
          <div className="text-xs text-muted">{t.plural(monthCount, "match", "matches")}</div>
        </div>
        <button className="btn-secondary w-11 px-0" onClick={() => setMonth(shiftMonth(month, 1))} aria-label={t("Next month")}>
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {weekdays.map((d) => (
          <div key={d} className="pb-1 text-[11px] font-semibold uppercase text-muted">{d}</div>
        ))}
        {monthGrid(month).map((day, i) => {
          if (!day) return <div key={`blank-${i}`} />;
          const list = byDay.get(day);
          const tone = list ? dayTone(list, perspective) : null;
          const isSelected = day === selected;
          return (
            <button
              key={day}
              onClick={() => setSelected(day)}
              className={`relative flex aspect-square min-h-10 flex-col items-center justify-center rounded-lg text-sm tabular-nums transition ${
                tone ? `${TONE_CLASS[tone]} font-bold` : "text-muted hover:bg-surface-2"
              } ${isSelected ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""} ${
                day === today && !tone ? "border border-felt text-felt" : ""
              }`}
              aria-label={`${day}${list ? `, ${t.plural(list.length, "match", "matches")}` : ""}`}
              aria-pressed={isSelected}
            >
              {Number(day.slice(8))}
              {list && list.length > 1 && <span className="text-[9px] leading-none opacity-80">×{list.length}</span>}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {legend.map(([tone, label]) => (
          <span key={tone} className="flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded ${TONE_CLASS[tone]}`} /> {label}
          </span>
        ))}
      </div>

      {selected && (
        <div className="mt-4 border-t border-line pt-3">
          <div className="mb-2 text-sm font-bold">
            {t.dateWith(new Date(`${selected}T12:00:00Z`), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}
          </div>
          {dayList.length === 0 ? (
            <p className="text-sm text-muted">{t("No matches this day.")}</p>
          ) : (
            <ul className="divide-y divide-line">
              {dayList.map((x) => (
                <li key={x.id}>
                  <Link href={`/matches/${x.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-felt">
                    <span className="min-w-0 truncate">
                      <span className={x.winnerId === x.p1.id ? "font-bold" : ""}>{x.p1.name}</span>
                      <span className="text-muted"> {t("vs")} </span>
                      <span className={x.winnerId === x.p2.id ? "font-bold" : ""}>{x.p2.name}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="font-bold tabular-nums">{x.p1.score}–{x.p2.score}</span>
                      <span className="block text-xs text-muted">
                        {x.status === "active"
                          ? t("Live")
                          : `${x.winnerId ? "" : `${t("Draw")} · `}${formatDuration(x.durationSeconds)}`}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
