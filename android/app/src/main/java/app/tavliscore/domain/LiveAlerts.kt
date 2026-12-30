package app.tavliscore.domain

import app.tavliscore.model.Match
import app.tavliscore.model.MatchStatus
import app.tavliscore.model.TavliData
import kotlinx.serialization.Serializable

/** Which live matches get a notification on this phone. Off until switched on in Settings. */
@Serializable
data class LiveAlerts(
    val on: Boolean = false,
    /** Every match; otherwise only those picked by [mine], [players] and [pairs]. */
    val all: Boolean = true,
    /** Matches the signed-in person plays. */
    val mine: Boolean = true,
    /** Followed people, by uid. */
    val players: Set<String> = emptySet(),
    /** Followed rivalries, as [pairKey]. */
    val pairs: Set<String> = emptySet(),
    /** Say how a match ended, instead of only removing its notification. */
    val results: Boolean = true,
) {
    /** [me] is the signed-in person's uid, null in offline mode. */
    fun wants(m: Match, me: String?): Boolean = on && (
        all ||
            (mine && me != null && (m.player1Uid == me || m.player2Uid == me)) ||
            m.player1Uid in players || m.player2Uid in players ||
            pairKey(m.player1Uid, m.player2Uid) in pairs
        )

    val everyMatch get() = on && all

    fun withPlayer(uid: String, follow: Boolean) =
        if (follow) pickedOnly().let { it.copy(players = it.players + uid) } else copy(players = players - uid)

    fun withPair(a: String, b: String, follow: Boolean) =
        if (follow) pickedOnly().let { it.copy(pairs = it.pairs + pairKey(a, b)) } else copy(pairs = pairs - pairKey(a, b))

    fun follows(uid: String) = on && (all || uid in players)
    fun follows(a: String, b: String) = on && (all || pairKey(a, b) in pairs)

    /** Following someone while notifications are off switches them on for that choice only, not for every match. */
    private fun pickedOnly() = if (on) this else LiveAlerts(on = true, all = false, mine = false, results = results)

    companion object {
        /** The same for both orders of the two players. */
        fun pairKey(a: String, b: String) = if (a < b) "$a|$b" else "$b|$a"
    }
}

/** Milliseconds until the abandoned-match rules end this match if nobody touches it; 0 or less once they have. */
fun untilAbandoned(m: Match, now: Long): Long {
    // Over but for the final score: nothing runs out for a day.
    if (m.question?.isFinal == true) return Rules.MAX_PAUSE_MS
    val round = Rules.MAX_ROUND_MS - playingMs(m, now)
    // While paused the round's clock stands still, so only the pause can run out.
    return m.pausedAt?.let { if (round < 0) round else Rules.MAX_PAUSE_MS - (now - it) } ?: round
}

/** The matches to notify about now, oldest first. */
fun LiveAlerts.liveMatches(d: TavliData, me: String?, now: Long): List<Match> =
    d.matches.values.filter { it.status == MatchStatus.active && !it.notStarted && wants(it, me) && untilAbandoned(it, now) > 0 }.sortedBy { it.startedAt }

/** What a match's notification says. Everything but the running clock, so equal texts mean nothing to redraw. */
data class LiveText(
    val title: String,
    /** One line under the title. */
    val line: String,
    /** Shown when the notification is opened out. */
    val details: String,
    /** For the small space in the status bar. */
    val score: String,
    /** The clock runs from this instant; null while paused or over. */
    val clockFrom: Long?,
)

fun liveText(d: TavliData, m: Match): LiveText {
    val over = m.status == MatchStatus.completed
    // Alphabetical, as everywhere else, whoever was entered first.
    val (left, right) = d.sides(m)
    val score = "${left.score}–${right.score}"
    val target = m.targetScore?.let { t("First to {0}", it) } ?: t("Open match")
    val state = when {
        over -> (m.winnerUid?.let { t("{0} won", d.playerName(it)) } ?: t("Draw")) + " · " + formatDuration(m.durationSeconds)
        m.question != null -> questionText(d, m)!!.let { it.waitingFor + ": " + it.change }
        m.pausedAt != null -> t("Paused") + " · " + formatClock(matchElapsedMs(m, m.pausedAt))
        else -> t("Round {0}", m.playingRound) + " · " + GAME_LABEL.getValue(m.nextGameType)
    }
    val line = if (over) state else "$state · $target"
    val pair = LiveAlerts.pairKey(m.player1Uid, m.player2Uid)
    val met = d.matches.values.filter { it.status == MatchStatus.completed && LiveAlerts.pairKey(it.player1Uid, it.player2Uid) == pair }
    val details = buildList {
        add(line)
        if (m.roundsPlayed > 0) add(t("Rounds won") + ": ${left.rounds}–${right.rounds}")
        d.roundsOf(m.uid).lastOrNull()?.let { r ->
            add(t("Last round") + ": ${d.playerName(r.winnerUid)} +${r.points} · " + GAME_LABEL.getValue(r.gameType))
        }
        if (met.isNotEmpty()) add(t("Head-to-head") + ": ${met.count { it.winnerUid == left.player.uid }}–${met.count { it.winnerUid == right.player.uid }}")
    }.joinToString("\n")
    val a = left.player.name
    val b = right.player.name
    return LiveText(
        // Long names would push the score off the end of the line, so then it comes first.
        title = if (a.length + b.length > 24) "$score · $a – $b" else "$a $score $b",
        line = line,
        details = details,
        score = score,
        clockFrom = if (over || m.pausedAt != null) null else m.startedAt + m.pausedMs,
    )
}
