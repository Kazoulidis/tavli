package app.tavliscore

import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.tavliscore.domain.LiveAlerts
import app.tavliscore.domain.t
import app.tavliscore.model.CreateMatch
import app.tavliscore.model.FinishMatch
import app.tavliscore.model.GameType
import app.tavliscore.model.Match
import app.tavliscore.model.MatchStatus
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private const val PHONE = "w393dp-h780dp-xxhdpi"
private const val NARROW = "w360dp-h740dp-xxhdpi"

/**
 * The main screens drawn on the JVM (no emulator), in light, dark, Greek, and on a narrow
 * phone with large text. `gradlew recordRoborazziDebug` saves them in src/test/screenshots;
 * `verifyRoborazziPlayDebug` fails when a screen changes. The phone-size light set doubles as
 * the Play Store screenshots (1179 × 2340).
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = PHONE)
class ScreenshotTest {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<MainActivity>? = null
    private lateinit var folder: String

    // The live match's clocks tick, so allow a few changed pixels.
    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))

    @After fun close() { scenario?.close() }

    private fun open(name: String, dark: Boolean = false, greek: Boolean = false, fontScale: Float = 1f) {
        folder = "src/test/screenshots/$name"
        val repo = ApplicationProvider.getApplicationContext<TavliApp>().repository
        repo.replaceOfflineData(SampleData.build(), emptyMap())
        repo.setDark(dark)
        repo.setLanguage(if (greek) "el" else "en")
        repo.setSound(false)
        repo.setAlerts { LiveAlerts() }
        repo.setScreenOn(true); repo.setUpdates(true); repo.foundVersion(BuildConfig.VERSION_NAME)
        RuntimeEnvironment.setFontScale(fontScale)
        scenario = ActivityScenario.launch(MainActivity::class.java)
        // Robolectric starts outside touch mode, so Compose acts as on a keyboard: tapped items keep a
        // focus highlight and pages scroll to the focused item. A phone screen is always in touch mode.
        // Robolectric is not in touch mode, so Compose behaves as with a keyboard and puts a focus ring
        // on the first button. A phone screen never shows one, so the app's views may not take focus here.
        scenario!!.onActivity {
            var view: android.view.View? = it.findViewById(android.R.id.content)
            while (view != null) {
                view.clearFocus(); view.isFocusable = false; view.isFocusableInTouchMode = false
                view = (view as? android.view.ViewGroup)?.getChildAt(0)
            }
        }
        compose.waitForIdle()
    }

    private fun shot(name: String) {
        compose.waitForIdle()
        compose.onRoot().captureRoboImage("$folder/$name.png", options)
    }

    private fun tap(text: String, substring: Boolean = false) {
        val node = compose.onAllNodes(hasText(text, substring = substring) and hasClickAction()).onFirst()
        runCatching { node.performScrollTo() } // only inside a scrolling page
        node.performClick()
        compose.waitForIdle()
    }

    private fun back() {
        scenario!!.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        compose.waitForIdle()
    }

    /** Home, the live match, a player, a head-to-head, match history and settings. */
    private fun tour() {
        shot("1-home")
        tap(t("Live"), substring = true); shot("2-match"); back()
        tap(t("Players")); tap("Eleni"); shot("3-player"); back()
        tap(t("Head-to-Head")); tap("Nikos", substring = true); shot("4-head-to-head"); back()
        tap(t("Matches")); shot("5-history")
        compose.onNodeWithContentDescription(t("Settings")).performClick()
        shot("6-settings")
        app.repository.setAlerts { LiveAlerts(on = true, all = false).withPair(uid("Nikos"), uid("Maria"), true) }
        tap(t("Choose matches")); shot("7-notifications")
        compose.onNode(hasText(t("Add rivalry")) and hasClickAction()).performScrollTo()
        shot("8-notifications-rivalries")
        app.repository.setAlerts { LiveAlerts() }
        back(); back()
        val done = finishLiveMatch()
        scenario!!.onActivity { app.repository.offerMatchLink("tavliscore://match/${done.uid}") }
        shot("9-finished-match")
        back()
        app.repository.foundVersion("99.0.0")
        compose.onNodeWithContentDescription(t("Settings: a new version is available")).performClick()
        shot("10-new-version")
    }

    /** Ends the sample data's live match, so it is one that finished a moment ago. */
    private fun finishLiveMatch(): Match {
        val repo = app.repository
        val live = repo.data.value.matches.values.single { it.status == MatchStatus.active }
        assertEquals(null, repo.run(FinishMatch(repo.newId(), live.uid, repo.now())))
        return repo.data.value.matches.getValue(live.uid)
    }

    @Test fun rematchStartsTheSameMatchOnce() {
        open("light")
        val repo = app.repository
        val done = finishLiveMatch()
        val before = repo.data.value.matches.size
        repeat(2) {
            // The second time stands for another phone asking too: the match already on opens.
            scenario!!.onActivity { repo.offerMatchLink("tavliscore://match/${done.uid}") }
            compose.waitForIdle()
            tap(t("Rematch"))
            assertEquals(before + 1, repo.data.value.matches.size)
        }
        val next = repo.data.value.matches.values.single { it.status == MatchStatus.active }
        assertEquals(MatchStatus.active, next.status)
        assertEquals(listOf(done.player1Uid, done.player2Uid, done.targetScore), listOf(next.player1Uid, next.player2Uid, next.targetScore))
        assertEquals(repo.data.value.roundsOf(done.uid).first().gameType, next.nextGameType)
    }

    @Test fun screenStaysOnDuringALiveMatchOnly() {
        open("light")
        fun kept(): Boolean {
            compose.waitForIdle()
            var on = false
            scenario!!.onActivity { on = it.window.attributes.flags and android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0 }
            return on
        }
        assertFalse(kept())
        tap(t("Live"), substring = true)
        assertTrue(kept())
        app.repository.setScreenOn(false)
        assertFalse(kept())
        app.repository.setScreenOn(true)
        assertTrue(kept())
        compose.onNodeWithContentDescription(t("Pause")).performClick()
        assertFalse("a paused match lets the screen sleep", kept())
        compose.onNodeWithContentDescription(t("Resume")).performClick()
        assertTrue(kept())
        back()
        assertFalse("other pages let the screen sleep", kept())
    }

    @Test fun theNewVersionNoticeCanBeSwitchedOffByItsText() {
        open("light")
        val repo = app.repository
        compose.onNodeWithContentDescription(t("Settings")).performClick()
        compose.onNodeWithText(t("Download")).assertDoesNotExist()
        repo.foundVersion("99.0.0")
        compose.onNodeWithText(t("Version {0} is available", "99.0.0")).assertExists()
        compose.onNodeWithText(t("Download")).performClick()
        val sent = org.robolectric.Shadows.shadowOf(app).nextStartedActivity
        assertEquals("https://github.com/Kazoulidis/tavli/releases/download/v99.0.0/tavli-android.apk", sent.dataString)
        // The words of a switch work like the switch.
        tap(t("Tell me about new versions"))
        assertFalse(repo.settings.value.updates)
        compose.onNodeWithText(t("Download")).assertDoesNotExist()
        tap(t("Keep the screen on during a live match"))
        assertFalse(repo.settings.value.screenOn)
    }

    @Test fun screenStaysOnFromOneLiveMatchToAnother() {
        open("light")
        val repo = app.repository
        val live = repo.data.value.matches.values.single { it.status == MatchStatus.active }
        val others = repo.data.value.players.values.filter { it.uid != live.player1Uid && it.uid != live.player2Uid }
        val second = repo.newId()
        assertEquals(null, repo.run(CreateMatch(repo.newId(), second, others[0].uid, others[1].uid, 5, GameType.portes, repo.now())))
        fun kept(): Boolean {
            compose.waitForIdle()
            var on = false
            scenario!!.onActivity { on = it.window.attributes.flags and android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0 }
            return on
        }
        for (uid in listOf(live.uid, second)) {
            scenario!!.onActivity { repo.offerMatchLink("tavliscore://match/$uid") }
            assertTrue(kept())
        }
        back()
        assertFalse(kept())
    }

    private val app get() = ApplicationProvider.getApplicationContext<TavliApp>()
    private fun uid(name: String) = app.repository.data.value.players.values.first { it.name == name }.uid

    @Test fun light() { open("light"); tour() }

    @Test fun dark() { open("dark", dark = true); tour() }

    @Test fun greek() { open("greek", greek = true); tour() }

    @Config(qualifiers = NARROW)
    @Test fun narrowLargeText() { open("narrow-large-text", fontScale = 1.3f); tour() }

    @Config(qualifiers = NARROW)
    @Test fun greekNarrowLargeText() { open("greek-narrow-large-text", greek = true, fontScale = 1.3f); tour() }
}
