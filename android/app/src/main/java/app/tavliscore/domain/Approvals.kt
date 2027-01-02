@file:Suppress("EnumEntryName")

package app.tavliscore.domain

import app.tavliscore.model.GameType
import app.tavliscore.model.Match
import app.tavliscore.model.MatchStatus
import app.tavliscore.model.Player
import app.tavliscore.model.Round
import app.tavliscore.model.TavliData
import kotlinx.serialization.Serializable
import kotlin.math.max

// Who has to agree to what in a live match, the same as the server's src/lib/approvals.ts. Only people with an
// account can be asked, so nothing here applies offline.

/** A final score nobody answers counts as approved after this long; the server decides. */
const val FINAL_WAIT_MS = 24 * 60 * 60_000L
/** How long before that whoever has not answered is asked once more. */
const val REMIND_BEFORE_MS = 3 * 60 * 60_000L

/** Someone's own choices, all off by default (Settings, or the website's Account page). */
@Serializable
data class ApprovalChoices(
    /** Ask me before I'm added to a match. */
    val askJoin: Boolean = false,
    /** Ask me to approve the final score. */
    val askFinal: Boolean = false,
    /** Ask me to approve each point against me, and taking back one of mine. */
    val askPoints: Boolean = false,
    /** Use my opponent's choices for points and the final score when they are stricter. */
    val askMatch: Boolean = false,
) {
    val any get() = askJoin || askFinal || askPoints || askMatch
}

val Player.choices get() = if (hasLogin) ApprovalChoices(askJoin, askFinal, askPoints, askMatch) else ApprovalChoices()

/** What a match asks one of its players. The server updates it when they change their choices during the match. */
data class ApprovalRules(val points: Boolean, val final: Boolean)

fun rulesFor(mine: ApprovalChoices, theirs: ApprovalChoices) = ApprovalRules(
    points = mine.askPoints || (mine.askMatch && theirs.askPoints),
    final = mine.askFinal || (mine.askMatch && theirs.askFinal),
)

/** The match by what its players choose now, as on the server when it is taken up again. */
fun TavliData.withRulesOfNow(m: Match): Match {
    val one = players[m.player1Uid]?.choices ?: ApprovalChoices()
    val two = players[m.player2Uid]?.choices ?: ApprovalChoices()
    val rules1 = rulesFor(one, two)
    val rules2 = rulesFor(two, one)
    return m.copy(player1AskPoints = rules1.points, player2AskPoints = rules2.points, player1AskFinal = rules1.final, player2AskFinal = rules2.final)
}

@Serializable
enum class WaitingKind { join, round, undo, edit, finish }

/** The one thing a match is waiting for; see Waiting in the server's approvals.ts. */
@Serializable
data class Waiting(
    val id: String,
    val kind: WaitingKind,
    /** When it happened at the table. */
    val at: Long,
    /** When the server could first ask. */
    val asked: Long,
    /** Who entered it; null when the match was left and ended by itself. */
    val byUid: String? = null,
    /** Who still has to agree. */
    val askUids: List<String> = emptyList(),
    // The round to add, or (edit) what a round becomes.
    val winnerUid: String? = null,
    val points: Int? = null,
    val gameType: GameType? = null,
    val roundUid: String? = null,
    val durationSeconds: Int? = null,
    /** Pauses within the round being added, so later ones count for the next. */
    val roundPausedMs: Long = 0,
    /** The round also ends the match: one question for both. */
    val ends: Boolean = false,
    /** Answered with no, or not in time. Kept only to tell whoever entered it. */
    val closedAt: Long? = null,
    /** Who said no; null when nobody answered. */
    val refusedByUid: String? = null,
) {
    /** The match is over at the board, and only the final score is still to be agreed. */
    val isFinal get() = kind == WaitingKind.finish || (kind == WaitingKind.round && ends)
    /** Not started, or over: the clocks stand still meanwhile. */
    val stopsClock get() = kind == WaitingKind.join || isFinal
    /** Tells a question and the answer to it apart. */
    val key get() = if (closedAt == null) id else "$id/answer"
    /** When a final score counts without an answer; null for anything else. */
    val countsAt: Long? get() = if (isFinal && closedAt == null) asked + FINAL_WAIT_MS else null
    /** Little time is left to answer. */
    fun lastCall(now: Long) = countsAt.let { it != null && now >= it - REMIND_BEFORE_MS }
    /** As [key], and another one for the last call, so that someone who chose "Later" is asked once more. */
    fun promptKey(now: Long) = if (lastCall(now)) "$id/last" else key
}

/** What the match is waiting for right now, if anything. */
val Match.question: Waiting? get() = waiting?.takeIf { it.closedAt == null }

/** Asked for, but not agreed to by everyone (yet): there is no board, and it is in no list. */
val Match.notStarted get() = waiting?.kind == WaitingKind.join

/** The round being played now: after a round that still waits to be approved, the one that followed it. */
fun playingMs(m: Match, now: Long): Long {
    val all = roundElapsedMs(m, now)
    val w = m.question ?: return all
    return if (w.kind == WaitingKind.round && !w.ends) max(0, all - (w.at - m.roundStartedAt - w.roundPausedMs)) else all
}

/** Its number, as shown on the board. */
val Match.playingRound get() = roundsPlayed + if (question?.let { it.kind == WaitingKind.round && !it.ends } == true) 2 else 1

/**
 * Who has to agree to a change. [worse]: the player it is bad for. [ends]: it settles the final score.
 * Whoever enters it has agreed already.
 */
fun mustAgree(m: Match, worse: String?, ends: Boolean, actorUid: String?): List<String> = buildList {
    fun ask(uid: String, points: Boolean, final: Boolean) {
        if (uid != actorUid && ((points && uid == worse) || (ends && final))) add(uid)
    }
    ask(m.player1Uid, m.player1AskPoints, m.player1AskFinal)
    ask(m.player2Uid, m.player2AskPoints, m.player2AskFinal)
}

/** The player a round's change is bad for; null means there is no such round, before or after. */
fun worseFor(m: Match, before: Pair<String, Int>?, after: Pair<String, Int>?): String? {
    // From player 1's side: what the round is worth to them.
    fun worth(r: Pair<String, Int>?) = if (r == null) 0 else if (r.first == m.player1Uid) r.second else -r.second
    val change = worth(after) - worth(before)
    return if (change < 0) m.player1Uid else if (change > 0) m.player2Uid else null
}

val Round.result get() = winnerUid to points

/** What this person has to answer, and the answers to what they entered themselves, oldest first. */
fun questionsFor(d: TavliData, me: String?): List<Match> = if (me == null) emptyList() else d.matches.values.filter { m ->
    val w = m.waiting
    w != null && (if (w.closedAt == null) me in w.askUids else w.byUid == me)
}.sortedBy { it.waiting!!.asked }

/** Whether a question for or from this person may come up soon, so the app should hear about changes at once. */
fun mayHaveQuestions(d: TavliData, me: Player?): Boolean = me != null && (me.choices.any || d.matches.values.any { m ->
    val mine = m.player1Uid == me.uid || m.player2Uid == me.uid
    (m.waiting != null && (mine || m.waiting.byUid == me.uid)) ||
        (mine && m.status == MatchStatus.active && (m.player1AskPoints || m.player2AskPoints || m.player1AskFinal || m.player2AskFinal))
})

/** Everything the screens and notifications say about a question. */
class QuestionText(private val d: TavliData, private val m: Match, private val w: Waiting) {
    private val old = d.rounds[w.roundUid]?.takeIf { w.kind == WaitingKind.undo || w.kind == WaitingKind.edit }
    private val new = if (w.kind == WaitingKind.round || w.kind == WaitingKind.edit) w.winnerUid!! to w.points!! else null
    private val shown = new ?: old?.result
    private val points = shown?.second ?: 0
    private val winner = d.playerName(shown?.first)
    private val round = old?.roundNumber ?: (m.roundsPlayed + 1)
    private val sides = d.sides(m)
    private val names = sides.first.player.name to sides.second.player.name

    /** The score once everyone agrees, in display order. */
    val score: Pair<Int, Int> = run {
        fun of(s: Side) = s.score - (old?.takeIf { it.winnerUid == s.player.uid }?.points ?: 0) + (new?.takeIf { it.first == s.player.uid }?.second ?: 0)
        of(sides.first) to of(sides.second)
    }

    /** The change itself, in a few words: "+2 for Maria P.". */
    val change: String = when (w.kind) {
        WaitingKind.join -> t("{0} vs {1}", names.first, names.second)
        WaitingKind.finish -> t("Final score {0}–{1}", score.first, score.second)
        WaitingKind.round -> t("+{0} for {1}", points, winner)
        WaitingKind.undo -> t("take back +{0} from {1}", points, winner)
        WaitingKind.edit -> t("round {0}: +{1} for {2}", round, points, winner)
    }

    /** What someone is asked. */
    val title: String = when (w.kind) {
        WaitingKind.join -> t("{0} wants to add you to a match", d.playerName(w.byUid))
        WaitingKind.finish -> t("Is this the final score?")
        WaitingKind.round -> t("+{0} for {1}?", points, winner)
        WaitingKind.undo -> t("Take back +{0} from {1}?", points, winner)
        WaitingKind.edit -> t("Change round {0} to +{1} for {2}?", round, points, winner)
    }

    val details: String = listOfNotNull(
        if (w.kind == WaitingKind.join) m.targetScore?.let { t("First to {0} wins.", it) } ?: t("Open match.") else null,
        if (w.kind == WaitingKind.round) t("Round {0}", round) + " · " + GAME_LABEL.getValue(w.gameType ?: GameType.portes) else null,
        if (w.kind == WaitingKind.edit && old != null) t("Now: +{0} for {1}", old.points, d.playerName(old.winnerUid)) else null,
        if (w.kind == WaitingKind.round && w.ends) t("This is the last point: it also settles the final score.") else null,
        if (w.kind == WaitingKind.finish && w.byUid == null) t("The match was left open for an hour, so it ended by itself.") else null,
        if (w.byUid != null && w.kind != WaitingKind.join) t("Entered by {0}", d.playerName(w.byUid)) else null,
    ).joinToString("\n")

    /** One line for a notification: the match, and what the score would be. */
    val line: String = if (w.kind == WaitingKind.join) change else "${names.first} ${score.first}–${score.second} ${names.second}"

    val waitingFor: String = t("Waiting for {0}", w.askUids.joinToString(", ") { d.playerName(it) })

    /** What whoever entered it hears after a no. */
    val closed: String = w.refusedByUid?.let { t("{0} did not approve: {1}", d.playerName(it), change) } ?: t("Nobody answered in time: {0}", change)
}

fun questionText(d: TavliData, m: Match): QuestionText? = m.waiting?.let { QuestionText(d, m, it) }
