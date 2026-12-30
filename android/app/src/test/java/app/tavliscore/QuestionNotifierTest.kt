package app.tavliscore

import android.Manifest
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.tavliscore.data.Mode
import app.tavliscore.data.ServerAccount
import app.tavliscore.data.Settings
import app.tavliscore.domain.Waiting
import app.tavliscore.domain.WaitingKind
import app.tavliscore.domain.formatTime
import app.tavliscore.live.QuestionNotifier
import app.tavliscore.model.Match
import app.tavliscore.model.Player
import app.tavliscore.model.TavliData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** The notifications that ask while the app is closed. A plain Application, so the real app's own notifier stays out of it. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36], application = Application::class)
class QuestionNotifierTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val manager = app.getSystemService(NotificationManager::class.java)
    private val hour = 60 * 60_000L
    private val ann = Player("ann", "Ann", hasLogin = true)
    private val ben = Player("ben", "Ben", hasLogin = true, askFinal = true)
    private val settings = Settings(mode = Mode.server, server = ServerAccount("https://example.com", "t", ben), language = "en")

    private fun askedAgo(ms: Long, kind: WaitingKind = WaitingKind.finish): TavliData {
        val at = System.currentTimeMillis() - ms
        val m = Match("m1", "ann", "ben", player1Score = 3, player2Score = 1, roundsPlayed = 3, startedAt = at - hour, roundStartedAt = at, player2AskFinal = true,
            waiting = Waiting("q1", kind, at = at, asked = at, byUid = "ann", askUids = listOf("ben")))
        return TavliData(players = listOf(ann, ben).associateBy { it.uid }, matches = mapOf(m.uid to m))
    }
    private fun titles() = manager.activeNotifications.map { it.notification.extras.getCharSequence(Notification.EXTRA_TITLE).toString() }

    @Test fun `asks, and asks once more shortly before the score counts`() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val notifier = QuestionNotifier(app)
        notifier.update(askedAgo(1 * hour), settings)
        assertEquals(listOf("Is this the final score?"), titles())
        manager.cancelAll() // swiped away
        notifier.update(askedAgo(20 * hour), settings)
        assertEquals("nothing new to say yet", emptyList<String>(), titles())

        val late = askedAgo(22 * hour)
        notifier.update(late, settings)
        val counts = late.matches.getValue("m1").waiting!!.countsAt!!
        assertEquals(listOf("Final score counts at ${formatTime(counts)}"), titles())
        val shown = manager.activeNotifications.single().notification
        assertEquals("Ann 3–1 Ben", shown.extras.getCharSequence(Notification.EXTRA_TEXT).toString())
        assertTrue("Without an answer by then, it counts as approved." in shown.extras.getCharSequence(Notification.EXTRA_BIG_TEXT).toString())
        assertEquals(listOf("Refuse", "Approve"), shown.actions.map { it.title.toString() })

        manager.cancelAll()
        QuestionNotifier(app).update(askedAgo(23 * hour), settings) // also after the app was stopped and started
        assertEquals("only one reminder", emptyList<String>(), titles())
    }

    @Test fun `no reminder once the time is over, nor for a request to join`() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        QuestionNotifier(app).update(askedAgo(25 * hour), settings)
        assertEquals(emptyList<String>(), titles())
        QuestionNotifier(app).update(askedAgo(22 * hour, WaitingKind.join), settings)
        assertEquals(listOf("Ann wants to add you to a match"), titles())
    }
}
