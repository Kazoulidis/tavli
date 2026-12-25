package app.tavliscore.ui

import app.tavliscore.domain.t
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.foundation.selection.toggleable
import app.tavliscore.BuildConfig
import app.tavliscore.data.AdminPanel
import app.tavliscore.data.AdminPerson
import app.tavliscore.data.ApiException
import app.tavliscore.data.Repository
import app.tavliscore.domain.formatDate
import app.tavliscore.domain.plural
import app.tavliscore.model.Player
import app.tavliscore.model.Role
import kotlinx.coroutines.launch
import kotlinx.serialization.json.put
import java.time.LocalDate

private val ROLE_HELP = mapOf(
    Role.admin to "Everything, including this panel.",
    Role.player to "Plays, starts matches and logs rounds.",
    Role.referee to "Scores matches but never plays.",
    Role.guest to "Read-only.",
)

/**
 * The website's Admin Panel, for admins signed in to a server. Its actions run
 * on the server straight away, so they need a connection (unlike scoring).
 */
@Composable
fun AdminScreen(repo: Repository, onHideTab: () -> Unit) {
    val settings by repo.settings.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var panel by remember { mutableStateOf<AdminPanel?>(null) }
    val people = panel?.people
    var saving by remember { mutableStateOf<String?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var message by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<AdminPerson?>(null) }
    var adding by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf<AdminPerson?>(null) }
    val me = settings.server?.me?.uid

    suspend fun reload() {
        try {
            panel = repo.adminPanel(); loadError = null
        } catch (e: ApiException) {
            loadError = e.message
        }
    }
    LaunchedEffect(Unit) { reload() }

    /** Runs one server action; on success shows [done] and reloads the list. */
    fun act(done: String, action: String, fields: kotlinx.serialization.json.JsonObjectBuilder.() -> Unit = {}, after: () -> Unit = {}) {
        busy = true; error = null; message = null
        scope.launch {
            val err = repo.admin(action, fields)
            if (err == null) { message = done; after(); reload() } else error = err
            busy = false
        }
    }

    val exporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        busy = true; error = null; message = null
        scope.launch {
            try {
                val text = repo.downloadServerBackup()
                context.contentResolver.openOutputStream(uri)!!.use { it.write(text.toByteArray()) }
                message = t("Server backup saved. It includes password hashes, so keep it private.")
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = t("Could not save the backup: {0}", e.message)
            }
            busy = false
        }
    }
    // A backup saved on the server, downloaded into a file the user picks.
    val savedExporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        val name = saving
        if (uri == null || name == null) return@rememberLauncherForActivityResult
        busy = true; error = null; message = null
        scope.launch {
            try {
                val text = repo.downloadSavedBackup(name)
                context.contentResolver.openOutputStream(uri)!!.use { it.write(text.toByteArray()) }
                message = t("Backup saved. It includes password hashes, so keep it private.")
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = t("Could not save the backup: {0}", e.message)
            }
            busy = false
        }
    }
    val merger = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        busy = true; error = null; message = null
        scope.launch {
            try {
                val text = context.contentResolver.openInputStream(uri)!!.use { it.readBytes().decodeToString() }
                message = repo.mergeBackupIntoServer(text)
                reload()
            } catch (e: ApiException) {
                error = e.message
            } catch (e: Exception) {
                error = t("Could not read that file.")
            }
            busy = false
        }
    }

    Page {
        PageTitle(t("Admin Panel"), t("Manage who can sign in, and switch on the tools for correcting finished matches."))
        message?.let { Text(it, color = T.felt, modifier = Modifier.padding(bottom = 8.dp)) }
        ErrorText(error)

        SectionTitle(t("Admin tools"))
        TCard(Modifier.fillMaxWidth()) {
            Row(Modifier.toggleable(settings.tools, role = androidx.compose.ui.semantics.Role.Switch) { repo.setTools(it) }, verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f).padding(end = 8.dp)) {
                    Text(t("Show admin tools on match pages"), fontWeight = FontWeight.SemiBold, color = T.ink)
                    Muted(t("Edit or delete rounds of finished matches, change times, add past matches, re-open or delete matches. This phone only; leave it off for everyday scoring."))
                }
                Switch(settings.tools, null, colors = tavliSwitchColors())
            }
        }

        val list = people
        SectionTitle(if (list == null) t("People") else t("People ({0})", list.size), action = {
            if (list != null) TextButton({ adding = true }, enabled = !busy) { Text(t("+ Add a person"), color = T.felt) }
        })
        when {
            list == null && loadError != null -> TCard(Modifier.fillMaxWidth()) {
                ErrorText(loadError)
                Spacer(Modifier.height(6.dp))
                SecondaryButton(t("Try again"), Modifier.fillMaxWidth()) { scope.launch { reload() } }
            }
            list == null -> TCard(Modifier.fillMaxWidth()) { Muted(t("Loading…"), size = 14) }
            else -> TCard(Modifier.fillMaxWidth()) {
                list.forEachIndexed { i, p ->
                    if (i > 0) HorizontalDivider(color = T.line, modifier = Modifier.padding(vertical = 6.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(p.name + if (p.uid == me) t(" (you)") else "", fontWeight = FontWeight.SemiBold, color = T.ink)
                            Muted(listOfNotNull(
                                p.role.name.replaceFirstChar { it.uppercase() },
                                if (p.hasLogin) t("signs in as {0}", p.username) else t("no login"),
                                plural(p.matches, "match", "matches"),
                            ).joinToString(" · "))
                        }
                        TextButton({ editing = p }, enabled = !busy) { Text(t("Edit"), color = T.felt) }
                        if (p.uid != me && p.matches == 0) TextButton({ deleting = p }, enabled = !busy) { Text(t("Delete"), color = T.danger) }
                    }
                }
            }
        }

        if (list != null && list.size >= 2) MergeCard(list, me, busy) { from, into ->
            act(t("Merged."), "mergePlayers", { put("fromUid", from); put("intoUid", into) })
        }

        SectionTitle(t("Backup"))
        TCard(Modifier.fillMaxWidth()) {
            Muted(t("Download the server's full backup (the same file as on the website), or add the matches from a backup file to the server. Merging matches players by name and skips matches already there."), size = 13)
            Spacer(Modifier.height(6.dp))
            PrimaryButton(t("Download server backup"), Modifier.fillMaxWidth(), enabled = !busy) { exporter.launch("tavli-backup-${LocalDate.now()}.json") }
            Spacer(Modifier.height(6.dp))
            SecondaryButton(t("Merge a backup file into the server"), Modifier.fillMaxWidth(), enabled = !busy) { merger.launch(arrayOf("application/json", "*/*")) }
            val offlineCount = remember { repo.offlineMatchCount() }
            if (offlineCount > 0) {
                Spacer(Modifier.height(6.dp))
                SecondaryButton(t("Copy {0} to this server", plural(offlineCount, "offline match", "offline matches")), Modifier.fillMaxWidth(), enabled = !busy) {
                    busy = true; error = null; message = null
                    scope.launch {
                        try {
                            message = repo.mergeOfflineIntoServer(BuildConfig.VERSION_NAME); reload()
                        } catch (e: Exception) {
                            error = e.message ?: t("Copy failed.")
                        }
                        busy = false
                    }
                }
                Muted(t("The matches you recorded in this phone's offline mode. Copying twice adds nothing new."), Modifier.padding(top = 4.dp))
            }
            Muted(t("Restoring a backup (replacing everything) is done on the website."), Modifier.padding(top = 6.dp))
        }

        panel?.let { p ->
            SectionTitle(t("Recent admin changes"))
            TCard(Modifier.fillMaxWidth()) {
                Muted(t("Corrections made with the admin tools, here or on the website. Undo puts the matches or people back as they were, as long as nothing has changed them since."), size = 13)
                if (p.changes.isEmpty()) Muted(t("No admin changes yet."), Modifier.padding(top = 8.dp), size = 14)
                for (c in p.changes) HistoryRow(
                    summary = c.summary,
                    detail = "${c.actorName} · ${formatDate(c.at)}" + (c.revertedAt?.let { " · " + t("undone {0} by {1}", formatDate(it), c.revertedBy) } ?: ""),
                    undone = c.revertedAt != null,
                    enabled = !busy,
                ) { act(t("Undone: {0}", c.summary), "revertChange", { put("id", c.id) }) }
            }

            SectionTitle(t("Saved backups"))
            TCard(Modifier.fillMaxWidth()) {
                Muted(
                    if (p.backups.keep > 0) t("The server saves a full backup once a day, keeping the last {0}.", p.backups.keep)
                    else t("Daily backups are switched off on the server (TAVLI_AUTO_BACKUPS=0)."),
                    size = 13,
                )
                if (p.backups.keep > 0) {
                    Spacer(Modifier.height(6.dp))
                    SecondaryButton(t("Back up now"), Modifier.fillMaxWidth(), enabled = !busy) { act(t("Saved today's backup."), "backupNow") }
                }
                for (f in p.backups.files) {
                    HorizontalDivider(color = T.line, modifier = Modifier.padding(vertical = 6.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(if (f.auto) t("Daily backup") else t("Before a restore"), fontWeight = FontWeight.SemiBold, color = T.ink)
                            Muted("${formatDate(f.at.toLong())} · ${if (f.size > 1_000_000) "%.1f MB".format(f.size / 1e6) else "${maxOf(1, f.size / 1000)} KB"}")
                        }
                        TextButton({ saving = f.name; savedExporter.launch("tavli-${f.name}") }, enabled = !busy) { Text(t("Download"), color = T.felt) }
                    }
                }
            }
        }

        SectionTitle(t("Admin tab"))
        TCard(Modifier.fillMaxWidth()) {
            Muted(t("Hide this tab on this phone. To bring it back, tap Home 7 times quickly."), size = 13)
            Spacer(Modifier.height(6.dp))
            SecondaryButton(t("Hide the Admin tab"), Modifier.fillMaxWidth()) { onHideTab() }
        }

        SectionTitle(t("Maintenance"))
        TCard(Modifier.fillMaxWidth()) {
            Muted(t("Recalculate every match total and head-to-head record from the raw rounds. The server also does this on every start."), size = 13)
            Spacer(Modifier.height(6.dp))
            SecondaryButton(t("Rebuild stats"), Modifier.fillMaxWidth(), enabled = !busy) { act(t("Stats rebuilt."), "rebuildStats") }
        }
    }

    if (adding) PersonDialog(null, isSelf = false, error, busy, onDismiss = { adding = false; error = null }) { name, username, password, role ->
        act(t("Added."), "createUser", { put("name", name); put("username", username); put("password", password); put("role", role.name) }) { adding = false }
    }
    editing?.let { p ->
        PersonDialog(p, isSelf = p.uid == me, error, busy, onDismiss = { editing = null; error = null }) { name, username, password, role ->
            act(t("Saved."), "updateUser", { put("uid", p.uid); put("name", name); put("username", username); put("password", password); put("role", role.name) }) { editing = null }
        }
    }
    deleting?.let { p ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text("Delete ${p.name}?") },
            text = { Text(if (p.hasLogin) t("Their login stops working at once.") else t("They have no matches, so nothing else changes.")) },
            confirmButton = { TextButton({ act(t("Deleted."), "deleteUser", { put("uid", p.uid) }); deleting = null }) { Text(t("Delete"), color = T.danger) } },
            dismissButton = { TextButton({ deleting = null }) { Text(t("Cancel")) } },
        )
    }
}

@Composable
private fun MergeCard(people: List<AdminPerson>, me: String?, busy: Boolean, onMerge: (String, String) -> Unit) {
    var from by remember { mutableStateOf<String?>(null) }
    var into by remember { mutableStateOf<String?>(null) }
    // The pickers take players; the account you are signed in with cannot be merged away.
    val all = people.map { Player(uid = it.uid, name = it.name, role = it.role) }
    SectionTitle(t("Merge duplicate players"))
    TCard(Modifier.fillMaxWidth()) {
        Muted(t("Someone ended up with two profiles? Pick the duplicate and the one to keep. Every match and round moves to the kept profile, its stats are recalculated, and the duplicate is deleted."), size = 13)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 8.dp)) {
            PlayerPicker(all.filter { it.uid != me }, from, into, Modifier.weight(1f)) { from = it }
            Muted(t("into"))
            PlayerPicker(all, into, from, Modifier.weight(1f)) { into = it }
        }
        SecondaryButton(t("Merge"), Modifier.fillMaxWidth().padding(top = 6.dp), enabled = !busy && from != null && into != null, danger = true) {
            onMerge(from!!, into!!); from = null; into = null
        }
    }
}

/** Add or edit a person: a display name everyone sees, and optionally a username + password to sign in. */
@Composable
private fun PersonDialog(
    person: AdminPerson?,
    isSelf: Boolean,
    error: String?,
    busy: Boolean,
    onDismiss: () -> Unit,
    onSave: (name: String, username: String, password: String, role: Role) -> Unit,
) {
    var name by remember { mutableStateOf(person?.name ?: "") }
    var username by remember { mutableStateOf(person?.username ?: "") }
    val passwordState = rememberTextFieldState()
    var role by remember { mutableStateOf(person?.role ?: Role.player) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (person == null) t("Add a person") else t("Edit {0}", person.name)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ErrorText(error)
                OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text(t("Display name")) }, singleLine = true)
                OutlinedTextField(username, { username = it.trim().lowercase() }, Modifier.fillMaxWidth(), label = { Text(t("Username (empty = no login)")) }, singleLine = true,
                    keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, capitalization = KeyboardCapitalization.None))
                if (username.isNotBlank()) OutlinedSecureTextField(passwordState, Modifier.fillMaxWidth(),
                    label = { Text(if (person?.hasLogin == true) t("New password (empty keeps it)") else t("Password")) })
                Text(t("Role"), fontWeight = FontWeight.SemiBold, color = T.ink, fontSize = 14.sp)
                for (row in Role.entries.chunked(2)) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (r in row) ChoiceChip(t(r.name.replaceFirstChar { it.uppercase() }), role == r, Modifier.weight(1f), sub = null) {
                        if (!isSelf) role = r
                    }
                }
                Muted(t(ROLE_HELP.getValue(role)) + if (isSelf) " " + t("You cannot change your own role.") else "")
                if (username.isNotBlank() && name.isBlank()) Muted(t("An empty display name becomes the username with a capital first letter."))
                if (username.isBlank() && role != Role.player) Muted(t("Admins, referees and guests sign in, so they need a username and password."))
            }
        },
        confirmButton = { TextButton({ onSave(name, username, passwordState.text.toString(), role) }, enabled = !busy) { Text(if (busy) t("Saving…") else t("Save")) } },
        dismissButton = { TextButton(onDismiss) { Text(t("Cancel")) } },
    )
}

/** One entry of an undo history: what changed, who and when, and Undo while it still applies. */
@Composable
fun HistoryRow(summary: String, detail: String, undone: Boolean, enabled: Boolean, onUndo: () -> Unit) {
    HorizontalDivider(color = T.line, modifier = Modifier.padding(vertical = 6.dp))
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(
                summary,
                fontWeight = if (undone) FontWeight.Normal else FontWeight.SemiBold,
                color = if (undone) T.muted else T.ink,
                textDecoration = if (undone) androidx.compose.ui.text.style.TextDecoration.LineThrough else null,
                fontSize = 14.sp,
            )
            Muted(detail)
        }
        if (!undone) TextButton(onUndo, enabled = enabled) { Text(t("Undo"), color = T.felt) }
    }
}
