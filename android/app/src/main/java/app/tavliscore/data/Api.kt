package app.tavliscore.data

import app.tavliscore.model.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Server said no (wrong password, signed out, too old). Not retried automatically. */
class ApiException(message: String, val status: Int) : Exception(message)

const val SYNC_VERSION = 1

@Serializable
data class SyncResult(val id: String, val ok: Boolean, val error: String? = null)

@Serializable
data class Deleted(val tbl: String, val uid: String)

@Serializable
data class PullResponse(
    val cursor: Long,
    val full: Boolean,
    val serverNow: Long,
    val me: Player,
    val users: List<Player>,
    val matches: List<Match>,
    val rounds: List<Round>,
    val deleted: List<Deleted>,
    val avatars: List<String> = emptyList(),
)

/** A person as the Admin Panel sees them: with their username, which normal syncs leave out. */
@Serializable
data class AdminPerson(
    val uid: String,
    val name: String,
    val username: String? = null,
    val role: Role,
    val hasLogin: Boolean,
    val matches: Int,
)

/** An admin correction in the server's history (see the server's admin-history.ts). */
@Serializable
data class AdminChange(
    val id: Int,
    val at: Long,
    val actorName: String,
    val summary: String,
    val revertedAt: Long? = null,
    val revertedBy: String? = null,
)

/** A backup file saved on the server: a daily one, or the copy made before a restore. */
@Serializable
data class SavedBackup(val name: String, val size: Long, val at: Double, val auto: Boolean)

@Serializable
data class SavedBackups(val keep: Int, val files: List<SavedBackup>)

/** Everything the Admin Panel shows, in one request. */
@Serializable
data class AdminPanel(val people: List<AdminPerson>, val changes: List<AdminChange> = emptyList(), val backups: SavedBackups = SavedBackups(0, emptyList()))

/** The Tavli server's API for the app (src/app/api on the website). */
class Api(baseUrl: String, private val token: String? = null) {
    val base = normalizeUrl(baseUrl)
    private val jsonType = "application/json".toMediaType()

    private fun request(path: String) = Request.Builder().url(base + path).apply {
        if (token != null) header("Authorization", "Bearer $token")
    }

    private fun <T> call(req: Request, parse: (String) -> T): T {
        client.newCall(req).execute().use { res ->
            val body = res.body.string()
            if (!res.isSuccessful) {
                val msg = runCatching { AppJson.parseToJsonElement(body).jsonObject["error"]?.jsonPrimitive?.content }.getOrNull()
                throw ApiException(msg ?: "Server error ${res.code}.", res.code)
            }
            return understand { parse(body) }
        }
    }

    /**
     * Something other than a Tavli server may answer: a Wi-Fi sign-in page, another website at that address.
     * That is an error to show, not a reason to crash.
     */
    private fun <T> understand(read: () -> T): T = try {
        read()
    } catch (e: IllegalArgumentException) { // also what the JSON reader throws
        throw ApiException(NOT_TAVLI, 0)
    } catch (e: NoSuchElementException) {
        throw ApiException(NOT_TAVLI, 0)
    }

    fun signIn(username: String, password: String): Pair<String, Player> {
        val payload = buildJsonObject { put("username", username); put("password", password) }.toString()
        return call(request("/api/auth/token").post(payload.toRequestBody(jsonType)).build()) { body ->
            val obj = AppJson.parseToJsonElement(body).jsonObject
            obj.getValue("token").jsonPrimitive.content to AppJson.decodeFromJsonElement(Player.serializer(), obj.getValue("user"))
        }
    }

    fun pull(since: Long): PullResponse =
        call(request("/api/sync?since=$since").get().build()) { AppJson.decodeFromString(PullResponse.serializer(), it) }

    /**
     * Waits on the server until something has changed since [since], or about 45 seconds. Returns the server's
     * cursor, the same one when nothing has. Servers before 1.4 do not have it (404).
     */
    fun waitForChange(since: Long): Long {
        waitClient.newCall(request("/api/sync/wait?since=$since").get().build()).execute().use { res ->
            if (!res.isSuccessful) throw ApiException("Server error ${res.code}.", res.code)
            val body = res.body.string()
            return understand { AppJson.parseToJsonElement(body).jsonObject.getValue("cursor").jsonPrimitive.long }
        }
    }

    fun push(commands: List<Command>, clientNow: Long): List<SyncResult> {
        val payload = buildJsonObject {
            put("version", SYNC_VERSION)
            put("clientNow", clientNow)
            put("commands", AppJson.encodeToJsonElement(ListSerializer(Command.serializer()), commands))
        }.toString()
        return call(request("/api/sync").post(payload.toRequestBody(jsonType)).build()) { body ->
            val results = AppJson.parseToJsonElement(body).jsonObject.getValue("results")
            AppJson.decodeFromJsonElement(ListSerializer(SyncResult.serializer()), results)
        }
    }

    /** Adds a backup's matches to the server (admins only); returns the server's summary. */
    fun mergeBackup(json: String): String {
        val body = okhttp3.MultipartBody.Builder().setType(okhttp3.MultipartBody.FORM)
            .addFormDataPart("file", "tavli-offline.json", json.toRequestBody(jsonType))
            .build()
        return call(request("/backup/merge").post(body).build()) { res ->
            val o = AppJson.parseToJsonElement(res).jsonObject
            fun n(k: String) = o[k]?.jsonPrimitive?.intOrNull ?: 0
            "Added ${n("matchesAdded")} matches (${n("matchesSkipped")} were already there), ${n("playersCreated")} new players."
        }
    }

    /** People with their logins, recent admin changes and saved backups (admins only). */
    fun adminPanel(): AdminPanel = call(request("/api/admin").get().build()) { AppJson.decodeFromString(AdminPanel.serializer(), it) }

    /**
     * One Admin Panel action, run on the server at once: createUser, updateUser,
     * deleteUser, mergePlayers, rebuildStats, revertChange or backupNow.
     */
    fun admin(action: String, fields: JsonObjectBuilder.() -> Unit = {}) {
        val payload = buildJsonObject { put("action", action); fields() }.toString()
        call(request("/api/admin").post(payload.toRequestBody(jsonType)).build()) { }
    }

    /** The server's full backup file, as the website's Admin Panel downloads it (admins only). */
    fun downloadBackup(): String = call(request("/backup/export").get().build()) { it }

    /** One of the backups saved on the server (admins only). */
    fun downloadSavedBackup(name: String): String = call(request("/backup/files/$name").get().build()) { it }

    /** Photo bytes, or null if the player has none. */
    fun avatar(uid: String): ByteArray? {
        client.newCall(request("/api/avatars/$uid").get().build()).execute().use { res ->
            if (res.code == 404) return null
            if (!res.isSuccessful) throw IOException("Photo download failed (${res.code}).")
            if (res.body.contentType()?.type != "image") throw IOException("Not a photo.")
            return res.body.bytes()
        }
    }

    companion object {
        private const val NOT_TAVLI = "That address does not answer like a Tavli Score server. Check it, or sign in to the Wi-Fi first."

        private val client = OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()

        /** The server holds a wait for 45 seconds, so reading may take longer than usual. */
        private val waitClient = client.newBuilder().readTimeout(75, TimeUnit.SECONDS).build()

        /** "tavli.example.com" → "https://tavli.example.com"; trailing slashes dropped. */
        fun normalizeUrl(input: String): String {
            val trimmed = input.trim().trimEnd('/')
            return if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) trimmed else "https://$trimmed"
        }
    }
}
