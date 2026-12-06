"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/i18n";
import { resumeMatch, undoLastRound } from "@/app/actions/matches";
import { playDice, playSlide } from "@/lib/sounds";

/** Shown for a couple of minutes after a match ends, in case the winning tap was a mistake. */
export function UndoFinish({ matchId, rounds }: { matchId: number; rounds: number }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const act = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const res = await fn();
      if (res.error) setError(res.error);
      router.refresh();
    });
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-line bg-surface px-3 py-2 text-sm">
      <span className="text-muted">{error ? t(error) : t("Finished by mistake?")}</span>
      <div className="flex gap-1">
        <button
          className="min-h-10 rounded-lg px-3 font-bold text-felt hover:bg-felt-soft"
          disabled={pending}
          onClick={() => {
            playDice(2);
            act(() => resumeMatch(matchId));
          }}
        >
          {t("Resume match")}
        </button>
        <button
          className="min-h-10 rounded-lg px-3 font-bold text-felt hover:bg-felt-soft"
          disabled={pending}
          onClick={() => {
            playSlide();
            act(() => undoLastRound(matchId, rounds));
          }}
        >
          {t("Undo last round")}
        </button>
      </div>
    </div>
  );
}
