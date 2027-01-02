@file:Suppress("EnumEntryName")

package app.tavliscore.model

import kotlinx.serialization.Serializable

// Field names and enum values match the server's sync JSON exactly, so rows
// pulled from the server decode straight into these classes.

@Serializable
enum class GameType {
    portes, plakoto, fevga;

    /** The game after this one when they take turns. */
    val next get() = entries[(ordinal + 1) % entries.size]
}

@Serializable
enum class Role { admin, player, referee, guest }

@Serializable
enum class MatchStatus { active, completed }

/** Roles that play. Referees and guests never appear in player lists. */
val PLAYER_ROLES = setOf(Role.admin, Role.player)

@Serializable
data class Player(
    val uid: String,
    /** As everyone sees it: "Antonis K.", or the one name of a player from before 1.8. */
    val name: String,
    val role: Role = Role.player,
    val hasLogin: Boolean = false,
    /** Bumped on every photo change; null means no photo. */
    val avatarVersion: Int? = null,
    val firstName: String? = null,
    /** From a server only when its owner made it public (or it is you); offline always, when there is one. See [firstOnly]. */
    val lastName: String? = null,
    // From a server only; offline there are no accounts.
    val username: String? = null,
    /** The person's number, as in antonis#00001. */
    val number: Int? = null,
    /** You may invite this player to make an account, as you added them or are an admin. */
    val mayInvite: Boolean = false,
    /** That, and nobody said they do not need one: the red mark. */
    val needsAccount: Boolean = false,
    /** Admins only: a first or last name still to be filled in. */
    val needsNames: Boolean = false,
    // Only for yourself.
    val lastNamePublic: Boolean = false,
    /** Your username changed and you have not been told yet. */
    val usernameNotice: Boolean = false,
    // What this person wants to be asked in their matches (domain/Approvals.kt); never offline.
    val askJoin: Boolean = false,
    val askFinal: Boolean = false,
    val askPoints: Boolean = false,
    val askMatch: Boolean = false,
) {
    /** "antonis#00001", or null offline. */
    val tag: String? get() = number?.let { app.tavliscore.domain.Names.tag(username, it) }
    /** They have no last name, rather than a private one. */
    val firstOnly: Boolean get() = firstName != null && lastName == null && name == firstName
    val wholeName: String get() = if (firstName != null && lastName != null) "$firstName $lastName" else name
}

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
    /** The games take turns; otherwise each round starts as Portes. */
    val inTurn: Boolean = false,
    val createdByUid: String? = null,
    val createdAt: Long = startedAt,
    // What each player has to agree to, fixed when the match starts.
    val player1AskPoints: Boolean = false,
    val player2AskPoints: Boolean = false,
    val player1AskFinal: Boolean = false,
    val player2AskFinal: Boolean = false,
    /** Something a player has to approve first, or the answer its scorer has yet to read. */
    val waiting: app.tavliscore.domain.Waiting? = null,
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
