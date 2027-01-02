package app.tavliscore.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Every change the app can make, as a recorded action. In offline mode an
 * action is applied and saved; in connected mode it is also queued and later
 * uploaded, where the server replays it with the same rules. Serial names and
 * fields match the server's sync format (src/lib/sync.ts), with "type" as the
 * discriminator. `at` is when it happened on the phone.
 */
@Serializable
sealed interface Command {
    val id: String

    /** Local-only actions are never uploaded (offline player management). */
    val localOnly: Boolean get() = false
}

@Serializable @SerialName("createPlayer")
data class CreatePlayer(
    override val id: String,
    val playerUid: String,
    /** The whole name; all there was before 1.8, and what older servers read. */
    val name: String,
    val firstName: String? = null,
    val lastName: String? = null,
    /** Someone with this name is already here, and the user said this is another person. */
    val isNew: Boolean = false,
) : Command

@Serializable @SerialName("createMatch")
data class CreateMatch(
    override val id: String,
    val matchUid: String,
    val player1Uid: String,
    val player2Uid: String,
    val targetScore: Int?,
    val gameType: GameType,
    val at: Long,
    val inTurn: Boolean = false,
) : Command

@Serializable @SerialName("logRound")
data class LogRound(
    override val id: String,
    val matchUid: String,
    val roundUid: String,
    val winnerUid: String,
    val points: Int,
    val gameType: GameType,
    val expectedRounds: Int,
    val at: Long,
) : Command

@Serializable @SerialName("setPaused")
data class SetPaused(override val id: String, val matchUid: String, val paused: Boolean, val at: Long) : Command

@Serializable @SerialName("setNextGame")
data class SetNextGame(
    override val id: String,
    val matchUid: String,
    val gameType: GameType,
    /** Whether the games take turns from here; null leaves it as it is. */
    val inTurn: Boolean? = null,
) : Command

@Serializable @SerialName("finishMatch")
data class FinishMatch(override val id: String, val matchUid: String, val at: Long) : Command

@Serializable @SerialName("undoLastRound")
data class UndoLastRound(override val id: String, val matchUid: String, val expectedRounds: Int, val at: Long) : Command

/** The answer to a question a match waits on. [asAdmin]: an admin settles it instead of the players. */
@Serializable @SerialName("answerWaiting")
data class AnswerWaiting(override val id: String, val matchUid: String, val waitingId: String, val approve: Boolean, val at: Long, val asAdmin: Boolean = false) : Command

/** Whoever asked takes the question back, or has read that the answer was no. */
@Serializable @SerialName("cancelWaiting")
data class CancelWaiting(override val id: String, val matchUid: String, val waitingId: String, val at: Long) : Command

@Serializable @SerialName("resumeMatch")
data class ResumeMatch(override val id: String, val matchUid: String, val at: Long) : Command

@Serializable @SerialName("extendMatch")
data class ExtendMatch(override val id: String, val matchUid: String, val target: Int, val at: Long) : Command

@Serializable @SerialName("updateRound")
data class UpdateRound(
    override val id: String,
    val roundUid: String,
    val winnerUid: String,
    val points: Int,
    val gameType: GameType,
    /** Only admins may change durations; null keeps it. */
    val durationSeconds: Int? = null,
) : Command

@Serializable @SerialName("deleteRound")
data class DeleteRound(override val id: String, val roundUid: String) : Command

@Serializable @SerialName("addRound")
data class AddRound(
    override val id: String,
    val matchUid: String,
    val roundUid: String,
    /** 1-based; null appends. */
    val position: Int?,
    val winnerUid: String,
    val points: Int,
    val gameType: GameType,
    val durationSeconds: Int,
    val at: Long,
) : Command

@Serializable @SerialName("updateMatch")
data class UpdateMatch(
    override val id: String,
    val matchUid: String,
    val startedAt: Long,
    val endedAt: Long?,
    val durationSeconds: Int,
    val targetScore: Int?,
) : Command

@Serializable @SerialName("deleteMatch")
data class DeleteMatch(override val id: String, val matchUid: String) : Command

@Serializable @SerialName("reopenMatch")
data class ReopenMatch(override val id: String, val matchUid: String, val at: Long) : Command

@Serializable
data class PastRound(val roundUid: String, val winner: Int, val points: Int, val gameType: GameType, val durationSeconds: Int)

@Serializable @SerialName("addPastMatch")
data class AddPastMatch(
    override val id: String,
    val matchUid: String,
    val player1Uid: String,
    val player2Uid: String,
    val targetScore: Int?,
    val startedAt: Long,
    val endedAt: Long?,
    val rounds: List<PastRound>,
    val at: Long,
) : Command

@Serializable @SerialName("setAvatar")
data class SetAvatar(override val id: String, val playerUid: String, val mime: String, val data: String) : Command

@Serializable @SerialName("removeAvatar")
data class RemoveAvatar(override val id: String, val playerUid: String) : Command

// ---------------------------------------------------------------- offline-only player management

@Serializable @SerialName("renamePlayer")
data class RenamePlayer(override val id: String, val playerUid: String, val name: String, val firstName: String? = null, val lastName: String? = null) : Command {
    override val localOnly get() = true
}

@Serializable @SerialName("deletePlayer")
data class DeletePlayer(override val id: String, val playerUid: String) : Command {
    override val localOnly get() = true
}

@Serializable @SerialName("mergePlayers")
data class MergePlayers(override val id: String, val fromUid: String, val intoUid: String) : Command {
    override val localOnly get() = true
}
