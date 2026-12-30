"use client";

import type { GameType } from "@/db/schema";
import { GAME_GREEK, GAME_LABELS } from "@/lib/format";
import type { Result } from "@/lib/stats";
import { useT } from "./i18n";

// Small labels used by server and client pages alike; client components so they can read the language.

const GAME_CLASS: Record<GameType, string> = {
  portes: "text-portes border-portes/40 bg-portes/10",
  plakoto: "text-plakoto border-plakoto/40 bg-plakoto/10",
  fevga: "text-fevga border-fevga/40 bg-fevga/10",
};

export function GameBadge({ game, greek = false }: { game: GameType; greek?: boolean }) {
  const t = useT();
  return (
    <span
      className={`chip inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${GAME_CLASS[game]}`}
      title={GAME_GREEK[game]}
    >
      {greek || t.lang === "el" ? GAME_GREEK[game] : GAME_LABELS[game]}
    </span>
  );
}

export function PointsBadge({ points }: { points: number }) {
  const t = useT();
  if (points === 3) {
    return (
      <span className="inline-flex items-center rounded-full bg-danger px-2 py-0.5 text-xs font-bold text-white">
        {t("Backgammon")} · 3
      </span>
    );
  }
  return points === 2 ? (
    <span className="inline-flex items-center rounded-full bg-wood px-2 py-0.5 text-xs font-bold text-white dark:text-[#1e1a15]">
      {t("Gammon")} · 2
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full border border-line px-2 py-0.5 text-xs font-semibold text-muted">
      {t("1 pt")}
    </span>
  );
}

const RESULT_CLASS: Record<Result, string> = {
  W: "bg-felt text-on-felt",
  L: "bg-danger-soft text-danger",
  D: "bg-surface-2 text-muted",
};

export function ResultPill({ result, className = "w-6" }: { result: Result; className?: string }) {
  const t = useT();
  return (
    <span
      className={`inline-flex h-6 items-center justify-center rounded-md text-xs font-bold ${className} ${RESULT_CLASS[result]}`}
      title={result === "W" ? t("Won") : result === "L" ? t("Lost") : t("Drawn")}
    >
      {t.lang === "el" ? { W: "Ν", L: "Η", D: "Ι" }[result] : result}
    </span>
  );
}

/** `waiting`: someone still has to approve something (src/lib/approvals.ts). */
export function StatusBadge({ status, paused, waiting }: { status: "active" | "completed"; paused?: boolean; waiting?: boolean }) {
  const t = useT();
  if (waiting) {
    return <span className="rounded-full bg-wood-soft px-2 py-0.5 text-xs font-semibold text-wood">{t("Waiting")}</span>;
  }
  if (status === "completed") {
    return <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted">{t("Finished")}</span>;
  }
  return paused ? (
    <span className="rounded-full bg-wood-soft px-2 py-0.5 text-xs font-semibold text-wood">{t("Paused")}</span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-felt-soft px-2 py-0.5 text-xs font-semibold text-felt">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-felt" /> Live
    </span>
  );
}
