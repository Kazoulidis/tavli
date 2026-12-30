package app.tavliscore

import app.tavliscore.data.Api
import app.tavliscore.domain.ApprovalChoices
import app.tavliscore.model.*
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.tavliscore.data.Credentials
import app.tavliscore.data.NewAccount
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
        runCatching { androidx.work.WorkManager.initialize(app, androidx.work.Configuration.Builder().build()) }
        for (language in listOf("en", "el")) {
            repo.setLanguage(language); repo.setDark(language == "el"); repo.setAdminTab(true); repo.foundVersion(BuildConfig.VERSION_NAME)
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
                repo.foundVersion("99.0.0") // the server is behind
                compose.waitForIdle()
                compose.onAllNodes(hasContentDescription(t("Admin Panel"), substring = true) and hasClickAction()).onFirst().performClick()
                wait(t("Merge duplicate players"))
                compose.onNodeWithText(t("The server can be updated to {0}", "99.0.0")).assertExists()
                shot("$language-admin")
                // Merging shows who has an account, as two people may share a name.
                compose.onAllNodes(hasText(t("Player…")) and hasClickAction()).onLast().performScrollTo().performClick()
                wait(t("has an account"))
                shot("$language-admin-merge")
                compose.onAllNodes(hasText(t("has an account"), substring = true) and hasClickAction()).onLast().performScrollTo().performClick()
                compose.onAllNodes(hasText(t("Player…")) and hasClickAction()).onLast().performScrollTo().performClick()
                compose.waitForIdle()
                compose.onAllNodes(hasText("#0", substring = true) and hasClickAction()).onLast().performScrollTo().performClick()
                compose.onAllNodes(hasText(t("Merge")) and hasClickAction()).onLast().performScrollTo().performClick()
                wait(t("Cancel"))
                compose.onAllNodes(isRoot()).onLast().captureRoboImage("build/server-screens/$language-admin-merge-question.png")
                compose.onAllNodes(hasText(t("Cancel")) and hasClickAction()).onLast().performClick()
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

    /** Making an account while the last name is required, and while it is not. */
    @Test fun registering() {
        val url = System.getenv("TAVLI_TEST_SERVER"); val user = System.getenv("TAVLI_TEST_USER"); val pass = System.getenv("TAVLI_TEST_PASS")
        assumeTrue("no test server configured", url != null && user != null && pass != null)
        val app = ApplicationProvider.getApplicationContext<TavliApp>()
        val repo = app.repository
        runCatching { androidx.work.WorkManager.initialize(app, androidx.work.Configuration.Builder().build()) }
        val admin = Api(url!!, Api(url).signIn(Credentials(username = user, password = pass!!)).first)
        val tag = java.util.UUID.randomUUID().toString().filter { it.isDigit() }.take(6).map { 'a' + (it - '0') }.joinToString("")
        try {
            for (language in listOf("en", "el")) for (required in listOf(true, false)) {
                admin.admin("setLastNameRequired") { put("on", required) }
                val invite = admin.makeInvite(null, Role.player, null).link!!.url
                repo.setLanguage(language); repo.setDark(language == "el"); repo.forgetModeForTests()
                ActivityScenario.launch(MainActivity::class.java).use {
                    it.onActivity { assertTrue(repo.offerConnectLink(invite)) }
                    wait(t("Repeat password"))
                    fun fields(text: String) = compose.onAllNodes(hasText(text) and hasSetTextAction()).fetchSemanticsNodes().size
                    assertEquals(1, fields(t("First name") + " *"))
                    assertEquals(if (required) 1 else 0, fields(t("Last name") + " *"))
                    assertEquals(if (required) 0 else 1, fields(t("Last name")))
                    shot("$language-register-${if (required) "required" else "optional"}")
                }
            }
            // Registered without one: signed in, and the phone knows the server's rule.
            val invited = admin.makeInvite(null, Role.player, null).link!!.url.substringAfter("invite=")
            val name = "Solo$tag"
            runBlocking { repo.join(url, NewAccount(name, "", "test-$tag", "test-$tag"), invited, repo.lookAtInvite(url, invited).ticket) }
            assertTrue(repo.settings.value.server!!.me.firstOnly && !repo.lastNameRequired)
            ActivityScenario.launch(MainActivity::class.java).use { wait(tagOf(repo.settings.value.server!!.me)); shot("el-register-welcome") }
            admin.admin("setLastNameRequired") { put("on", true) }
            runBlocking { repo.sync() }
            assertTrue(repo.lastNameRequired)
            assertTrue(admin.pull(0).users.single { it.name == name }.needsNames)
            repo.signOutAndForget()
        } finally {
            admin.admin("setLastNameRequired") { put("on", true) }
        }
    }

    private fun tagOf(p: Player) = p.tag!!

    /** A question as the person asked sees it, and the match page of whoever waits for the answer. */
    @Test fun approvals() {
        val url = System.getenv("TAVLI_TEST_SERVER"); val user = System.getenv("TAVLI_TEST_USER"); val pass = System.getenv("TAVLI_TEST_PASS")
        assumeTrue("no test server configured", url != null && user != null && pass != null)
        val app = ApplicationProvider.getApplicationContext<TavliApp>()
        val repo = app.repository
        runCatching { androidx.work.WorkManager.initialize(app, androidx.work.Configuration.Builder().build()) }
        val tag = java.util.UUID.randomUUID().toString().filter { it.isDigit() }.take(6).map { 'a' + (it - '0') }.joinToString("")
        val admin = Api(url!!, Api(url).signIn(Credentials(username = user, password = pass!!)).first)
        fun person(first: String): Pair<Api, Player> {
            admin.admin("createUser") { put("firstName", first); put("lastName", tag); put("password", "test-$tag"); put("role", "player") }
            return Api(url).signIn(Credentials(first, tag, password = "test-$tag")).let { (token, me) -> Api(url, token) to me }
        }
        for (language in listOf("en", "el")) {
            val (annApi, ann) = person("Anna$language".replace("el", "x").replace("en", "y"))
            val benName = "Petros$language".replace("el", "x").replace("en", "y")
            val (benApi, ben) = person(benName)
            benApi.saveApprovals(ApprovalChoices(askJoin = true, askFinal = true, askPoints = true))
            repo.setLanguage(language); repo.setDark(language == "el")
            runBlocking { repo.signIn(url, Credentials(benName, tag, password = "test-$tag")) }
            fun id() = java.util.UUID.randomUUID().toString()
            fun now() = System.currentTimeMillis()
            fun annDoes(c: Command) { assertTrue(annApi.push(listOf(c), now()).single().ok); runBlocking { repo.sync() }; compose.waitForIdle() }
            val m = id()
            fun match() = repo.data.value.matches.getValue(m)
            ActivityScenario.launch(MainActivity::class.java).use {
                compose.waitForIdle()
                compose.onNodeWithContentDescription(t("Settings")).performClick()
                compose.onNodeWithText(t("Ask me to approve the final score")).performScrollTo()
                shot("$language-approvals-settings")
                it.onActivity { a -> a.onBackPressedDispatcher.onBackPressed() }
                annDoes(CreateMatch(id(), m, ann.uid, ben.uid, 3, GameType.portes, now()))
                wait(t("Approve")); shot("$language-approvals-join")
                compose.onNodeWithText(t("Approve")).performClick()
                compose.waitUntil(20_000) { repo.pendingCount() == 0 && match().waiting == null }
                it.onActivity { repo.offerMatchLink("tavliscore://match/$m") }
                annDoes(LogRound(id(), m, id(), ann.uid, 3, GameType.portes, 0, now()))
                wait(t("Approve")); shot("$language-approvals-point")
                compose.onNodeWithText(t("Later")).performClick()
                shot("$language-approvals-card")
                compose.onNodeWithText(t("Refuse")).performScrollTo().performClick()
                compose.waitUntil(20_000) { match().waiting?.closedAt != null }
                assertNull("asked on the match page, answered there", repo.run(LogRound(id(), m, id(), ben.uid, 1, GameType.portes, 0, now())))
                shot("$language-approvals-after")
                assertEquals(1, match().player2Score)
                compose.waitUntil(20_000) { repo.pendingCount() == 0 }
            }
            repo.signOutAndForget()
            // Ann's phone while she waits.
            runBlocking { repo.signIn(url, Credentials(ann.firstName!!, tag, password = "test-$tag")) }
            ActivityScenario.launch(MainActivity::class.java).use {
                it.onActivity { repo.offerMatchLink("tavliscore://match/$m") }
                compose.waitForIdle()
                assertNull(repo.run(LogRound(id(), m, id(), ann.uid, 2, GameType.portes, 1, now())))
                wait(t("Waiting for {0}", "")); shot("$language-approvals-waiting")
            }
            repo.signOutAndForget()
        }
    }
}
