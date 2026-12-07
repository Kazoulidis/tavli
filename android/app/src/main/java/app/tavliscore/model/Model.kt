@file:Suppress("EnumEntryName")

package app.tavliscore.model

import kotlinx.serialization.Serializable

// Field names and enum values match the server's sync JSON exactly, so rows
// pulled from the server decode straight into these classes.

@Serializable
enum class GameType { portes, plakoto, fevga }

@Serializable
enum class Role { admin, player, referee, guest }

@Serializable
enum class MatchStatus { active, completed }

/** Roles that play. Referees and guests never appear in player lists. */
val PLAYER_ROLES = setOf(Role.admin, Role.player)
/** Longest display name; the server's NAME_MAX in src/lib/names.ts. */
const val NAME_MAX = 40

@Serializable
data class Player(
    val uid: String,
    val name: String,
    val role: Role = Role.player,
    val hasLogin: Boolean = false,
    /** Bumped on every photo change; null means no photo. */
    val avatarVersion: Int? = null,
)

/**
 * Timer model (epoch milliseconds), as on the server:
 *  match elapsed = (endedAt ?: now) - startedAt - pausedMs - open pause
 *  round elapsed = now - roundStartedAt - roundPausedMs - open pause
 */
@Serializable
data class Match(
    val uid: String,
    val player1Uid: String,
    val player2Uid: String,
    val status: MatchStatus = MatchStatus.active,
    val targetScore: Int? = null,
    val winnerUid: String? = null,
    val player1Score: Int = 0,
    val player2Score: Int = 0,
    val player1Rounds: Int = 0,
    val player2Rounds: Int = 0,
    val roundsPlayed: Int = 0,
    val startedAt: Long,
    val endedAt: Long? = null,
    val durationSeconds: Int? = null,
    val pausedAt: Long? = null,
    val pausedMs: Long = 0,
    val roundStartedAt: Long,
    val roundPausedMs: Long = 0,
    val nextGameType: GameType = GameType.portes,
    val createdByUid: String? = null,
    val createdAt: Long = startedAt,
)

@Serializable
data class Round(
    val uid: String,
    val matchUid: String,
    val roundNumber: Int,
    val gameType: GameType,
    val winnerUid: String,
    /** 1 normal, 2 gammon, 3 backgammon. */
    val points: Int,
    val startedAt: Long,
    val endedAt: Long,
    val durationSeconds: Int,
)

/** Everything the app knows, keyed by sync id. Small enough to keep in memory. */
@Serializable
data class TavliData(
    val players: Map<String, Player> = emptyMap(),
    val matches: Map<String, Match> = emptyMap(),
    val rounds: Map<String, Round> = emptyMap(),
) {
    /** Rounds by match, in order; built once per snapshot (not serialized, not part of equals). */
    private val roundsByMatch: Map<String, List<Round>> by lazy {
        rounds.values.groupBy { it.matchUid }.mapValues { (_, list) -> list.sortedBy { it.roundNumber } }
    }

    fun roundsOf(matchUid: String): List<Round> = roundsByMatch[matchUid].orEmpty()

    fun playerName(uid: String?): String = uid?.let { players[it]?.name } ?: "?"
}

/** Who is acting. Offline mode has a single local user with every right. */
data class Actor(val uid: String?, val role: Role) {
    val isAdmin get() = role == Role.admin
    val canPlay get() = role != Role.guest

    companion object {
        val OFFLINE = Actor(uid = null, role = Role.admin)
    }
}
