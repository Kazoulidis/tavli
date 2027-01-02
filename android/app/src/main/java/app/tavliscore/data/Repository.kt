package app.tavliscore.data

import android.content.Context
import android.util.Base64
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import app.tavliscore.BuildConfig
import app.tavliscore.TavliApp
import app.tavliscore.domain.ApprovalChoices
import app.tavliscore.domain.DomainException
import app.tavliscore.domain.History
import app.tavliscore.domain.LiveAlerts
import app.tavliscore.domain.LocalChange
import app.tavliscore.domain.TimeRange
import app.tavliscore.domain.Ops
import app.tavliscore.live.LiveWatchService
import app.tavliscore.model.*
import kotlinx.coroutines.*
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.io.IOException
import java.util.UUID

/** How the app last talked to the server, for the status line in the header. */
sealed interface SyncStatus {
    data object Idle : SyncStatus
    data object Syncing : SyncStatus
    data class Offline(val pending: Int) : SyncStatus
    data class Failed(val message: String) : SyncStatus
    /** The server no longer accepts this phone's sign-in (password changed, login removed). */
    data object SignedOut : SyncStatus
}

/** Links to a match, used by notifications. */
const val MATCH_LINK = "tavliscore://match/"
const val NEW_MATCH_LINK = "tavliscore://new"

private const val POLL_MS = 30_000L
private const val RETRY_MS = 20_000L

/**
 * The single place screens read data from and send actions to. Works the same
 * in both modes; only connected mode queues and uploads.
 */
class Repository(private val context: Context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val dir = context.filesDir
    private val settingsFile = JsonFile(File(dir, "settings.json"), { AppJson.decodeFromString(Settings.serializer(), it) }, { AppJson.encodeToString(Settings.serializer(), it) })

    private val _settings = MutableStateFlow(settingsFile.load(Settings()))
    val settings: StateFlow<Settings> = _settings.asStateFlow()

    private var store = LocalStore()
    private var storeFile: JsonFile<LocalStore>? = null

    private val _data = MutableStateFlow(TavliData())
    /** What the screens show. */
    val data: StateFlow<TavliData> = _data.asStateFlow()

    private val _status = MutableStateFlow<SyncStatus>(SyncStatus.Idle)
    val status: StateFlow<SyncStatus> = _status.asStateFlow()

    private val _history = MutableStateFlow<List<LocalChange>>(emptyList())
    /** Offline mode's recent admin corrections, newest first. */
    val history: StateFlow<List<LocalChange>> = _history.asStateFlow()

    /** Leaderboard and stats period, shared by the screens that offer it. */
    val range = MutableStateFlow(TimeRange.all)
    /** The same for the top rivalries on the home page, which have their own. */
    val rivalRange = MutableStateFlow(TimeRange.all)

    private val _photoTick = MutableStateFlow(0)
    /** Goes up whenever photos are downloaded, so photo views reload their files. */
    val photoTick: StateFlow<Int> = _photoTick.asStateFlow()

    /** One-off messages, e.g. an action the server refused. */
    private val _notice = MutableStateFlow<String?>(null)
    val notice: StateFlow<String?> = _notice.asStateFlow()
    fun clearNotice() { _notice.value = null }

    private val syncLock = Mutex()
    private val writeLock = Any()

    // Saving happens off the main thread: a tap updates the screen at once, and the file is written in the
    // background. Changes that arrive while a write runs are folded into the next write.
    private val saveLock = Any()
    @Volatile private var unsaved: Pair<JsonFile<LocalStore>, LocalStore>? = null
    private val saveRequests = Channel<Unit>(Channel.CONFLATED)

    init {
        // A new phone has no mode until its owner picks one (FirstRun); updated ones have had one since the start.
        _settings.value.server?.let { adoptLegacyServerFiles(it) }
        openStore()
        scope.launch(Dispatchers.IO) { for (request in saveRequests) flush() }
    }

    val mode get() = _settings.value.mode

    val actor: Actor
        get() = when (mode) {
            Mode.server -> _settings.value.server?.me?.let { Actor(it.uid, it.role) } ?: Actor(null, Role.guest)
            else -> Actor.OFFLINE
        }

    // ------------------------------------------------------------ setup

    /**
     * Each server account has its own data file and photo folder, so signing in to another
     * server (or as someone else) never mixes their data or sends one account's queued
     * actions to another. Switching back later picks up where that account left off.
     */
    private fun accountKey(account: ServerAccount): String {
        val digest = java.security.MessageDigest.getInstance("SHA-256").digest("${account.url}|${account.me.uid}".toByteArray())
        return digest.take(8).joinToString("") { "%02x".format(it) }
    }

    private fun suffix(mode: Mode?): String? = when (mode) {
        null -> null
        Mode.offline -> "offline"
        Mode.server -> _settings.value.server?.let { "server-" + accountKey(it) }
    }

    private fun storeFor(mode: Mode?) = suffix(mode)?.let {
        JsonFile(File(dir, "data-$it.json"), { s -> AppJson.decodeFromString(LocalStore.serializer(), s) }, { v -> AppJson.encodeToString(LocalStore.serializer(), v) })
    }

    /** Before 1.3.3 there was one server file for whoever signed in; it belongs to the account saved then. */
    private fun adoptLegacyServerFiles(account: ServerAccount) {
        val key = "server-" + accountKey(account)
        val legacy = File(dir, "data-server.json")
        val keyed = File(dir, "data-$key.json")
        if (legacy.exists() && !keyed.exists()) legacy.renameTo(keyed)
        val legacyPhotos = File(dir, "avatars/server")
        val keyedPhotos = File(dir, "avatars/$key")
        if (legacyPhotos.exists() && !keyedPhotos.exists()) legacyPhotos.renameTo(keyedPhotos)
    }

    private fun openStore() {
        flush() // the outgoing mode's last change goes to its own file
        storeFile = storeFor(mode)
        store = storeFile?.load(LocalStore()) ?: LocalStore()
        _status.value = SyncStatus.Idle // what is shown until now was about the outgoing account
        publish()
    }

    private fun updateSettings(f: (Settings) -> Settings) {
        synchronized(writeLock) {
            val next = f(_settings.value)
            settingsFile.save(next)
            _settings.value = next
        }
    }

    fun setSound(on: Boolean) = updateSettings { it.copy(sound = on) }
    fun setScreenOn(on: Boolean) = updateSettings { it.copy(screenOn = on) }
    fun setTools(on: Boolean) = updateSettings { it.copy(tools = on) }
    fun setDark(on: Boolean?) = updateSettings { it.copy(dark = on) }
    fun setLanguage(code: String?) = updateSettings { it.copy(language = code) }
    fun setAlerts(f: (LiveAlerts) -> LiveAlerts) = updateSettings { it.copy(alerts = f(it.alerts)) }
    /** Looks again at what to notify about: the app came on screen, or the user allowed notifications. */
    fun refreshAlerts() {
        val tavli = context.applicationContext as? TavliApp ?: return
        scope.launch {
            tavli.notifier.update(_data.value, _settings.value)
            tavli.questions.update(_data.value, _settings.value)
        }
        LiveWatchService.update(tavli)
    }
    fun setUpdates(on: Boolean) {
        updateSettings { it.copy(updates = on, updatesCheckedAt = 0) }
        updatesTriedAt = 0
        checkForUpdates()
    }

    @Volatile private var updatesTriedAt = 0L

    /** Once a day at most, while the app is being used. Not in debug builds: a release cannot be installed over one. */
    fun checkForUpdates() {
        val s = _settings.value
        val now = now()
        // A time in the future means the phone's clock was wrong.
        fun recent(at: Long, ms: Long) = at <= now && now - at < ms
        if (BuildConfig.DEBUG || !s.updates || recent(s.updatesCheckedAt, AppUpdates.CHECK_EVERY_MS) || recent(updatesTriedAt, AppUpdates.RETRY_MS)) return
        updatesTriedAt = now
        scope.launch(Dispatchers.IO) { runCatching { latestVersion() }.getOrNull()?.let(::foundVersion) }
    }

    @androidx.annotation.VisibleForTesting
    var latestVersion: () -> String? = AppUpdates::latest

    /** Looks right away, also with the daily check off. The newest version, or null when GitHub gave no answer. */
    suspend fun checkForUpdatesNow(): String? =
        withContext(Dispatchers.IO) { runCatching { latestVersion() }.getOrNull() }?.also(::foundVersion)

    fun foundVersion(version: String) = updateSettings { it.copy(latestVersion = version, updatesCheckedAt = now()) }

    fun setAdminTab(on: Boolean) = updateSettings { it.copy(adminTab = on) }

    /** Back to how a new phone starts. */
    @androidx.annotation.VisibleForTesting
    fun forgetModeForTests() { updateSettings { it.copy(mode = null, server = null) }; openStore() }

    /** Does a new player, or your own name, need a last name? Offline always. */
    val lastNameRequired: Boolean get() = _settings.value.let { it.mode != Mode.server || it.server?.lastNameRequired != false }

    fun useOffline() {
        updateSettings { it.copy(mode = Mode.offline) }
        openStore()
    }

    /** Signs in and switches to connected mode; the first sync downloads everything. */
    suspend fun signIn(url: String, who: Credentials) = withContext(Dispatchers.IO) {
        val api = Api(url)
        val (token, me) = api.signIn(who)
        updateSettings { it.copy(signInByUsername = who.username != null) }
        connected(api, token, me)
    }

    /** May someone register on this server, with an invite or without? Throws the server's answer when not. */
    suspend fun lookAtInvite(url: String, invite: String?): JoinOffer = withContext(Dispatchers.IO) { Api(url).lookAtInvite(invite) }

    /** Makes an account on the server and signs in with it. */
    suspend fun join(url: String, account: NewAccount, invite: String?, ticket: String?) = withContext(Dispatchers.IO) {
        val api = Api(url)
        val (token, me) = api.join(account, invite, ticket)
        _newAccount.value = me
        connected(api, token, me)
    }

    private val _newAccount = MutableStateFlow<Player?>(null)
    /** Someone who has just registered on this phone, to tell them their username and number. */
    val newAccount: StateFlow<Player?> = _newAccount.asStateFlow()
    fun clearNewAccount() { _newAccount.value = null }

    private suspend fun connected(api: Api, token: String, me: Player) {
        // The account signed in until now keeps its own files; take over the old shared file only if it is ours.
        _settings.value.server?.let { adoptLegacyServerFiles(it) }
        updateSettings { it.copy(mode = Mode.server, server = ServerAccount(api.base, token, me)) }
        openStore()
        sync()
    }

    /** From the server back to offline mode. Offline data is where it was; unsent actions stay queued for this account's next sign-in. */
    fun leaveMode() {
        updateSettings { it.copy(mode = Mode.offline) }
        openStore()
    }

    /** A server address, with a username (the website's QR code) or an invite, waiting for the connect screen. */
    data class ConnectLink(val server: String, val user: String?, val invite: String? = null)
    private val _connectLink = MutableStateFlow<ConnectLink?>(null)
    val connectLink: StateFlow<ConnectLink?> = _connectLink.asStateFlow()

    /**
     * Reads tavliscore://connect?server=…&user=…, tavliscore://join?server=…&invite=… and an invite's own
     * address, https://…/join?invite=…; returns false for anything else.
     */
    fun offerConnectLink(link: String?): Boolean {
        val uri = link?.let { runCatching { java.net.URI(it.trim()) }.getOrNull() } ?: return false
        val query = uri.rawQuery.orEmpty().split("&").mapNotNull {
            val (k, v) = it.split("=", limit = 2).takeIf { p -> p.size == 2 } ?: return@mapNotNull null
            k to java.net.URLDecoder.decode(v, Charsets.UTF_8)
        }.toMap()
        val invite = query["invite"]?.takeIf { it.isNotBlank() }
        if (uri.scheme == "https" || uri.scheme == "http") {
            if (uri.path != "/join" || invite == null || uri.authority == null) return false
            _connectLink.value = ConnectLink("${uri.scheme}://${uri.authority}", null, invite)
            return true
        }
        if (uri.scheme != "tavliscore" || uri.host !in setOf("connect", "join")) return false
        val server = query["server"]?.takeIf { it.startsWith("http://") || it.startsWith("https://") } ?: return false
        if (uri.host == "join" && invite == null) return false
        _connectLink.value = ConnectLink(server, query["user"]?.takeIf { it.isNotBlank() }, invite)
        return true
    }

    fun clearConnectLink() { _connectLink.value = null }

    /** A match to show, from a tapped notification. */
    private val _matchLink = MutableStateFlow<String?>(null)
    val matchLink: StateFlow<String?> = _matchLink.asStateFlow()

    /** Reads tavliscore://match/<uid>; returns false for anything else. */
    fun offerMatchLink(link: String?): Boolean {
        val uid = link?.takeIf { it.startsWith(MATCH_LINK) }?.removePrefix(MATCH_LINK) ?: return false
        if (!uid.matches(Regex("[A-Za-z0-9-]+"))) return false
        _matchLink.value = uid
        return true
    }

    fun clearMatchLink() { _matchLink.value = null }

    /** New Match was asked for from the Home Screen: the widget, or a long press on the app's icon. */
    private val _newMatchAsked = MutableStateFlow(false)
    val newMatchAsked: StateFlow<Boolean> = _newMatchAsked.asStateFlow()

    fun offerNewMatchLink(link: String?): Boolean {
        if (link != NEW_MATCH_LINK) return false
        _newMatchAsked.value = true
        return true
    }

    fun clearNewMatchAsked() { _newMatchAsked.value = false }

    fun signOutAndForget() {
        flush() // so no queued write recreates the file deleted next
        storeFor(Mode.server)?.delete()
        suffix(Mode.server)?.let { File(dir, "avatars/$it").deleteRecursively() }
        madeAvatarDir = null
        updateSettings { it.copy(mode = Mode.offline, server = null) }
        openStore()
    }

    // ------------------------------------------------------------ the view

    private fun replay(base: TavliData, pending: List<Command>): TavliData {
        var d = base
        val a = actor
        for (c in pending) d = try { Ops.apply(d, a, c) } catch (_: DomainException) { d }
        return d
    }

    private fun publish() {
        val base = if (mode == Mode.server) replay(store.server, store.sent + store.pending) else store.data
        _data.value = base
        _history.value = if (mode == Mode.offline) store.history else emptyList()
        _status.value = if (mode == Mode.server && store.pending.isNotEmpty() && _status.value !is SyncStatus.Syncing) {
            SyncStatus.Offline(store.pending.size)
        } else if (_status.value is SyncStatus.Offline) SyncStatus.Idle else _status.value
    }

    /** Queues the current data for writing; see [flush]. */
    private fun save() {
        val file = storeFile ?: return
        unsaved = file to store
        saveRequests.trySend(Unit)
    }

    /**
     * Writes the latest queued data now. One write at a time, under [saveLock], so an older copy can never
     * land after a newer one. Called by the background writer, on mode switches, and when the app is left.
     */
    fun flush() {
        synchronized(saveLock) {
            val (file, value) = unsaved ?: return
            unsaved = null
            file.save(value)
        }
    }

    /**
     * Applies abandoned-match rules (an hour-long round, or a 12-hour pause).
     * Offline it is saved; connected, the server applies the same rule itself.
     */
    fun expireStale(now: Long = System.currentTimeMillis()) {
        synchronized(writeLock) {
            if (mode == Mode.offline) {
                val next = Ops.expireStale(store.data, now)
                if (next != store.data) {
                    store = store.copy(data = next); save()
                }
                publish()
            } else {
                val view = Ops.expireStale(_data.value, now)
                if (view != _data.value) _data.value = view
            }
        }
    }

    // ------------------------------------------------------------ actions

    fun newId(): String = UUID.randomUUID().toString()
    fun now(): Long = System.currentTimeMillis()

    /** Applies an action; returns an error message for the user, or null. */
    fun run(command: Command): String? {
        synchronized(writeLock) {
            val next = try {
                Ops.apply(_data.value, actor, command)
            } catch (e: DomainException) {
                return e.message
            }
            if (mode == Mode.server) {
                if (command.localOnly) return "Manage players on the website's Admin Panel."
                store = store.copy(pending = store.pending + command)
                save()
                _data.value = next
                _status.value = SyncStatus.Offline(store.pending.size)
                requestSync()
            } else {
                // Admin corrections are kept for undo; ordinary play is not.
                val change = History.describe(_data.value, command)?.let {
                    History.record(newId(), now(), it, _data.value, next)
                }
                val history = if (change == null) store.history else (listOf(change) + store.history).take(History.KEEP)
                store = store.copy(data = next, history = history)
                save()
                _data.value = next
                _history.value = history
            }
            return null
        }
    }

    /** Undoes an offline correction; returns an error for the user, or null. */
    fun undoLocal(changeId: String): String? {
        synchronized(writeLock) {
            val c = store.history.firstOrNull { it.id == changeId } ?: return "That change is no longer in the history."
            if (c.revertedAt != null) return "That change was already undone."
            if (!History.canUndo(store.data, c)) return "These matches or players have changed since. Undo the newer changes first."
            val next = History.undo(store.data, c)
            store = store.copy(data = next, history = store.history.map { if (it.id == changeId) it.copy(revertedAt = now()) else it })
            save()
            publish()
            return null
        }
    }

    // ------------------------------------------------------------ photos

    // Photo views ask for their file on every redraw, so the folder is made once per mode, not each time.
    @Volatile private var madeAvatarDir: File? = null
    private fun avatarDir(): File {
        val d = File(dir, "avatars/${suffix(mode) ?: "none"}")
        if (madeAvatarDir != d) { d.mkdirs(); madeAvatarDir = d }
        return d
    }
    fun avatarFile(uid: String) = File(avatarDir(), "$uid.jpg")

    /** Saves a photo (already a small JPEG) and records it. */
    fun setAvatar(playerUid: String, jpeg: ByteArray): String? {
        val file = avatarFile(playerUid)
        val previous = file.takeIf { it.exists() }?.readBytes()
        file.writeBytes(jpeg)
        val err = run(SetAvatar(newId(), playerUid, "image/jpeg", Base64.encodeToString(jpeg, Base64.NO_WRAP)))
        if (err != null) {
            // Refused: put the old photo back so the phone does not show one the data does not have.
            if (previous != null) file.writeBytes(previous) else file.delete()
            return err
        }
        if (mode == Mode.server) {
            // Our own upload: no need to download it again.
            synchronized(writeLock) {
                val v = _data.value.players[playerUid]?.avatarVersion
                if (v != null) {
                    store = store.copy(avatarVersions = store.avatarVersions + (playerUid to v))
                    save()
                }
            }
        }
        return err
    }

    fun removeAvatar(playerUid: String): String? {
        val err = run(RemoveAvatar(newId(), playerUid))
        if (err == null) avatarFile(playerUid).delete()
        return err
    }

    /** Changes waiting to upload (connected mode). */
    fun pendingCount(): Int = synchronized(writeLock) { store.pending.size }

    // ------------------------------------------------------------ sync

    /** Sync soon in the app, and also via WorkManager once a network is available. */
    fun requestSync() {
        if (mode != Mode.server) return
        scope.launch { delay(400); sync() }
        val work = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork("tavli-sync", ExistingWorkPolicy.KEEP, work)
    }

    /**
     * Waits until the server has something new, then downloads it. Returns how long to wait before the next
     * call (0 = straight away), or null when there is no point in going on (offline mode, signed out).
     */
    suspend fun followServer(): Long? = withContext(Dispatchers.IO) {
        val account = _settings.value.server?.takeIf { mode == Mode.server } ?: return@withContext null
        val cursor = synchronized(writeLock) { store.cursor }
        try {
            val latest = runInterruptible { Api(account.url, account.token).waitForChange(cursor) }
            if (latest == cursor || sync()) 0 else RETRY_MS
        } catch (e: ApiException) {
            when (e.status) {
                // Signed out, unless the user signed in again meanwhile and this was the old sign-in's answer.
                401 -> if (stillUsing(account)) { _status.value = SyncStatus.SignedOut; null } else 0
                // An older server cannot say when something changes, so look every half minute.
                404 -> { sync(); POLL_MS }
                else -> RETRY_MS
            }
        } catch (e: IOException) {
            RETRY_MS
        }
    }

    /** False once the user has signed out, in again, or switched mode: answers meant for [account] no longer apply. */
    private fun stillUsing(account: ServerAccount) =
        mode == Mode.server && _settings.value.server.let { it?.token == account.token && it.url == account.url }

    /** Upload queued actions, then download changes. Returns true if fully synced. */
    suspend fun sync(): Boolean = withContext(Dispatchers.IO) {
        val account = _settings.value.server ?: return@withContext false
        if (mode != Mode.server) return@withContext false
        syncLock.withLock {
            _status.value = SyncStatus.Syncing
            val api = Api(account.url, account.token)
            try {
                val sending = synchronized(writeLock) { store.pending.toList() }
                if (sending.isNotEmpty()) {
                    val results = api.push(sending, System.currentTimeMillis())
                    val refused = results.filter { !it.ok }
                    if (refused.isNotEmpty()) {
                        _notice.value = "The server did not accept ${refused.size} change(s): ${refused.first().error}"
                    }
                    val done = results.map { it.id }.toSet()
                    val accepted = results.filter { it.ok }.map { it.id }.toSet()
                    synchronized(writeLock) {
                        if (!stillUsing(account)) return@withContext false
                        // Accepted actions stay on screen until the download below brings them back from the server.
                        store = store.copy(
                            pending = store.pending.filter { it.id !in done },
                            sent = store.sent + store.pending.filter { it.id in accepted },
                        )
                        save()
                    }
                }
                val since = synchronized(writeLock) { if (store.rowsVersion < ROWS_VERSION) 0 else store.cursor }
                var pull = api.pull(since)
                // What is marked, and for whom, depends on the role: start over when it changed.
                if (!pull.full && pull.me.role != account.me.role) pull = api.pull(0)
                synchronized(writeLock) {
                    if (!stillUsing(account)) return@withContext false
                    store = store.copy(server = merge(store.server, pull), sent = emptyList(), cursor = pull.cursor, rowsVersion = ROWS_VERSION, lastSyncAt = System.currentTimeMillis())
                    save()
                    // Role changes on the server take effect here too.
                    val now = account.copy(me = pull.me, lastNameRequired = pull.lastNameRequired)
                    if (now != account) updateSettings { it.copy(server = now) }
                    publish()
                }
                downloadAvatars(api, account)
                synchronized(writeLock) {
                    if (stillUsing(account)) _status.value = if (store.pending.isEmpty()) SyncStatus.Idle else SyncStatus.Offline(store.pending.size)
                }
                true
            } catch (e: ApiException) {
                if (stillUsing(account)) _status.value = if (e.status == 401) SyncStatus.SignedOut else SyncStatus.Failed(e.message ?: "Sync failed.")
                false
            } catch (e: IOException) {
                if (stillUsing(account)) _status.value = SyncStatus.Offline(store.pending.size)
                false
            }
        }
    }

    private fun merge(base: TavliData, p: PullResponse): TavliData {
        if (p.full) {
            return TavliData(
                players = p.users.associateBy { it.uid },
                matches = p.matches.associateBy { it.uid },
                rounds = p.rounds.associateBy { it.uid },
            )
        }
        var players = base.players + p.users.associateBy { it.uid }
        var matches = base.matches + p.matches.associateBy { it.uid }
        var rounds = base.rounds + p.rounds.associateBy { it.uid }
        for (d in p.deleted) when (d.tbl) {
            "users" -> players = players - d.uid
            "matches" -> { matches = matches - d.uid; rounds = rounds.filterValues { it.matchUid != d.uid } }
            "rounds" -> rounds = rounds - d.uid
        }
        return TavliData(players, matches, rounds)
    }

    private fun downloadAvatars(api: Api, account: ServerAccount) {
        val players = _data.value.players.values
        var changed = false
        for (p in players) {
            val have = store.avatarVersions[p.uid]
            val want = p.avatarVersion
            if (want == have) continue
            try {
                val bytes = if (want == null) null else api.avatar(p.uid)
                synchronized(writeLock) {
                    // Another account's photos go in another folder, and are not this download's business.
                    if (!stillUsing(account)) return
                    val f = avatarFile(p.uid)
                    if (bytes == null) f.delete() else f.writeBytes(bytes)
                    changed = true
                    store = store.copy(avatarVersions = if (want == null) store.avatarVersions - p.uid else store.avatarVersions + (p.uid to want))
                    save()
                }
            } catch (_: IOException) {
                break // the rest next sync
            }
        }
        // The data itself has not changed (its photo versions arrived before the files), so say so separately.
        if (changed) _photoTick.value++
    }

    // ------------------------------------------------------------ backups

    /** Replaces this mode's data with a backup's contents (offline mode only). */
    fun replaceOfflineData(data: TavliData, photos: Map<String, ByteArray>) {
        synchronized(writeLock) {
            avatarDir().deleteRecursively()
            madeAvatarDir = null
            avatarDir()
            for ((uid, bytes) in photos) avatarFile(uid).writeBytes(bytes)
            // The history describes the data being replaced, so it cannot apply to the imported data.
            store = store.copy(data = data, history = emptyList())
            save()
            publish()
        }
    }

    /** Matches stored in offline mode on this phone, if any. */
    fun offlineMatchCount(): Int = storeFor(Mode.offline)?.load(LocalStore())?.data?.matches?.size ?: 0

    /**
     * Copies this phone's offline-mode matches onto the server (admins only).
     * The server adds what it lacks, matches players by name, and skips
     * anything already copied, so pressing it twice is harmless.
     */
    suspend fun mergeOfflineIntoServer(appVersion: String): String = withContext(Dispatchers.IO) {
        val account = _settings.value.server ?: throw ApiException("Sign in first.", 401)
        val offline = storeFor(Mode.offline)?.load(LocalStore())?.data ?: TavliData()
        if (offline.matches.isEmpty()) return@withContext "There are no offline matches on this phone."
        val photoDir = File(dir, "avatars/offline")
        val photos = offline.players.keys.mapNotNull { uid -> File(photoDir, "$uid.jpg").takeIf { it.exists() }?.let { uid to it.readBytes() } }.toMap()
        val summary = Api(account.url, account.token).mergeBackup(Backup.export(offline, photos, appVersion))
        sync()
        summary
    }

    // ------------------------------------------------------------ Admin Panel (connected admins)

    private fun serverApi(): Api {
        val account = _settings.value.server
        if (mode != Mode.server || account == null) throw ApiException("Sign in to your server first.", 401)
        return Api(account.url, account.token)
    }

    private suspend fun <T> online(block: (Api) -> T): T = withContext(Dispatchers.IO) {
        try {
            block(serverApi())
        } catch (e: IOException) {
            throw ApiException("No connection. This works only while the server can be reached.", 0)
        }
    }

    suspend fun adminPanel(): AdminPanel = online { it.adminPanel() }

    /** The version the server runs, or null when it cannot be asked. */
    suspend fun serverVersion(): String? = try { online { it.serverVersion() } } catch (e: ApiException) { null }

    /** Runs an Admin Panel action on the server, then syncs so the phone sees the result. Returns an error or null. */
    suspend fun admin(action: String, fields: kotlinx.serialization.json.JsonObjectBuilder.() -> Unit = {}): String? =
        try {
            online { it.admin(action, fields) }
            sync()
            null
        } catch (e: ApiException) {
            e.message
        }

    suspend fun resetLink(uid: String): Pair<OneTimeLink, Long> = online { it.resetLink(uid) }

    // ------------------------------------------------------------ your account and invites (connected)

    suspend fun invites(): Invites = online { it.invites() }
    suspend fun makeInvite(forUid: String?, role: Role = Role.player, replaces: Int? = null): Invites = online { it.makeInvite(forUid, role, replaces) }
    suspend fun cancelInvite(id: Int): Invites = online { it.cancelInvite(id) }
    suspend fun setNoAccount(uid: String, on: Boolean) { online { it.setNoAccount(uid, on) }; sync() }
    suspend fun saveNames(first: String, last: String, lastPublic: Boolean) { online { it.saveNames(first, last, lastPublic) }; sync() }
    suspend fun saveApprovals(c: ApprovalChoices) { online { it.saveApprovals(c) }; sync() }
    /** The "your username is now …" message was read. */
    suspend fun usernameSeen() { online { it.usernameSeen() }; sync() }

    suspend fun downloadServerBackup(): String = online { it.downloadBackup() }

    suspend fun downloadSavedBackup(name: String): String = online { it.downloadSavedBackup(name) }

    /** Adds a backup file's matches to the server (players matched by name); returns the server's summary. */
    suspend fun mergeBackupIntoServer(text: String): String {
        val summary = online { it.mergeBackup(text) }
        sync()
        return summary
    }

    fun photos(): Map<String, ByteArray> =
        _data.value.players.keys.mapNotNull { uid -> avatarFile(uid).takeIf { it.exists() }?.let { uid to it.readBytes() } }.toMap()
}
