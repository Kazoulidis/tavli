// Pure timer math shared by the server (round submission) and the client
// (live clock). All instants are epoch milliseconds.

export type TimerState = {
  startedAt: number;
  endedAt: number | null;
  pausedAt: number | null;
  pausedMs: number;
  roundStartedAt: number;
  roundPausedMs: number;
};

/** Current server time; a function so render code stays lint-clean. */
export const serverNow = () => Date.now();

const openPause = (t: TimerState, now: number) => (t.pausedAt ? Math.max(0, now - t.pausedAt) : 0);

export function matchElapsedMs(t: TimerState, now: number) {
  const end = t.endedAt ?? now;
  return Math.max(0, end - t.startedAt - t.pausedMs - (t.endedAt ? 0 : openPause(t, now)));
}

export function roundElapsedMs(t: TimerState, now: number) {
  if (t.endedAt) return 0;
  return Math.max(0, now - t.roundStartedAt - t.roundPausedMs - openPause(t, now));
}

/**
 * Folds an open pause into the accumulated totals, so the instant `now`
 * can safely become a new round boundary while the match stays paused.
 */
export function settlePause(t: TimerState, now: number): TimerState {
  if (!t.pausedAt) return t;
  const gap = openPause(t, now);
  return {
    ...t,
    pausedMs: t.pausedMs + gap,
    roundPausedMs: t.roundPausedMs + gap,
    pausedAt: now,
  };
}
