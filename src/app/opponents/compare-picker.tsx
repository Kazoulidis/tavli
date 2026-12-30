"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/i18n";
import { PlayerMenu, PlayerMenuButton, type PickablePlayer } from "@/components/player-search";

export function ComparePicker({ players }: { players: PickablePlayer[] }) {
  const t = useT();
  const router = useRouter();
  const [picked, setPicked] = useState<[number | null, number | null]>([null, null]);
  /** Which side is being chosen. */
  const [side, setSide] = useState<0 | 1 | null>(null);
  const [a, b] = picked;
  const button = (i: 0 | 1, label: string) => {
    const chosen = players.find((p) => p.id === picked[i]);
    return (
      <PlayerMenuButton open={side === i} onClick={() => setSide(side === i ? null : i)} aria-label={`${label}: ${chosen?.name ?? t("Choose a player…")}`}>
        {chosen?.name ?? <span className="text-muted">{t("Player…")}</span>}
      </PlayerMenuButton>
    );
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (a && b) router.push(`/opponents/${a}/${b}`);
      }}
    >
      <div className="label">{t("Compare two players")}</div>
      {/* The two pickers stay side by side with "vs" between them; Show sits under them on a phone. */}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          {button(0, t("Player"))}
          <span className="text-sm font-semibold text-muted">{t("vs")}</span>
          {button(1, t("Opponent"))}
        </div>
        {side !== null && (
          <div className="sm:order-last sm:col-span-2">
            <PlayerMenu
              key={side}
              players={players.filter((p) => p.id !== picked[side === 0 ? 1 : 0])}
              onPick={(id) => {
                setPicked(side === 0 ? [id, b] : [a, id]);
                setSide(null);
              }}
            />
          </div>
        )}
        <button className="btn-primary" disabled={!a || !b}>{t("Show")}</button>
      </div>
    </form>
  );
}
