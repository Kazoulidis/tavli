package app.tavliscore.live

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.net.toUri
import app.tavliscore.MainActivity
import app.tavliscore.R
import app.tavliscore.TavliApp
import app.tavliscore.data.MATCH_LINK
import app.tavliscore.data.Mode
import app.tavliscore.data.Settings
import app.tavliscore.domain.Waiting
import app.tavliscore.domain.WaitingKind
import app.tavliscore.domain.formatTime
import app.tavliscore.domain.questionText
import app.tavliscore.domain.questionsFor
import app.tavliscore.domain.t
import app.tavliscore.model.AnswerWaiting
import app.tavliscore.model.Match
import app.tavliscore.model.TavliData

private const val CHANNEL = "approvals"
private const val NOTE_ID = 2
private const val APPROVE = "app.tavliscore.APPROVE"
private const val REFUSE = "app.tavliscore.REFUSE"

/**
 * Asks the signed-in person in a notification while the app is not on screen, where ApprovalDialog asks
 * instead: someone wants to add them to a match, or a point or a final score needs their yes. Also tells
 * whoever entered something that it was refused, and asks once more shortly before a final score counts by itself
 * (LiveCheckWorker looks every 15 minutes).
 */
class QuestionNotifier(private val context: Context) {
    private val manager = NotificationManagerCompat.from(context)
    // Survives the process: which questions have been put to this person already, here or in the app.
    private val prefs = context.getSharedPreferences("questions", Context.MODE_PRIVATE)
    private val told = prefs.getStringSet("told", emptySet())!!.toMutableSet()

    @Synchronized
    fun update(d: TavliData, settings: Settings) {
        val now = System.currentTimeMillis()
        val me = if (settings.mode == Mode.server) settings.server?.me?.uid else null
        val waiting = questionsFor(d, me).associateBy { it.waiting!!.promptKey(now) }
        if (waiting.isEmpty() && told.isEmpty()) return
        val seen = onScreen()
        for (key in told) if (seen || key !in waiting) manager.cancel(key, NOTE_ID)
        val before = told.toSet()
        told.retainAll(waiting.keys)
        if (seen) told += waiting.keys
        else if (canNotify(context)) {
            applyLanguage(context, settings)
            for ((key, m) in waiting) if (told.add(key)) post(d, m, key, now)
        }
        if (told != before) prefs.edit().putStringSet("told", told.toSet()).apply()
    }

    @SuppressLint("MissingPermission") // the caller has checked canNotify()
    private fun post(d: TavliData, m: Match, key: String, now: Long) {
        val w = m.waiting!!
        val counts = w.countsAt?.takeIf { w.lastCall(now) }
        if (counts != null && counts <= now) return // too late; this phone has not heard yet that it counted
        val text = questionText(d, m)!!
        // Created again each time: Android then only updates the name, in case the language changed.
        context.getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, t("Approvals"), NotificationManager.IMPORTANCE_HIGH))
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val open = Intent(Intent.ACTION_VIEW, (MATCH_LINK + m.uid).toUri(), context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val b = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(FELT)
            .setContentIntent(PendingIntent.getActivity(context, 0, open, flags))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
        if (w.closedAt != null) {
            b.setContentTitle(t("Not approved")).setContentText(text.closed)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text.closed))
        } else {
            fun button(action: String, label: String): NotificationCompat.Action {
                val link = (MATCH_LINK + m.uid + "?question=" + w.id).toUri()
                val tap = PendingIntent.getBroadcast(context, 0, Intent(action, link, context, AnswerReceiver::class.java), flags)
                // Someone else holding the locked phone, perhaps the opponent, must not be able to say yes.
                return NotificationCompat.Action.Builder(0, label, tap).setAuthenticationRequired(true).build()
            }
            val reminder = counts?.let { t("Without an answer by then, it counts as approved.") }
            b.setContentTitle(if (counts != null) t("Final score counts at {0}", formatTime(counts)) else text.title).setContentText(text.line)
                .setStyle(NotificationCompat.BigTextStyle().bigText(listOfNotNull(text.line, reminder, text.details).joinToString("\n")))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .addAction(button(REFUSE, t("Refuse")))
                .addAction(button(APPROVE, t("Approve")))
            // A request to join lapses, also when the app cannot hear about it.
            if (w.kind == WaitingKind.join) b.setTimeoutAfter(JOIN_WAIT_MS)
        }
        manager.notify(key, NOTE_ID, b.build())
    }

    private companion object {
        const val JOIN_WAIT_MS = 15 * 60_000L
    }
}

/** Approve or Refuse was tapped on a notification; the answer goes to the server like any other action. */
class AnswerReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val link = intent.data ?: return
        val app = context.applicationContext as TavliApp
        val repo = app.repository
        val uid = link.toString().substringBefore('?').removePrefix(MATCH_LINK)
        val question: Waiting = repo.data.value.matches[uid]?.waiting ?: return
        // Answered elsewhere meanwhile: the data has moved on, and the notification goes with it.
        if (question.id == link.getQueryParameter("question")) {
            repo.run(AnswerWaiting(repo.newId(), uid, question.id, intent.action == APPROVE, repo.now()))
        }
        app.questions.update(repo.data.value, repo.settings.value)
    }
}
