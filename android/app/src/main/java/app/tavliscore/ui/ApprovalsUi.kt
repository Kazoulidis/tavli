package app.tavliscore.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.data.ApiException
import app.tavliscore.data.Repository
import app.tavliscore.domain.*
import app.tavliscore.live.canNotify
import app.tavliscore.live.mayRunInBackground
import app.tavliscore.model.*
import kotlinx.coroutines.launch
import java.io.IOException

private fun Repository.answer(m: Match, w: Waiting, approve: Boolean, asAdmin: Boolean = false) =
    run(AnswerWaiting(newId(), m.uid, w.id, approve, now(), asAdmin))

private fun Repository.cancel(m: Match, w: Waiting) = run(CancelWaiting(newId(), m.uid, w.id, now()))

/** The question's score, or who would play, and its details. */
@Composable
private fun QuestionBody(data: TavliData, m: Match, w: Waiting, text: QuestionText) {
    val (l, r) = data.sides(m)
    if (w.kind == WaitingKind.join) Text(text.change, Modifier.padding(top = 6.dp), color = T.ink, fontWeight = FontWeight.SemiBold)
    else Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(l.player.name, Modifier.weight(1f), color = T.ink, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
        Text("${text.score.first}–${text.score.second}", Modifier.padding(horizontal = 10.dp), color = T.ink, fontSize = 26.sp, fontWeight = FontWeight.Black)
        Text(r.player.name, Modifier.weight(1f), color = T.ink, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
    }
    Muted(text.details, size = 13)
}

/** On the match's page: what it waits for, and the buttons for whoever may do something about it. */
@Composable
fun WaitingCard(repo: Repository, data: TavliData, m: Match, tools: Boolean, close: () -> Unit, onError: (String?) -> Unit) {
    val w = m.waiting ?: return
    val text = questionText(data, m) ?: return
    val me = repo.actor.uid
    val mine = w.byUid != null && w.byUid == me
    // A match nobody joined is gone once that is read, and so is its page.
    val cancel = { val err = repo.cancel(m, w); onError(err); if (err == null && w.kind == WaitingKind.join) close() }
    if (w.closedAt != null) {
        if (mine) TCard(Modifier.fillMaxWidth().padding(bottom = 10.dp), border = T.danger) {
            Text(text.closed, color = T.danger, fontWeight = FontWeight.SemiBold)
            SecondaryButton(t("OK"), Modifier.fillMaxWidth().padding(top = 8.dp), onClick = cancel)
        }
        return
    }
    val asked = me != null && me in w.askUids
    TCard(Modifier.fillMaxWidth().padding(bottom = 10.dp), border = T.wood) {
        if (asked) {
            Text(text.title, color = T.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            QuestionBody(data, m, w, text)
            Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SecondaryButton(t("Refuse"), Modifier.weight(1f)) { onError(repo.answer(m, w, false)) }
                PrimaryButton(t("Approve"), Modifier.weight(1f)) { onError(repo.answer(m, w, true)) }
            }
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(text.waitingFor, color = T.wood, fontWeight = FontWeight.Bold)
                    Text(text.change, color = T.ink, fontSize = 14.sp)
                }
                if (mine) SecondaryButton(t("Cancel"), onClick = cancel)
            }
            if (tools) Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SecondaryButton(t("Refuse for them"), Modifier.weight(1f)) { onError(repo.answer(m, w, false, asAdmin = true)) }
                SecondaryButton(t("Approve for them"), Modifier.weight(1f)) { onError(repo.answer(m, w, true, asAdmin = true)) }
            }
        }
    }
}

/** Over any page: asks the signed-in person, and tells them when something they entered was refused. */
@Composable
fun ApprovalDialog(repo: Repository, open: (String) -> Unit) {
    val data by repo.data.collectAsStateWithLifecycle()
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { now = System.currentTimeMillis() }
    // "Later": the match's own page still asks, and so does this once more when time runs out.
    var later by remember { mutableStateOf(emptySet<String>()) }
    val m = questionsFor(data, repo.actor.uid).firstOrNull { it.waiting!!.promptKey(now) !in later } ?: return
    val w = m.waiting!!
    val text = questionText(data, m)!!
    var error by remember(w.key) { mutableStateOf<String?>(null) }
    val dismiss = { later = later + w.promptKey(now) }
    if (w.closedAt != null) {
        AlertDialog(
            onDismissRequest = dismiss,
            title = { Text(t("Not approved")) },
            text = { Text(text.closed) },
            confirmButton = { TextButton({ repo.cancel(m, w); dismiss() }) { Text(t("OK"), color = T.felt) } },
        )
        return
    }
    AlertDialog(
        onDismissRequest = dismiss,
        title = { Text(text.title, fontSize = 20.sp) },
        text = {
            Column {
                QuestionBody(data, m, w, text)
                Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SecondaryButton(t("Refuse"), Modifier.weight(1f)) { error = repo.answer(m, w, false) }
                    PrimaryButton(t("Approve"), Modifier.weight(1f)) { error = repo.answer(m, w, true) }
                }
                if (error != null) { Spacer(Modifier.height(8.dp)); ErrorText(error) }
            }
        },
        confirmButton = { TextButton(dismiss) { Text(t("Later"), color = T.muted) } },
        dismissButton = { TextButton({ dismiss(); open("match/${m.uid}") }) { Text(t("Open the match"), color = T.felt) } },
    )
}

/** What the signed-in person wants to be asked, kept on the server so every phone and the website agree. */
@Composable
fun ApprovalsCard(repo: Repository, me: Player) {
    val scope = rememberCoroutineScope()
    var value by remember(me.choices) { mutableStateOf(me.choices) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val askPhone = rememberNotificationRequest(repo)
    val allowed = rememberOnResume(::canNotify)
    val background = rememberOnResume(::mayRunInBackground)
    fun set(next: ApprovalChoices) {
        if (busy) return
        val before = value
        value = next; busy = true; error = null
        if (next.any && !before.any) askPhone()
        scope.launch {
            try {
                repo.saveApprovals(next)
            } catch (e: ApiException) {
                value = before; error = e.message
            } catch (_: IOException) {
                value = before; error = t("No connection")
            }
            busy = false
        }
    }
    SectionTitle(t("Approvals"))
    TCard(Modifier.fillMaxWidth()) {
        Muted(t("You are asked in the app and in a notification, and nothing changes until you answer. Changes also count in a match being played: switching one off accepts a point or final score that was waiting for you."), size = 13)
        Toggle(t("Ask me before I'm added to a match"), value.askJoin) { set(value.copy(askJoin = it)) }
        Muted(t("The match starts once you agree. A request lapses after 15 minutes."))
        Toggle(t("Ask me to approve the final score"), value.askFinal) { set(value.copy(askFinal = it)) }
        Muted(t("Until then the match does not count. After 24 hours without an answer it does."))
        Toggle(t("Ask me to approve each point against me"), value.askPoints) { set(value.copy(askPoints = it)) }
        Muted(t("Also when one of my own points is taken back."))
        Toggle(t("Use my opponent's approval settings when they are stricter"), value.askMatch) { set(value.copy(askMatch = it)) }
        Muted(t("For points and the final score, so both of you play by the same rules."))
        ErrorText(error)
        if (value.any && !allowed) NotAllowed()
        if (value.any && !background) RunInBackground(repo, t("To ask you as soon as something happens, the app needs unrestricted battery use. Without it, a question can be 15 minutes late or more while the app is closed."))
    }
}
