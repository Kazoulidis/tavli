package app.tavliscore

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.tavliscore.data.Credentials
import app.tavliscore.domain.t
import com.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.runBlocking
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The screens that need a server, drawn against a running one, to look at: settings with an invite link, the
 * Admin Panel, and a player without an account. Saved in build/server-screens, not kept in the repository.
 * Skipped unless TAVLI_TEST_SERVER, TAVLI_TEST_USER and TAVLI_TEST_PASS are set, as in ServerCompatTest.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h1800dp-xhdpi")
class ServerScreensTest {
    @get:Rule val compose = createEmptyComposeRule()

    private fun shot(name: String) {
        compose.waitForIdle()
        compose.onRoot().captureRoboImage("build/server-screens/$name.png")
    }

    private fun wait(text: String) = compose.waitUntil(20_000) { compose.onAllNodes(hasText(text, substring = true)).fetchSemanticsNodes().isNotEmpty() }

    @Test fun look() {
        val url = System.getenv("TAVLI_TEST_SERVER"); val user = System.getenv("TAVLI_TEST_USER"); val pass = System.getenv("TAVLI_TEST_PASS")
        assumeTrue("no test server configured", url != null && user != null && pass != null)
        val app = ApplicationProvider.getApplicationContext<TavliApp>()
        val repo = app.repository
        // Tests skip the app's own start-up of the background sync.
        androidx.work.WorkManager.initialize(app, androidx.work.Configuration.Builder().build())
        for (language in listOf("en", "el")) {
            repo.setLanguage(language); repo.setDark(language == "el"); repo.setAdminTab(true)
            runBlocking { repo.signIn(url!!, Credentials(username = user, password = pass!!)) }
            ActivityScenario.launch(MainActivity::class.java).use {
                compose.waitForIdle()
                shot("$language-home")
                compose.onNodeWithContentDescription(t("Settings")).performClick()
                compose.onAllNodes(hasText(t("Make invite link")) and hasClickAction()).onFirst().performScrollTo().performClick()
                wait("/join?invite=")
                shot("$language-settings")
                it.onActivity { a -> a.onBackPressedDispatcher.onBackPressed() }
                compose.waitForIdle()
                compose.onAllNodes(hasContentDescription(t("Admin Panel"), substring = true) and hasClickAction()).onFirst().performClick()
                wait(t("Merge duplicate players"))
                shot("$language-admin")
                val marked = repo.data.value.players.values.first { p -> p.needsAccount }
                it.onActivity { a -> a.onBackPressedDispatcher.onBackPressed() }
                compose.onAllNodes(hasText(t("Players")) and hasClickAction()).onFirst().performClick()
                shot("$language-players")
                compose.onAllNodes(hasText(marked.name) and hasClickAction()).onFirst().performScrollTo().performClick()
                shot("$language-profile")
                // Said to need no account: one quiet line is left, and Options brings the box back.
                compose.onNodeWithText(t("They don't need an account")).performScrollTo().performClick()
                wait(t("Options"))
                compose.onNodeWithText(t("Invite {0}", marked.firstName ?: marked.name)).assertDoesNotExist()
                shot("$language-profile-quiet")
                compose.onNodeWithText(t("Options")).performScrollTo().performClick()
                compose.onNodeWithText(t("Show the red mark again")).performScrollTo().performClick()
                wait(t("They don't need an account"))
            }
        }
        repo.signOutAndForget()
    }
}
