package app.tavliscore.data

import app.tavliscore.BuildConfig
import app.tavliscore.domain.choices
import app.tavliscore.domain.LiveAlerts
import app.tavliscore.domain.LocalChange
import app.tavliscore.model.Command
import app.tavliscore.model.Player
import app.tavliscore.model.TavliData
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File

val AppJson = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
    explicitNulls = true
    classDiscriminator = "type"
}

@Serializable
enum class Mode { offline, server }

@Serializable
data class ServerAccount(
    val url: String,
    val token: String,
    val me: Player,
    /** Does everyone need a last name there? As of the last sync. */
    val lastNameRequired: Boolean = true,
)

@Serializable
data class Settings(
    /** Null until the user picks on first launch (see FirstRun). */
    val mode: Mode? = null,
    val server: ServerAccount? = null,
    val sound: Boolean = true,
    /** Keep the screen on while a live match is open and not paused. */
    val screenOn: Boolean = true,
    /** Editing tools for finished matches; hidden until switched on, as on the website. */
    val tools: Boolean = false,
    /** Light (false, the default), dark (true) or, when null, whatever the phone uses. */
    val dark: Boolean? = false,
    /** "en" (the default) or "el"; when null, Greek if the phone is set to Greek, else English. */
    val language: String? = "en",
    /** The Admin tab, for admins only, unlocked by tapping Home 7 times. */
    val adminTab: Boolean = false,
    /** Whether this phone signs in with first and last name (the usual way) or with the username. */
    val signInByUsername: Boolean = false,
    /** Which live matches get a notification. */
    val alerts: LiveAlerts = LiveAlerts(),
    /** Look on GitHub for a newer app now and then. */
    val updates: Boolean = true,
    /** The newest version found there, which may be the installed one, and when. */
    val latestVersion: String? = null,
    val updatesCheckedAt: Long = 0,
) {
    /** The signed-in person wants to be asked about something in their matches. */
    val asksMe: Boolean get() = server?.me?.choices?.any == true
    /** A version newer than the installed one, to tell the user about. */
    val newVersion: String? get() = latestVersion?.takeIf { updates && AppUpdates.isNewer(it, BuildConfig.VERSION_NAME) }
}

/**
 * What one mode keeps on the phone. Offline mode only uses [data]. Connected
 * mode keeps the last copy from the server in [server] plus the actions not yet
 * uploaded in [pending]; what the screens show is [server] with [pending] replayed
 * on top, so the phone works with no signal and catches up later.
 */
@Serializable
data class LocalStore(
    val data: TavliData = TavliData(),
    val server: TavliData = TavliData(),
    val pending: List<Command> = emptyList(),
    /**
     * Actions the server accepted that the phone has not downloaded back yet. They stay on
     * screen (replayed like pending ones) until the next successful download includes them.
     */
    val sent: List<Command> = emptyList(),
    val cursor: Long = 0,
    /** What the app read from the server's rows when it downloaded them; an app that reads more starts over once. */
    val rowsVersion: Int = 0,
    val lastSyncAt: Long? = null,
    /** Photo versions already downloaded, by player uid. */
    val avatarVersions: Map<String, Int> = emptyMap(),
    /** Offline mode's admin corrections, newest first, for undo (connected mode uses the server's). */
    val history: List<LocalChange> = emptyList(),
)

/** 1: names, usernames, numbers and marks of people (1.8). 2: approvals (1.9). 3: games in turn (1.10). */
const val ROWS_VERSION = 3

/** Small JSON files written atomically (temp file, then rename), so a crash never leaves half a file. */
class JsonFile<T>(private val file: File, private val read: (String) -> T, private val write: (T) -> String) {
    fun load(default: T): T = try {
        if (file.exists()) read(file.readText()) else default
    } catch (e: Exception) {
        // Keep the unreadable file for inspection rather than overwriting it.
        file.copyTo(File(file.parentFile, file.name + ".broken-" + System.currentTimeMillis()), overwrite = true)
        default
    }

    @Synchronized
    fun save(value: T) {
        file.parentFile?.mkdirs()
        val tmp = File(file.parentFile, file.name + ".tmp")
        tmp.writeText(write(value))
        if (!tmp.renameTo(file)) {
            file.delete()
            tmp.renameTo(file)
        }
    }

    fun delete() = file.delete()
}
