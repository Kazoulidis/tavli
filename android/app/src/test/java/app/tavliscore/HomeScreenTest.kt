package app.tavliscore

import android.app.Application
import android.appwidget.AppWidgetManager
import android.view.View
import android.view.View.MeasureSpec
import android.widget.FrameLayout
import android.widget.TextView
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.createBitmap
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.tavliscore.data.Mode
import app.tavliscore.data.ServerAccount
import app.tavliscore.data.Settings
import app.tavliscore.domain.I18n
import app.tavliscore.domain.t
import app.tavliscore.model.*
import app.tavliscore.ui.ResultCard
import app.tavliscore.widget.HomeScreen
import app.tavliscore.widget.LiveWidget
import app.tavliscore.widget.homeScreenState
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private const val MIN = 60_000L

/** The widget and the app icon's shortcuts: which match they show, what they say, where a tap leads. */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], application = Application::class, qualifiers = "w393dp-h780dp-xxhdpi")
class HomeScreenTest {
    private val now = System.currentTimeMillis()
    private val context = ApplicationProvider.getApplicationContext<Application>()
    private val offline = Settings(mode = Mode.offline, language = "en")

    @After fun english() { I18n.greek = false }

    private fun match(uid: String, a: String, b: String, ago: Long = 30) =
        Match(uid, a, b, targetScore = 7, startedAt = now - ago * MIN, roundStartedAt = now - 5 * MIN, player1Score = 3, player2Score = 2, player1Rounds = 2, player2Rounds = 2, roundsPlayed = 4)

    private fun data(vararg m: Match) =
        TavliData(listOf("nikos", "maria", "eleni", "giorgos").associateWith { Player(it, it.replaceFirstChar(Char::uppercase)) }, m.associateBy { it.uid })

    private fun signedIn(uid: String, role: Role = Role.player) =
        Settings(mode = Mode.server, language = "en", server = ServerAccount("https://tavli.example.com", "x", Player(uid, uid, role = role)))

    @Test fun showsYourOwnMatchFirstThenTheLatest() {
        val d = data(match("mine", "nikos", "maria"), match("later", "eleni", "giorgos", 10))
        assertEquals("later", homeScreenState(d, offline, now).match?.uid)
        assertEquals(1, homeScreenState(d, offline, now).more)
        assertEquals("mine", homeScreenState(d, signedIn("maria"), now).match?.uid)
        // A finished match, or one left behind hours ago, is not live.
        val old = data(match("m", "nikos", "maria").copy(status = MatchStatus.completed, endedAt = now), match("x", "eleni", "giorgos").copy(roundStartedAt = now - 90 * MIN))
        assertNull(homeScreenState(old, offline, now).match)
    }

    @Test fun onlyThoseWhoPlayMayStartOne() {
        assertTrue(homeScreenState(data(), offline, now).canStart)
        assertTrue(homeScreenState(data(), signedIn("maria"), now).canStart)
        assertFalse(homeScreenState(data(), signedIn("maria", Role.guest), now).canStart)
        assertFalse("before the first sign-in", homeScreenState(data(), Settings(), now).canStart)
    }

    private fun link() = shadowOf(context).nextStartedActivity?.dataString

    @Test fun widgetFollowsTheMatch() {
        val widgets = shadowOf(AppWidgetManager.getInstance(context))
        val id = widgets.createWidget(LiveWidget::class.java, R.layout.widget_idle)
        val home = HomeScreen(context)
        fun view() = widgets.getViewFor(id)
        fun text(v: Int) = view().findViewById<TextView>(v).text.toString()

        home.update(data(), offline, now)
        assertEquals("No live match", text(R.id.widget_line))
        view().findViewById<View>(R.id.widget_new).performClick()
        assertEquals("tavliscore://new", link())
        home.update(data(), signedIn("maria", Role.guest), now)
        assertEquals(View.GONE, view().findViewById<View>(R.id.widget_new).visibility)

        val m = match("m", "nikos", "maria")
        home.update(data(m), offline, now)
        assertEquals(listOf("Maria", "2–3", "Nikos", "Round 5 · Portes · First to 7"), listOf(R.id.widget_left, R.id.widget_score, R.id.widget_right, R.id.widget_line).map(::text))
        assertEquals(View.VISIBLE, view().findViewById<View>(R.id.widget_clock).visibility)
        view().findViewById<View>(android.R.id.background).performClick()
        assertEquals("tavliscore://match/m", link())

        home.update(data(m.copy(player1Score = 5, roundsPlayed = 5, pausedAt = now)), offline, now)
        assertEquals("2–5", text(R.id.widget_score))
        assertEquals("a paused match has no running clock", View.GONE, view().findViewById<View>(R.id.widget_clock).visibility)
        home.update(data(), offline.copy(language = "el"), now)
        assertEquals("Κανένας ζωντανός αγώνας", text(R.id.widget_line))
    }

    @Test fun shortcutsFollowTheMatch() {
        val home = HomeScreen(context)
        fun labels() = ShortcutManagerCompat.getDynamicShortcuts(context).associate { it.id to it.shortLabel.toString() }
        home.update(data(), offline, now)
        assertEquals(mapOf("new" to "New Match"), labels())
        home.update(data(match("m", "nikos", "maria")), offline, now)
        assertEquals(mapOf("live" to "Maria – Nikos", "new" to "New Match"), labels())
        home.update(data(), signedIn("maria", Role.guest), now)
        assertTrue(labels().isEmpty())
    }

    /** As on a Home Screen four cells wide, over a plain wallpaper. */
    private fun picture(folder: String) {
        val d = data(match("m", "nikos", "maria"), match("x", "eleni", "giorgos", 50))
        val home = HomeScreen(context)
        val density = context.resources.displayMetrics.density
        fun px(dp: Int) = (dp * density).toInt()
        val frame = FrameLayout(context).apply { setBackgroundColor(0xFF6F8F9F.toInt()) }
        for ((i, s) in listOf(homeScreenState(d, offline, now), homeScreenState(data(), offline, now)).withIndex()) {
            val v = home.views(s, now).apply(context, frame)
            frame.addView(v, FrameLayout.LayoutParams(px(340), px(72)).apply { leftMargin = px(14); topMargin = px(14 + i * 86) })
        }
        frame.measure(MeasureSpec.makeMeasureSpec(px(368), MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(px(186), MeasureSpec.EXACTLY))
        frame.layout(0, 0, frame.measuredWidth, frame.measuredHeight)
        val bitmap = createBitmap(frame.width, frame.height)
        frame.draw(android.graphics.Canvas(bitmap))
        bitmap.captureRoboImage("src/test/screenshots/$folder/25-widget.png")
    }

    @Test fun widgetLight() = picture("light")

    @Config(qualifiers = "+night")
    @Test fun widgetDark() { I18n.greek = true; picture("dark"); assertEquals("Νέος αγώνας", t("New Match")) }

    @Test fun resultPictureRows() {
        assertEquals(listOf(0 to 0, 1 to 1, 1 to 12, 2 to 7, 3 to 9), listOf(0, 1, 12, 13, 25).map(ResultCard::rows))
    }
}
