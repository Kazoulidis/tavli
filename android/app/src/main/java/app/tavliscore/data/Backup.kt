package app.tavliscore.data

import app.tavliscore.domain.notStarted
import app.tavliscore.model.*
import kotlinx.serialization.json.*
import java.time.Instant
import java.util.UUID

/**
 * The website's backup file (format "tavli-backup", version 1; see the server's
 * src/lib/backup-format.ts). The app writes the same file, so data can move
 * between the app and the server, and reads both its own and the server's.
 */
object Backup {
    const val FORMAT = "tavli-backup"
    const val VERSION = 1

    class BackupException(message: String) : Exception(message)

    fun export(d: TavliData, photos: Map<String, ByteArray>, appVersion: String): String {
        // The format uses integer ids alongside the sync ids; number them here.
        val userIds = d.players.keys.withIndex().associate { (i, uid) -> uid to (i + 1) }
        val matchIds = d.matches.keys.withIndex().associate { (i, uid) -> uid to (i + 1) }
        val now = System.currentTimeMillis()
        val doc = buildJsonObject {
            put("format", FORMAT)
            put("version", VERSION)
            put("appVersion", "android-$appVersion")
            put("exportedAt", Instant.ofEpochMilli(now).toString())
            putJsonArray("users") {
                for (p in d.players.values) addJsonObject {
                    put("id", userIds.getValue(p.uid)); put("uid", p.uid); put("name", p.name)
                    put("firstName", if (p.lastName != null || p.firstOnly) p.firstName else null); put("lastName", if (p.firstName != null) p.lastName else null)
                    put("username", null as String?); put("passwordHash", null as String?)
                    put("role", p.role.name)
                    put("avatarVersion", if (photos.containsKey(p.uid)) (p.avatarVersion ?: 1) else null)
                    put("createdAt", now)
                }
            }
            putJsonArray("avatars") {
                for ((uid, bytes) in photos) {
                    val id = userIds[uid] ?: continue
                    addJsonObject {
                        put("userId", id); put("mime", "image/jpeg")
                        put("data", java.util.Base64.getEncoder().encodeToString(bytes)); put("updatedAt", now)
                    }
                }
            }
            putJsonArray("matches") {
                // One that still waits to start is not a match yet.
                for (m in d.matches.values) if (!m.notStarted) addJsonObject {
                    put("id", matchIds.getValue(m.uid)); put("uid", m.uid)
                    put("player1Id", userIds[m.player1Uid]); put("player2Id", userIds[m.player2Uid])
                    put("status", m.status.name); put("targetScore", m.targetScore)
                    put("winnerId", m.winnerUid?.let { userIds[it] })
                    put("player1Score", m.player1Score); put("player2Score", m.player2Score)
                    put("player1Rounds", m.player1Rounds); put("player2Rounds", m.player2Rounds)
                    put("roundsPlayed", m.roundsPlayed)
                    put("startedAt", m.startedAt); put("endedAt", m.endedAt); put("durationSeconds", m.durationSeconds)
                    put("pausedAt", m.pausedAt); put("pausedMs", m.pausedMs)
                    put("roundStartedAt", m.roundStartedAt); put("roundPausedMs", m.roundPausedMs)
                    put("nextGameType", m.nextGameType.name); put("inTurn", m.inTurn)
                    put("createdById", m.createdByUid?.let { userIds[it] }); put("createdAt", m.createdAt)
                }
            }
            putJsonArray("rounds") {
                d.rounds.values.forEachIndexed { i, r ->
                    addJsonObject {
                        put("id", i + 1); put("uid", r.uid); put("matchId", matchIds[r.matchUid])
                        put("roundNumber", r.roundNumber); put("gameType", r.gameType.name)
                        put("winnerId", userIds[r.winnerUid]); put("points", r.points)
                        put("startedAt", r.startedAt); put("endedAt", r.endedAt)
                        put("durationSeconds", r.durationSeconds); put("createdAt", r.endedAt)
                    }
                }
            }
        }
        return doc.toString()
    }

    /** Reads a backup into app data plus photos (by player uid). Logins and roles are dropped. */
    fun import(text: String): Pair<TavliData, Map<String, ByteArray>> {
        val doc = try { AppJson.parseToJsonElement(text).jsonObject } catch (_: Exception) { throw BackupException("That file is not valid JSON.") }
        if (doc["format"]?.jsonPrimitive?.contentOrNull != FORMAT) throw BackupException("That is not a Tavli backup file.")
        val version = doc["version"]?.jsonPrimitive?.intOrNull ?: throw BackupException("The backup has no valid format version.")
        if (version > VERSION) throw BackupException("This backup was made by a newer version of Tavli. Update the app first.")

        fun JsonObject.str(k: String) = this[k]?.jsonPrimitive?.contentOrNull
        fun JsonObject.long(k: String) = this[k]?.jsonPrimitive?.longOrNull
        fun JsonObject.int(k: String) = this[k]?.jsonPrimitive?.intOrNull
        fun list(k: String) = doc[k]?.jsonArray?.map { it.jsonObject } ?: emptyList()
        fun bad(what: String): Nothing = throw BackupException("The backup has a broken $what entry.")

        val userUid = mutableMapOf<Int, String>()
        val players = list("users").map { u ->
            val id = u.int("id") ?: bad("player")
            val uid = u.str("uid") ?: UUID.randomUUID().toString()
            userUid[id] = uid
            val role = u.str("role")?.let { runCatching { Role.valueOf(it) }.getOrNull() } ?: Role.player
            // No logins on the phone: everyone who plays is just a player; others are kept as they are.
            val first = u.str("firstName"); val last = u.str("lastName")
            Player(uid = uid, name = u.str("name") ?: bad("player"), firstName = first.takeIf { last != null || first == u.str("name") }, lastName = last.takeIf { first != null }, role = if (role in PLAYER_ROLES) Role.player else role, avatarVersion = u.int("avatarVersion"))
        }
        val matchUid = mutableMapOf<Int, String>()
        val matches = list("matches").map { m ->
            val id = m.int("id") ?: bad("match")
            val uid = m.str("uid") ?: UUID.randomUUID().toString()
            matchUid[id] = uid
            val started = m.long("startedAt") ?: bad("match")
            Match(
                uid = uid,
                player1Uid = userUid[m.int("player1Id")] ?: bad("match"),
                player2Uid = userUid[m.int("player2Id")] ?: bad("match"),
                status = m.str("status")?.let { runCatching { MatchStatus.valueOf(it) }.getOrNull() } ?: MatchStatus.completed,
                targetScore = m.int("targetScore"),
                winnerUid = m.int("winnerId")?.let { userUid[it] },
                player1Score = m.int("player1Score") ?: 0,
                player2Score = m.int("player2Score") ?: 0,
                player1Rounds = m.int("player1Rounds") ?: 0,
                player2Rounds = m.int("player2Rounds") ?: 0,
                roundsPlayed = m.int("roundsPlayed") ?: 0,
                startedAt = started,
                endedAt = m.long("endedAt"),
                durationSeconds = m.int("durationSeconds"),
                pausedAt = m.long("pausedAt"),
                pausedMs = m.long("pausedMs") ?: 0,
                roundStartedAt = m.long("roundStartedAt") ?: m.long("endedAt") ?: started,
                roundPausedMs = m.long("roundPausedMs") ?: 0,
                nextGameType = m.str("nextGameType")?.let { runCatching { GameType.valueOf(it) }.getOrNull() } ?: GameType.portes,
                inTurn = m["inTurn"]?.jsonPrimitive?.booleanOrNull == true,
                createdByUid = m.int("createdById")?.let { userUid[it] },
                createdAt = m.long("createdAt") ?: started,
            )
        }
        val rounds = list("rounds").map { r ->
            Round(
                uid = r.str("uid") ?: UUID.randomUUID().toString(),
                matchUid = matchUid[r.int("matchId")] ?: bad("round"),
                roundNumber = r.int("roundNumber") ?: bad("round"),
                gameType = r.str("gameType")?.let { runCatching { GameType.valueOf(it) }.getOrNull() } ?: bad("round"),
                winnerUid = userUid[r.int("winnerId")] ?: bad("round"),
                points = r.int("points")?.takeIf { it in 1..3 } ?: bad("round"),
                startedAt = r.long("startedAt") ?: bad("round"),
                endedAt = r.long("endedAt") ?: bad("round"),
                durationSeconds = r.int("durationSeconds") ?: bad("round"),
            )
        }
        val photos = list("avatars").mapNotNull { a ->
            val uid = userUid[a.int("userId")] ?: return@mapNotNull null
            val bytes = a.str("data")?.let { runCatching { java.util.Base64.getMimeDecoder().decode(it) }.getOrNull() } ?: return@mapNotNull null
            uid to bytes
        }.toMap()
        return TavliData(players.associateBy { it.uid }, matches.associateBy { it.uid }, rounds.associateBy { it.uid }) to photos
    }
}
