package app.tavliscore.live

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import app.tavliscore.MainActivity
import app.tavliscore.R
import app.tavliscore.TavliApp
import app.tavliscore.data.MATCH_LINK
import app.tavliscore.data.Mode
import app.tavliscore.data.Settings
import app.tavliscore.domain.I18n
import app.tavliscore.domain.LiveText
import app.tavliscore.domain.liveMatches
import app.tavliscore.domain.liveText
import app.tavliscore.domain.t
import app.tavliscore.domain.untilAbandoned
import app.tavliscore.model.Match
import app.tavliscore.model.MatchStatus
import app.tavliscore.model.TavliData

private const val CHANNEL = "live"
/** Quiet, and apart from the live matches: Android bundles the two otherwise, which hides the running clock. */
private const val RESULTS = "results"
private const val NOTE_ID = 1
private const val FELT = 0xFF1F6B4A.toInt()

/** May the app show notifications? Android 13 and later ask the user first; anyone can switch them off later. */
fun canNotify(context: Context): Boolean =
    NotificationManagerCompat.from(context).areNotificationsEnabled() &&
        (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)

/** The app's language also outside its screens, where TavliRoot has not set it. */
fun applyLanguage(context: Context, settings: Settings) {
    I18n.greek = settings.language?.let { it == "el" } ?: (context.resources.configuration.locales[0].language == "el")
}

/**
 * Keeps one notification per followed live match in step with the data: posted when a match starts, redrawn
 * when the score, round or pause changes, and turned into the result when it ends. The clock on it is
 * Android's own chronometer, so it ticks without the app running.
 */
class LiveNotifier(private val context: Context) {
    private val manager = NotificationManagerCompat.from(context)
    // Survives the process: which matches have a notification, and which the user swiped away.
    private val prefs = context.getSharedPreferences("live", Context.MODE_PRIVATE)
    private val shown = prefs.getStringSet("shown", emptySet())!!.toMutableSet()
    private val dismissed = prefs.getStringSet("dismissed", emptySet())!!.toMutableSet()
    private val drawn = mutableMapOf<String, LiveText>()

    @Synchronized
    fun update(d: TavliData, settings: Settings, now: Long = System.currentTimeMillis()) {
        val alerts = settings.alerts
        if (!alerts.on && shown.isEmpty()) return
        applyLanguage(context, settings)
        val me = if (settings.mode == Mode.server) settings.server?.me?.uid else null
        val allowed = canNotify(context)
        val live = if (allowed) alerts.liveMatches(d, me, now) else emptyList()
        if (live.isNotEmpty() || shown.isNotEmpty()) createChannels()

        for (m in live) {
            if (m.uid in dismissed) continue
            val text = liveText(d, m)
            if (drawn[m.uid] == text) continue
            post(m, text, now)
            drawn[m.uid] = text
            shown += m.uid
        }
        val liveUids = live.mapTo(mutableSetOf()) { it.uid }
        for (uid in shown - liveUids) {
            val m = d.matches[uid]
            // Someone looking at the app sees the result there.
            if (allowed && !onScreen() && m != null && m.status == MatchStatus.completed && alerts.results && alerts.wants(m, me)) post(m, liveText(d, m), now)
            else manager.cancel(uid, NOTE_ID)
            shown -= uid
            drawn -= uid
        }
        // A swiped-away match stays away until it is over.
        dismissed.removeAll { d.matches[it]?.status != MatchStatus.active }
        remember()
    }

    /** The user swiped this match's notification away. */
    @Synchronized
    fun onDismissed(uid: String, d: TavliData, now: Long = System.currentTimeMillis()) {
        // Android sends the same signal when an abandoned match's notification times out; that is not a swipe.
        val m = d.matches[uid] ?: return
        if (m.status != MatchStatus.active || untilAbandoned(m, now) <= 0) return
        dismissed += uid
        shown -= uid
        drawn -= uid
        remember()
    }

    private fun onScreen() = ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)

    private fun remember() {
        prefs.edit().putStringSet("shown", shown.toSet()).putStringSet("dismissed", dismissed.toSet()).apply()
    }

    private fun createChannels() {
        val system = context.getSystemService(NotificationManager::class.java)
        system.deleteNotificationChannel("watch") // "Waiting for matches", which 1.4.0 showed
        // Created again each time: Android then only updates the name, in case the language changed.
        system.createNotificationChannels(
            listOf(
                NotificationChannel(CHANNEL, t("Live matches"), NotificationManager.IMPORTANCE_DEFAULT),
                NotificationChannel(RESULTS, t("Results"), NotificationManager.IMPORTANCE_LOW),
            ),
        )
    }

    @SuppressLint("MissingPermission") // the caller has checked canNotify()
    private fun post(m: Match, text: LiveText, now: Long) {
        val over = m.status == MatchStatus.completed
        val link = (MATCH_LINK + m.uid).toUri()
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val open = Intent(Intent.ACTION_VIEW, link, context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val b = NotificationCompat.Builder(context, if (over) RESULTS else CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(FELT)
            .setContentTitle(text.title)
            .setContentText(text.line)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text.details))
            .setContentIntent(PendingIntent.getActivity(context, 0, open, flags))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            // A sound when the match starts, then quiet updates. None at all while the app is on screen.
            .setOnlyAlertOnce(true)
            .setSilent(over || onScreen())
            .setShowWhen(text.clockFrom != null)
        if (over) {
            b.setAutoCancel(true).setCategory(NotificationCompat.CATEGORY_STATUS)
        } else {
            val swiped = Intent(Intent.ACTION_DELETE, link, context, DismissReceiver::class.java)
            b.setOngoing(true)
                .setCategory(NotificationCompat.CATEGORY_PROGRESS)
                .setDeleteIntent(PendingIntent.getBroadcast(context, 0, swiped, flags))
                // Android 16 shows it as a Live Update: first in the list, with the score in the status bar.
                .setRequestPromotedOngoing(true)
                .setShortCriticalText(text.score)
                // Should the app be gone by then, an abandoned match does not stay up forever.
                .setTimeoutAfter(untilAbandoned(m, now).coerceAtLeast(1_000))
            if (text.clockFrom != null) b.setUsesChronometer(true).setWhen(text.clockFrom)
        }
        manager.notify(m.uid, NOTE_ID, b.build())
    }
}

/** A live match's notification was swiped away. */
class DismissReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val uid = intent.dataString?.removePrefix(MATCH_LINK) ?: return
        val app = context.applicationContext as TavliApp
        app.notifier.onDismissed(uid, app.repository.data.value)
    }
}
