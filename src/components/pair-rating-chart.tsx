"use client";

import { useRef, useState } from "react";
import { useT } from "./i18n";
import { chartX, hoverAt, segments } from "./chart-x";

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
const TIP = 190;

/**
 * Two players' overall Elo across the matches they played against each other:
 * where both stood before their first meeting, then after each one. Blue is
 * the player on the left of the page, orange the one on the right; the legend
 * names them, so colour never carries identity alone. Hover or tap a match
 * for both ratings. Like RatingChart, it fills its box from the first paint (chart-x.ts).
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
  const plot = useRef<SVGSVGElement>(null);
  const [tip, setTip] = useState<{ i: number; left: number } | null>(null);

  const seriesA = [startA, ...points.map((p) => p.a)];
  const seriesB = [startB, ...points.map((p) => p.b)];
  const all = [...seriesA, ...seriesB];
  const lo = Math.floor((Math.min(...all) - 10) / 50) * 50;
  const hi = Math.ceil((Math.max(...all) + 10) / 50) * 50;
  const n = seriesA.length;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i: number) => chartX(i, n);
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * plotH;
  const step = hi - lo > 300 ? 100 : 50;
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const line = (s: number[], color: string) =>
    segments(s).map(([a, b]) => (
      <line key={a} x1={x(a)} y1={y(s[a])} x2={x(b)} y2={y(s[b])} stroke={color} strokeWidth={2} strokeLinecap="round" />
    ));

  function pick(clientX: number) {
    setTip(hoverAt(clientX, box.current!, plot.current!, n, TIP));
  }

  const hover = tip?.i ?? null;
  const shown = hover ?? n - 1;
  const h = hover !== null ? points[hover - 1] : null;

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
        style={{ paddingLeft: PAD.left, paddingRight: PAD.right }}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setTip(null)}
      >
        <svg ref={plot} width="100%" height={H} role="img" aria-label={t("Elo of {0} and {1} over their {2} matches", nameA, nameB, points.length)} className="block overflow-visible">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={0} x2="100%" y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
              <text x={-6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--muted)" className="tabular-nums">
                {t}
              </text>
            </g>
          ))}
          <text x={0} y={H - 6} fontSize={11} fill="var(--muted)">{t("Before")}</text>
          <text x="100%" y={H - 6} fontSize={11} fill="var(--muted)" textAnchor="end">
            {points.length} {points.length === 1 ? "match" : "matches"}
          </text>
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--muted)" strokeWidth={1} />}
          {line(seriesB, "var(--series-b)")}
          {line(seriesA, "var(--series-a)")}
          {/* A ring in the surface colour keeps the two dots apart where the lines meet. */}
          <circle cx={x(shown)} cy={y(seriesB[shown])} r={hover !== null ? 5 : 4} fill="var(--series-b)" stroke="var(--surface)" strokeWidth={2} />
          <circle cx={x(shown)} cy={y(seriesA[shown])} r={hover !== null ? 5 : 4} fill="var(--series-a)" stroke="var(--surface)" strokeWidth={2} />
        </svg>
        {h && tip && (
          <div
            className="pointer-events-none absolute top-0 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-sm"
            style={{ left: tip.left, width: TIP }}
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
