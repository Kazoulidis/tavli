package app.tavliscore.ui

import app.tavliscore.domain.t
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardType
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
import app.tavliscore.data.AppUpdates
import app.tavliscore.data.InviteLimits
import app.tavliscore.data.Repository
import app.tavliscore.data.SavedBackup
import app.tavliscore.domain.Names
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
    /** Said by the Merge button: the top of the page is far above it. */
    var mergeError by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<AdminPerson?>(null) }
    var adding by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf<AdminPerson?>(null) }
    var clearing by remember { mutableStateOf(false) }
    var deletingBackup by remember { mutableStateOf<SavedBackup?>(null) }
    val me = settings.server?.me?.uid

    suspend fun reload() {
        try {
            panel = repo.adminPanel(); loadError = null
        } catch (e: ApiException) {
            loadError = e.message
        }
    }
    LaunchedEffect(Unit) { reload() }
    var serverVersion by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { serverVersion = repo.serverVersion() }

    /** Runs one server action; on success shows [done] and reloads the list. */
    fun act(done: String, action: String, fields: kotlinx.serialization.json.JsonObjectBuilder.() -> Unit = {}, after: () -> Unit = {}) {
        busy = true; error = null; message = null; mergeError = null
        scope.launch {
            val err = repo.admin(action, fields)
            if (err == null) { message = done; after(); reload() } else if (action == "mergePlayers") mergeError = err else error = err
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
        val toName = people.orEmpty().count { it.needsNames }
        if (toName > 0) TCard(Modifier.fillMaxWidth(), border = T.danger.copy(alpha = 0.5f)) {
            Text(plural(toName, "player needs a first and last name", "players need a first and last name") + ".", fontWeight = FontWeight.Bold, color = T.danger)
            Muted(t("They are marked below: open Edit on each one and fill in both names."), size = 13)
        }

        AppUpdates.serverBehind(serverVersion, BuildConfig.VERSION_NAME, settings.newVersion)?.let { ServerBehind(serverVersion!!, it) }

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

        panel?.settings?.let { s ->
            SectionTitle(t("Registration & invites"))
            TCard(Modifier.fillMaxWidth()) {
                Toggle(t("Anyone can register"), s.registrationOpen) { on -> if (!busy) act(t("Saved."), "setRegistration", { put("on", on) }) }
                Muted(if (s.registrationOpen) t("Everyone who opens this site can make a player account.") else t("Only people with an invite link can make an account."))
                Toggle(t("Last name is required"), s.lastNameRequired) { on -> if (!busy) act(t("Saved."), "setLastNameRequired", { put("on", on) }) }
                Muted(if (s.lastNameRequired) t("Everyone gives a first and a last name.") else t("People can leave their last name out, and are then shown by their first name only."))
                LimitsForm(s.inviteLimits, busy) { on, week, total -> act(t("Saved."), "setInviteLimits", { put("on", on); put("week", week); put("total", total) }) }
                Muted(t("Make invite links in Settings → Invite someone."), Modifier.padding(top = 6.dp))
            }
        }

        // Those who still need names come first.
        val list = people?.sortedBy { !it.needsNames }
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
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(p.fullName + if (p.uid == me) t(" (you)") else "", Modifier.weight(1f, fill = false), fontWeight = FontWeight.SemiBold, color = T.ink)
                                if (p.needsAccount) NoAccountMark(Modifier.padding(start = 6.dp))
                            }
                            if (p.needsNames) Text(if (p.firstName != null) t("Needs a last name") else t("Needs first and last name"), color = T.danger, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            Muted(listOfNotNull(
                                p.tag,
                                t(p.role.name.replaceFirstChar { it.uppercase() }),
                                if (p.hasLogin) t("can sign in") else t("no account"),
                                plural(p.matches, "match", "matches"),
                            ).joinToString(" · "))
                            p.invitedBy?.let { Muted(t("Invited by {0}", it)) }
                            if (p.invited.isNotEmpty()) Muted(t("Invited: {0}", p.invited.joinToString(", ")))
                        }
                        TextButton({ editing = p }, enabled = !busy) { Text(t("Edit"), color = T.felt) }
                        if (p.uid != me && p.matches == 0) TextButton({ deleting = p }, enabled = !busy) { Text(t("Delete"), color = T.danger) }
                    }
                }
            }
        }

        if (list != null && list.size >= 2) MergeCard(repo, list, me, busy, mergeError) { from, into ->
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
                if (p.changes.isNotEmpty()) SecondaryButton(t("Clear history"), Modifier.fillMaxWidth().padding(top = 8.dp), enabled = !busy, danger = true) { clearing = true }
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
                            Text(if (f.auto) t("Daily backup") else if (f.update) t("Before an update") else t("Before a restore"), fontWeight = FontWeight.SemiBold, color = T.ink)
                            Muted("${formatDate(f.at.toLong())} · ${if (f.size > 1_000_000) "%.1f MB".format(f.size / 1e6) else "${maxOf(1, f.size / 1000)} KB"}")
                        }
                        TextButton({ saving = f.name; savedExporter.launch("tavli-${f.name}") }, enabled = !busy) { Text(t("Download"), color = T.felt) }
                        TextButton({ deletingBackup = f }, enabled = !busy) { Text(t("Delete"), color = T.danger) }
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

    val lastRequired = panel?.settings?.lastNameRequired != false
    if (adding) PersonDialog(repo, null, lastRequired, isSelf = false, error, busy, onDismiss = { adding = false; error = null }) { first, last, password, role, _ ->
        act(t("Added."), "createUser", { put("firstName", first); put("lastName", last); put("password", password); put("role", role.name) }) { adding = false }
    }
    editing?.let { p ->
        PersonDialog(repo, p, lastRequired, isSelf = p.uid == me, error, busy, onDismiss = { editing = null; error = null }) { first, last, password, role, removeLogin ->
            act(t("Saved."), "updateUser", {
                put("uid", p.uid); put("firstName", first); put("lastName", last); put("password", password); put("role", role.name); put("removeLogin", removeLogin)
            }) { editing = null }
        }
    }
    if (clearing) AlertDialog(
        onDismissRequest = { clearing = false },
        title = { Text(t("Clear history")) },
        text = { Text(t("Clear the whole list? The changes themselves stay, but none of them can be undone any more.")) },
        confirmButton = { TextButton({ clearing = false; act(t("History cleared."), "clearHistory") }) { Text(t("Clear history"), color = T.danger) } },
        dismissButton = { TextButton({ clearing = false }) { Text(t("Cancel")) } },
    )
    deletingBackup?.let { f ->
        AlertDialog(
            onDismissRequest = { deletingBackup = null },
            title = { Text(t("Delete this backup?")) },
            text = { Text(t("Delete the backup from {0}? It cannot be brought back.", formatDate(f.at.toLong()))) },
            confirmButton = { TextButton({ deletingBackup = null; act(t("Backup deleted."), "deleteBackup", { put("name", f.name) }) }) { Text(t("Delete"), color = T.danger) } },
            dismissButton = { TextButton({ deletingBackup = null }) { Text(t("Cancel")) } },
        )
    }
    deleting?.let { p ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text(t("Delete {0}?", p.fullName)) },
            text = { Text(if (p.hasLogin) t("Their account stops working at once.") else t("They have no matches, so nothing else changes.")) },
            confirmButton = { TextButton({ act(t("Deleted."), "deleteUser", { put("uid", p.uid) }); deleting = null }) { Text(t("Delete"), color = T.danger) } },
            dismissButton = { TextButton({ deleting = null }) { Text(t("Cancel")) } },
        )
    }
}

@Composable
private fun MergeCard(repo: Repository, people: List<AdminPerson>, me: String?, busy: Boolean, error: String?, onMerge: (String, String) -> Unit) {
    var from by remember { mutableStateOf<String?>(null) }
    var into by remember { mutableStateOf<String?>(null) }
    // The pickers take players; the account you are signed in with cannot be merged away.
    val data by repo.data.collectAsStateWithLifecycle()
    val all = remember(people, data) {
        people.map { Player(uid = it.uid, name = it.fullName, role = it.role, username = it.username, number = it.number, avatarVersion = data.players[it.uid]?.avatarVersion) }
    }
    val byUid = remember(people) { people.associateBy { it.uid } }
    var asking by remember { mutableStateOf(false) }
    SectionTitle(t("Merge duplicate players"))
    TCard(Modifier.fillMaxWidth()) {
        Muted(t("Someone ended up with two profiles? Pick the duplicate and the one to keep. Every match and round moves to the kept profile, its stats are recalculated, and the duplicate is deleted."), size = 13)
        Spacer(Modifier.height(8.dp))
        // Which of two namesakes to keep: how much each has played, and who has an account.
        TwoPlayers(repo, from, into, t("into"), never = me, people = all, detail = { p ->
            val x = byUid.getValue(p.uid)
            listOfNotNull(x.tag, if (x.hasLogin) t("has an account") else null).joinToString(" · ") to plural(x.matches, "match", "matches")
        }) { x, y -> from = x; into = y }
        ErrorText(error)
        SecondaryButton(t("Merge"), Modifier.fillMaxWidth().padding(top = 6.dp), enabled = !busy && from != null && into != null, danger = true) { asking = true }
    }
    val duplicate = all.firstOrNull { it.uid == from }
    val kept = all.firstOrNull { it.uid == into }
    if (asking && duplicate != null && kept != null) {
        MergeDialog(duplicate, kept, { byUid.getValue(it.uid).matches }, t("Recent admin changes"), onDismiss = { asking = false }) {
            onMerge(duplicate.uid, kept.uid); from = null; into = null
        }
    }
}

/** How many people one player may bring in; off unless an admin wants it. */
@Composable
private fun LimitsForm(limits: InviteLimits, busy: Boolean, onSave: (on: Boolean, week: String, total: String) -> Unit) {
    var on by remember(limits) { mutableStateOf(limits.on) }
    var week by remember(limits) { mutableStateOf(limits.week?.toString() ?: "") }
    var total by remember(limits) { mutableStateOf(limits.total?.toString() ?: "") }
    Toggle(t("Limit invites"), on) { on = it }
    Muted(t("How many people each player can bring in. People who joined count, and so do links that are still open. Admins have no limit."))
    val digits = KeyboardOptions(keyboardType = KeyboardType.Number)
    if (on) Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(week, { week = it.filter(Char::isDigit).take(4) }, Modifier.weight(1f), label = { Text(t("In any 7 days")) }, placeholder = { Text(t("No limit")) }, singleLine = true, keyboardOptions = digits)
        OutlinedTextField(total, { total = it.filter(Char::isDigit).take(4) }, Modifier.weight(1f), label = { Text(t("In total")) }, placeholder = { Text(t("No limit")) }, singleLine = true, keyboardOptions = digits)
    }
    val changed = on != limits.on || (on && (week != (limits.week?.toString() ?: "") || total != (limits.total?.toString() ?: "")))
    if (changed) SecondaryButton(t("Save limits"), Modifier.fillMaxWidth().padding(top = 8.dp), enabled = !busy && (!on || week.isNotEmpty() || total.isNotEmpty())) { onSave(on, week, total) }
}

/** Add or edit a person: both names, a role, and a password if they should have an account. */
@Composable
private fun PersonDialog(
    repo: Repository,
    person: AdminPerson?,
    lastRequired: Boolean,
    isSelf: Boolean,
    error: String?,
    busy: Boolean,
    onDismiss: () -> Unit,
    onSave: (first: String, last: String, password: String, role: Role, removeLogin: Boolean) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val guess = remember { person?.let { Names.split(it.name) } } // an account from before 1.8, to start with
    var first by remember { mutableStateOf(person?.firstName ?: guess?.first ?: "") }
    var last by remember { mutableStateOf(person?.lastName ?: guess?.second?.takeIf { person?.firstName == null } ?: "") }
    val passwordState = rememberTextFieldState()
    var role by remember { mutableStateOf(person?.role ?: Role.player) }
    var removeLogin by remember { mutableStateOf(false) }
    var link by remember { mutableStateOf<ShownLink?>(null) }
    var linkError by remember { mutableStateOf<String?>(null) }
    var making by remember { mutableStateOf(false) }
    fun makeLink(p: AdminPerson) {
        making = true; linkError = null
        scope.launch {
            try {
                link = if (p.hasLogin) repo.resetLink(p.uid).let { (l, now) -> ShownLink(l, now) }
                else repo.makeInvite(p.uid, replaces = link?.link?.id).let { a -> a.link?.let { ShownLink(it, a.now) } }
            } catch (e: ApiException) {
                linkError = e.message
            }
            making = false
        }
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (person == null) t("Add a person") else t("Edit {0}", person.fullName)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ErrorText(error)
                NameFields(first, last, { first = it }, { last = it })
                Text(t("Role"), fontWeight = FontWeight.SemiBold, color = T.ink, fontSize = 14.sp)
                for (row in Role.entries.chunked(2)) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (r in row) ChoiceChip(t(r.name.replaceFirstChar { it.uppercase() }), role == r, Modifier.weight(1f), sub = null) {
                        if (!isSelf) role = r
                    }
                }
                Muted(t(ROLE_HELP.getValue(role)) + if (isSelf) " " + t("You cannot change your own role.") else "")
                OutlinedSecureTextField(passwordState, Modifier.fillMaxWidth(),
                    label = { Text(if (person?.hasLogin == true) t("New password (empty keeps it)") else t("Password (empty = no account)")) })
                if (person?.hasLogin == true && !isSelf) Toggle(t("Remove the account: they stay as a player, but can no longer sign in"), removeLogin) { removeLogin = it }
                if (person != null) Muted(t("The username is always the first name, and the number never changes. They are told once when their username changes."))
                if (person != null && !isSelf && (person.hasLogin || person.role == Role.player)) {
                    HorizontalDivider(color = T.line)
                    Muted(
                        if (person.hasLogin) t("Forgot their password? This link lets them choose a new one. It works once and expires after 15 minutes.")
                        else t("Lets this player make an account and keep their matches. It works once and expires after 15 minutes."),
                    )
                    ErrorText(linkError)
                    link?.let { OneTimeLinkView(it, making) { makeLink(person) } }
                        ?: SecondaryButton(if (person.hasLogin) t("Make a password reset link") else t("Make invite link"), Modifier.fillMaxWidth(), enabled = !making) { makeLink(person) }
                }
            }
        },
        confirmButton = {
            TextButton({ onSave(first, last, passwordState.text.toString(), role, removeLogin) }, enabled = !busy && first.isNotBlank() && (last.isNotBlank() || !lastRequired)) {
                Text(if (busy) t("Saving…") else t("Save"))
            }
        },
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

/** Only the app looks for new versions, so it also tells an admin when the server is behind. */
@Composable
private fun ServerBehind(runs: String, newest: String) = TCard(Modifier.fillMaxWidth().padding(top = 8.dp), border = T.wood) {
    Text(t("The server can be updated to {0}", newest), fontWeight = FontWeight.Bold, color = T.ink)
    Muted(t("It runs {0}. Where it is installed, run:", runs), size = 13)
    SelectionContainer { Text("docker compose pull && docker compose up -d", Modifier.padding(top = 4.dp), fontFamily = FontFamily.Monospace, fontSize = 12.sp, color = T.ink) }
}
