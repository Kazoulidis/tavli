"use client";

import { useState } from "react";
import type { SameName } from "@/lib/action-result";
import { NAME_PART_MAX } from "@/lib/names";
import { pickerSections, searchByName, searchByUsername, type PickablePlayer } from "@/lib/pick-players";
import { Avatar } from "./ui";
import { useT } from "./i18n";

export type { PickablePlayer };
/** What the form sends for one side: an existing player's id, or "new" with both names (see resolvePlayer in actions/matches.ts). */
export type Picked = { id: string; firstName: string; lastName: string; same: string };
export const NOBODY: Picked = { id: "", firstName: "", lastName: "", same: "" };

type Search = { by: "name" | "username"; first: string; last: string; username: string };
const NO_SEARCH: Search = { by: "name", first: "", last: "", username: "" };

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
  const [search, setSearch] = useState<Search | null>(null);
  const chosen = players.find((p) => String(p.id) === value.id);
  const label = t("Player {0}", side);
  const free = players.filter((p) => String(p.id) !== exclude);
  const lists = pickerSections(free);
  const sections: [string | null, PickablePlayer[]][] = [
    [null, lists.me],
    [t("Played recently"), lists.recent],
    [t("Play most often"), lists.top],
    [lists.recent.length ? t("Other players") : null, lists.rest],
  ];
  const found = search && (search.by === "name" ? searchByName(free, search.first, search.last) : searchByUsername(free, search.username));
  const typing = (key: "first" | "last" | "username", label: string, autoFocus = false) => (
    <input
      className="input"
      type="search"
      value={search?.[key] ?? ""}
      onChange={(e) => setSearch({ ...(search ?? NO_SEARCH), [key]: e.target.value })}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault(); // not the whole form
        if (found?.length === 1) pick({ ...NOBODY, id: String(found[0].id) });
      }}
      placeholder={label}
      aria-label={label}
      autoComplete="off"
      autoCapitalize={key === "username" ? "none" : undefined}
      autoFocus={autoFocus}
    />
  );
  const row = (p: PickablePlayer) => (
    <li key={p.id}>
      <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-2" onClick={() => pick({ ...NOBODY, id: String(p.id) })}>
        <Avatar id={p.id} name={p.name} version={p.avatar} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{p.name}{p.me && ` ${t("(you)")}`}</span>
          <span className="block truncate text-xs text-muted">{p.tag}</span>
        </span>
        {p.together > 0 && <span className="shrink-0 text-xs text-muted">{t.plural(p.together, "match", "matches")}</span>}
      </button>
    </li>
  );

  const close = () => {
    setOpen(false);
    setSearch(null);
  };
  const pick = (v: Picked) => {
    onChange(v);
    close();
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
        <button
          type="button"
          className="input flex items-center gap-2 text-left"
          aria-expanded={open}
          aria-labelledby={`player${side}Label player${side}Value`}
          onClick={() => (open ? close() : setOpen(true))}
        >
          <span id={`player${side}Value`} className="min-w-0 flex-1 truncate">
            {chosen ? <>{chosen.name} <span className="text-xs text-muted">{chosen.tag}</span></> : <span className="text-muted">{t("Choose a player…")}</span>}
          </span>
          <span aria-hidden className="text-muted">{open ? "▴" : "▾"}</span>
        </button>
      )}
      {open && value.id !== "new" && (
        <div className="mt-2 overflow-hidden rounded-xl border border-line bg-surface">
          {search && (
            <div className="space-y-2 border-b border-line p-2">
              <div className="grid grid-cols-2 gap-2">
                {(["name", "username"] as const).map((by) => (
                  <button key={by} type="button" aria-pressed={search.by === by} className={`btn border px-2 ${search.by === by ? "border-felt bg-felt-soft text-felt" : "border-line hover:bg-surface-2"}`} onClick={() => setSearch({ ...search, by })}>
                    {by === "name" ? t("By name") : t("By username")}
                  </button>
                ))}
              </div>
              {search.by === "name" ? (
                <div className="grid grid-cols-2 gap-2">
                  {typing("first", t("First name"), true)}
                  {typing("last", t("Last name"))}
                </div>
              ) : (
                typing("username", t("Username or number"), true)
              )}
            </div>
          )}
          {/* All eight fit without scrolling inside the page; only search results can be longer. */}
          <div className={search ? "max-h-72 overflow-y-auto" : ""}>
            {(found ? ([[null, found]] as typeof sections) : sections).map(([title, list], i) =>
              list.length > 0 && (
                <div key={i}>
                  {title && <div className="border-t border-line bg-surface-2 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</div>}
                  <ul className="divide-y divide-line">{list.map(row)}</ul>
                </div>
              ),
            )}
            {(found ? found.length === 0 : free.length === 0) && <p className="px-3 py-3 text-sm text-muted">{found ? t("Nobody found.") : t("No players yet.")}</p>}
          </div>
          <div className="grid gap-2 border-t border-line p-2">
            {!search && free.length > 0 && (
              <button type="button" className="btn-secondary w-full" onClick={() => setSearch(NO_SEARCH)}>{t("Search players")}</button>
            )}
            <button type="button" className="btn-secondary w-full" onClick={() => { onChange({ ...NOBODY, id: "new" }); close(); }}>{t("+ New player")}</button>
          </div>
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
