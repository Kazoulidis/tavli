"use client";

import { useActionState, useState } from "react";
import { createMatch } from "@/app/actions/matches";
import { checkersLength, playCheckers, playDice } from "@/lib/sounds";
import type { ActionResult } from "@/lib/action-result";
import { GAME_TYPES, type GameType } from "@/lib/constants";
import { GAME_GREEK, GAME_LABELS } from "@/lib/format";
import { useT } from "@/components/i18n";

type Player = { id: number; name: string };

const TARGETS = [null, 3, 5, 7] as const;

function PlayerPicker({
  side,
  players,
  value,
  onChange,
  exclude,
}: {
  side: 1 | 2;
  players: Player[];
  value: string;
  onChange: (v: string) => void;
  exclude: string;
}) {
  const t = useT();
  return (
    <div>
      <label className="label" htmlFor={`player${side}Id`}>{t("Player {0}", side)}</label>
      <select
        id={`player${side}Id`}
        name={`player${side}Id`}
        className="input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      >
        <option value="" disabled>
          {t("Choose a player…")}
        </option>
        {players.map((p) => (
          <option key={p.id} value={p.id} disabled={String(p.id) === exclude}>
            {p.name}
          </option>
        ))}
        <option value="new">{t("+ New player…")}</option>
      </select>
      {value === "new" && (
        <input
          name={`player${side}Name`}
          className="input mt-2"
          aria-label={t("New player {0} name", side)}
          maxLength={40}
          required
          autoFocus
        />
      )}
    </div>
  );
}

export function NewMatchForm({ players, defaultPlayer1 }: { players: Player[]; defaultPlayer1?: number }) {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(createMatch, null);
  const known = players.some((p) => p.id === defaultPlayer1);
  const [p1, setP1] = useState(known ? String(defaultPlayer1) : "");
  const [p2, setP2] = useState("");
  const [target, setTarget] = useState<number | null>(null);
  const [custom, setCustom] = useState(false);
  const [game, setGame] = useState<GameType>("portes");

  return (
    <form
      action={action}
      // Setting up the board, then the opening roll.
      onSubmit={() => {
        if (!p1 || !p2) return;
        playCheckers(5);
        playDice(2, checkersLength(5) + 0.1);
      }}
      className="card space-y-6 p-5 sm:p-6"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <PlayerPicker side={1} players={players} value={p1} onChange={setP1} exclude={p2} />
        <PlayerPicker side={2} players={players} value={p2} onChange={setP2} exclude={p1} />
      </div>

      <fieldset>
        <legend className="label">{t("Play to")}</legend>
        <div className="flex flex-wrap gap-2">
          {TARGETS.map((n) => (
            <button
              type="button"
              key={n ?? "open"}
              onClick={() => {
                setCustom(false);
                setTarget(n);
              }}
              className={`rounded-xl border px-4 py-2 text-sm font-semibold ${
                !custom && target === n ? "border-felt bg-felt-soft text-felt" : "border-line hover:bg-surface-2"
              }`}
            >
              {n === null ? t("Open (no target)") : t.plural(n, "point")}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCustom(true)}
            className={`rounded-xl border px-4 py-2 text-sm font-semibold ${
              custom ? "border-felt bg-felt-soft text-felt" : "border-line hover:bg-surface-2"
            }`}
          >
            {t("Custom")}
          </button>
        </div>
        {custom ? (
          <input
            name="targetScore"
            type="number"
            min={1}
            max={99}
            className="input mt-2 max-w-40"
            aria-label={t("Custom target score")}
            required
          />
        ) : (
          <input type="hidden" name="targetScore" value={target ?? ""} />
        )}
        <p className="mt-2 text-xs text-muted">
          {t("The match ends automatically when someone reaches the target. In an open match you finish it yourself.")}
        </p>
      </fieldset>

      <fieldset>
        <legend className="label">{t("First game")}</legend>
        <input type="hidden" name="gameType" value={game} />
        <div className="grid grid-cols-3 gap-2">
          {GAME_TYPES.map((g) => (
            <button
              type="button"
              key={g}
              onClick={() => setGame(g)}
              className={`rounded-xl border px-3 py-3 text-center ${
                game === g ? "border-felt bg-felt-soft text-felt" : "border-line hover:bg-surface-2"
              }`}
            >
              <span className="block text-sm font-bold">{t.lang === "el" ? GAME_GREEK[g] : GAME_LABELS[g]}</span>
              <span className="block text-xs text-muted">{t.lang === "el" ? GAME_LABELS[g] : GAME_GREEK[g]}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">{t("Each new round starts as Portes; change it on the board when you play something else.")}</p>
      </fieldset>

      {state?.error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(state.error)}</p>}

      <button className="btn-primary w-full py-3 text-base" disabled={pending}>
        {pending ? t("Starting…") : t("Start match")}
      </button>
    </form>
  );
}
