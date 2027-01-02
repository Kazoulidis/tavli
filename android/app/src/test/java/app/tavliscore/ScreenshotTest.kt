package app.tavliscore

import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.tavliscore.data.AppUpdates
import app.tavliscore.data.Mode
import app.tavliscore.data.Repository
import app.tavliscore.domain.LiveAlerts
import app.tavliscore.domain.Stats
import app.tavliscore.domain.TimeRange
import app.tavliscore.domain.plural
import app.tavliscore.domain.t
import app.tavliscore.ui.PickProblem
import app.tavliscore.ui.PlayerPick
import app.tavliscore.ui.ResultCard
import app.tavliscore.ui.resolveBoth
import app.tavliscore.model.CreateMatch
import app.tavliscore.model.CreatePlayer
import app.tavliscore.model.FinishMatch
import app.tavliscore.model.GameType
import app.tavliscore.model.Match
import app.tavliscore.model.MatchStatus
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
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
        repo.useOffline()
        repo.replaceOfflineData(SampleData.build(), emptyMap())
        repo.setDark(dark)
        repo.setLanguage(if (greek) "el" else "en")
        repo.setSound(false)
        repo.range.value = TimeRange.all; repo.rivalRange.value = TimeRange.all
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
        tap(t("Players")); tap("Eleni D."); shot("3-player"); back()
        tap(t("Head-to-Head")); tap("Nikos P.", substring = true); shot("4-head-to-head"); back()
        tap(t("Matches")); shot("5-history")
        compose.onNodeWithContentDescription(t("Settings")).performClick()
        shot("6-settings")
        app.repository.setAlerts { LiveAlerts(on = true, all = false).withPair(uid("Nikos P."), uid("Maria K."), true) }
        tap(t("Choose matches")); shot("7-notifications")
        compose.onNode(hasText(t("Add rivalry")) and hasClickAction()).performScrollTo()
        shot("8-notifications-rivalries")
        app.repository.setAlerts { LiveAlerts() }
        back(); back()
        val done = finishLiveMatch()
        scenario!!.onActivity { app.repository.offerMatchLink("tavliscore://match/${done.uid}") }
        shot("9-finished-match")
        back()
        compose.onNodeWithContentDescription(t("New Match")).performClick()
        tap(t("Choose a player…")); shot("11-choose-player")
        tap(t("Search players")); shot("12-search-player")
        back()
        app.repository.foundVersion("99.0.0")
        compose.onNodeWithContentDescription(t("Settings: a new version is available")).performClick()
        shot("10-new-version")
    }

    /** What a new phone shows before anything else. */
    private fun firstRun(name: String, greek: Boolean = false, fontScale: Float = 1f) {
        folder = "src/test/screenshots/$name"
        val repo = app.repository
        repo.setDark(false); repo.setLanguage(if (greek) "el" else "en")
        repo.forgetModeForTests()
        RuntimeEnvironment.setFontScale(fontScale)
        scenario = ActivityScenario.launch(MainActivity::class.java)
        shot("13-first-run")
        tap(t("Connect")); shot("14-sign-in")
        tap(t("Use an invite")); shot("15-invite")
        back()
        tap(t("Use this phone only"))
        assertEquals(Mode.offline, repo.mode)
        compose.onNodeWithContentDescription(t("New Match")).assertExists()
    }

    @Test fun firstRunLight() = firstRun("light")

    @Config(qualifiers = NARROW)
    @Test fun firstRunGreekNarrowLargeText() = firstRun("greek-narrow-large-text", greek = true, fontScale = 1.3f)

    /** Ratings from few matches have a question mark, with a line that says why. */
    private fun newPlayers(name: String, greek: Boolean = false, fontScale: Float = 1f) {
        open(name, greek = greek, fontScale = fontScale)
        val all = SampleData.build()
        val kept = all.matches.values.filter { it.status == MatchStatus.completed }.sortedBy { it.endedAt }.take(24).associateBy { it.uid }
        app.repository.replaceOfflineData(all.copy(matches = kept, rounds = all.rounds.filterValues { it.matchUid in kept }), emptyMap())
        compose.waitForIdle()
        // Ratings are worked out in the background, which waitForIdle does not wait for.
        fun appears(text: String) = compose.waitUntil(20_000) { compose.onAllNodes(hasText(text)).fetchSemanticsNodes().isNotEmpty() }
        val why = t("? Fewer than {0} matches, so this rating can still change a lot.", 10)
        appears(why)
        compose.onNode(hasText(why)).performScrollTo()
        shot("16-new-players")
        // The rivalries have a period of their own; the made-up club last played in November.
        compose.onAllNodes(hasText(t("This month")) and hasClickAction()).onLast().performScrollTo().performClick()
        appears(t("No finished matches {0}.", t("This month").lowercase()))
        assertEquals(TimeRange.all to TimeRange.month, app.repository.range.value to app.repository.rivalRange.value)
    }

    @Test fun newPlayersLight() = newPlayers("light")

    @Config(qualifiers = NARROW)
    @Test fun newPlayersGreekNarrowLargeText() = newPlayers("greek-narrow-large-text", greek = true, fontScale = 1.3f)

    /** Match History, Players and Head-to-Head find people as New Match does. */
    private fun searching(name: String, greek: Boolean = false, fontScale: Float = 1f) {
        open(name, greek = greek, fontScale = fontScale)
        fun type(label: String, text: String) = compose.onNode(hasText(label) and androidx.compose.ui.test.hasSetTextAction()).run { performScrollTo(); performTextReplacement(text) }

        tap(t("Matches")); tap(t("All players")); shot("17-history-players")
        val everyone = app.repository.data.value.matches.size
        val hers = app.repository.data.value.matches.values.count { uid("Eleni D.") in listOf(it.player1Uid, it.player2Uid) }
        fun counted(n: Int) = compose.onNodeWithText(plural(n, "match", "matches")).assertExists()
        counted(everyone)
        tap(t("Search players")); type(t("First name"), "ele"); tap("Eleni D."); counted(hers)
        tap("Eleni D."); tap(t("All players")); counted(everyone)

        tap(t("Players")); tap(t("Choose a player…")); shot("18-players-menu")
        tap(t("Search players")); type(t("First name"), "zz"); compose.onNodeWithText(t("Nobody found.")).assertExists()
        type(t("First name"), "ko"); tap("Kostas R.")
        compose.onNodeWithText(t("Choose a player…")).assertDoesNotExist() // on the profile now
        back(); compose.onNodeWithText(t("Choose a player…")).assertExists()

        tap(t("Head-to-Head"))
        tap(t("Player…")); tap(t("Search players")); type(t("Last name"), "p"); shot("19-compare-search")
        compose.onAllNodes(hasText("Nikos P.") and hasText(t("Search players")).not() and hasClickAction()).onFirst().performScrollTo().performClick()
        // One player picked leaves their pairings, two leave theirs together, and "All players" clears a side.
        fun cards(n: Int, of: String) = assertEquals(n + 1, compose.onAllNodes(hasText(of) and hasClickAction()).fetchSemanticsNodes().size)
        fun pairsOf(name: String) = Stats.pairs(app.repository.data.value).count { name in listOf(it.a.name, it.b.name) }
        compose.waitForIdle(); cards(pairsOf("Nikos P."), "Nikos P.")
        shot("20-compare-picked")
        tap(t("Player…")); tap("Eleni D."); cards(1, "Eleni D."); cards(1, "Nikos P.")
        tap("Nikos P."); tap(t("All players")); cards(pairsOf("Eleni D."), "Eleni D.")

        app.repository.setAlerts { LiveAlerts(on = true, all = false) }
        compose.onNodeWithContentDescription(t("Settings")).performClick()
        tap(t("Choose matches")); tap(t("Player…")); shot("21-add-rivalry")
        for (who in listOf("Nikos P.", "Eleni D.")) {
            compose.onAllNodes(hasText(who) and hasClickAction()).onLast().performScrollTo().performClick(); compose.waitForIdle()
            if (who == "Nikos P.") tap(t("Player…"))
        }
        tap(t("Add rivalry"))
        assertEquals(setOf(LiveAlerts.pairKey(uid("Nikos P."), uid("Eleni D."))), app.repository.settings.value.alerts.pairs.toSet())
        back()

        // Merging asks first: Cancel changes nothing and keeps the choice, Merge moves the matches.
        val repo = app.repository
        val (dup, live) = repo.newId() to repo.newId()
        assertNull(repo.run(CreatePlayer(repo.newId(), dup, "Zoe Z.")))
        assertNull(repo.run(CreateMatch(repo.newId(), live, dup, uid("Nikos P."), null, GameType.portes, System.currentTimeMillis())))
        compose.waitForIdle()
        fun pick(who: String) {
            compose.onAllNodes(hasText(t("Player…")) and hasClickAction()).onFirst().performScrollTo().performClick(); compose.waitForIdle()
            compose.onAllNodes(hasText(who) and hasClickAction()).onLast().performScrollTo().performClick(); compose.waitForIdle()
        }
        fun merge(from: String, into: String, answer: String) {
            tap(t("Merge")); compose.onNodeWithText(t("Merge {0} into {1}?", from, into)).assertExists()
            compose.onNode(hasText(answer) and hasClickAction() and hasAnyAncestor(isDialog())).performClick(); compose.waitForIdle()
        }
        pick("Zoe Z."); pick("Maria K.")
        merge("Zoe Z.", "Maria K.", t("Cancel")); assertTrue(dup in repo.data.value.players)
        merge("Zoe Z.", "Maria K.", t("Merge"))
        repo.data.value.let { d ->
            assertFalse(dup in d.players)
            assertEquals(everyone + 1, d.matches.size)
            assertTrue(uid("Maria K.") in d.matches.getValue(live).let { listOf(it.player1Uid, it.player2Uid) })
        }
        // People who have met are two people: refused, with the reason on the page.
        val before = repo.data.value
        pick("Kostas R."); pick("Maria K."); merge("Kostas R.", "Maria K.", t("Merge"))
        assertEquals(before, repo.data.value)
        compose.onNodeWithText(t("Kostas R. and Maria K. have played each other; delete those matches first.")).assertExists()
    }

    @Test fun searchingLight() = searching("light")

    @Config(qualifiers = NARROW)
    @Test fun searchingGreekNarrowLargeText() = searching("greek-narrow-large-text", greek = true, fontScale = 1.3f)

    @Test fun anInviteLinkOpensTheInvitePage() {
        val repo = app.repository
        assertFalse(repo.offerConnectLink("https://tavli.example.com/players"))
        assertFalse(repo.offerConnectLink("tavliscore://join?server=https%3A%2F%2Ftavli.example.com"))
        for (link in listOf("https://tavli.example.com/join?invite=abc-DEF_123", " tavliscore://join?server=https%3A%2F%2Ftavli.example.com&invite=abc-DEF_123")) {
            assertTrue(link, repo.offerConnectLink(link))
            assertEquals(Repository.ConnectLink("https://tavli.example.com", null, "abc-DEF_123"), repo.connectLink.value)
        }
        repo.clearConnectLink()
    }

    @Test fun aNewPlayerNeedsBothNamesAndANamesakeIsAskedAbout() {
        open("light")
        val repo = app.repository
        val before = repo.data.value.players.size
        fun type(label: String, text: String) = compose.onNode(hasText(label) and androidx.compose.ui.test.hasSetTextAction()).run { performScrollTo(); performTextReplacement(text) }
        repo.run(FinishMatch(repo.newId(), repo.data.value.matches.values.single { it.status == MatchStatus.active }.uid, repo.now()))
        compose.onNodeWithContentDescription(t("New Match")).performClick()
        tap(t("Choose a player…")); tap("Maria K.")
        tap(t("Choose a player…")); tap(t("+ New player"))
        type(t("First name"), "Nikos")
        tap(t("Start match"))
        compose.onNodeWithText("Enter both a first and a last name.").assertExists()
        type(t("Last name"), "Papas")
        // The same new name on both sides adds nobody.
        val twice = listOf(PlayerPick(), PlayerPick()).onEach { it.startNew(); it.type("Anna", "Rossi") }
        val refused = assertThrows(PickProblem::class.java) { resolveBoth(repo, twice[0], twice[1]) }
        assertEquals(t("Pick two different players."), refused.message)
        assertEquals(before, repo.data.value.players.size)
        tap(t("Start match"))
        compose.onNodeWithText(t("Someone with that name is already here. Is it the same person?")).assertExists()
        assertEquals(before, repo.data.value.players.size)
        tap(t("No, someone new")); tap(t("Start match"))
        assertEquals(before + 1, repo.data.value.players.size)
        assertEquals(2, repo.data.value.players.values.count { it.wholeName == "Nikos Papas" })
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

    @Config(qualifiers = NARROW)
    @Test fun titleIconsStayInOnePlaceOnEveryTab() {
        open("light")
        val tops = listOf("Home", "Matches", "Players", "Head-to-Head").associateWith {
            tap(t(it))
            compose.onNodeWithContentDescription(t("Settings")).fetchSemanticsNode().boundsInRoot.top
        }
        assertEquals("$tops", 1, tops.values.toSet().size)
    }

    @Test fun lookingForANewVersionNow() {
        open("light")
        val repo = app.repository
        repo.setUpdates(false) // the button works with the daily check off
        compose.onNodeWithContentDescription(t("Settings")).performClick()
        fun check(answer: () -> String?, says: String) {
            repo.latestVersion = answer
            tap(t("Check now"))
            compose.waitUntil(5_000) { compose.onAllNodes(hasText(says)).fetchSemanticsNodes().isNotEmpty() }
        }
        try {
            check({ BuildConfig.VERSION_NAME }, t("You have the newest version ({0}).", BuildConfig.VERSION_NAME))
            check({ throw java.io.IOException("no signal") }, t("GitHub did not answer. Check your connection and try again in a while."))
            compose.onNodeWithText(t("Download")).assertDoesNotExist()
            check({ "99.0.0" }, t("Version {0} is available", "99.0.0"))
            compose.onNodeWithText(t("Download")).assertExists()
        } finally {
            repo.latestVersion = AppUpdates::latest
        }
    }

    /** Table mode, upright and sideways, and the picture of the result. */
    private fun atTheTable(name: String, dark: Boolean = false, greek: Boolean = false, fontScale: Float = 1f) {
        open(name, dark, greek, fontScale)
        val repo = app.repository
        fun live() = repo.data.value.matches.values.single { it.status == MatchStatus.active }
        scenario!!.onActivity { repo.offerMatchLink("tavliscore://match/${live().uid}") }
        tap(t("Play the games in turn"))
        assertTrue(live().inTurn)
        tap(t("Table mode")); shot("22-table")
        compose.onNodeWithContentDescription(t("New Match")).assertDoesNotExist() // no tabs here

        // Two taps of one hand are one round.
        val before = live()
        val half = compose.onNode(hasText(repo.data.value.playerName(before.player1Uid)) and hasClickAction())
        half.performClick(); half.performClick(); compose.waitForIdle()
        assertEquals(before.roundsPlayed + 1 to before.player1Score + 1, live().roundsPlayed to live().player1Score)
        assertEquals("the next game in turn", before.nextGameType.next, live().nextGameType)
        compose.onNodeWithContentDescription(t("Undo last round")).performClick(); compose.waitForIdle()
        assertEquals(before.roundsPlayed to before.nextGameType, live().roundsPlayed to live().nextGameType)
        compose.onNodeWithContentDescription(t("Pause")).performClick(); compose.waitForIdle()
        assertTrue(live().pausedAt != null)
        compose.onNodeWithContentDescription(t("Resume")).performClick(); compose.waitForIdle()
        compose.onNodeWithContentDescription(t("Leave table mode")).performClick(); compose.waitForIdle()
        compose.onNodeWithContentDescription(t("New Match")).assertExists()

        val done = finishLiveMatch()
        compose.waitForIdle()
        compose.onNode(hasText(t("Share result")) and hasClickAction()).performScrollTo()
        ResultCard.draw(repo.data.value, done) { null }.captureRoboImage("$folder/24-result-picture.png", options)
        if (greek) return
        // The picture lies in the one folder that may be shared, and goes to the share menu.
        var file: java.io.File? = null
        val real = ResultCard.uriFor
        ResultCard.uriFor = { context, f ->
            val strategy = androidx.core.content.FileProvider::class.java.declaredMethods.first { it.name == "getPathStrategy" }
                .apply { isAccessible = true }.invoke(null, context, context.packageName + ".files", 0)
            val roots = strategy.javaClass.getDeclaredField("mRoots").apply { isAccessible = true }.get(strategy) as Map<*, *>
            // Within the app's own folder, which is another one in every test while FileProvider remembers the first.
            fun inside(x: Any?) = (x as java.io.File).let { "${it.parentFile!!.name}/${it.name}" }
            assertEquals(mapOf<Any?, String>("shared" to "cache/shared"), roots.mapValues { inside(it.value) })
            assertEquals("cache/shared", inside(f.parentFile))
            file = f
            android.net.Uri.parse("content://test/${f.name}")
        }
        try {
            tap(t("Share result"))
            val shadow = org.robolectric.Shadows.shadowOf(app)
            var sent: android.content.Intent? = null
            compose.waitUntil(20_000) {
                org.robolectric.shadows.ShadowLog.getLogsForTag("TavliShare").firstOrNull()?.let { throw AssertionError("not shared", it.throwable) }
                shadow.nextStartedActivity?.let { sent = it }
                sent != null
            }
            @Suppress("DEPRECATION") val picture = sent!!.getParcelableExtra<android.content.Intent>(android.content.Intent.EXTRA_INTENT)!!
            assertEquals("image/png", picture.type)
            assertTrue(picture.flags and android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
            assertTrue(file!!.length() > 10_000)
        } finally {
            ResultCard.uriFor = real
        }
    }

    @Test fun tableLight() = atTheTable("light")

    @Test fun tableDark() = atTheTable("dark", dark = true)

    @Config(qualifiers = NARROW)
    @Test fun tableGreekNarrowLargeText() = atTheTable("greek-narrow-large-text", greek = true, fontScale = 1.3f)

    @Config(qualifiers = "w780dp-h360dp-land-xxhdpi")
    @Test fun tableSideways() {
        open("light")
        scenario!!.onActivity { app.repository.offerMatchLink("tavliscore://match/${app.repository.data.value.matches.values.single { m -> m.status == MatchStatus.active }.uid}") }
        tap(t("Table mode")); shot("23-table-sideways")
    }

    @Test fun aRematchStaysInTableMode() {
        open("light")
        val repo = app.repository
        val first = repo.data.value.matches.values.single { it.status == MatchStatus.active }
        scenario!!.onActivity { repo.offerMatchLink("tavliscore://match/${first.uid}") }
        tap(t("Table mode"))
        compose.onNodeWithText(t("Rematch")).assertDoesNotExist()
        fun top(name: String) = compose.onNode(hasText(name), useUnmergedTree = true).fetchSemanticsNode().boundsInRoot.top
        fun nearest() = listOf(first.player1Uid, first.player2Uid).map(repo.data.value::playerName).maxBy(::top)
        val before = nearest()
        compose.onNodeWithContentDescription(t("Swap sides")).performClick(); compose.waitForIdle()
        val near = nearest()
        assertTrue(near != before)
        finishLiveMatch(); compose.waitForIdle(); shot("26-table-finished")
        tap(t("Rematch"))
        val next = repo.data.value.matches.values.single { it.status == MatchStatus.active }
        assertEquals("everyone keeps their place", near, nearest())
        compose.onNodeWithContentDescription(t("Pause")).assertExists()
        // Leaving opens the new match, and Back from there does not pass the old one.
        compose.onNodeWithContentDescription(t("Leave table mode")).performClick(); compose.waitForIdle()
        compose.onNodeWithText(t("Table mode")).assertExists()
        assertEquals(0, next.roundsPlayed)
        compose.onNodeWithText(t("Rematch")).assertDoesNotExist()
        back()
        compose.onNodeWithText(t("Rematch")).assertDoesNotExist()
        compose.onNodeWithContentDescription(t("New Match")).assertExists()
    }

    @Test fun theHomeScreensNewMatchOpensNewMatch() {
        open("light")
        scenario!!.onActivity { assertTrue(app.repository.offerNewMatchLink("tavliscore://new")) }
        compose.waitForIdle()
        compose.onNodeWithText(t("Play the games in turn")).assertExists()
        assertFalse(app.repository.newMatchAsked.value)
        assertFalse(app.repository.offerNewMatchLink("tavliscore://newer"))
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
