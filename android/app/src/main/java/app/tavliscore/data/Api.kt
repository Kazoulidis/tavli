package app.tavliscore.data

import app.tavliscore.domain.ApprovalChoices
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
class ApiException(message: String, val status: Int, val needNumber: Boolean = false) : Exception(message)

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
    val lastNameRequired: Boolean = true,
)

/** A person as the Admin Panel sees them: with their whole name, and who invited whom. */
@Serializable
data class AdminPerson(
    val uid: String,
    val name: String,
    val firstName: String? = null,
    val lastName: String? = null,
    val fullName: String = name,
    val username: String? = null,
    val number: Int? = null,
    val role: Role,
    val hasLogin: Boolean,
    val matches: Int,
    val needsNames: Boolean = false,
    val needsAccount: Boolean = false,
    val invitedBy: String? = null,
    val invited: List<String> = emptyList(),
) {
    val tag: String? get() = number?.let { app.tavliscore.domain.Names.tag(username, it) }
}

@Serializable
data class InviteLimits(val on: Boolean = false, val total: Int? = null, val week: Int? = null)

@Serializable
data class ServerSettings(val registrationOpen: Boolean, val lastNameRequired: Boolean = true, val inviteLimits: InviteLimits = InviteLimits())

/** A link that works once and for 15 minutes, with its QR code as rows of 0 and 1. */
@Serializable
data class OneTimeLink(val id: Int, val expiresAt: Long, val url: String, val qr: List<String>)

@Serializable
data class OpenInvite(val id: Int, val expiresAt: Long, val role: Role = Role.player, val forName: String? = null)

/** How much of the server's invite limits is used, open links included; a null limit does not apply. */
@Serializable
data class InviteUse(val total: Int? = null, val week: Int? = null, val usedTotal: Int = 0, val usedWeek: Int = 0)

/** Your invites. [now] is the server's clock, as the phone's may be off. */
@Serializable
data class Invites(val open: List<OpenInvite> = emptyList(), val use: InviteUse? = null, val now: Long, val link: OneTimeLink? = null)

@Serializable
private data class ResetAnswer(val now: Long, val link: OneTimeLink)

/** What the server says before someone registers: the invite's role, and the names of the player it is for. */
@Serializable
data class JoinOffer(val role: Role = Role.player, val firstName: String? = null, val lastName: String? = null, val forPlayer: Boolean = false, val lastNameRequired: Boolean = true, val ticket: String? = null)

/** What someone signs in with: both names (the last one empty for someone without), or a username; the number only when the server asks for it. */
data class Credentials(val firstName: String = "", val lastName: String = "", val username: String? = null, val number: String = "", val password: String)

data class NewAccount(val firstName: String, val lastName: String, val password: String, val confirm: String)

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

/** A backup file saved on the server: a daily one, or the copy made before a restore or an update. */
@Serializable
data class SavedBackup(val name: String, val size: Long, val at: Double, val auto: Boolean, val update: Boolean = false)

@Serializable
data class SavedBackups(val keep: Int, val files: List<SavedBackup>)

/** Everything the Admin Panel shows, in one request. */
@Serializable
data class AdminPanel(val people: List<AdminPerson>, val changes: List<AdminChange> = emptyList(), val backups: SavedBackups = SavedBackups(0, emptyList()), val settings: ServerSettings? = null)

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
                val answer = runCatching { AppJson.parseToJsonElement(body).jsonObject }.getOrNull()
                val msg = runCatching { answer?.get("error")?.jsonPrimitive?.content }.getOrNull()
                val needNumber = runCatching { answer?.get("needNumber")?.jsonPrimitive?.booleanOrNull }.getOrNull() == true
                throw ApiException(msg ?: if (res.code == 404) TOO_OLD else "Server error ${res.code}.", res.code, needNumber)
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

    private fun <T> post(path: String, fields: JsonObjectBuilder.() -> Unit, parse: (String) -> T): T =
        call(request(path).post(buildJsonObject(fields).toString().toRequestBody(jsonType)).build(), parse)

    private fun account(body: String): Pair<String, Player> {
        val obj = AppJson.parseToJsonElement(body).jsonObject
        return obj.getValue("token").jsonPrimitive.content to AppJson.decodeFromJsonElement(Player.serializer(), obj.getValue("user"))
    }

    /** Throws an [ApiException] with needNumber when the name and password fit more than one account. */
    fun signIn(c: Credentials): Pair<String, Player> = post("/api/auth/token", {
        if (c.username != null) put("username", c.username) else { put("firstName", c.firstName); put("lastName", c.lastName) }
        if (c.number.isNotBlank()) put("number", c.number)
        put("password", c.password)
    }, ::account)

    /** May this person register here (with [invite], or without one)? The answer's ticket lets them finish the form. */
    fun lookAtInvite(invite: String?): JoinOffer = post("/api/join", { put("action", "look"); invite?.let { put("token", it) } }) {
        AppJson.decodeFromString(JoinOffer.serializer(), it)
    }

    fun join(a: NewAccount, invite: String?, ticket: String?): Pair<String, Player> = post("/api/join", {
        put("action", "join")
        put("firstName", a.firstName); put("lastName", a.lastName); put("password", a.password); put("confirm", a.confirm)
        put("token", invite); put("ticket", ticket)
    }, ::account)

    private fun invites(body: String) = AppJson.decodeFromString(Invites.serializer(), body)
    fun invites(): Invites = call(request("/api/invites").get().build(), ::invites)
    /** A new invite: for anyone, or for a player who is here without an account; [replaces] cancels an earlier one. */
    fun makeInvite(forUid: String?, role: Role, replaces: Int?): Invites = post("/api/invites", {
        put("action", "make"); put("base", base); put("role", role.name)
        forUid?.let { put("forUid", it) }; replaces?.let { put("replaces", it) }
    }, ::invites)
    fun cancelInvite(id: Int): Invites = post("/api/invites", { put("action", "cancel"); put("id", id) }, ::invites)
    fun setNoAccount(uid: String, on: Boolean): Invites = post("/api/invites", { put("action", "noAccount"); put("uid", uid); put("on", on) }, ::invites)

    fun saveNames(first: String, last: String, lastPublic: Boolean) =
        post("/api/account", { put("firstName", first); put("lastName", last); put("lastNamePublic", lastPublic) }) { }
    fun saveApprovals(c: ApprovalChoices) = post("/api/account", {
        put("approvals", AppJson.encodeToJsonElement(ApprovalChoices.serializer(), c))
    }) { }
    fun usernameSeen() = post("/api/account", { put("seen", true) }) { }

    /** A link with which someone who forgot their password sets a new one, and the server's clock (admins only). */
    fun resetLink(uid: String): Pair<OneTimeLink, Long> = post("/api/admin", { put("action", "resetLink"); put("base", base); put("uid", uid) }) {
        AppJson.decodeFromString(ResetAnswer.serializer(), it).let { a -> a.link to a.now }
    }

    /** The version the server runs. */
    fun serverVersion(): String = call(request("/api/health").get().build()) { AppJson.parseToJsonElement(it).jsonObject.getValue("version").jsonPrimitive.content }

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
     * deleteUser, mergePlayers, rebuildStats, revertChange, clearHistory, backupNow, deleteBackup,
     * setRegistration or setInviteLimits.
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
        private const val TOO_OLD = "This server does not know how to do that yet. Ask whoever runs it to update it."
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
