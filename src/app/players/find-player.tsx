"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/i18n";
import { PlayerMenu, PlayerMenuButton, type PickablePlayer } from "@/components/player-search";

/** Opens the profile of whoever is picked. */
export function FindPlayer({ players }: { players: PickablePlayer[] }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-4 space-y-2 sm:max-w-md">
      <PlayerMenuButton open={open} onClick={() => setOpen(!open)}>
        <span className="text-muted">{t("Choose a player…")}</span>
      </PlayerMenuButton>
      {open && <PlayerMenu players={players} onPick={(id) => router.push(`/players/${id}`)} />}
    </div>
  );
}
