"use client";

import { useEffect, useOptimistic, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { finishMatch, logRound, setNextGame, setPaused, undoLastRound } from "@/app/actions/matches";
import { GAME_TYPES, type GameType } from "@/lib/constants";
import { formatClock, GAME_GREEK, GAME_LABELS } from "@/lib/format";
import { matchElapsedMs, roundElapsedMs, type TimerState } from "@/lib/timer";
import { checkersLength, playBoxClose, playCheckers, playDice, playSlide, setSoundEnabled, soundEnabled, subscribeSound } from "@/lib/sounds";
import { Avatar } from "@/components/ui";
import { Icon } from "@/components/nav-links";
import { useT } from "@/components/i18n";
import { useKeepAwake } from "@/components/keep-awake";
import { TableLink } from "./table-link";

type Side = { id: number; name: string; avatar: number | null; score: number; rounds: number };

export type LiveMatch = {
  id: number;
  player1: Side;
  player2: Side;
  roundsPlayed: number;
  targetScore: number | null;
  nextGameType: GameType;
  /** The games take turns; otherwise each round starts as Portes. */
  inTurn: boolean;
  timer: TimerState;
  /** Something here waits for an answer (see WaitingCard), so the score cannot change meanwhile. */
  waiting: { stopped: boolean; roundMs: number | null } | null;
  lastRound: { number: number; winnerName: string; points: number; gameType: GameType } | null;
};

/** Server time, extrapolated with the local clock. */
export function useServerNow(serverNow: number) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const offset = serverNow - Date.now();
    const t = setInterval(() => setNow(Date.now() + offset), 250);
    return () => clearInterval(t);
  }, [serverNow]);
  return now;
}

/** The winner bears off (more checkers for a gammon), then the box shuts on the winning point or the dice roll for the next round. */
export function scoreSound(match: LiveMatch, winner: Side, points: 1 | 2 | 3) {
  const clacks = points * 2;
  playCheckers(clacks);
  if (match.targetScore && winner.score + points >= match.targetScore) playBoxClose(checkersLength(clacks) + 0.15);
  else playDice(points === 1 ? 2 : 3, checkersLength(clacks) + 0.12);
  navigator.vibrate?.(points === 1 ? 30 : points === 2 ? [30, 40, 30] : [30, 40, 30, 40, 30]);
}

function useSound() {
  return useSyncExternalStore(subscribeSound, soundEnabled, () => true);
}

export function LiveTracker({ match, serverNow, canPlay }: { match: LiveMatch; serverNow: number; canPlay: boolean }) {
  const t = useT();
  const router = useRouter();
  const now = useServerNow(serverNow);
  const sound = useSound();
  const [isPending, startTransition] = useTransition();
  // The server owns the next game; a tap shows the new choice until the server confirms it.
  const [game, setGame] = useOptimistic(match.nextGameType);
  const [inTurn, setInTurn] = useOptimistic(match.inTurn);
  const [error, setError] = useState<string | null>(null);
  const over = !!match.waiting?.stopped;
  const paused = match.timer.pausedAt !== null && !over;
  // Nobody can score until the question is answered.
  const locked = isPending || !!match.waiting;
  const afterWaiting = match.waiting?.roundMs ?? null;
  const round = match.roundsPlayed + (afterWaiting === null ? 1 : 2);
  useKeepAwake(!paused && !over);

  // Keep spectators and second phones in sync.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 8000);
    return () => clearInterval(timer);
  }, [router]);

  const run = (fn: () => Promise<{ error?: string } | undefined>) =>
    startTransition(async () => {
      setError(null);
      const res = await fn();
      if (res?.error) setError(res.error);
      router.refresh();
    });

  const score = (winnerId: number, points: 1 | 2 | 3) => {
    scoreSound(match, winnerId === match.player1.id ? match.player1 : match.player2, points);
    run(() =>
      logRound({ matchId: match.id, winnerId, points, gameType: game, expectedRounds: match.roundsPlayed }),
    );
  };

  const roundMs = Math.max(0, roundElapsedMs(match.timer, now) - (afterWaiting ?? 0));
  // The server abandons a round after an hour (see expireStaleMatches); warn ten minutes ahead.
  const roundRunningLong = !over && roundMs > 50 * 60_000;

  const playerCard = (p: Side, order: string) => {
    const toGo = match.targetScore ? Math.max(0, match.targetScore - p.score) : null;
    return (
      <div className={`card flex min-w-0 flex-col p-3 text-center short:p-2.5 ${order}`}>
        <div className="flex min-w-0 items-center justify-center gap-2">
          <Avatar id={p.id} name={p.name} version={p.avatar} size="sm" />
          <span className="truncate text-sm font-bold sm:text-base">{p.name}</span>
        </div>
        <div className="my-1 text-6xl font-black leading-none tabular-nums short:text-5xl">{p.score}</div>
        <div className="text-xs text-muted">
          {t.plural(p.rounds, "round")}
          {toGo !== null && <> · {t("{0} to go", toGo)}</>}
        </div>
        {canPlay && (
          // +1 is the everyday tap, so it gets the full width; the rarer +2 / +3 sit smaller below it.
          <div className="mt-auto grid grid-cols-2 gap-2 pt-3 short:mt-0 short:pt-2">
            <button
              className="btn-primary col-span-2 min-h-14 px-2 text-2xl font-black short:min-h-11"
              disabled={locked}
              onClick={() => score(p.id, 1)}
              aria-label={t("{0} wins, 1 point", p.name)}
            >
              +1
            </button>
            <button
              className="btn min-h-10 border border-wood/50 bg-wood-soft px-0 py-1 text-sm font-black text-wood"
              disabled={locked}
              onClick={() => score(p.id, 2)}
              aria-label={t("{0} wins with a gammon, 2 points", p.name)}
              title={t("Gammon")}
            >
              +2
            </button>
            <button
              className="btn min-h-10 border border-danger/40 bg-danger-soft px-0 py-1 text-sm font-black text-danger"
              disabled={locked}
              onClick={() => score(p.id, 3)}
              aria-label={t("{0} wins with a backgammon, 3 points", p.name)}
              title={t("Backgammon")}
            >
              +3
            </button>
          </div>
        )}
      </div>
    );
  };

  // Upright: scores on top, controls below. Sideways (or a wide screen): the
  // players flank the controls. Class names stay literal so Tailwind sees them.
  return (
    <div className={`grid grid-cols-2 gap-3 landscape:min-[600px]:grid-cols-[1fr_minmax(15rem,1.2fr)_1fr]`}>
      {/* Clocks, game and controls: on top when upright, in the middle when sideways */}
      <div className={`col-span-2 flex flex-col gap-3 landscape:min-[600px]:order-2 landscape:min-[600px]:col-span-1`}>
        <div className="card flex items-center justify-between gap-3 p-3 short:p-2.5">
          <div className="flex gap-5">
            <Clock label={t("Match")} ms={matchElapsedMs(match.timer, now)} big />
            {!over && <Clock label={t("Round {0}", round)} ms={roundMs} warn={roundRunningLong} />}
          </div>
          <div className="flex items-center gap-1.5">
            <TableLink matchId={match.id} small />
            <button
              className={`btn-secondary w-11 px-0 ${sound ? "" : "text-muted"}`}
              onClick={() => setSoundEnabled(!sound)}
              aria-label={sound ? t("Mute table sounds") : t("Turn table sounds on")}
              title={sound ? t("Mute table sounds") : t("Turn table sounds on")}
              aria-pressed={sound}
            >
              <Icon name={sound ? "sound" : "mute"} className="h-5 w-5" />
            </button>
            {canPlay && !over && (
              <button
                className={`${paused ? "btn-primary" : "btn-secondary"} whitespace-nowrap px-3`}
                disabled={isPending}
                onClick={() => {
                  if (paused) playCheckers(1);
                  else playSlide();
                  run(() => setPaused(match.id, !paused));
                }}
              >
                {paused ? `▶ ${t("Resume")}` : `❚❚ ${t("Pause")}`}
              </button>
            )}
          </div>
        </div>
        {roundRunningLong && (
          <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
            {t("This round has run for almost an hour. At one hour it is dropped and the match finishes at the current score.")}
          </p>
        )}
        {paused && (
          <p className="rounded-xl bg-wood-soft px-3 py-2 text-sm font-semibold text-wood">
            {t("Paused. The clocks are stopped.")}
          </p>
        )}

        <div className="card p-3 short:p-2.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">{t("Round {0} game", round)}</span>
            <label className={`flex items-center gap-1.5 text-xs font-semibold ${inTurn ? "text-felt" : "text-muted"}`}>
              <input
                type="checkbox"
                className="h-4 w-4 accent-felt"
                checked={inTurn}
                disabled={!canPlay || locked}
                onChange={(e) => {
                  const on = e.target.checked;
                  run(() => {
                    setInTurn(on);
                    return setNextGame(match.id, game, on);
                  });
                }}
              />
              {t("In turn")}
            </label>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {GAME_TYPES.map((g) => (
              <button
                key={g}
                disabled={!canPlay || locked}
                onClick={() => {
                  playCheckers(1);
                  run(() => {
                    setGame(g);
                    return setNextGame(match.id, g);
                  });
                }}
                className={`min-h-12 rounded-xl border px-1 py-1.5 text-center transition disabled:cursor-default ${
                  game === g ? "border-felt bg-felt-soft text-felt" : "border-line enabled:hover:bg-surface-2"
                }`}
              >
                <span className="block text-sm font-bold">{t.lang === "el" ? GAME_GREEK[g] : GAME_LABELS[g]}</span>
                <span className="block text-[11px] text-muted short:hidden">{t.lang === "el" ? GAME_LABELS[g] : GAME_GREEK[g]}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Always present, so the layout does not jump when the first round is logged. */}
        {canPlay && (
          <div className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-1 text-sm">
            {match.lastRound ? (
              <>
                <span className="min-w-0 truncate text-muted">
                  {t("Round {0}", match.lastRound.number)}: <b className="text-ink">{match.lastRound.winnerName}</b> +
                  {match.lastRound.points} · {(t.lang === "el" ? GAME_GREEK : GAME_LABELS)[match.lastRound.gameType]}
                </span>
                <button
                  className="min-h-10 shrink-0 rounded-lg px-3 text-sm font-bold text-felt hover:bg-felt-soft disabled:opacity-40"
                  disabled={locked}
                  onClick={() => {
                    playSlide();
                    run(() => undoLastRound(match.id, match.roundsPlayed));
                  }}
                >
                  {t("Undo")}
                </button>
              </>
            ) : (
              <span className="text-muted">{match.waiting ? t("Waiting") : t("First round in progress")}</span>
            )}
          </div>
        )}

        {error && <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{t(error)}</p>}

        <TableLink matchId={match.id} />

        {canPlay && (
          <div className={`flex items-center justify-between gap-3 landscape:min-[600px]:mt-auto`}>
            <p className="text-xs text-muted">
              {match.targetScore ? t("First to {0} wins.", match.targetScore) : t("Open match.")}
            </p>
            <button
              className="btn-secondary"
              disabled={locked}
              onClick={() => {
                if (match.roundsPlayed > 0) playBoxClose();
                run(() => finishMatch(match.id));
              }}
            >
              {match.roundsPlayed === 0 ? t("Discard match") : t("Finish match")}
            </button>
          </div>
        )}
      </div>

      {playerCard(match.player1, `order-first landscape:min-[600px]:order-1`)}
      {playerCard(match.player2, `order-first landscape:min-[600px]:order-3`)}
    </div>
  );
}

function Clock({ label, ms, big = false, warn = false }: { label: string; ms: number; big?: boolean; warn?: boolean }) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className={`font-mono font-bold tabular-nums ${big ? "text-2xl" : "text-lg"} ${warn ? "text-danger" : big ? "" : "text-muted"}`}>{formatClock(ms)}</div>
    </div>
  );
}
