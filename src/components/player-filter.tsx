"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useT } from "./i18n";
import { PlayerMenu, PlayerMenuButton, type PickablePlayer } from "./player-search";

/** Sets ?player=. Sits in a wrapping row: its button at the end, and the list, once open, on a line of its own. */
export function PlayerFilter({ players }: { players: PickablePlayer[] }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const chosen = players.find((p) => String(p.id) === params.get("player"));
  const show = (id: number | null) => {
    const next = new URLSearchParams(params);
    next.delete("show"); // how far the previous list was opened
    if (id) next.set("player", String(id));
    else next.delete("player");
    setOpen(false);
    router.push(next.size ? `${pathname}?${next}` : pathname);
  };
  return (
    <>
      <div className="w-full sm:ml-auto sm:w-56">
        <PlayerMenuButton open={open} onClick={() => setOpen(!open)} aria-label={`${t("Filter by player")}: ${chosen?.name ?? t("All players")}`}>
          {chosen ? <>{chosen.name} <span className="text-xs text-muted">{chosen.tag}</span></> : t("All players")}
        </PlayerMenuButton>
      </div>
      {open && (
        <div className="w-full">
          <div className="sm:ml-auto sm:max-w-md">
            <PlayerMenu
              players={players}
              onPick={show}
              before={chosen && <button type="button" className="btn-secondary w-full" onClick={() => show(null)}>{t("All players")}</button>}
            />
          </div>
        </div>
      )}
    </>
  );
}
