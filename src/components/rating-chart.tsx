"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "./i18n";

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
const RESULT = { W: "won", L: "lost", D: "drew" } as const;

/**
 * A player's Elo rating after each finished match, oldest on the left. One
 * series, so no legend: the section title names it. Hover (or tap) a match
 * for its rating and result.
 */
export function RatingChart({ points, start }: { points: RatingPoint[]; start: number }) {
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

  // The line starts at the starting rating, before the first match.
  const values = [start, ...points.map((p) => p.rating)];
  const lo = Math.floor((Math.min(...values) - 10) / 50) * 50;
  const hi = Math.ceil((Math.max(...values) + 10) / 50) * 50;
  const plotW = width - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (values.length > 1 ? (i / (values.length - 1)) * plotW : plotW / 2);
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * plotH;
  const step = hi - lo > 300 ? 100 : 50;
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const path = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  function pick(clientX: number) {
    const rect = box.current!.getBoundingClientRect();
    const i = Math.round(((clientX - rect.left - PAD.left) / plotW) * (values.length - 1));
    setHover(i >= 1 && i < values.length ? i : null);
  }

  const h = hover !== null ? points[hover - 1] : null;
  const tipLeft = hover !== null ? Math.min(Math.max(x(hover) - 90, 0), width - 180) : 0;

  return (
    <div
      ref={box}
      className="relative select-none"
      onPointerMove={(e) => pick(e.clientX)}
      onPointerDown={(e) => pick(e.clientX)}
      onPointerLeave={() => setHover(null)}
    >
      <svg width={width} height={H} role="img" aria-label={t("Elo rating over {0} matches", points.length)} className="block">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--muted)" className="tabular-nums">
              {t}
            </text>
          </g>
        ))}
        {start > lo && start < hi && (
          <line x1={PAD.left} x2={width - PAD.right} y1={y(start)} y2={y(start)} stroke="var(--muted)" strokeWidth={1} strokeDasharray="3 4" />
        )}
        <text x={PAD.left} y={H - 6} fontSize={11} fill="var(--muted)">{t("Start")}</text>
        <text x={width - PAD.right} y={H - 6} fontSize={11} fill="var(--muted)" textAnchor="end">
          {plural(points.length)}
        </text>
        <path d={path} fill="none" stroke="var(--felt)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hover !== null && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--muted)" strokeWidth={1} />
            <circle cx={x(hover)} cy={y(values[hover])} r={5} fill="var(--felt)" stroke="var(--surface)" strokeWidth={2} />
          </>
        )}
        {hover === null && (
          <circle cx={x(values.length - 1)} cy={y(values.at(-1)!)} r={4} fill="var(--felt)" stroke="var(--surface)" strokeWidth={2} />
        )}
      </svg>
      {h && (
        <div
          className="pointer-events-none absolute top-0 w-[180px] rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-sm"
          style={{ left: tipLeft }}
        >
          <div className="font-bold tabular-nums">
            {Math.round(h.rating)} <span className="font-normal text-muted">({h.delta})</span>
          </div>
          <div className="text-muted">
            {t("Match {0}", hover)} · {t(RESULT[h.result])} {t("vs")} {h.opponent}
          </div>
          <div className="text-muted">{h.date}</div>
        </div>
      )}
    </div>
  );
}

const plural = (n: number) => `${n} ${n === 1 ? "match" : "matches"}`;
