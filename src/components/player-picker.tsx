"use client";

import { useState } from "react";
import type { SameName } from "@/lib/action-result";
import { NAME_PART_MAX } from "@/lib/names";
import { useT } from "./i18n";
import { PlayerMenu, PlayerMenuButton, type PickablePlayer } from "./player-search";

export type { PickablePlayer };
/** What the form sends for one side: an existing player's id, or "new" with both names (see resolvePlayer in actions/matches.ts). */
export type Picked = { id: string; firstName: string; lastName: string; same: string };
export const NOBODY: Picked = { id: "", firstName: "", lastName: "", same: "" };

export function PlayerPicker({
  side,
  players,
  value,
  onChange,
  exclude,
  same,
  lastRequired,
}: {
  side: 1 | 2;
  players: PickablePlayer[];
  value: Picked;
  onChange: (v: Picked) => void;
  /** The other side's player, who cannot be picked again. */
  exclude: string;
  /** The server found someone with the new player's name. */
  same?: SameName["people"];
  /** Does a new player need a last name? */
  lastRequired: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const chosen = players.find((p) => String(p.id) === value.id);
  const label = t("Player {0}", side);
  const free = players.filter((p) => String(p.id) !== exclude);
  const pick = (v: Picked) => {
    onChange(v);
    setOpen(false);
  };

  return (
    <div>
      <span className="label" id={`player${side}Label`}>{label}</span>
      {value.id === "new" ? (
        <div className="space-y-2 rounded-xl border border-line p-3">
          <div className="grid grid-cols-2 gap-2">
            <input
              className="input"
              value={value.firstName}
              onChange={(e) => onChange({ ...value, firstName: e.target.value, same: "" })}
              placeholder={t("First name")}
              aria-label={t("New player {0}: first name", side)}
              maxLength={NAME_PART_MAX}
              autoComplete="off"
              required
              autoFocus
            />
            <input
              className="input"
              value={value.lastName}
              onChange={(e) => onChange({ ...value, lastName: e.target.value, same: "" })}
              placeholder={t("Last name")}
              aria-label={t("New player {0}: last name", side)}
              maxLength={NAME_PART_MAX}
              autoComplete="off"
              required={lastRequired}
            />
          </div>
          {same && value.same === "" && (
            <div className="rounded-lg bg-wood-soft p-3 text-sm">
              <p className="mb-2 font-semibold">{t("Someone with that name is already here. Is it the same person?")}</p>
              <div className="space-y-2">
                {same.map((p) => (
                  <button key={p.id} type="button" className="btn-secondary w-full" disabled={String(p.id) === exclude} onClick={() => pick({ ...NOBODY, id: String(p.id) })}>
                    {t("Yes, {0}", p.name)} <span className="font-normal text-muted">{p.tag}</span>
                  </button>
                ))}
                <button type="button" className="btn-secondary w-full" onClick={() => onChange({ ...value, same: "new" })}>{t("No, someone new")}</button>
              </div>
            </div>
          )}
          <button type="button" className="text-sm font-semibold text-felt hover:underline" onClick={() => { onChange(NOBODY); setOpen(true); }}>
            {t("Choose from the list")}
          </button>
        </div>
      ) : (
        <PlayerMenuButton open={open} onClick={() => setOpen(!open)} aria-labelledby={`player${side}Label player${side}Value`}>
          <span id={`player${side}Value`}>
            {chosen ? <>{chosen.name} <span className="text-xs text-muted">{chosen.tag}</span></> : <span className="text-muted">{t("Choose a player…")}</span>}
          </span>
        </PlayerMenuButton>
      )}
      {open && value.id !== "new" && (
        <div className="mt-2">
          <PlayerMenu
            players={free}
            onPick={(id) => pick({ ...NOBODY, id: String(id) })}
            after={<button type="button" className="btn-secondary w-full" onClick={() => pick({ ...NOBODY, id: "new" })}>{t("+ New player")}</button>}
          />
        </div>
      )}
    </div>
  );
}

/** Carries a pick in a plain form. */
export function PickedInputs({ side, value }: { side: 1 | 2; value: Picked }) {
  return (
    <>
      <input type="hidden" name={`player${side}Id`} value={value.id} />
      <input type="hidden" name={`player${side}First`} value={value.firstName} />
      <input type="hidden" name={`player${side}Last`} value={value.lastName} />
      <input type="hidden" name={`player${side}Same`} value={value.same} />
    </>
  );
}
