"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "./i18n";

export type PairRatingPoint = {
  /** Both players' overall Elo right after this match. */
  a: number;
  b: number;
  /** "5–3", the left player's score first. */
  score: string;
  date: string;
};

const H = 200;
const PAD = { top: 12, right: 12, bottom: 22, left: 40 };

/**
 * Two players' overall Elo across the matches they played against each other:
 * where both stood before their first meeting, then after each one. Blue is
 * the player on the left of the page, orange the one on the right; the legend
 * names them, so colour never carries identity alone. Hover or tap a match
 * for both ratings.
 */
export function PairRatingChart({
  nameA,
  nameB,
  startA,
  startB,
  points,
}: {
  nameA: string;
  nameB: string;
  startA: number;
  startB: number;
  points: PairRatingPoint[];
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const seriesA = [startA, ...points.map((p) => p.a)];
  const seriesB = [startB, ...points.map((p) => p.b)];
  const all = [...seriesA, ...seriesB];
  const lo = Math.floor((Math.min(...all) - 10) / 50) * 50;
  const hi = Math.ceil((Math.max(...all) + 10) / 50) * 50;
  const n = seriesA.length;
  const plotW = width - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2);
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * plotH;
  const step = hi - lo > 300 ? 100 : 50;
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const path = (s: number[]) => s.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  function pick(clientX: number) {
    const rect = box.current!.getBoundingClientRect();
    const i = Math.round(((clientX - rect.left - PAD.left) / plotW) * (n - 1));
    setHover(i >= 1 && i < n ? i : null);
  }

  const shown = hover ?? n - 1;
  const h = hover !== null ? points[hover - 1] : null;
  const tipLeft = hover !== null ? Math.min(Math.max(x(hover) - 95, 0), width - 190) : 0;

  return (
    <div>
      {/* Legend with each player's current rating: names carry identity, the swatches only echo it. */}
      <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {[
          { name: nameA, value: seriesA.at(-1)!, color: "bg-series-a" },
          { name: nameB, value: seriesB.at(-1)!, color: "bg-series-b" },
        ].map((s) => (
          <span key={s.name} className="flex items-center gap-2">
            <span className={`inline-block h-0.5 w-4 rounded ${s.color}`} aria-hidden />
            <span className="font-semibold">{s.name}</span>
            <span className="tabular-nums text-muted">{Math.round(s.value)}</span>
          </span>
        ))}
      </div>
      <div
        ref={box}
        className="relative select-none"
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        <svg width={width} height={H} role="img" aria-label={t("Elo of {0} and {1} over their {2} matches", nameA, nameB, points.length)} className="block">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--muted)" className="tabular-nums">
                {t}
              </text>
            </g>
          ))}
          <text x={PAD.left} y={H - 6} fontSize={11} fill="var(--muted)">{t("Before")}</text>
          <text x={width - PAD.right} y={H - 6} fontSize={11} fill="var(--muted)" textAnchor="end">
            {points.length} {points.length === 1 ? "match" : "matches"}
          </text>
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--muted)" strokeWidth={1} />}
          <path d={path(seriesB)} fill="none" stroke="var(--series-b)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <path d={path(seriesA)} fill="none" stroke="var(--series-a)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {/* A ring in the surface colour keeps the two dots apart where the lines meet. */}
          <circle cx={x(shown)} cy={y(seriesB[shown])} r={hover !== null ? 5 : 4} fill="var(--series-b)" stroke="var(--surface)" strokeWidth={2} />
          <circle cx={x(shown)} cy={y(seriesA[shown])} r={hover !== null ? 5 : 4} fill="var(--series-a)" stroke="var(--surface)" strokeWidth={2} />
        </svg>
        {h && hover !== null && (
          <div
            className="pointer-events-none absolute top-0 w-[190px] rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-sm"
            style={{ left: tipLeft }}
          >
            <div className="text-muted">
              {t("Match {0}", hover)} · {h.score} · {h.date}
            </div>
            {[
              { name: nameA, value: h.a, color: "bg-series-a" },
              { name: nameB, value: h.b, color: "bg-series-b" },
            ].map((s) => (
              <div key={s.name} className="flex items-center gap-1.5">
                <span className={`inline-block h-0.5 w-3 rounded ${s.color}`} aria-hidden />
                <span className="truncate">{s.name}</span>
                <b className="ml-auto tabular-nums">{Math.round(s.value)}</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
