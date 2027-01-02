"use client";

import { useActionState, useState } from "react";
import { createMatch } from "@/app/actions/matches";
import { checkersLength, playCheckers, playDice } from "@/lib/sounds";
import type { ActionResult } from "@/lib/action-result";
import { GAME_TYPES, gameAfter, type GameType } from "@/lib/constants";
import { GAME_GREEK, GAME_LABELS } from "@/lib/format";
import { N_ } from "@/lib/n";
import { useT } from "@/components/i18n";
import { NOBODY, PickedInputs, PlayerPicker, type PickablePlayer } from "@/components/player-picker";

const TARGETS = [null, 3, 5, 7] as const;

export function NewMatchForm({ players, defaultPlayer1, defaultInTurn, lastRequired }: { players: PickablePlayer[]; defaultPlayer1?: number; defaultInTurn: boolean; lastRequired: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(createMatch, null);
  const known = players.some((p) => p.id === defaultPlayer1);
  const [p1, setP1] = useState(known ? { ...NOBODY, id: String(defaultPlayer1) } : NOBODY);
  const [p2, setP2] = useState(NOBODY);
  const [missing, setMissing] = useState(false);
  const [target, setTarget] = useState<number | null>(null);
  const [custom, setCustom] = useState(false);
  const [game, setGame] = useState<GameType>("portes");
  const [inTurn, setInTurn] = useState(defaultInTurn);
  const names = t.lang === "el" ? GAME_GREEK : GAME_LABELS;

  return (
    <form
      action={action}
      // Setting up the board, then the opening roll.
      onSubmit={(e) => {
        setMissing(!p1.id || !p2.id);
        if (!p1.id || !p2.id) {
          e.preventDefault();
          return;
        }
        playCheckers(5);
        playDice(2, checkersLength(5) + 0.1);
      }}
      className="card space-y-6 p-5 sm:p-6"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <PickedInputs side={1} value={p1} />
        <PickedInputs side={2} value={p2} />
        <PlayerPicker side={1} players={players} value={p1} onChange={setP1} exclude={p2.id} same={state?.same?.side === 1 ? state.same.people : undefined} lastRequired={lastRequired} />
        <PlayerPicker side={2} players={players} value={p2} onChange={setP2} exclude={p1.id} same={state?.same?.side === 2 ? state.same.people : undefined} lastRequired={lastRequired} />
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
        <label className="mt-3 flex min-h-11 items-center gap-3 text-sm font-semibold">
          <input type="checkbox" name="inTurn" className="h-5 w-5 accent-felt" checked={inTurn} onChange={(e) => setInTurn(e.target.checked)} />
          {t("Play the games in turn")}
        </label>
        <p className="text-xs text-muted">
          {inTurn
            ? t("{0}, then {1}, then {2}, and again. You can still change a round on the board.", names[game], names[gameAfter(game)], names[gameAfter(gameAfter(game))])
            : t("Each new round starts as Portes; change it on the board when you play something else.")}
        </p>
      </fieldset>

      {(missing || (state?.error && !state.same)) && (
        <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(missing ? N_("Pick both players.") : state!.error!)}</p>
      )}

      <button className="btn-primary w-full py-3 text-base" disabled={pending}>
        {pending ? t("Starting…") : t("Start match")}
      </button>
    </form>
  );
}
