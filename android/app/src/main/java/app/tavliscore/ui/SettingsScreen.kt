package app.tavliscore.ui

import android.content.Intent
import androidx.core.net.toUri
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import app.tavliscore.data.AppUpdates
import app.tavliscore.domain.t
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.BuildConfig
import app.tavliscore.data.Backup
import app.tavliscore.data.Mode
import app.tavliscore.data.Repository
import app.tavliscore.data.SyncStatus
import app.tavliscore.domain.Stats
import app.tavliscore.domain.formatDate
import app.tavliscore.domain.plural
import app.tavliscore.model.CreatePlayer
import app.tavliscore.model.DeletePlayer
import app.tavliscore.model.MergePlayers
import app.tavliscore.model.RenamePlayer
import kotlinx.coroutines.launch
import java.time.LocalDate

@Composable
fun SettingsScreen(repo: Repository, open: (String) -> Unit) {
    val settings by repo.settings.collectAsStateWithLifecycle()
    val status by repo.status.collectAsStateWithLifecycle()
    val data by repo.data.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    // Shown in the Backup card, next to the buttons that produced them.
    var message by remember { mutableStateOf<String?>(null) }
    var backupError by remember { mutableStateOf<String?>(null) }
    var confirmSignOut by remember { mutableIntStateOf(0) }
    var confirmImport by remember { mutableStateOf<Pair<app.tavliscore.model.TavliData, Map<String, ByteArray>>?>(null) }

    val exporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        message = null; backupError = null
        try {
            context.contentResolver.openOutputStream(uri)!!.use { it.write(Backup.export(data, repo.photos(), BuildConfig.VERSION_NAME).toByteArray()) }
            message = t("Backup saved.")
        } catch (e: Exception) {
            backupError = t("Could not save the backup: {0}", e.message)
        }
    }
    val importer = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        message = null; backupError = null
        try {
            val text = context.contentResolver.openInputStream(uri)!!.use { it.readBytes().decodeToString() }
            val incoming = Backup.import(text)
            // Nothing to lose on an empty phone, so no question first.
            if (data.matches.isEmpty() && data.players.isEmpty()) {
                repo.replaceOfflineData(incoming.first, incoming.second); message = t("Backup imported.")
            } else confirmImport = incoming
        } catch (e: Backup.BackupException) {
            backupError = e.message
        } catch (e: Exception) {
            backupError = t("Could not read that file.")
        }
    }

    Page {
        PageTitle(t("Settings"))

        settings.newVersion?.let { NewVersion(it) }

        SectionTitle(if (settings.mode == Mode.server) t("Connected") else t("Offline"))
        TCard(Modifier.fillMaxWidth()) {
            if (settings.mode == Mode.server) {
                val acct = settings.server
                Text("${acct?.me?.name} · ${t(acct?.me?.role.toString().replaceFirstChar { it.uppercase() })}", fontWeight = FontWeight.Bold, color = T.ink)
                Muted(acct?.url ?: "", size = 13)
                Muted(
                    when (val s = status) {
                        SyncStatus.Idle -> t("Up to date")
                        SyncStatus.Syncing -> t("Syncing…")
                        is SyncStatus.Offline -> if (s.pending > 0) t("{0} waiting to upload", plural(s.pending, "change")) else t("No connection")
                        is SyncStatus.Failed -> s.message
                        SyncStatus.SignedOut -> t("The server no longer accepts this phone's sign-in, for example because the password changed.")
                    },
                    size = 13,
                )
                if (status == SyncStatus.SignedOut) {
                    Spacer(Modifier.height(6.dp))
                    // Back to the sign-in screen with the address filled in; queued changes stay and upload after.
                    PrimaryButton(t("Sign in again"), Modifier.fillMaxWidth()) { repo.leaveMode() }
                    Muted(t("Changes waiting to upload are kept and sent once you are signed in."), Modifier.padding(top = 4.dp))
                }
                Spacer(Modifier.height(8.dp))
                Row(Modifier.height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    SecondaryButton(t("Sync now"), Modifier.weight(1f).fillMaxHeight()) { scope.launch { repo.sync() } }
                    SecondaryButton(t("Sign out"), Modifier.weight(1f).fillMaxHeight(), danger = true) {
                        // Signing out deletes the phone's copy, so ask first when that loses unsent changes.
                        val pending = repo.pendingCount()
                        if (pending > 0) confirmSignOut = pending else repo.signOutAndForget()
                    }
                }
                Muted(t("Signing out removes this phone's copy of the server data. Anything not yet uploaded is lost."), Modifier.padding(top = 4.dp))
            } else {
                Text(t("Using this phone only"), fontWeight = FontWeight.Bold, color = T.ink)
                Muted(t("No accounts or roles: you can do everything. {0} stored on the phone.", plural(data.matches.size, "match", "matches")), size = 13)
            }
            if (settings.mode == Mode.server) {
                Spacer(Modifier.height(6.dp))
                SecondaryButton(t("Switch to offline"), Modifier.fillMaxWidth()) { repo.leaveMode() }
                Muted(t("The server's data stays on this phone. To come back, go to Advanced → Connect to a server and sign in again with your password."), Modifier.padding(top = 4.dp))
            }
        }

        SectionTitle(t("Preferences"))
        TCard(Modifier.fillMaxWidth()) {
            Toggle(t("Dice sound when scoring"), settings.sound) { repo.setSound(it) }
            Toggle(t("Keep the screen on during a live match"), settings.screenOn) { repo.setScreenOn(it) }
            Text(t("Theme"), color = T.ink, fontSize = 15.sp, modifier = Modifier.padding(top = 4.dp))
            Row(Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                ChoiceChip(t("Like the phone"), settings.dark == null, Modifier.weight(1.4f)) { repo.setDark(null) }
                ChoiceChip(t("Light"), settings.dark == false, Modifier.weight(1f)) { repo.setDark(false) }
                ChoiceChip(t("Dark"), settings.dark == true, Modifier.weight(1f)) { repo.setDark(true) }
            }
            Text(t("Language"), color = T.ink, fontSize = 15.sp, modifier = Modifier.padding(top = 4.dp))
            Row(Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                ChoiceChip(t("Like the phone"), settings.language == null, Modifier.weight(1.4f)) { repo.setLanguage(null) }
                ChoiceChip("English", settings.language == "en", Modifier.weight(1f)) { repo.setLanguage("en") }
                ChoiceChip("Ελληνικά", settings.language == "el", Modifier.weight(1f)) { repo.setLanguage("el") }
            }
            // Connected admins find this in the Admin Panel; offline, you are the admin.
            if (settings.mode == Mode.offline) {
                Toggle(t("Editing tools for finished matches"), settings.tools) { repo.setTools(it) }
                Muted(t("Edit or delete rounds of finished matches, change times, add past matches, re-open or delete matches."))
            }
            Toggle(t("Tell me about new versions"), settings.updates) { repo.setUpdates(it) }
            Muted(t("Looks on GitHub about once a day. No names or matches are sent."))
        }

        AlertsCard(repo, open)

        SectionTitle(t("Backup"))
        TCard(Modifier.fillMaxWidth()) {
            Muted(
                t("One JSON file with all players, photos, matches and rounds. Keep it somewhere safe, e.g. your cloud storage."),
                size = 13,
            )
            Spacer(Modifier.height(6.dp))
            message?.let { Text(it, color = T.felt, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(bottom = 6.dp)) }
            ErrorText(backupError)
            if (backupError != null) Spacer(Modifier.height(6.dp))
            PrimaryButton(t("Export backup"), Modifier.fillMaxWidth()) { exporter.launch("tavli-backup-${LocalDate.now()}.json") }
            if (settings.mode == Mode.offline) {
                Spacer(Modifier.height(6.dp))
                SecondaryButton(t("Import backup (replaces everything)"), Modifier.fillMaxWidth()) { importer.launch(arrayOf("application/json", "*/*")) }
                Muted(t("Works with app backups and with backups downloaded from a Tavli Score server."), Modifier.padding(top = 4.dp))
            } else if (repo.actor.isAdmin) {
                Muted(t("This saves the phone's copy. The server's full backup, and copying offline matches to the server, are in the Admin Panel."), Modifier.padding(top = 4.dp))
            }
        }

        if (settings.mode == Mode.offline) PlayerManagement(repo, data)
        if (settings.mode == Mode.offline) LocalHistory(repo)

        // Hidden away: most people only ever use the phone. Self-hosters open it here.
        SectionTitle(t("Advanced"))
        TCard(Modifier.fillMaxWidth()) {
            var advanced by rememberSaveable { mutableStateOf(settings.mode == Mode.server) }
            if (!advanced) {
                SecondaryButton(t("Show advanced settings"), Modifier.fillMaxWidth()) { advanced = true }
            } else {
                Text(t("Own server"), fontWeight = FontWeight.Bold, color = T.ink)
                Muted(t("Sign in to a Tavli Score server you or your group run, to share players and matches across phones and the website."), size = 13)
                Spacer(Modifier.height(6.dp))
                SecondaryButton(if (settings.mode == Mode.server) t("Sign in to another server") else t("Connect to a server"), Modifier.fillMaxWidth()) { open("server") }
            }
        }

        Muted("Tavli Score ${BuildConfig.VERSION_NAME}", Modifier.padding(top = 20.dp))
    }

    confirmImport?.let { (incoming, photos) ->
        AlertDialog(
            onDismissRequest = { confirmImport = null },
            title = { Text(t("Replace all data?")) },
            text = { Text(t("The phone's {0} will be replaced by the backup's {1} and {2}.", plural(data.matches.size, "match", "matches"), plural(incoming.matches.size, "match", "matches"), plural(Stats.players(incoming).size, "player"))) },
            confirmButton = { TextButton({ repo.replaceOfflineData(incoming, photos); confirmImport = null; message = t("Backup imported.") }) { Text(t("Replace"), color = T.danger) } },
            dismissButton = { TextButton({ confirmImport = null }) { Text(t("Cancel")) } },
        )
    }
    if (confirmSignOut > 0) AlertDialog(
        onDismissRequest = { confirmSignOut = 0 },
        title = { Text(t("Sign out and lose {0}?", plural(confirmSignOut, "change"))) },
        text = { Text(t("{0} not reached the server yet. Signing out deletes them from this phone. Sync first if you can.", plural(confirmSignOut, "change has", "changes have"))) },
        confirmButton = { TextButton({ confirmSignOut = 0; repo.signOutAndForget() }) { Text(t("Sign out"), color = T.danger) } },
        dismissButton = { TextButton({ confirmSignOut = 0 }) { Text(t("Cancel")) } },
    )
}

@Composable
fun Toggle(label: String, value: Boolean, onChange: (Boolean) -> Unit) {
    // The whole row takes the tap, not just the switch.
    Row(
        Modifier.fillMaxWidth().toggleable(value, role = Role.Switch, onValueChange = onChange).heightIn(min = 56.dp).padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, Modifier.weight(1f).padding(end = 8.dp), color = T.ink, fontSize = 15.sp)
        Switch(value, null, colors = tavliSwitchColors())
    }
}

/** The app comes from GitHub, so nothing else tells people that there is a newer one. */
@Composable
private fun NewVersion(version: String) {
    val context = LocalContext.current
    var failed by remember { mutableStateOf(false) }
    val browse: (String) -> Unit = { url -> failed = runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri())) }.isFailure }
    TCard(Modifier.fillMaxWidth()) {
        Text(t("Version {0} is available", version), fontWeight = FontWeight.Bold, color = T.ink)
        Muted(t("You have {0}. Download the new one and open the file to install it over this app. Your data stays.", BuildConfig.VERSION_NAME), size = 13)
        if (failed) ErrorText(t("No browser on this phone could open the page."))
        Row(Modifier.padding(top = 8.dp).height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            PrimaryButton(t("Download"), Modifier.weight(1f).fillMaxHeight()) { browse(AppUpdates.apkUrl(version)) }
            SecondaryButton(t("What's new"), Modifier.weight(1f).fillMaxHeight()) { browse(AppUpdates.pageUrl(version)) }
        }
    }
}

/** Offline mode has no Admin Panel, so players are managed here. */
@Composable
private fun PlayerManagement(repo: Repository, data: app.tavliscore.model.TavliData) {
    val players = remember(data) { Stats.players(data) }
    val matchCounts = remember(data) {
        data.matches.values.flatMap { listOf(it.player1Uid, it.player2Uid) }.groupingBy { it }.eachCount()
    }
    var newName by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var renaming by remember { mutableStateOf<app.tavliscore.model.Player?>(null) }
    var mergeFrom by remember { mutableStateOf<String?>(null) }
    var mergeInto by remember { mutableStateOf<String?>(null) }

    SectionTitle(t("Players"))
    TCard(Modifier.fillMaxWidth()) {
        ErrorText(error)
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(newName, { newName = it }, Modifier.weight(1f), label = { Text(t("New player")) }, singleLine = true)
            Spacer(Modifier.width(6.dp))
            PrimaryButton(t("Add"), enabled = newName.isNotBlank()) {
                error = repo.run(CreatePlayer(repo.newId(), repo.newId(), newName))
                if (error == null) newName = ""
            }
        }
        for (p in players) {
            val count = matchCounts[p.uid] ?: 0
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(p.name, fontWeight = FontWeight.SemiBold, color = T.ink, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                    Muted(plural(count, "match", "matches"))
                }
                TextButton({ renaming = p }) { Text(t("Rename"), color = T.felt) }
                if (count == 0) TextButton({ error = repo.run(DeletePlayer(repo.newId(), p.uid)) }) { Text(t("Delete"), color = T.danger) }
            }
        }
        if (players.size >= 2) {
            HorizontalDivider(color = T.line, modifier = Modifier.padding(vertical = 10.dp))
            Text(t("Merge duplicates"), fontWeight = FontWeight.Bold, color = T.ink)
            Muted(t("Every match of the duplicate moves to the player you keep; the duplicate is deleted."))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
                PlayerPicker(players, mergeFrom, mergeInto, Modifier.weight(1f)) { mergeFrom = it }
                Muted(t("into"))
                PlayerPicker(players, mergeInto, mergeFrom, Modifier.weight(1f)) { mergeInto = it }
            }
            SecondaryButton(t("Merge"), Modifier.fillMaxWidth().padding(top = 6.dp), enabled = mergeFrom != null && mergeInto != null, danger = true) {
                error = repo.run(MergePlayers(repo.newId(), mergeFrom!!, mergeInto!!))
                if (error == null) { mergeFrom = null; mergeInto = null }
            }
        }
    }
    renaming?.let { p ->
        var name by remember(p.uid) { mutableStateOf(p.name) }
        AlertDialog(
            onDismissRequest = { renaming = null },
            title = { Text(t("Rename {0}", p.name)) },
            text = { OutlinedTextField(name, { name = it }, singleLine = true) },
            confirmButton = { TextButton({ error = repo.run(RenamePlayer(repo.newId(), p.uid, name)); renaming = null }) { Text(t("Save")) } },
            dismissButton = { TextButton({ renaming = null }) { Text(t("Cancel")) } },
        )
    }
}

/** Offline mode's admin corrections, with undo (connected mode has them in the Admin Panel). */
@Composable
private fun LocalHistory(repo: Repository) {
    val history by repo.history.collectAsStateWithLifecycle()
    var error by remember { mutableStateOf<String?>(null) }
    SectionTitle(t("Recent changes"))
    TCard(Modifier.fillMaxWidth()) {
        Muted(t("Corrections such as deleted or edited matches, and renamed, deleted or merged players. Undo puts them back as they were, as long as nothing has changed them since."), size = 13)
        ErrorText(error)
        if (history.isEmpty()) Muted(t("No changes yet."), Modifier.padding(top = 8.dp), size = 14)
        for (c in history.take(30)) HistoryRow(
            summary = c.summary,
            detail = formatDate(c.at) + (c.revertedAt?.let { " · " + t("undone {0}", formatDate(it)) } ?: ""),
            undone = c.revertedAt != null,
            enabled = true,
        ) { error = repo.undoLocal(c.id) }
    }
}
