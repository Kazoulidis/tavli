package app.tavliscore.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.core.net.toUri
import app.tavliscore.MainActivity
import app.tavliscore.R
import app.tavliscore.TavliApp
import app.tavliscore.data.MATCH_LINK
import app.tavliscore.data.Mode
import app.tavliscore.data.NEW_MATCH_LINK
import app.tavliscore.data.Settings
import app.tavliscore.domain.LiveAlerts
import app.tavliscore.domain.LiveText
import app.tavliscore.domain.liveMatches
import app.tavliscore.domain.liveText
import app.tavliscore.domain.sides
import app.tavliscore.domain.t
import app.tavliscore.live.applyLanguage
import app.tavliscore.model.Actor
import app.tavliscore.model.Match
import app.tavliscore.model.TavliData
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/** What the Home Screen shows: the live match to follow, if any, and whether a new one may be started. */
data class HomeScreenState(val match: Match?, val text: LiveText?, val left: String, val right: String, val more: Int, val canStart: Boolean)

/** The signed-in person's own match first, then whichever started last. */
fun homeScreenState(d: TavliData, settings: Settings, now: Long): HomeScreenState {
    val account = settings.server?.takeIf { settings.mode == Mode.server }
    val me = account?.me?.uid
    val live = LiveAlerts(on = true).liveMatches(d, me, now).sortedByDescending { it.startedAt }
    val m = live.firstOrNull { me != null && (it.player1Uid == me || it.player2Uid == me) } ?: live.firstOrNull()
    val canStart = when (settings.mode) {
        Mode.offline -> true
        Mode.server -> account != null && Actor(account.me.uid, account.me.role).canPlay
        null -> false
    }
    val names = m?.let { d.sides(it) }
    return HomeScreenState(m, m?.let { liveText(d, it) }, names?.first?.player?.name ?: "", names?.second?.player?.name ?: "", live.size - 1, canStart)
}

/**
 * Keeps the widget and the app icon's long-press shortcuts in step with the data. Matches scored on this phone show
 * at once. Other people's show when the app hears of them: while it is open, with live match notifications on, or
 * with Android's own refresh of the widget every half hour.
 */
class HomeScreen(private val context: Context) {
    private var shownWidget: Pair<Any, List<Int>>? = null
    private var shownShortcuts: Any? = null

    @Synchronized
    fun update(d: TavliData, settings: Settings, now: Long = System.currentTimeMillis(), again: Boolean = false) {
        applyLanguage(context, settings)
        val state = homeScreenState(d, settings, now)
        val manager = AppWidgetManager.getInstance(context)
        val ids = manager?.getAppWidgetIds(ComponentName(context, LiveWidget::class.java))?.toList().orEmpty()
        // The language is part of it: the same match reads differently after a change.
        val look = listOf(state.text, state.left, state.right, state.more, state.canStart, state.match?.uid, t("No live match")) to ids
        if (ids.isNotEmpty() && (again || look != shownWidget)) manager.updateAppWidget(ids.toIntArray(), views(state, now))
        shownWidget = look
        shortcuts(state)
    }

    private fun open(link: String): PendingIntent = PendingIntent.getActivity(
        context, 0, intent(link), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun intent(link: String) = Intent(Intent.ACTION_VIEW, link.toUri(), context, MainActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)

    fun views(s: HomeScreenState, now: Long): RemoteViews {
        val m = s.match
        val text = s.text
        if (m == null || text == null) return RemoteViews(context.packageName, R.layout.widget_idle).apply {
            setTextViewText(R.id.widget_line, t("No live match"))
            setTextViewText(R.id.widget_new, t("New Match"))
            setViewVisibility(R.id.widget_new, if (s.canStart) View.VISIBLE else View.GONE)
            setOnClickPendingIntent(R.id.widget_new, open(NEW_MATCH_LINK))
            setOnClickPendingIntent(android.R.id.background, open(HOME_LINK))
        }
        return RemoteViews(context.packageName, R.layout.widget_live).apply {
            setTextViewText(R.id.widget_left, s.left)
            setTextViewText(R.id.widget_right, s.right)
            setTextViewText(R.id.widget_score, text.score)
            setTextViewText(R.id.widget_line, text.line + if (s.more > 0) " · " + t("{0} more live", s.more) else "")
            // Android's own clock, so it ticks without the app running.
            val running = text.clockFrom != null
            setViewVisibility(R.id.widget_clock, if (running) View.VISIBLE else View.GONE)
            setChronometer(R.id.widget_clock, SystemClock.elapsedRealtime() - (now - (text.clockFrom ?: now)), null, running)
            setOnClickPendingIntent(android.R.id.background, open(MATCH_LINK + m.uid))
        }
    }

    private fun shortcuts(s: HomeScreenState) {
        // Without the score, which would change them more often than Android allows.
        val look = listOf(s.canStart, t("New Match"), s.match?.uid, s.left, s.right)
        if (look == shownShortcuts) return
        val list = buildList {
            s.match?.let { m ->
                add(
                    ShortcutInfoCompat.Builder(context, "live").setShortLabel("${s.left} – ${s.right}").setLongLabel(t("Live") + ": ${s.left} – ${s.right}")
                        .setIcon(IconCompat.createWithResource(context, R.drawable.ic_shortcut_live)).setIntent(intent(MATCH_LINK + m.uid)).setRank(1).build(),
                )
            }
            if (s.canStart) add(
                ShortcutInfoCompat.Builder(context, "new").setShortLabel(t("New Match"))
                    .setIcon(IconCompat.createWithResource(context, R.drawable.ic_shortcut_new)).setIntent(intent(NEW_MATCH_LINK)).setRank(0).build(),
            )
        }
        // Refused now and then in the background; then the next change tries again.
        if (runCatching { ShortcutManagerCompat.setDynamicShortcuts(context, list) }.getOrDefault(false)) shownShortcuts = look
    }

    companion object {
        private const val HOME_LINK = "tavliscore://home"
    }
}

/** The widget itself. Android calls this when one is added, after a restart, and every half hour. */
class LiveWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val app = context.applicationContext as? TavliApp ?: return
        val repo = app.repository
        val pending = goAsync()
        CoroutineScope(Dispatchers.Default).launch {
            try {
                repo.expireStale()
                app.homeScreen.update(repo.data.value, repo.settings.value, again = true)
                // Android gives this ten seconds.
                if (repo.mode == Mode.server) withTimeoutOrNull(8_000) { runCatching { repo.sync() } }
                app.homeScreen.update(repo.data.value, repo.settings.value)
            } finally {
                pending?.finish()
            }
        }
    }
}
