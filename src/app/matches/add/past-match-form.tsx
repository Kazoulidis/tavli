"use client";

import { useState, useTransition } from "react";
import { adminAddPastMatch } from "@/app/actions/matches";
import { GAME_TYPES, type GameType } from "@/lib/constants";
import { formatDuration, GAME_GREEK, GAME_LABELS } from "@/lib/format";
import { useT } from "@/components/i18n";

type Player = { id: number; name: string };
type RoundDraft = { key: number; winner: 1 | 2 | null; points: 1 | 2 | 3; gameType: GameType; minutes: string; seconds: string };

let nextKey = 1;
const blankRound = (from?: RoundDraft): RoundDraft => ({
  key: nextKey++,
  winner: null,
  points: 1,
  gameType: from?.gameType ?? "portes",
  minutes: from?.minutes ?? "",
  seconds: from?.seconds ?? "",
});

const secondsOf = (r: RoundDraft) => (Number(r.minutes) || 0) * 60 + (Number(r.seconds) || 0);

/** "2026-10-18T20:15" → the same wall-clock time plus `seconds`, in the same format. */
function addToLocal(value: string, seconds: number) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const later = new Date(d.getTime() + seconds * 1000);
  const off = later.getTimezoneOffset() * 60_000;
  return new Date(later.getTime() - off).toISOString().slice(0, 16).replace("T", " ");
}

function PlayerSelect({
  side,
  players,
  value,
  name,
  exclude,
  onChange,
  onName,
}: {
  side: 1 | 2;
  players: Player[];
  value: string;
  name: string;
  exclude: string;
  onChange: (v: string) => void;
  onName: (v: string) => void;
}) {
  const t = useT();
  return (
    <label className="block">
      <span className="label">{t("Player {0}", side)}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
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
          className="input mt-2"
          value={name}
          onChange={(e) => onName(e.target.value)}
          aria-label={t("New player {0} name", side)}
          maxLength={40}
        />
      )}
    </label>
  );
}

export function PastMatchForm({ players }: { players: Player[] }) {
  const t = useT();
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [n1, setN1] = useState("");
  const [n2, setN2] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [target, setTarget] = useState("");
  const [rounds, setRounds] = useState<RoundDraft[]>(() => [blankRound()]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const nameOf = (side: 1 | 2) => {
    const v = side === 1 ? p1 : p2;
    if (v === "new") return (side === 1 ? n1 : n2) || t("Player {0}", side);
    return players.find((p) => String(p.id) === v)?.name ?? t("Player {0}", side);
  };
  const score = (side: 1 | 2) => rounds.reduce((n, r) => n + (r.winner === side ? r.points : 0), 0);
  const won = (side: 1 | 2) => rounds.filter((r) => r.winner === side).length;
  const playing = rounds.reduce((n, r) => n + secondsOf(r), 0);

  const update = (key: number, patch: Partial<RoundDraft>) =>
    setRounds((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, by: -1 | 1) =>
    setRounds((rs) => {
      const j = i + by;
      if (j < 0 || j >= rs.length) return rs;
      const copy = [...rs];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });

  const submit = () => {
    setError(null);
    if (!p1 || !p2) return setError(t("Pick both players."));
    if (!start) return setError(t("Enter the start time."));
    const missing = rounds.findIndex((r) => r.winner === null);
    if (missing >= 0) return setError(t("Round {0}: pick the winner.", missing + 1));
    startTransition(async () => {
      const res = await adminAddPastMatch({
        player1Id: p1,
        player1Name: n1,
        player2Id: p2,
        player2Name: n2,
        targetScore: target ? Number(target) : null,
        startedAt: start,
        endedAt: end,
        rounds: rounds.map((r) => ({
          winner: r.winner as 1 | 2,
          points: r.points,
          gameType: r.gameType,
          durationSeconds: secondsOf(r),
        })),
      });
      if (res?.error) setError(res.error);
    });
  };

  return (
    <div className="space-y-4">
      <div className="card grid gap-4 p-4 sm:grid-cols-2">
        <PlayerSelect side={1} players={players} value={p1} name={n1} exclude={p2} onChange={setP1} onName={setN1} />
        <PlayerSelect side={2} players={players} value={p2} name={n2} exclude={p1} onChange={setP2} onName={setN2} />
        <label className="block">
          <span className="label">{t("Started")}</span>
          <input type="datetime-local" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">{t("Ended (empty = start + playing time)")}</span>
          <input type="datetime-local" className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">{t("Played to (empty = open)")}</span>
          <input
            type="number"
            min={1}
            max={99}
            inputMode="numeric"
            className="input"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        </label>
      </div>

      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-bold">{t("Rounds, in playing order")}</h2>
          <span className="text-sm tabular-nums text-muted">
            {nameOf(1)} {score(1)} – {score(2)} {nameOf(2)}
          </span>
        </div>
        <ol className="space-y-3">
          {rounds.map((r, i) => (
            <li key={r.key} className="rounded-xl border border-line p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-sm font-bold">{t("Round {0}", i + 1)}</span>
                <div className="flex gap-1">
                  <button type="button" className="btn-secondary min-h-9 w-9 px-0" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t("Move round {0} up", i + 1)}>
                    ↑
                  </button>
                  <button type="button" className="btn-secondary min-h-9 w-9 px-0" onClick={() => move(i, 1)} disabled={i === rounds.length - 1} aria-label={t("Move round {0} down", i + 1)}>
                    ↓
                  </button>
                  <button
                    type="button"
                    className="btn-danger min-h-9 w-9 px-0"
                    onClick={() => setRounds((rs) => rs.filter((x) => x.key !== r.key))}
                    disabled={rounds.length === 1}
                    aria-label={t("Remove round {0}", i + 1)}
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                <div className="grid grid-cols-2 gap-2">
                  {([1, 2] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => update(r.key, { winner: side })}
                      aria-pressed={r.winner === side}
                      className={`min-h-11 truncate rounded-xl border px-2 text-sm font-semibold ${
                        r.winner === side ? "border-felt bg-felt text-on-felt" : "border-line hover:bg-surface-2"
                      }`}
                    >
                      {t("{0} won", nameOf(side))}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {([1, 2, 3] as const).map((pts) => (
                    <button
                      key={pts}
                      type="button"
                      onClick={() => update(r.key, { points: pts })}
                      aria-pressed={r.points === pts}
                      title={pts === 1 ? t("Normal") : pts === 2 ? t("Gammon") : t("Backgammon")}
                      className={`min-h-11 min-w-11 rounded-xl border text-sm font-bold ${
                        r.points === pts ? "border-wood bg-wood text-white" : "border-line hover:bg-surface-2"
                      }`}
                    >
                      +{pts}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                <select
                  className="input"
                  value={r.gameType}
                  onChange={(e) => update(r.key, { gameType: e.target.value as GameType })}
                  aria-label={t("Round {0} game", i + 1)}
                >
                  {GAME_TYPES.map((g) => (
                    <option key={g} value={g}>
                      {(t.lang === "el" ? GAME_GREEK : GAME_LABELS)[g]}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    className="input w-16"
                    value={r.minutes}
                    onChange={(e) => update(r.key, { minutes: e.target.value })}
                    aria-label={t("Round {0} minutes", i + 1)}
                  />
                  <span className="text-sm text-muted">m</span>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    inputMode="numeric"
                    className="input w-16"
                    value={r.seconds}
                    onChange={(e) => update(r.key, { seconds: e.target.value })}
                    aria-label={t("Round {0} seconds", i + 1)}
                  />
                  <span className="text-sm text-muted">s</span>
                </div>
              </div>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="btn-secondary mt-3 w-full"
          onClick={() => setRounds((rs) => [...rs, blankRound(rs[rs.length - 1])])}
        >
          {t("+ Add round")}
        </button>
      </div>

      <div className="card p-4 text-sm">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Fact label={t("Score")} value={`${score(1)} – ${score(2)}`} />
          <Fact label={t("Rounds won")} value={`${won(1)} – ${won(2)}`} />
          <Fact label={t("Playing time")} value={formatDuration(playing)} />
          <Fact label={t("Ends")} value={end ? end.replace("T", " ") : addToLocal(start, playing) || "—"} />
        </div>
        <p className="mt-2 text-xs text-muted">
          {score(1) === score(2)
            ? t("Level score: saved as a draw.")
            : t("{0} is recorded as the winner.", score(1) > score(2) ? nameOf(1) : nameOf(2))}
        </p>
      </div>

      {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(error)}</p>}
      <button type="button" className="btn-primary w-full py-3 text-base" disabled={pending} onClick={submit}>
        {pending ? t("Saving…") : t("Save match")}
      </button>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className="font-bold tabular-nums">{value}</div>
    </div>
  );
}
