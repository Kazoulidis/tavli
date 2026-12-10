package app.tavliscore

import android.Manifest
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.tavliscore.data.AppJson
import app.tavliscore.data.Mode
import app.tavliscore.data.Settings
import app.tavliscore.domain.LiveAlerts
import app.tavliscore.domain.Rules
import app.tavliscore.domain.liveMatches
import app.tavliscore.domain.liveText
import app.tavliscore.domain.untilAbandoned
import app.tavliscore.live.LiveNotifier
import app.tavliscore.model.*
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

private const val MIN = 60_000L

/** Which matches get a notification, what it says, and that it follows the match to its end. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], application = Application::class)
class LiveAlertsTest {
    private val now = System.currentTimeMillis()
    private val context = ApplicationProvider.getApplicationContext<Application>()
    private val notes get() = shadowOf(context.getSystemService(NotificationManager::class.java)).allNotifications

    private fun match(uid: String, a: String, b: String) =
        Match(uid, a, b, targetScore = 7, startedAt = now - 30 * MIN, roundStartedAt = now - 5 * MIN, player1Score = 3, player2Score = 2, player1Rounds = 2, player2Rounds = 2, roundsPlayed = 4)

    private fun data(vararg m: Match) =
        TavliData(listOf("nikos", "maria", "eleni").associateWith { Player(it, it.replaceFirstChar(Char::uppercase)) }, m.associateBy { it.uid })

    private fun settings(a: LiveAlerts) = Settings(mode = Mode.offline, language = "en", alerts = a)
    private fun title(n: Notification) = n.extras.getCharSequence(Notification.EXTRA_TITLE).toString()
    private val everything = LiveAlerts(on = true)

    @Before fun allow() = shadowOf(context).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)

    @Test fun picksMatches() {
        val m = match("m", "nikos", "maria")
        val picked = LiveAlerts(on = true, all = false, mine = false)
        assertFalse(LiveAlerts().wants(m, null))
        assertTrue(everything.wants(m, null))
        assertFalse(picked.wants(m, "nikos"))
        assertTrue(picked.copy(mine = true).wants(m, "maria"))
        assertFalse(picked.copy(mine = true).wants(m, "eleni"))
        assertTrue(picked.withPlayer("maria", true).wants(m, null))
        assertFalse(picked.withPlayer("eleni", true).wants(m, null))
        // A rivalry counts whoever sits first, and needs both players.
        assertTrue(picked.withPair("maria", "nikos", true).wants(m, null))
        assertFalse(picked.withPair("maria", "eleni", true).wants(m, null))
        assertFalse(picked.withPair("maria", "nikos", true).withPair("nikos", "maria", false).wants(m, null))
    }

    @Test fun followingSomeoneWhileOffDoesNotTurnOnEveryMatch() {
        val a = LiveAlerts(players = setOf("eleni")).withPlayer("maria", true)
        assertTrue(a.on); assertFalse(a.all)
        assertTrue(a.wants(match("m", "nikos", "maria"), null))
        assertFalse(a.wants(match("m", "nikos", "eleni"), null))
    }

    @Test fun settingsFromOlderVersionsHaveThemOff() {
        assertFalse(AppJson.decodeFromString(Settings.serializer(), """{"mode":"offline","sound":true}""").alerts.on)
    }

    @Test fun abandonedMatchesAreNotLive() {
        val stale = match("m", "nikos", "maria").copy(roundStartedAt = now - Rules.MAX_ROUND_MS - 1)
        assertTrue(everything.liveMatches(data(stale), null, now).isEmpty())
        val paused = match("p", "nikos", "maria").copy(pausedAt = now - 3 * 60 * MIN)
        assertEquals(9 * 60 * MIN, untilAbandoned(paused, now))
        assertEquals(1, everything.liveMatches(data(paused), null, now).size)
    }

    @Test fun textAndClock() {
        val m = match("m", "nikos", "maria").copy(pausedMs = 4 * MIN)
        val text = liveText(data(m), m)
        assertEquals("Nikos 3–2 Maria", text.title)
        assertEquals("Round 5 · Portes · First to 7", text.line)
        assertEquals("the clock skips pauses", m.startedAt + 4 * MIN, text.clockFrom)
        val long = data(m).let { d -> d.copy(players = d.players + ("maria" to Player("maria", "Maria Papadopoulou-Georgiou"))) }
        assertEquals("long names do not hide the score", "3–2 · Nikos – Maria Papadopoulou-Georgiou", liveText(long, m).title)
        val paused = m.copy(pausedAt = now)
        assertNull(liveText(data(paused), paused).clockFrom)
        assertTrue(liveText(data(paused), paused).line.startsWith("Paused · 26:00"))
    }

    @Test fun followsAMatchToItsResult() {
        val notifier = LiveNotifier(context)
        val m = match("m", "nikos", "maria")
        notifier.update(data(m), settings(LiveAlerts()))
        assertTrue("off by default", notes.isEmpty())

        notifier.update(data(m), settings(everything))
        assertEquals("Nikos 3–2 Maria", title(notes.single()))
        assertTrue(notes.single().extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
        assertEquals(m.startedAt, notes.single().`when`)

        val scored = m.copy(player1Score = 5, roundsPlayed = 5, roundStartedAt = now)
        notifier.update(data(scored), settings(everything))
        assertEquals("Nikos 5–2 Maria", title(notes.single()))

        val paused = scored.copy(pausedAt = now)
        notifier.update(data(paused), settings(everything))
        assertFalse(notes.single().extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))

        // Over, also when the app was restarted in between.
        val done = scored.copy(status = MatchStatus.completed, winnerUid = "nikos", player1Score = 7, endedAt = now, durationSeconds = 1800)
        LiveNotifier(context).update(data(done), settings(everything))
        assertEquals("Nikos 7–2 Maria", title(notes.single()))
        assertEquals(0, notes.single().flags and Notification.FLAG_ONGOING_EVENT)
        assertTrue(notes.single().extras.getCharSequence(Notification.EXTRA_TEXT).toString().startsWith("Nikos won"))
    }

    @Test fun removedWhenNoLongerWanted() {
        val notifier = LiveNotifier(context)
        val m = match("m", "nikos", "maria")
        notifier.update(data(m, match("n", "nikos", "eleni")), settings(everything))
        assertEquals(2, notes.size)
        notifier.update(data(m, match("n", "nikos", "eleni")), settings(everything.copy(all = false).withPlayer("maria", true)))
        assertEquals("Nikos 3–2 Maria", title(notes.single()))
        notifier.update(data(m), settings(LiveAlerts()))
        assertTrue(notes.isEmpty())
        // No result wanted: gone when it ends.
        notifier.update(data(m), settings(everything.copy(results = false)))
        notifier.update(data(m.copy(status = MatchStatus.completed, endedAt = now)), settings(everything.copy(results = false)))
        assertTrue(notes.isEmpty())
    }

    @Test fun swipedAwayStaysAway() {
        val notifier = LiveNotifier(context)
        val m = match("m", "nikos", "maria")
        notifier.update(data(m), settings(everything))
        context.getSystemService(NotificationManager::class.java).cancelAll()
        notifier.onDismissed("m", data(m))
        notifier.update(data(m.copy(player1Score = 6)), settings(everything))
        LiveNotifier(context).update(data(m.copy(player1Score = 6)), settings(everything))
        assertTrue(notes.isEmpty())
    }
}
