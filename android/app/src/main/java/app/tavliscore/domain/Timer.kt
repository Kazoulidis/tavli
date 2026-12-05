package app.tavliscore.domain

import app.tavliscore.model.Match

// Same timer maths as the server's src/lib/timer.ts. All instants are epoch ms.

private fun openPause(m: Match, now: Long) = m.pausedAt?.let { maxOf(0, now - it) } ?: 0

fun matchElapsedMs(m: Match, now: Long): Long {
    val end = m.endedAt ?: now
    return maxOf(0, end - m.startedAt - m.pausedMs - (if (m.endedAt != null) 0 else openPause(m, now)))
}

fun roundElapsedMs(m: Match, now: Long): Long {
    if (m.endedAt != null) return 0
    return maxOf(0, now - m.roundStartedAt - m.roundPausedMs - openPause(m, now))
}

/**
 * Folds an open pause into the totals, so `now` can become a round boundary
 * while the match stays paused.
 */
fun settlePause(m: Match, now: Long): Match {
    val start = m.pausedAt ?: return m
    val gap = maxOf(0, now - start)
    return m.copy(pausedMs = m.pausedMs + gap, roundPausedMs = m.roundPausedMs + gap, pausedAt = now)
}
