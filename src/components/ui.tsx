import Link from "next/link";
import type { ReactNode } from "react";
import type { GameType } from "@/db/schema";
import { GAME_GREEK, GAME_LABELS } from "@/lib/format";
import type { Result } from "@/lib/stats";

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = "default",
  compact = false,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "default" | "felt" | "wood";
  /** Smaller value on phones, for rows of three. */
  compact?: boolean;
}) {
  const toneClass =
    tone === "felt" ? "bg-felt-soft border-felt/20" : tone === "wood" ? "bg-wood-soft border-wood/20" : "";
  return (
    <div className={`card ${compact ? "p-3 sm:p-4" : "p-4"} ${toneClass}`}>
      {/* Label and value stay on one line each, so the values in a row line up. */}
      <div className="truncate text-[11px] font-semibold uppercase text-muted sm:text-xs sm:tracking-wide">{label}</div>
      <div className={`mt-1 truncate font-bold tabular-nums ${compact ? "text-base sm:text-2xl" : "text-2xl"}`}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

const GAME_CLASS: Record<GameType, string> = {
  portes: "text-portes border-portes/40 bg-portes/10",
  plakoto: "text-plakoto border-plakoto/40 bg-plakoto/10",
  fevga: "text-fevga border-fevga/40 bg-fevga/10",
};

export function GameBadge({ game, greek = false }: { game: GameType; greek?: boolean }) {
  return (
    <span
      className={`chip inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${GAME_CLASS[game]}`}
      title={GAME_GREEK[game]}
    >
      {greek ? GAME_GREEK[game] : GAME_LABELS[game]}
    </span>
  );
}

export function PointsBadge({ points }: { points: number }) {
  if (points === 3) {
    return (
      <span className="inline-flex items-center rounded-full bg-danger px-2 py-0.5 text-xs font-bold text-white">
        Backgammon · 3
      </span>
    );
  }
  return points === 2 ? (
    <span className="inline-flex items-center rounded-full bg-wood px-2 py-0.5 text-xs font-bold text-white dark:text-[#1e1a15]">
      Gammon · 2
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full border border-line px-2 py-0.5 text-xs font-semibold text-muted">
      1 pt
    </span>
  );
}

const RESULT_CLASS: Record<Result, string> = {
  W: "bg-felt text-on-felt",
  L: "bg-danger-soft text-danger",
  D: "bg-surface-2 text-muted",
};

export function ResultPill({ result, className = "w-6" }: { result: Result; className?: string }) {
  return (
    <span
      className={`inline-flex h-6 items-center justify-center rounded-md text-xs font-bold ${className} ${RESULT_CLASS[result]}`}
      title={result === "W" ? "Won" : result === "L" ? "Lost" : "Drawn"}
    >
      {result}
    </span>
  );
}

export function StatusBadge({ status, paused }: { status: "active" | "completed"; paused?: boolean }) {
  if (status === "completed") {
    return <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted">Finished</span>;
  }
  return paused ? (
    <span className="rounded-full bg-wood-soft px-2 py-0.5 text-xs font-semibold text-wood">Paused</span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-felt-soft px-2 py-0.5 text-xs font-semibold text-felt">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-felt" /> Live
    </span>
  );
}

export function PlayerLink({ id, name, className = "" }: { id: number; name: string; className?: string }) {
  return (
    <Link href={`/players/${id}`} className={`font-semibold hover:text-felt hover:underline ${className}`}>
      {name}
    </Link>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="card px-6 py-10 text-center text-sm text-muted">{children}</div>;
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const AVATAR_SIZE = {
  sm: "h-7 w-7 text-[11px]",
  md: "h-10 w-10 text-sm",
  lg: "h-16 w-16 text-xl",
  xl: "h-24 w-24 text-3xl",
} as const;

/** A player's photo, or their initials when they have none. */
export function Avatar({
  id,
  name,
  version,
  size = "md",
}: {
  id?: number;
  name: string;
  version?: number | null;
  size?: keyof typeof AVATAR_SIZE;
}) {
  const box = `${AVATAR_SIZE[size]} shrink-0 rounded-full`;
  if (id && version) {
    // eslint-disable-next-line @next/next/no-img-element -- tiny private image, served by our own route
    return <img src={`/avatars/${id}?v=${version}`} alt="" className={`${box} bg-surface-2 object-cover`} />;
  }
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <div className={`${box} flex items-center justify-center bg-felt font-bold text-on-felt`} aria-hidden>
      {initials}
    </div>
  );
}
