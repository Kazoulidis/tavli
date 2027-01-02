"use client";

import { useState, useTransition } from "react";
import { useT } from "@/components/i18n";
import { rematch } from "@/app/actions/matches";
import { GAME_GREEK, GAME_LABELS } from "@/lib/format";
import { checkersLength, playCheckers, playDice } from "@/lib/sounds";
import type { GameType } from "@/lib/constants";

/** Under a finished match: starts another with the same players, target and first game. */
export function Rematch({ matchId, target, firstGame, inTurn }: { matchId: number; target: number | null; firstGame: GameType; inTurn: boolean }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-3 text-center">
      <button
        className="btn-primary w-full py-3 text-base"
        disabled={pending}
        onClick={() => {
          // The same sounds as starting a match from the form.
          playCheckers(5);
          playDice(2, checkersLength(5) + 0.1);
          start(async () => setError((await rematch(matchId)).error ?? null));
        }}
      >
        {t("Rematch")}
      </button>
      {error ? (
        <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(error)}</p>
      ) : (
        <p className="mt-1 text-xs text-muted">
          {target ? t("to {0}", target) : t("Open (no target)")} · {(t.lang === "el" ? GAME_GREEK : GAME_LABELS)[firstGame]}{inTurn && <> · {t("Games in turn")}</>}
        </p>
      )}
    </div>
  );
}
