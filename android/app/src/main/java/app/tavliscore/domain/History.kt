package app.tavliscore.domain

import app.tavliscore.model.*
import kotlinx.serialization.Serializable

/**
 * Undo for admin corrections in offline mode, the phone's version of the
 * server's src/lib/admin-history.ts. Each recorded change keeps the players,
 * matches and rounds it changed as they were before and after. Undo puts the
 * "before" versions back, but only while those are still exactly as the change
 * left them, so it never overwrites anything played or fixed since.
 * (Connected mode uses the server's history instead.)
 */

@Serializable
data class Slice(
    val players: Map<String, Player> = emptyMap(),
    val matches: Map<String, Match> = emptyMap(),
    val rounds: Map<String, Round> = emptyMap(),
)

@Serializable
data class Keys(val players: Set<String> = emptySet(), val matches: Set<String> = emptySet(), val rounds: Set<String> = emptySet())

@Serializable
data class LocalChange(
    val id: String,
    val at: Long,
    val summary: String,
    val keys: Keys,
    val before: Slice,
    val after: Slice,
    val revertedAt: Long? = null,
)

object History {
    /** How many changes are kept. */
    const val KEEP = 100

    private fun <V> changed(a: Map<String, V>, b: Map<String, V>) = (a.keys + b.keys).filterTo(mutableSetOf()) { a[it] != b[it] }

    fun diff(before: TavliData, after: TavliData) = Keys(
        changed(before.players, after.players),
        changed(before.matches, after.matches),
        changed(before.rounds, after.rounds),
    )

    fun slice(d: TavliData, k: Keys) = Slice(
        d.players.filterKeys { it in k.players },
        d.matches.filterKeys { it in k.matches },
        d.rounds.filterKeys { it in k.rounds },
    )

    /** The record of a change, or null if it changed nothing. */
    fun record(id: String, at: Long, summary: String, before: TavliData, after: TavliData): LocalChange? {
        val k = diff(before, after)
        if (k.players.isEmpty() && k.matches.isEmpty() && k.rounds.isEmpty()) return null
        return LocalChange(id, at, summary, k, slice(before, k), slice(after, k))
    }

    fun canUndo(current: TavliData, c: LocalChange) = c.revertedAt == null && slice(current, c.keys) == c.after

    /** [current] with the change's rows put back as they were; check [canUndo] first. */
    fun undo(current: TavliData, c: LocalChange) = TavliData(
        players = current.players - c.keys.players + c.before.players,
        matches = current.matches - c.keys.matches + c.before.matches,
        rounds = current.rounds - c.keys.rounds + c.before.rounds,
    )

    /** What an action is called in the history, or null for ordinary play (not recorded). */
    fun describe(d: TavliData, c: Command): String? {
        fun match(uid: String): String {
            val m = d.matches[uid] ?: return "a match"
            return "${d.playerName(m.player1Uid)} vs ${d.playerName(m.player2Uid)}, ${m.player1Score}–${m.player2Score} on ${formatDate(m.startedAt)}"
        }
        // Round fixes are corrections only once the match is over; during play they are just scoring.
        fun roundFix(verb: String, roundUid: String): String? {
            val r = d.rounds[roundUid] ?: return null
            val m = d.matches[r.matchUid] ?: return null
            return if (m.status == MatchStatus.completed) "$verb ${r.roundNumber}: ${match(m.uid)}" else null
        }
        return when (c) {
            is DeleteMatch -> "Deleted match: ${match(c.matchUid)}"
            is UpdateMatch -> "Changed match details: ${match(c.matchUid)}"
            is ReopenMatch -> "Re-opened match: ${match(c.matchUid)}"
            is AddRound -> "Added a missed round: ${match(c.matchUid)}"
            is AddPastMatch -> "Added a past match: ${d.playerName(c.player1Uid)} vs ${d.playerName(c.player2Uid)}"
            is UpdateRound -> roundFix("Edited round", c.roundUid)
            is DeleteRound -> roundFix("Deleted round", c.roundUid)
            is RenamePlayer -> "Renamed ${d.playerName(c.playerUid)} to ${c.name.trim()}"
            is DeletePlayer -> "Deleted ${d.playerName(c.playerUid)}"
            is MergePlayers -> "Merged ${d.playerName(c.fromUid)} into ${d.playerName(c.intoUid)}"
            else -> null
        }
    }
}
