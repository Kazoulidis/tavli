package app.tavliscore

import app.tavliscore.data.Api
import app.tavliscore.data.ApiException
import app.tavliscore.data.Backup
import app.tavliscore.data.Credentials
import app.tavliscore.data.NewAccount
import app.tavliscore.domain.*
import app.tavliscore.model.*
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import kotlinx.serialization.json.JsonObjectBuilder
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
    /** Letters only: it is used as a last name. */
    private fun letters() = id().filter { it.isDigit() }.take(6).map { 'a' + (it - '0') }.joinToString("")

    @Test
    fun `phone and server agree on a synced session, and offline data merges in`() {
        assumeTrue("no test server configured", url != null && user != null && pass != null)
        val url = url!!
        val (token, me) = Api(url).signIn(Credentials(username = user!!, password = pass!!))
        val api = Api(url, token)
        assertEquals(Role.admin, me.role)
        val actor = Actor(me.uid, me.role)

        // Phone side: start from the server's data, record a session offline.
        val first = api.pull(0)
        var local = TavliData(first.users.associateBy { it.uid }, first.matches.associateBy { it.uid }, first.rounds.associateBy { it.uid })
        val tag = letters()
        val a = id(); val b = id(); val m = id()
        val t0 = System.currentTimeMillis() - 20 * min
        val session = listOf(
            CreatePlayer(id(), a, "Kot A $tag", "Kot A", tag),
            CreatePlayer(id(), b, "Kot B $tag", "Kot B", tag),
            CreateMatch(id(), m, a, b, 3, GameType.portes, t0),
            LogRound(id(), m, id(), a, 1, GameType.portes, 0, t0 + 5 * min),
            SetPaused(id(), m, true, t0 + 6 * min),
            SetPaused(id(), m, false, t0 + 9 * min),
            SetNextGame(id(), m, GameType.plakoto),
            LogRound(id(), m, id(), b, 1, GameType.plakoto, 1, t0 + 12 * min),
            LogRound(id(), m, id(), a, 3, GameType.fevga, 2, t0 + 15 * min),
        )
        for (c in session) local = Ops.apply(local, actor, c)
        val kot = Names.clean("Kot A", tag)

        // Upload: every action accepted, in the format the server expects.
        val results = api.push(session, System.currentTimeMillis())
        assertTrue(results.joinToString { "${it.ok}:${it.error}" }, results.all { it.ok })

        // Download: the server reached the same state the phone computed.
        val after = api.pull(first.cursor)
        val server = after.matches.single { it.uid == m }
        val mine = local.matches.getValue(m)
        val added = after.users.single { it.uid == a }
        assertEquals(kot.shown to Names.username("Kot A"), added.name to added.username)
        assertNull("a private last name stays on the server", added.lastName)
        assertTrue("the admin who added them sees the mark", added.needsAccount && added.mayInvite && added.number != null)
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
    fun `phone and server agree on every step of a match with approvals`() {
        assumeTrue("no test server configured", url != null && user != null && pass != null)
        val url = url!!
        val admin = Api(url, Api(url).signIn(Credentials(username = user!!, password = pass!!)).first)
        val tag = letters()
        class Phone(val api: Api, val me: Player)
        fun phone(first: String): Phone {
            admin.admin("createUser") { put("firstName", first); put("lastName", tag); put("password", "test-$tag"); put("role", "player") }
            val (token, me) = Api(url).signIn(Credentials(first, tag, password = "test-$tag"))
            return Phone(Api(url, token), me)
        }
        val ann = phone("Apann"); val ben = phone("Apben")
        ann.api.saveApprovals(ApprovalChoices(askMatch = true))
        ben.api.saveApprovals(ApprovalChoices(askJoin = true, askFinal = true, askPoints = true))

        val first = ann.api.pull(0)
        assertTrue(ben.api.pull(0).me.choices.let { it.askJoin && it.askFinal && it.askPoints && !it.askMatch })
        var local = TavliData(first.users.associateBy { it.uid }, first.matches.associateBy { it.uid }, first.rounds.associateBy { it.uid })
        val m = id()
        fun now() = System.currentTimeMillis()
        fun seen(x: Match) = listOf(
            x.status, x.player1Score, x.player2Score, x.roundsPlayed, x.winnerUid, x.pausedAt != null, x.nextGameType, x.inTurn,
            x.player1AskPoints, x.player2AskPoints, x.player1AskFinal, x.player2AskFinal,
            x.waiting?.run { listOf(id, kind, byUid, askUids.sorted(), winnerUid, points, gameType, roundUid, ends, closedAt != null, refusedByUid) },
        )
        fun step(p: Phone, c: Command) {
            local = Ops.apply(local, Actor(p.me.uid, p.me.role), c)
            val r = p.api.push(listOf(c), now()).single()
            assertTrue("$c: ${r.error}", r.ok)
            val server = p.api.pull(0).matches.single { it.uid == m }
            assertEquals("after $c", seen(local.matches.getValue(m)), seen(server))
        }
        fun answer(yes: Boolean) = AnswerWaiting(id(), m, local.matches.getValue(m).waiting!!.id, yes, now())
        fun point(winner: Phone, n: Int) = LogRound(id(), m, id(), winner.me.uid, n, GameType.plakoto, local.matches.getValue(m).roundsPlayed, now())

        step(ann, CreateMatch(id(), m, ann.me.uid, ben.me.uid, 4, GameType.portes, now(), inTurn = true))
        assertTrue(local.matches.getValue(m).notStarted)
        step(ben, answer(true))
        step(ann, point(ann, 2)); step(ben, answer(false))
        step(ann, point(ann, 2)); step(ben, answer(true))
        assertEquals("the next game in turn", GameType.fevga, local.matches.getValue(m).nextGameType)
        step(ann, SetNextGame(id(), m, GameType.portes)); step(ben, SetNextGame(id(), m, GameType.fevga, inTurn = false)); step(ben, SetNextGame(id(), m, GameType.fevga, inTurn = true))
        step(ann, point(ben, 1)) // against Ann herself, who enters it
        step(ben, point(ben, 1)); step(ben, CancelWaiting(id(), m, local.matches.getValue(m).waiting!!.id, now()))
        step(ben, point(ben, 1)); step(ann, answer(true))
        step(ben, UndoLastRound(id(), m, 3, now()))
        step(ann, UpdateRound(id(), local.roundsOf(m).first().uid, ann.me.uid, 3, GameType.fevga)); step(ben, answer(true))
        step(ann, DeleteRound(id(), local.roundsOf(m).last().uid)); step(ben, answer(false))
        step(ann, FinishMatch(id(), m, now())); step(ben, answer(false))
        step(ann, point(ann, 1)); step(ben, answer(true))
        assertEquals(MatchStatus.completed, local.matches.getValue(m).status)
        step(ann, UndoLastRound(id(), m, 3, now()))
        assertEquals(MatchStatus.active, local.matches.getValue(m).status)
        assertTrue(admin.push(listOf(DeleteMatch(id(), m)), now()).single().ok)
        for (p in listOf(ann, ben)) admin.admin("deleteUser") { put("uid", p.me.uid) }
    }

    @Test
    fun `admin panel manages people on the server`() {
        assumeTrue("no test server configured", url != null && user != null && pass != null)
        val url = url!!
        val (token, me) = Api(url).signIn(Credentials(username = user!!, password = pass!!))
        val api = Api(url, token)
        val tag = letters()
        fun person(first: String) = api.adminPanel().people.singleOrNull { it.fullName == "$first $tag" }
        fun JsonObjectBuilder.names(first: String) { put("firstName", first); put("lastName", tag) }

        // Someone with an account can sign in, by name or by username and number.
        api.admin("createUser") { names("Ref"); put("password", "pass-$tag-1"); put("role", "referee") }
        val ref = person("Ref") ?: error("created person missing")
        assertEquals("ref", ref.username)
        assertTrue(ref.hasLogin && !ref.needsNames)
        assertEquals(Role.referee, ref.role)
        assertEquals(ref.uid, Api(url).signIn(Credentials("ref", tag.uppercase(), password = "pass-$tag-1")).second.uid)
        assertEquals(ref.number, Api(url).signIn(Credentials(username = ref.tag, password = "pass-$tag-1")).second.number)

        // A namesake with the same password: the server asks for the number, and nothing else.
        api.admin("createUser") { names("Ref"); put("password", "pass-$tag-1"); put("role", "player") }
        val twin = api.adminPanel().people.single { it.fullName == "Ref $tag" && it.uid != ref.uid }
        val unclear = assertThrows(ApiException::class.java) { Api(url).signIn(Credentials("Ref", tag, password = "pass-$tag-1")) }
        assertTrue(unclear.needNumber)
        assertEquals(twin.uid, Api(url).signIn(Credentials("Ref", tag, number = "${twin.number}", password = "pass-$tag-1")).second.uid)
        api.admin("deleteUser") { put("uid", twin.uid) }

        // Server rules come back as messages.
        val noLast = runCatching { api.admin("createUser") { put("firstName", "Ref"); put("lastName", ""); put("role", "player") } }.exceptionOrNull()
        assertEquals("Enter both a first and a last name.", noLast?.message)
        val self = runCatching { api.admin("deleteUser") { put("uid", me.uid) } }.exceptionOrNull()
        assertEquals("You cannot delete your own account.", self?.message)

        // A reset link and an invite come with an address and a QR code; an invite is used from the app.
        val (reset, now) = api.resetLink(ref.uid)
        assertTrue(reset.url, reset.url.startsWith("$url/reset?token=") && reset.expiresAt - now in 15 * min - 1_000..15 * min + 1_000)
        assertTrue(reset.qr.size >= 21 && reset.qr.all { it.length == reset.qr.size })
        api.admin("updateUser") { put("uid", ref.uid); names("Kot R"); put("role", "player"); put("removeLogin", true) }
        val plain = person("Kot R") ?: error("renamed person missing")
        assertFalse(plain.hasLogin)
        assertTrue(plain.needsAccount)
        val invite = api.makeInvite(plain.uid, Role.player, null)
        assertTrue(invite.open.any { it.id == invite.link!!.id })
        val invited = invite.link!!.url.substringAfter("invite=")
        val offer = Api(url).lookAtInvite(invited)
        assertEquals(listOf("Kot R", tag, true), listOf(offer.firstName, offer.lastName, offer.forPlayer))
        val (joinedToken, joined) = Api(url).join(NewAccount("Kot R", tag, "pass-$tag-2", "pass-$tag-2"), invited, offer.ticket)
        assertEquals(plain.uid, joined.uid)
        assertEquals(410, assertThrows(ApiException::class.java) { Api(url).lookAtInvite(invited) }.status)
        Api(url, joinedToken).saveNames("Kot R", tag, true)
        assertTrue(api.pull(0).users.single { it.uid == plain.uid }.let { it.lastName == tag && it.hasLogin && !it.mayInvite })
        api.admin("updateUser") { put("uid", plain.uid); names("Kot R"); put("role", "player"); put("removeLogin", true) }

        // Merging folds a duplicate in.
        api.admin("createUser") { names("Kot D"); put("role", "player") }
        val d = person("Kot D")!!
        api.admin("mergePlayers") { put("fromUid", d.uid); put("intoUid", plain.uid) }
        assertNull(person("Kot D"))
        api.admin("rebuildStats")

        // The server backup downloads with the app's token.
        assertTrue(api.downloadBackup().replace(" ", "").contains("\"format\":\"tavli-backup\""))

        api.admin("deleteUser") { put("uid", plain.uid) }
        assertNull(person("Kot R"))

        // The deletion is in the server's history, and the app can undo it.
        val panel = api.adminPanel()
        val change = panel.changes.first()
        assertEquals("Deleted Kot R $tag", change.summary)
        api.admin("revertChange") { put("id", change.id) }
        assertNotNull(person("Kot R"))
        assertNotNull(api.adminPanel().changes.first { it.id == change.id }.revertedAt)
        api.admin("deleteUser") { put("uid", plain.uid) }
        assertTrue(panel.backups.keep > 0)
    }
}
