package app.tavliscore

import app.tavliscore.data.Api
import app.tavliscore.data.ApiException
import app.tavliscore.data.Backup
import app.tavliscore.domain.Ops
import app.tavliscore.model.*
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import kotlinx.serialization.json.put
import java.util.UUID

/**
 * Runs the app's real sync code against a running Tavli server and checks the
 * server ends up exactly where the phone's own rules say it should.
 * Skipped unless TAVLI_TEST_SERVER, TAVLI_TEST_USER and TAVLI_TEST_PASS are set
 * (an admin account on a test server; it creates and then deletes its own data).
 */
class ServerCompatTest {
    private val url = System.getenv("TAVLI_TEST_SERVER")
    private val user = System.getenv("TAVLI_TEST_USER")
    private val pass = System.getenv("TAVLI_TEST_PASS")
    private fun id() = UUID.randomUUID().toString()
    private val min = 60_000L

    @Test
    fun `phone and server agree on a synced session, and offline data merges in`() {
        assumeTrue("no test server configured", url != null && user != null && pass != null)
        val url = url!!
        val (token, me) = Api(url).signIn(user!!, pass!!)
        val api = Api(url, token)
        assertEquals(Role.admin, me.role)
        val actor = Actor(me.uid, me.role)

        // Phone side: start from the server's data, record a session offline.
        val first = api.pull(0)
        var local = TavliData(first.users.associateBy { it.uid }, first.matches.associateBy { it.uid }, first.rounds.associateBy { it.uid })
        val tag = id().take(5)
        val a = id(); val b = id(); val m = id()
        val t0 = System.currentTimeMillis() - 20 * min
        val session = listOf(
            CreatePlayer(id(), a, "Kot A $tag"),
            CreatePlayer(id(), b, "Kot B $tag"),
            CreateMatch(id(), m, a, b, 3, GameType.portes, t0),
            LogRound(id(), m, id(), a, 1, GameType.portes, 0, t0 + 5 * min),
            SetPaused(id(), m, true, t0 + 6 * min),
            SetPaused(id(), m, false, t0 + 9 * min),
            SetNextGame(id(), m, GameType.plakoto),
            LogRound(id(), m, id(), b, 1, GameType.plakoto, 1, t0 + 12 * min),
            LogRound(id(), m, id(), a, 3, GameType.fevga, 2, t0 + 15 * min),
        )
        for (c in session) local = Ops.apply(local, actor, c)

        // Upload: every action accepted, in the format the server expects.
        val results = api.push(session, System.currentTimeMillis())
        assertTrue(results.joinToString { "${it.ok}:${it.error}" }, results.all { it.ok })

        // Download: the server reached the same state the phone computed.
        val after = api.pull(first.cursor)
        val server = after.matches.single { it.uid == m }
        val mine = local.matches.getValue(m)
        assertEquals(MatchStatus.completed, server.status)
        assertEquals(mine.status, server.status)
        assertEquals(mine.player1Score to mine.player2Score, server.player1Score to server.player2Score)
        assertEquals(mine.winnerUid, server.winnerUid)
        assertEquals(mine.durationSeconds, server.durationSeconds)
        val serverRounds = after.rounds.filter { it.matchUid == m }.sortedBy { it.roundNumber }
        assertEquals(local.roundsOf(m).map { it.uid to it.durationSeconds }, serverRounds.map { it.uid to it.durationSeconds })
        assertEquals(local.roundsOf(m).map { it.gameType }, serverRounds.map { it.gameType })

        // Offline mode data (no accounts at all) merges onto the server, once.
        var offline = TavliData()
        val oa = id(); val ob = id(); val om = id()
        val me0 = Actor.OFFLINE
        offline = Ops.apply(offline, me0, CreatePlayer(id(), oa, "Kot A $tag")) // same name as above: should match
        offline = Ops.apply(offline, me0, CreatePlayer(id(), ob, "Kot C $tag"))
        offline = Ops.apply(offline, me0, CreateMatch(id(), om, oa, ob, null, GameType.portes, t0))
        offline = Ops.apply(offline, me0, LogRound(id(), om, id(), ob, 2, GameType.portes, 0, t0 + 4 * min))
        offline = Ops.apply(offline, me0, FinishMatch(id(), om, t0 + 5 * min))
        val file = Backup.export(offline, emptyMap(), "test")
        val summary = api.mergeBackup(file)
        assertTrue(summary, summary.startsWith("Added 1 matches"))
        assertTrue(summary, api.mergeBackup(file).startsWith("Added 0 matches"))
        val merged = api.pull(after.cursor)
        val mm = merged.matches.single { it.uid == om }
        assertEquals(a, mm.player1Uid) // "Kot A" matched the server's player by name
        assertEquals(ob, mm.winnerUid)
        assertEquals(5 * 60, mm.durationSeconds) // finished 5 minutes after it started

        // Tidy up the test data.
        val cleanup = api.push(listOf(DeleteMatch(id(), m), DeleteMatch(id(), om)), System.currentTimeMillis())
        assertTrue(cleanup.all { it.ok })
    }

    @Test
    fun `admin panel manages people on the server`() {
        assumeTrue("no test server configured", url != null && user != null && pass != null)
        val url = url!!
        val (token, me) = Api(url).signIn(user!!, pass!!)
        val api = Api(url, token)
        val tag = id().take(5)
        fun person(name: String) = api.adminPanel().people.singleOrNull { it.name == name }

        // A login is created, can sign in, and shows its username only in the Admin Panel.
        api.admin("createUser") { put("name", ""); put("username", "kt$tag"); put("password", "pass-$tag-1"); put("role", "referee") }
        val ref = person("Kt$tag") ?: error("created person missing")
        assertEquals("kt$tag", ref.username)
        assertTrue(ref.hasLogin)
        assertEquals(Role.referee, ref.role)
        assertEquals(Role.referee, Api(url).signIn("kt$tag", "pass-$tag-1").second.role)

        // Server rules come back as messages.
        val dup = runCatching { api.admin("createUser") { put("name", "Kt$tag"); put("role", "player") } }.exceptionOrNull()
        assertTrue(dup?.message, dup is ApiException && dup.message!!.contains("already someone"))
        val self = runCatching { api.admin("deleteUser") { put("uid", me.uid) } }.exceptionOrNull()
        assertEquals("You cannot delete your own account.", self?.message)

        // Editing turns the login back into a plain player; merging folds a duplicate in.
        api.admin("updateUser") { put("uid", ref.uid); put("name", "Kot R $tag"); put("username", ""); put("password", ""); put("role", "player") }
        val plain = person("Kot R $tag") ?: error("renamed person missing")
        assertFalse(plain.hasLogin)
        api.admin("createUser") { put("name", "Kot D $tag"); put("role", "player") }
        val d = person("Kot D $tag")!!
        api.admin("mergePlayers") { put("fromUid", d.uid); put("intoUid", plain.uid) }
        assertNull(person("Kot D $tag"))
        api.admin("rebuildStats")

        // The server backup downloads with the app's token.
        assertTrue(api.downloadBackup().replace(" ", "").contains("\"format\":\"tavli-backup\""))

        api.admin("deleteUser") { put("uid", plain.uid) }
        assertNull(person("Kot R $tag"))

        // The deletion is in the server's history, and the app can undo it.
        val panel = api.adminPanel()
        val change = panel.changes.first()
        assertEquals("Deleted Kot R $tag", change.summary)
        api.admin("revertChange") { put("id", change.id) }
        assertNotNull(person("Kot R $tag"))
        assertNotNull(api.adminPanel().changes.first { it.id == change.id }.revertedAt)
        api.admin("deleteUser") { put("uid", plain.uid) }
        assertTrue(panel.backups.keep > 0)
    }
}
