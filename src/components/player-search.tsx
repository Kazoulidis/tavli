"use client";

import { useState, type ReactNode } from "react";
import { pickerSections, searchByName, searchByUsername, type PickablePlayer } from "@/lib/pick-players";
import { Avatar } from "./ui";
import { useT } from "./i18n";

export type { PickablePlayer };

type Search = { by: "name" | "username"; first: string; last: string; username: string };
const NO_SEARCH: Search = { by: "name", first: "", last: "", username: "" };

const findPlayers = (players: PickablePlayer[], s: Search) =>
  s.by === "name" ? searchByName(players, s.first, s.last) : searchByUsername(players, s.username);

/** By name or by username, and the fields for it. Enter takes the only one found. */
function PlayerSearchFields({ search, onChange, found, onOnly }: { search: Search; onChange: (s: Search) => void; found: PickablePlayer[]; onOnly: (id: number) => void }) {
  const t = useT();
  const typing = (key: "first" | "last" | "username", label: string, autoFocus = false) => (
    <input
      className="input"
      type="search"
      value={search[key]}
      onChange={(e) => onChange({ ...search, [key]: e.target.value })}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault(); // not the whole form
        if (found.length === 1) onOnly(found[0].id);
      }}
      placeholder={label}
      aria-label={label}
      autoComplete="off"
      autoCapitalize={key === "username" ? "none" : undefined}
      autoFocus={autoFocus}
    />
  );
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {(["name", "username"] as const).map((by) => (
          <button key={by} type="button" aria-pressed={search.by === by} className={`btn border px-2 ${search.by === by ? "border-felt bg-felt-soft text-felt" : "border-line hover:bg-surface-2"}`} onClick={() => onChange({ ...search, by })}>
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
  );
}

/** Opens a PlayerMenu. */
export function PlayerMenuButton({ open, onClick, children, ...label }: { open: boolean; onClick: () => void; children: ReactNode; "aria-label"?: string; "aria-labelledby"?: string }) {
  return (
    <button type="button" className="input flex items-center gap-2 text-left" aria-expanded={open} onClick={onClick} {...label}>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <span aria-hidden className="text-muted">{open ? "▴" : "▾"}</span>
    </button>
  );
}

/** What stands under a name and at the end of its row, instead of the username and the matches with the viewer. */
export type PlayerDetail = (p: PickablePlayer) => { under: string; end: string };

/** The people to pick from: the ones played with last and most, then a search through everyone. */
export function PlayerMenu({ players, onPick, before, after, detail }: { players: PickablePlayer[]; onPick: (id: number) => void; before?: ReactNode; after?: ReactNode; detail?: PlayerDetail }) {
  const t = useT();
  const [search, setSearch] = useState<Search | null>(null);
  const found = search && findPlayers(players, search);
  const lists = pickerSections(players);
  const sections: [string | null, PickablePlayer[]][] = found ? [[null, found]] : [
    [null, lists.me],
    [t("Played recently"), lists.recent],
    [t("Play most often"), lists.top],
    [lists.recent.length ? t("Other players") : null, lists.rest],
  ];
  const canSearch = !search && players.length > 0;
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      {search && (
        <div className="border-b border-line p-2">
          <PlayerSearchFields search={search} onChange={setSearch} found={found!} onOnly={onPick} />
        </div>
      )}
      {!search && before && <div className="border-b border-line p-2">{before}</div>}
      {/* All eight fit without scrolling inside the page; only search results can be longer. */}
      <div className={search ? "max-h-72 overflow-y-auto" : ""}>
        {sections.map(([title, list], i) =>
          list.length > 0 && (
            <div key={i}>
              {title && <div className="border-t border-line bg-surface-2 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</div>}
              <ul className="divide-y divide-line">
                {list.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-2" onClick={() => onPick(p.id)}>
                      <Avatar id={p.id} name={p.name} version={p.avatar} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{p.name}{p.me && ` ${t("(you)")}`}</span>
                        <span className="block truncate text-xs text-muted">{detail?.(p).under ?? p.tag}</span>
                      </span>
                      {(detail || p.together > 0) && <span className="shrink-0 text-xs text-muted">{detail?.(p).end ?? t.plural(p.together, "match", "matches")}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ),
        )}
        {(found ?? players).length === 0 && <p className="px-3 py-3 text-sm text-muted">{found ? t("Nobody found.") : t("No players yet.")}</p>}
      </div>
      {(canSearch || after) && (
        <div className="grid gap-2 border-t border-line p-2">
          {canSearch && <button type="button" className="btn-secondary w-full" onClick={() => setSearch(NO_SEARCH)}>{t("Search players")}</button>}
          {after}
        </div>
      )}
    </div>
  );
}

export type TwoIds = [number | null, number | null];

/** Two players side by side, with one list under them for whichever is being chosen. Neither can be picked twice. */
export function TwoPlayers({ players, value, onChange, labels, showLabels, between, clearable, never, detail }: {
  players: PickablePlayer[];
  value: TwoIds;
  onChange: (v: TwoIds) => void;
  labels: [string, string];
  /** Written above each side, instead of only read out. */
  showLabels?: boolean;
  between: string;
  /** A side can go back to nobody. */
  clearable?: boolean;
  /** Someone the first side cannot be. */
  never?: number;
  detail?: PlayerDetail;
}) {
  const t = useT();
  const [side, setSide] = useState<0 | 1 | null>(null);
  const put = (id: number | null) => {
    onChange(side === 0 ? [id, value[1]] : [value[0], id]);
    setSide(null);
  };
  const button = (i: 0 | 1) => {
    const chosen = players.find((p) => p.id === value[i]);
    const namesake = chosen && players.some((p) => p.id !== chosen.id && p.name === chosen.name);
    return (
      <div className="min-w-0">
        {showLabels && <span className="label" aria-hidden>{labels[i]}</span>}
        <PlayerMenuButton open={side === i} onClick={() => setSide(side === i ? null : i)} aria-label={`${labels[i]}: ${chosen ? (namesake ? `${chosen.name}, ${chosen.tag}` : chosen.name) : t("Choose a player…")}`}>
          {chosen ? <>{chosen.name}{namesake && <span className="block truncate text-xs text-muted">{chosen.tag}</span>}</> : <span className="text-muted">{t("Player…")}</span>}
        </PlayerMenuButton>
      </div>
    );
  };
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
        {button(0)}
        <span className="self-end py-2.5 text-sm font-semibold text-muted">{between}</span>
        {button(1)}
      </div>
      {side !== null && (
        <PlayerMenu
          key={side}
          players={players.filter((p) => p.id !== value[side === 0 ? 1 : 0] && !(side === 0 && p.id === never))}
          onPick={put}
          before={clearable && value[side] !== null && <button type="button" className="btn-secondary w-full" onClick={() => put(null)}>{t("All players")}</button>}
          detail={detail}
        />
      )}
    </div>
  );
}
