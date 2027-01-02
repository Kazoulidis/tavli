"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { finishMatch, logRound, rematch, setNextGame, setPaused, undoLastRound } from "@/app/actions/matches";
import { gameAfter } from "@/lib/constants";
import { formatClock, GAME_GREEK, GAME_LABELS } from "@/lib/format";
import { matchElapsedMs } from "@/lib/timer";
import { checkersLength, playBoxClose, playCheckers, playDice, playSlide } from "@/lib/sounds";
import { Icon } from "@/components/nav-links";
import { useT } from "@/components/i18n";
import { useKeepAwake } from "@/components/keep-awake";
import { scoreSound, useServerNow, type LiveMatch } from "../live-tracker";

/** A second tap this soon is the same hand, not another round. */
const SAME_TAP_MS = 1_200;

/** Who sits where, so that a rematch leaves everyone in their place. */
let seats: { pair: string; swapped: boolean; facing: boolean } | null = null;

/**
 * The score for a phone lying next to the board. Upright, each player has the half in front of them, the far one
 * turned around; sideways, the halves are next to each other for two people on the same side.
 */
export function TableMode({ match, serverNow, canPlay, viewerId, waitingFor, over }: {
  match: LiveMatch;
  serverNow: number;
  canPlay: boolean;
  viewerId: number | null;
  /** Who has to answer first; nobody can score until then. */
  waitingFor: string | null;
  over: { winnerId: number | null; ms: number; undo: boolean; rematch: boolean } | null;
}) {
  const t = useT();
  const router = useRouter();
  const now = useServerNow(serverNow);
  const [isPending, startTransition] = useTransition();
  const [game, setGame] = useOptimistic(match.nextGameType);
  const [error, setError] = useState<string | null>(null);
  // Whoever holds the phone has the near half.
  const pair = `${match.player1.id}-${match.player2.id}`;
  const [swapped, setSwapped] = useState(() => (seats?.pair === pair ? seats.swapped : match.player1.id === viewerId));
  const [facing, setFacing] = useState(() => (seats?.pair === pair ? seats.facing : true));
  const lastTap = useRef(-SAME_TAP_MS);
  const paused = match.timer.pausedAt !== null && !waitingFor;
  const locked = isPending || !!waitingFor || !!over;
  useKeepAwake(!over && !paused);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, waitingFor ? 3_000 : 8_000);
    return () => clearInterval(timer);
  }, [router, waitingFor]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 5_000);
    return () => clearTimeout(timer);
  }, [error]);

  const run = (fn: () => Promise<{ error?: string } | undefined>) =>
    startTransition(async () => {
      setError(null);
      const res = await fn();
      if (res?.error) setError(res.error);
      router.refresh();
    });

  const score = (winner: LiveMatch["player1"], points: 1 | 2 | 3, at: number) => {
    if (at - lastTap.current < SAME_TAP_MS) return;
    lastTap.current = at;
    scoreSound(match, winner, points);
    run(() => logRound({ matchId: match.id, winnerId: winner.id, points, gameType: game, expectedRounds: match.roundsPlayed }));
  };

  const close = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    router.push(`/matches/${match.id}`);
  };

  const half = (p: LiveMatch["player1"], first: boolean, far: boolean) => {
    const won = over?.winnerId === p.id;
    const toGo = match.targetScore ? Math.max(0, match.targetScore - p.score) : null;
    const tone = first ? "bg-felt text-on-felt" : "bg-surface text-ink";
    return (
      <section className={`relative flex min-h-0 min-w-0 flex-1 ${tone} ${over && !won ? "opacity-60" : ""}`} aria-label={p.name}>
        <div className={`relative flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center overflow-hidden px-3 py-2 ${far && facing ? "portrait:rotate-180" : ""}`}>
          {canPlay && !over && (
            <button
              className="absolute inset-0 touch-manipulation select-none active:bg-black/10 disabled:cursor-default"
              disabled={locked}
              onClick={(e) => score(p, 1, e.timeStamp)}
              aria-label={t("{0} wins, 1 point", p.name)}
            />
          )}
          <div className="pointer-events-none max-w-full truncate text-2xl font-bold landscape:text-xl">{p.name}</div>
          <div className="pointer-events-none text-[min(24vh,44vw)] font-black leading-[1.05] tabular-nums landscape:text-[min(46vh,24vw)]">{p.score}</div>
          <div className="pointer-events-none min-h-5 text-sm opacity-80">
            {won ? <b className="text-lg">{t("Winner")}</b> : over ? null : toGo !== null ? t("{0} to go", toGo) : canPlay ? t("Tap here for +1") : null}
          </div>
          {canPlay && !over && (
            <div className="relative mt-2 flex gap-3">
              {([2, 3] as const).map((n) => (
                <button
                  key={n}
                  className="btn min-h-12 min-w-20 border border-current bg-transparent text-xl font-black"
                  disabled={locked}
                  onClick={(e) => score(p, n, e.timeStamp)}
                  aria-label={n === 2 ? t("{0} wins with a gammon, 2 points", p.name) : t("{0} wins with a backgammon, 3 points", p.name)}
                >
                  +{n}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    );
  };

  const sides = swapped ? [match.player2, match.player1] : [match.player1, match.player2];
  const names = t.lang === "el" ? GAME_GREEK : GAME_LABELS;
  const tool = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink disabled:opacity-40";
  const canUndo = canPlay && match.roundsPlayed > 0 && !waitingFor && (!over || over.undo);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] landscape:flex-row">
      {half(sides[0], sides[0] === match.player1, true)}
      <div className="relative flex shrink-0 items-center justify-between gap-1.5 border-line bg-bg px-2 py-2 portrait:border-y landscape:w-32 landscape:flex-col landscape:border-x">
        <button className={tool} onClick={close} aria-label={t("Leave table mode")} title={t("Leave table mode")}><Icon name="close" /></button>
        <button
          className="min-w-0 flex-1 rounded-xl px-1 py-1 text-center leading-tight enabled:hover:bg-surface-2 landscape:flex-none"
          disabled={!canPlay || locked}
          onClick={() => {
            const next = gameAfter(game);
            playCheckers(1);
            run(() => {
              setGame(next);
              return setNextGame(match.id, next);
            });
          }}
          aria-label={over ? undefined : t("Change the game: now {0}", names[game])}
        >
          <span className="block font-mono text-lg font-bold tabular-nums">{formatClock(over ? over.ms : matchElapsedMs(match.timer, now))}</span>
          <span className="line-clamp-2 text-xs text-muted">
            {over ? t("Finished") : waitingFor ? t("Waiting for {0}", waitingFor) : paused ? t("Paused") : <>{t("Round {0}", match.roundsPlayed + 1)} · <b className="text-felt">{names[game]}</b></>}
          </span>
        </button>
        <div className="flex items-center gap-1.5 landscape:grid landscape:grid-cols-2">
          {!over && (
            <button className={tool} onClick={() => setSwapped(!swapped)} aria-label={t("Swap sides")} title={t("Swap sides")}>
              <Icon name="swap" className="h-5 w-5 landscape:rotate-90" />
            </button>
          )}
          {!over && (
            <button className={`${tool} landscape:hidden`} onClick={() => setFacing(!facing)} aria-pressed={facing} aria-label={t("Turn the far half around")} title={t("Turn the far half around")}>
              <Icon name="turn" />
            </button>
          )}
          {canPlay && !over && (
            <button
              className={tool}
              disabled={isPending || !!waitingFor}
              onClick={() => {
                if (paused) playCheckers(1);
                else playSlide();
                run(() => setPaused(match.id, !paused));
              }}
              aria-label={paused ? t("Resume") : t("Pause")}
              title={paused ? t("Resume") : t("Pause")}
            >
              <Icon name={paused ? "play" : "pause"} />
            </button>
          )}
          {canPlay && over?.rematch && (
            <button
              className="btn-primary min-h-11 px-4 landscape:col-span-2 landscape:px-2"
              disabled={isPending}
              onClick={() => {
                playCheckers(5);
                playDice(2, checkersLength(5) + 0.1);
                seats = { pair, swapped, facing };
                run(() => rematch(match.id, true));
              }}
            >
              {t("Rematch")}
            </button>
          )}
          {canPlay && (
            <button
              className={tool}
              disabled={isPending || !canUndo}
              onClick={() => {
                playSlide();
                run(() => undoLastRound(match.id, match.roundsPlayed));
              }}
              aria-label={t("Undo last round")}
              title={t("Undo last round")}
            >
              <Icon name="undo" />
            </button>
          )}
          {/* An open match has no last point, so it is finished by hand. */}
          {canPlay && !over && !match.targetScore && match.roundsPlayed > 0 && (
            <button
              className={tool}
              disabled={locked}
              onClick={() => {
                if (!window.confirm(t("Finish this match at {0}–{1}?", match.player1.score, match.player2.score))) return;
                playBoxClose();
                run(() => finishMatch(match.id));
              }}
              aria-label={t("Finish match")}
              title={t("Finish match")}
            >
              <Icon name="check" />
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="absolute inset-x-3 top-full z-10 mt-2 rounded-xl bg-danger-soft px-3 py-2 text-center text-sm font-semibold text-danger shadow-lg landscape:-inset-x-24 landscape:bottom-3 landscape:top-auto">
            {t(error)}
          </p>
        )}
      </div>
      {half(sides[1], sides[1] === match.player1, false)}
    </div>
  );
}
