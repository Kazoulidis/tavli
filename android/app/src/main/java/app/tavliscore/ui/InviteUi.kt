package app.tavliscore.ui

import android.content.ClipData
import android.content.Intent
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.tavliscore.data.ApiException
import app.tavliscore.data.Invites
import app.tavliscore.data.OneTimeLink
import app.tavliscore.data.Repository
import app.tavliscore.domain.formatTime
import app.tavliscore.domain.t
import app.tavliscore.model.Player
import app.tavliscore.model.Role
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The red mark next to a player without an account, seen by whoever added them and by admins. */
@Composable
fun NoAccountMark(modifier: Modifier = Modifier) {
    val label = t("No account yet")
    Box(modifier.size(18.dp).background(T.danger, CircleShape).semantics { contentDescription = label }, contentAlignment = Alignment.Center) {
        Text("!", color = Color.White, fontSize = 12.sp, lineHeight = 13.sp, fontWeight = FontWeight.Black)
    }
}

/** A player's name in a list, with the red mark when it applies to them. */
@Composable
fun PlayerName(player: Player, modifier: Modifier = Modifier, weight: FontWeight = FontWeight.SemiBold, size: TextUnit = TextUnit.Unspecified) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Text(player.name, Modifier.weight(1f, fill = false), color = T.ink, fontWeight = weight, fontSize = size, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (player.needsAccount) NoAccountMark(Modifier.padding(start = 6.dp))
    }
}

/** Dark modules on white, so every camera reads it in either theme. */
@Composable
private fun QrCode(rows: List<String>, label: String, modifier: Modifier) {
    Canvas(modifier.clip(RoundedCornerShape(8.dp)).background(Color.White).semantics { contentDescription = label }) {
        val quiet = 2
        val cell = size.width / (rows.size + 2 * quiet)
        rows.forEachIndexed { y, row ->
            row.forEachIndexed { x, c ->
                // A hair larger than the cell, so no light lines show between them.
                if (c == '1') drawRect(Color.Black, Offset((x + quiet) * cell, (y + quiet) * cell), Size(cell + 0.5f, cell + 0.5f))
            }
        }
    }
}

/** A link and the moment it runs out on this phone's clock. */
class ShownLink(val link: OneTimeLink, serverNow: Long) { val until = System.currentTimeMillis() + (link.expiresAt - serverNow) }

/** A link that works once and for 15 minutes: the time it has left, its QR code, and sending it. */
@Composable
fun OneTimeLinkView(shown: ShownLink, busy: Boolean, onNew: () -> Unit) {
    val context = LocalContext.current
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    var copied by remember(shown) { mutableStateOf(false) }
    val left by produceState(secondsUntil(shown.until), shown) {
        while (value > 0) { delay(500); value = secondsUntil(shown.until) }
    }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(T.surface2).padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            if (left > 0) t("Expires in {0} · works once", "${left / 60}:${"%02d".format(left % 60)}") else t("This link has expired."),
            Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(if (left > 120) T.woodSoft else T.dangerSoft).padding(8.dp),
            color = if (left > 120) T.wood else T.danger, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, fontSize = 15.sp,
        )
        if (left > 0) {
            Spacer(Modifier.height(10.dp))
            QrCode(shown.link.qr, t("Link as a QR code"), Modifier.size(190.dp))
            Text(shown.link.url, Modifier.padding(top = 8.dp), fontFamily = FontFamily.Monospace, fontSize = 11.sp, color = T.muted, textAlign = TextAlign.Center)
            Row(Modifier.padding(top = 8.dp).height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                PrimaryButton(t("Send"), Modifier.weight(1f).fillMaxHeight()) {
                    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, shown.link.url)
                    runCatching { context.startActivity(Intent.createChooser(send, null)) }
                }
                SecondaryButton(if (copied) t("Copied") else t("Copy link"), Modifier.weight(1f).fillMaxHeight()) {
                    scope.launch { clipboard.setClipEntry(ClipEntry(ClipData.newPlainText("Tavli Score", shown.link.url))); copied = true }
                }
            }
            Muted(t("Send it, or let them scan the code with their phone's camera. They must open it within 15 minutes."), Modifier.padding(top = 8.dp))
        }
        SecondaryButton(t("Make a new link"), Modifier.fillMaxWidth().padding(top = 8.dp), enabled = !busy, onClick = onNew)
    }
}

private fun secondsUntil(at: Long) = ((at - System.currentTimeMillis() + 999) / 1000).coerceAtLeast(0).toInt()

/** On the profile of a player without an account: invite them, or say they do not need one, which leaves one quiet line. */
@Composable
fun InvitePlayerCard(repo: Repository, player: Player) {
    val scope = rememberCoroutineScope()
    var shown by remember(player.uid) { mutableStateOf<ShownLink?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var open by remember(player.uid) { mutableStateOf(false) }
    val name = player.firstName ?: player.name
    if (!player.needsAccount && !open) {
        Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Muted(t("{0} has no account yet", name), Modifier.weight(1f, fill = false), size = 13)
            TextButton({ open = true }) { Text(t("Options"), color = T.muted, fontWeight = FontWeight.SemiBold, fontSize = 13.sp) }
        }
        return
    }
    fun act(block: suspend () -> Unit) {
        busy = true; error = null
        scope.launch {
            try { block() } catch (e: ApiException) { error = e.message }
            busy = false
        }
    }
    val make = { act { repo.makeInvite(player.uid, replaces = shown?.link?.id).let { a -> shown = a.link?.let { ShownLink(it, a.now) } } } }
    TCard(Modifier.fillMaxWidth().padding(top = 10.dp), border = if (player.needsAccount) T.danger.copy(alpha = 0.4f) else null) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (player.needsAccount) NoAccountMark(Modifier.padding(end = 6.dp))
            Text(t("{0} has no account yet", name), fontWeight = FontWeight.Bold, color = T.ink)
        }
        Muted(t("Invite them to make one: the matches played so far stay on this profile. Only you and the admins see this."), Modifier.padding(vertical = 6.dp), size = 13)
        ErrorText(error)
        shown?.let { OneTimeLinkView(it, busy, make) } ?: PrimaryButton(t("Invite {0}", name), Modifier.fillMaxWidth(), enabled = !busy, onClick = make)
        TextButton({ act { repo.setNoAccount(player.uid, player.needsAccount); open = false } }, enabled = !busy) {
            Text(if (player.needsAccount) t("They don't need an account") else t("Show the red mark again"), color = T.muted)
        }
    }
}

/** Settings: invite someone new, with what is left of the server's limits and the links that still work. */
@Composable
fun InviteSomeone(repo: Repository) {
    val scope = rememberCoroutineScope()
    var state by remember { mutableStateOf<Invites?>(null) }
    var shown by remember { mutableStateOf<ShownLink?>(null) }
    var role by remember { mutableStateOf(Role.player) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    fun act(block: suspend () -> Invites) {
        busy = true; error = null
        scope.launch {
            try {
                val a = block()
                state = a
                a.link?.let { shown = ShownLink(it, a.now) }
                if (shown != null && a.open.none { it.id == shown?.link?.id }) shown = null // cancelled or used
            } catch (e: ApiException) {
                error = e.message
            }
            busy = false
        }
    }
    LaunchedEffect(Unit) { try { state = repo.invites() } catch (_: ApiException) { /* said when a link is asked for */ } }
    val make = { act { repo.makeInvite(null, role, shown?.link?.id) } }

    Muted(t("Make a link for someone who wants to join. It works once and expires after 15 minutes, so make it when they are ready."), size = 13)
    if (repo.actor.isAdmin) {
        Muted(t("They join as"), Modifier.padding(top = 8.dp))
        Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (r in listOf(Role.player, Role.referee, Role.guest)) ChoiceChip(t(r.name.replaceFirstChar { it.uppercase() }), role == r, Modifier.weight(1f)) { role = r }
        }
    }
    Spacer(Modifier.height(8.dp))
    ErrorText(error)
    if (error != null) Spacer(Modifier.height(6.dp))
    shown?.let { OneTimeLinkView(it, busy, make) } ?: PrimaryButton(t("Make invite link"), Modifier.fillMaxWidth(), enabled = !busy, onClick = make)
    state?.use?.let { u ->
        Muted(
            listOfNotNull(
                u.week?.let { t("{0} of {1} invites used in the last 7 days", minOf(u.usedWeek, it), it) },
                u.total?.let { t("{0} of {1} used in total", minOf(u.usedTotal, it), it) },
            ).joinToString(" · "),
            Modifier.padding(top = 6.dp),
        )
    }
    val now = state?.now ?: 0
    val open = state?.open.orEmpty()
    if (open.isNotEmpty()) {
        Text(t("Links that still work"), Modifier.padding(top = 10.dp), fontWeight = FontWeight.SemiBold, color = T.ink, fontSize = 14.sp)
        for (l in open) Row(verticalAlignment = Alignment.CenterVertically) {
            val until = remember(l.id, now) { System.currentTimeMillis() + l.expiresAt - now }
            Muted((l.forName?.let { t("For {0}", it) } ?: t("For someone new")) + " · " + t("until {0}", formatTime(until)), Modifier.weight(1f), size = 13)
            TextButton({ act { repo.cancelInvite(l.id) } }, enabled = !busy) { Text(t("Cancel"), color = T.danger) }
        }
    }
}
