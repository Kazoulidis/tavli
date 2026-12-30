package app.tavliscore.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings as PhoneSettings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.data.Mode
import app.tavliscore.data.Repository
import app.tavliscore.domain.LiveAlerts
import app.tavliscore.domain.Stats
import app.tavliscore.domain.t
import app.tavliscore.live.canNotify
import app.tavliscore.live.mayRunInBackground
import app.tavliscore.model.PLAYER_ROLES

/** Changes the choices; when that switches notifications on, asks Android for permission first if it has to. */
@Composable
private fun rememberAlertsEditor(repo: Repository, onRefused: () -> Unit = {}): ((LiveAlerts) -> LiveAlerts) -> Unit {
    val context = LocalContext.current
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        // The choice is already saved; a match may be on right now.
        if (granted) {
            repo.refreshAlerts()
            askToRunInBackground(context, repo)
        } else onRefused()
    }
    return { change ->
        val wasOn = repo.settings.value.alerts.on
        repo.setAlerts(change)
        val turnedOn = !wasOn && repo.settings.value.alerts.on
        if (turnedOn && Build.VERSION.SDK_INT >= 33 && !canNotify(context)) ask.launch(Manifest.permission.POST_NOTIFICATIONS)
        else if (turnedOn) askToRunInBackground(context, repo)
    }
}

/** Asks Android to let the app show notifications and run in the background, for questions about matches. */
@Composable
fun rememberNotificationRequest(repo: Repository): () -> Unit {
    val context = LocalContext.current
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) { repo.refreshAlerts(); askToRunInBackground(context, repo) }
    }
    return {
        if (Build.VERSION.SDK_INT >= 33 && !canNotify(context)) ask.launch(Manifest.permission.POST_NOTIFICATIONS)
        else askToRunInBackground(context, repo)
    }
}

/** Checked again whenever the user comes back, as the answer changes in the phone's own settings. */
@Composable
fun rememberOnResume(check: (Context) -> Boolean): Boolean {
    val context = LocalContext.current
    var value by remember { mutableStateOf(check(context)) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { value = check(context) }
    return value
}

private fun open(context: Context, intent: Intent) = runCatching { context.startActivity(intent) }

/** Android's own question, answered with one tap. Offline nothing has to run while the app is closed. */
@SuppressLint("BatteryLife") // Google Play's rule; the app is not on it, and has no push service to use instead
private fun askToRunInBackground(context: Context, repo: Repository) {
    if (repo.settings.value.mode != Mode.server || mayRunInBackground(context)) return
    open(context, Intent(PhoneSettings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, "package:${context.packageName}".toUri()))
        // A phone without that question has the list.
        .onFailure { open(context, Intent(PhoneSettings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }
}

/** The bell on a player's or a pair's page. */
@Composable
fun AlertBell(repo: Repository, on: Boolean, everyMatch: Boolean, open: (String) -> Unit, change: (LiveAlerts, Boolean) -> LiveAlerts) {
    // Refused: the notifications page says so, and how to allow it.
    val edit = rememberAlertsEditor(repo) { open("alerts") }
    // With every match on there is nothing to add here, so the bell leads to the choices.
    IconButton({ if (everyMatch) open("alerts") else edit { change(it, !on) } }) {
        Icon(Icons.Filled.Notifications, if (on) t("Live match notifications: on") else t("Live match notifications: off"), tint = if (on) T.felt else T.muted.copy(alpha = 0.5f))
    }
}

/** Notifications are on in the app, but Android blocks them. */
@Composable
fun NotAllowed() {
    val context = LocalContext.current
    Spacer(Modifier.height(8.dp))
    ErrorText(t("The phone is not letting the app show notifications."))
    SecondaryButton(t("Open the phone's settings"), Modifier.fillMaxWidth().padding(top = 6.dp)) {
        open(context, Intent(PhoneSettings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(PhoneSettings.EXTRA_APP_PACKAGE, context.packageName))
    }
}

/** Without unrestricted battery use, the app only looks for matches now and then while it is closed. */
@Composable
fun RunInBackground(
    repo: Repository,
    why: String = t("To tell you about a match as soon as it starts, the app needs unrestricted battery use. Without it, the news can be 15 minutes late or more."),
) {
    val context = LocalContext.current
    Muted(why, Modifier.padding(top = 6.dp), size = 13)
    SecondaryButton(t("Allow"), Modifier.fillMaxWidth().padding(top = 6.dp)) { askToRunInBackground(context, repo) }
}

/** The way in from Settings. */
@Composable
fun AlertsCard(repo: Repository, open: (String) -> Unit) {
    val settings by repo.settings.collectAsStateWithLifecycle()
    val alerts = settings.alerts
    val edit = rememberAlertsEditor(repo)
    val allowed = rememberOnResume(::canNotify)
    val background = rememberOnResume(::mayRunInBackground)
    SectionTitle(t("Notifications"))
    TCard(Modifier.fillMaxWidth()) {
        Toggle(t("Live matches"), alerts.on) { on -> edit { it.copy(on = on) } }
        if (!alerts.on) Muted(t("Shows the score and the match clock in a notification while a match is on."))
        else SecondaryButton(t("Choose matches"), Modifier.fillMaxWidth().padding(top = 4.dp)) { open("alerts") }
        if (alerts.on && !allowed) NotAllowed()
        if (alerts.on && settings.mode == Mode.server && !background) RunInBackground(repo)
    }
}

@Composable
fun AlertsScreen(repo: Repository) {
    val settings by repo.settings.collectAsStateWithLifecycle()
    val data by repo.data.collectAsStateWithLifecycle()
    val alerts = settings.alerts
    val edit = rememberAlertsEditor(repo)
    val players = remember(data) { Stats.players(data) }
    val server = settings.mode == Mode.server
    val allowed = rememberOnResume(::canNotify)
    val background = rememberOnResume(::mayRunInBackground)

    Page {
        PageTitle(t("Notifications"))
        TCard(Modifier.fillMaxWidth()) {
            Toggle(t("Live matches"), alerts.on) { on -> edit { it.copy(on = on) } }
            Muted(t("Shows the score and the match clock in a notification while a match is on."))
            if (alerts.on && !allowed) NotAllowed()
        }
        if (alerts.on) {
            SectionTitle(t("Which matches"))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                ChoiceChip(t("Every match"), alerts.all, Modifier.weight(1f)) { edit { it.copy(all = true) } }
                ChoiceChip(t("Chosen matches"), !alerts.all, Modifier.weight(1f)) { edit { it.copy(all = false) } }
            }
            if (!alerts.all) {
                val me = settings.server?.me
                if (server && me != null && me.role in PLAYER_ROLES) TCard(Modifier.fillMaxWidth().padding(top = 10.dp)) {
                    Toggle(t("My matches"), alerts.mine) { on -> edit { it.copy(mine = on) } }
                }
                SectionTitle(t("Players"))
                TCard(Modifier.fillMaxWidth()) {
                    if (players.isEmpty()) Muted(t("No players yet."), size = 14)
                    for (p in players) Toggle(p.name, p.uid in alerts.players) { on -> edit { it.withPlayer(p.uid, on) } }
                }
                SectionTitle(t("Rivalries"))
                Rivalries(alerts, data, players, edit)
            }

            SectionTitle(t("When a match ends"))
            TCard(Modifier.fillMaxWidth()) { Toggle(t("Show the result"), alerts.results) { on -> edit { it.copy(results = on) } } }

            if (server && !background) {
                SectionTitle(t("While the app is closed"))
                TCard(Modifier.fillMaxWidth()) { RunInBackground(repo) }
            }
        }
    }
}

@Composable
private fun Rivalries(
    alerts: LiveAlerts,
    data: app.tavliscore.model.TavliData,
    players: List<app.tavliscore.model.Player>,
    edit: ((LiveAlerts) -> LiveAlerts) -> Unit,
) {
    var a by remember { mutableStateOf<String?>(null) }
    var b by remember { mutableStateOf<String?>(null) }
    TCard(Modifier.fillMaxWidth()) {
        for (key in alerts.pairs) {
            val (x, y) = key.split("|").map { data.players[it] }
            // People from another mode or server are kept, but not listed here.
            if (x != null && y != null) Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                val (first, second) = Stats.alphabetical(x, y)
                Text("${first.name} – ${second.name}", Modifier.weight(1f), color = T.ink, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                TextButton({ edit { it.withPair(x.uid, y.uid, false) } }) { Text(t("Remove"), color = T.danger) }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            PlayerPicker(players, a, b, Modifier.weight(1f)) { a = it }
            Muted(t("vs"))
            PlayerPicker(players, b, a, Modifier.weight(1f)) { b = it }
        }
        SecondaryButton(t("Add rivalry"), Modifier.fillMaxWidth().padding(top = 6.dp), enabled = a != null && b != null) {
            val x = a!!; val y = b!!
            edit { it.withPair(x, y, true) }
            a = null; b = null
        }
    }
}
