"use client";

import { useActionState, useState, useTransition } from "react";
import {
  adminAddRound,
  adminDeleteMatch,
  adminReopenMatch,
  adminUpdateMatch,
  deleteRound,
  updateRound,
} from "@/app/actions/matches";
import type { ActionResult } from "@/lib/action-result";
import { GAME_TYPES, type GameType } from "@/lib/constants";
import { GAME_LABELS } from "@/lib/format";

type Player = { id: number; name: string };

function Feedback({ state }: { state: ActionResult | null }) {
  if (!state) return null;
  return state.error ? (
    <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>
  ) : (
    <p className="rounded-lg bg-felt-soft px-3 py-2 text-sm text-felt">Saved. Stats have been recalculated.</p>
  );
}

function RoundFields({
  players,
  defaults,
  showDuration = true,
}: {
  players: Player[];
  defaults: { winnerId?: number; points?: number; gameType?: GameType; durationSeconds?: number };
  showDuration?: boolean;
}) {
  const d = defaults.durationSeconds ?? 0;
  return (
    <div className={`grid gap-3 text-left ${showDuration ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
      <label>
        <span className="label">Winner</span>
        <select name="winnerId" className="input" defaultValue={defaults.winnerId ?? players[0].id}>
          {players.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <label>
        <span className="label">Points</span>
        <select name="points" className="input" defaultValue={defaults.points ?? 1}>
          <option value={1}>1 · Normal</option>
          <option value={2}>2 · Gammon</option>
          <option value={3}>3 · Backgammon</option>
        </select>
      </label>
      <label>
        <span className="label">Game</span>
        <select name="gameType" className="input" defaultValue={defaults.gameType ?? "portes"}>
          {GAME_TYPES.map((g) => (
            <option key={g} value={g}>{GAME_LABELS[g]}</option>
          ))}
        </select>
      </label>
      {showDuration && <div>
        <span className="label">Duration (m : s)</span>
        <div className="flex items-center gap-1">
          <input name="minutes" type="number" min={0} className="input" aria-label="Minutes" defaultValue={Math.floor(d / 60)} />
          <span>:</span>
          <input name="seconds" type="number" min={0} max={59} className="input" aria-label="Seconds" defaultValue={d % 60} />
        </div>
      </div>}
    </div>
  );
}

/** Edit / delete for one round: players while their match is live, admins (with tools on) always. */
export function RoundControls({
  round,
  players,
  showDuration,
}: {
  round: { id: number; roundNumber: number; winnerId: number; points: number; gameType: GameType; durationSeconds: number };
  players: Player[];
  showDuration: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(async (prev, fd) => {
    const res = await updateRound(prev, fd);
    if (res.ok) setOpen(false);
    return res;
  }, null);
  const [deleting, startDelete] = useTransition();

  return (
    <>
      <div className="flex justify-end gap-1">
        <button className="min-h-10 rounded-lg px-2.5 text-sm font-semibold text-felt hover:bg-felt-soft" onClick={() => setOpen(true)}>
          Edit
        </button>
        <button
          className="min-h-10 rounded-lg px-2.5 text-sm font-semibold text-danger hover:bg-danger-soft"
          disabled={deleting}
          onClick={() =>
            startDelete(async () => {
              const res = await deleteRound(round.id);
              if (res.error) alert(res.error);
            })
          }
        >
          Delete
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => setOpen(false)}>
          <form
            action={action}
            className="card max-h-[90dvh] w-full max-w-2xl space-y-4 overflow-y-auto p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-left text-lg font-bold">Edit round {round.roundNumber}</h3>
            <input type="hidden" name="roundId" value={round.id} />
            <RoundFields players={players} defaults={round} showDuration={showDuration} />
            <Feedback state={state?.error ? state : null} />
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save round"}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

export function AdminMatchPanel({
  match,
  players,
}: {
  match: {
    id: number;
    status: "active" | "completed";
    targetScore: number | null;
    startedAt: string;
    endedAt: string;
    durationSeconds: number | null;
    roundsPlayed: number;
  };
  players: Player[];
}) {
  const [matchState, matchAction, matchPending] = useActionState<ActionResult | null, FormData>(adminUpdateMatch, null);
  const [roundState, roundAction, roundPending] = useActionState<ActionResult | null, FormData>(adminAddRound, null);
  const [busy, startBusy] = useTransition();
  const d = match.durationSeconds ?? 0;
  const completed = match.status === "completed";

  return (
    <section className="mt-10 rounded-2xl border-2 border-dashed border-wood/40 p-4 sm:p-5">
      <h2 className="mb-1 text-lg font-bold text-wood">Admin overrides</h2>
      <p className="mb-5 text-sm text-muted">
        Changes here rewrite history. Scores, the winner, player stats and head-to-head totals are recalculated on save.
      </p>

      <form action={matchAction} className="card mb-4 space-y-4 p-4">
        <h3 className="font-bold">Match details</h3>
        <input type="hidden" name="matchId" value={match.id} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className="label">Started</span>
            <input type="datetime-local" step={1} name="startedAt" className="input" defaultValue={match.startedAt} required />
          </label>
          <label>
            <span className="label">Target score</span>
            <input type="number" min={1} max={99} name="targetScore" className="input" defaultValue={match.targetScore ?? ""} />
          </label>
          {completed && (
            <>
              <label>
                <span className="label">Ended</span>
                <input type="datetime-local" step={1} name="endedAt" className="input" defaultValue={match.endedAt} required />
              </label>
              <div>
                <span className="label">Playing time (h : m : s)</span>
                <div className="flex items-center gap-1">
                  <input name="hours" type="number" min={0} className="input" aria-label="Hours" defaultValue={Math.floor(d / 3600)} />
                  <span>:</span>
                  <input name="minutes" type="number" min={0} max={59} className="input" aria-label="Minutes" defaultValue={Math.floor((d % 3600) / 60)} />
                  <span>:</span>
                  <input name="seconds" type="number" min={0} max={59} className="input" aria-label="Seconds" defaultValue={d % 60} />
                </div>
              </div>
            </>
          )}
        </div>
        <Feedback state={matchState} />
        <button className="btn-primary" disabled={matchPending}>{matchPending ? "Saving…" : "Save match"}</button>
      </form>

      <form action={roundAction} className="card mb-4 space-y-4 p-4">
        <h3 className="font-bold">Add a missed round</h3>
        <input type="hidden" name="matchId" value={match.id} />
        <label className="block max-w-xs">
          <span className="label">This is round</span>
          <select name="position" className="input" defaultValue={match.roundsPlayed + 1} key={match.roundsPlayed}>
            {Array.from({ length: match.roundsPlayed + 1 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
                {n <= match.roundsPlayed ? ` (current ${n}${n < match.roundsPlayed ? "+" : ""} moves up one)` : " (after the last round)"}
              </option>
            ))}
          </select>
        </label>
        <RoundFields players={players} defaults={{}} />
        <Feedback state={roundState} />
        <button className="btn-secondary" disabled={roundPending}>{roundPending ? "Adding…" : "Add round"}</button>
      </form>

      <div className="flex flex-wrap gap-2">
        {completed && (
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => {
              if (confirm("Re-open this match so play can continue?")) {
                startBusy(async () => {
                  const res = await adminReopenMatch(match.id);
                  if (res.error) alert(res.error);
                });
              }
            }}
          >
            Re-open match
          </button>
        )}
        <button
          className="btn-danger"
          disabled={busy}
          onClick={() => {
            if (confirm("Delete this match and all its rounds? This cannot be undone.")) {
              startBusy(async () => {
                const res = await adminDeleteMatch(match.id);
                if (res?.error) alert(res.error);
              });
            }
          }}
        >
          Delete match
        </button>
      </div>
    </section>
  );
}
