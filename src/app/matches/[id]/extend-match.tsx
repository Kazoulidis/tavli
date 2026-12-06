"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/i18n";
import { extendMatch } from "@/app/actions/matches";
import { playDice } from "@/lib/sounds";

/** Offered when a "first to N" match ends: keep playing to a higher target. */
export function ExtendMatch({ matchId, target, leading }: { matchId: number; target: number; leading: number }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const base = Math.max(target, leading);
  const options = [...new Set([base + 2, base + 3, base + 5])].filter((n) => n <= 99);

  const extend = (to: number) => {
    playDice(2);
    start(async () => {
      setError(null);
      const res = await extendMatch(matchId, to);
      if (res.error) setError(res.error);
      router.refresh();
    });
  };

  return (
    <div className="card mt-3 p-4">
      <div className="mb-2 text-sm">
        <span className="font-bold">{t("Keep playing?")}</span>{" "}
        <span className="text-muted">{t("Extend this match beyond {0} points.", target)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {options.map((n) => (
          <button key={n} className="btn-secondary" disabled={pending} onClick={() => extend(n)}>
            {t("Play to {0}", n)}
          </button>
        ))}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(custom);
            if (Number.isInteger(n)) extend(n);
          }}
        >
          <input
            type="number"
            inputMode="numeric"
            min={leading + 1}
            max={99}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            className="input w-20"
            aria-label={t("Custom new target")}
          />
          <button className="btn-primary" disabled={pending || !custom}>
            {t("Extend")}
          </button>
        </form>
      </div>
      {error && <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(error)}</p>}
    </div>
  );
}
