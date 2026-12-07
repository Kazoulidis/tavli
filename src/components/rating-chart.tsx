"use client";

import { useRef, useState } from "react";
import { useT } from "./i18n";
import { chartX, hoverAt, segments } from "./chart-x";

export type RatingPoint = {
  rating: number;
  /** Change from this match, already formatted ("+12", "−8"). */
  delta: string;
  opponent: string;
  result: "W" | "L" | "D";
  date: string;
};

const H = 180;
const PAD = { top: 12, right: 12, bottom: 22, left: 40 };
const TIP = 180;
const RESULT = { W: "won", L: "lost", D: "drew" } as const;

/**
 * A player's Elo rating after each finished match, oldest on the left. One
 * series, so no legend: the section title names it. Hover (or tap) a match
 * for its rating and result.
 *
 * Horizontal positions are percentages of the plot (see chart-x.ts), so the
 * chart fills its box from the first paint, before any script has run.
 */
export function RatingChart({ points, start }: { points: RatingPoint[]; start: number }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const plot = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<{ i: number; left: number } | null>(null);

  // The line starts at the starting rating, before the first match.
  const values = [start, ...points.map((p) => p.rating)];
  const n = values.length;
  const lo = Math.floor((Math.min(...values) - 10) / 50) * 50;
  const hi = Math.ceil((Math.max(...values) + 10) / 50) * 50;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i: number) => chartX(i, n);
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * plotH;
  const step = hi - lo > 300 ? 100 : 50;
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);

  function pick(clientX: number) {
    setHover(hoverAt(clientX, box.current!, plot.current!, n, TIP));
  }

  const i = hover?.i ?? null;
  const h = i !== null ? points[i - 1] : null;

  return (
    <div
      ref={box}
      className="relative select-none"
      style={{ paddingLeft: PAD.left, paddingRight: PAD.right }}
      onPointerMove={(e) => pick(e.clientX)}
      onPointerDown={(e) => pick(e.clientX)}
      onPointerLeave={() => setHover(null)}
    >
      <svg ref={plot} width="100%" height={H} role="img" aria-label={t("Elo rating over {0} matches", points.length)} className="block overflow-visible">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={0} x2="100%" y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
            <text x={-6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--muted)" className="tabular-nums">
              {t}
            </text>
          </g>
        ))}
        {start > lo && start < hi && (
          <line x1={0} x2="100%" y1={y(start)} y2={y(start)} stroke="var(--muted)" strokeWidth={1} strokeDasharray="3 4" />
        )}
        <text x={0} y={H - 6} fontSize={11} fill="var(--muted)">{t("Start")}</text>
        <text x="100%" y={H - 6} fontSize={11} fill="var(--muted)" textAnchor="end">
          {plural(points.length)}
        </text>
        {segments(values).map(([a, b]) => (
          <line key={a} x1={x(a)} y1={y(values[a])} x2={x(b)} y2={y(values[b])} stroke="var(--felt)" strokeWidth={2} strokeLinecap="round" />
        ))}
        {i !== null && (
          <>
            <line x1={x(i)} x2={x(i)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--muted)" strokeWidth={1} />
            <circle cx={x(i)} cy={y(values[i])} r={5} fill="var(--felt)" stroke="var(--surface)" strokeWidth={2} />
          </>
        )}
        {i === null && (
          <circle cx={x(n - 1)} cy={y(values.at(-1)!)} r={4} fill="var(--felt)" stroke="var(--surface)" strokeWidth={2} />
        )}
      </svg>
      {h && hover && (
        <div
          className="pointer-events-none absolute top-0 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-sm"
          style={{ left: hover.left, width: TIP }}
        >
          <div className="font-bold tabular-nums">
            {Math.round(h.rating)} <span className="font-normal text-muted">({h.delta})</span>
          </div>
          <div className="text-muted">
            {t("Match {0}", i)} · {t(RESULT[h.result])} {t("vs")} {h.opponent}
          </div>
          <div className="text-muted">{h.date}</div>
        </div>
      )}
    </div>
  );
}

const plural = (n: number) => `${n} ${n === 1 ? "match" : "matches"}`;
