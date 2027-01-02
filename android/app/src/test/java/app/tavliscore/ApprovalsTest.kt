package app.tavliscore

import app.tavliscore.domain.*
import app.tavliscore.model.*
import org.junit.Assert.*
import org.junit.Test
import java.util.UUID

/** Approvals by the phone's own rules; ServerCompatTest checks that the server agrees. */
class ApprovalsTest {
    private val t0 = 1_800_000_000_000L
    private val min = 60_000L
    private fun id() = UUID.randomUUID().toString()
    private val m = id()

    private var d = TavliData()
    private fun people(ann: ApprovalChoices, ben: ApprovalChoices) {
        fun person(uid: String, c: ApprovalChoices) =
            Player(uid, uid, hasLogin = true, askJoin = c.askJoin, askFinal = c.askFinal, askPoints = c.askPoints, askMatch = c.askMatch)
        d = TavliData(players = listOf(person("Ann", ann), person("Ben", ben)).associateBy { it.uid })
    }

    private fun run(who: String, c: Command, role: Role = Role.player) { d = Ops.apply(d, Actor(who, role), c) }
    private fun refused(who: String, c: Command) = assertThrows(DomainException::class.java) { run(who, c) }.message!!
    private val match get() = d.matches.getValue(m)
    private val score get() = match.player1Score to match.player2Score
    private fun start(who: String, target: Int? = null) = run(who, CreateMatch(id(), m, "Ann", "Ben", target, GameType.portes, t0))
    private fun point(winner: String, points: Int, at: Long) = LogRound(id(), m, id(), winner, points, GameType.portes, match.roundsPlayed, at)
    private fun answer(yes: Boolean, at: Long, asAdmin: Boolean = false) = AnswerWaiting(id(), m, match.waiting!!.id, yes, at, asAdmin)

    @Test
    fun `rules follow the opponent only when asked to`() {
        val points = ApprovalChoices(askPoints = true)
        val same = ApprovalChoices(askMatch = true)
        assertEquals(ApprovalRules(points = false, final = false), rulesFor(ApprovalChoices(), points))
        assertEquals(ApprovalRules(points = true, final = false), rulesFor(same, points))
        assertEquals(ApprovalRules(points = false, final = false), rulesFor(same, same))
        people(points, same)
        d = d.copy(players = d.players.mapValues { it.value.copy(hasLogin = false) })
        start("Ann")
        assertFalse("nobody without an account is asked", match.player1AskPoints || match.player2AskPoints)
    }

    @Test
    fun `joining - the clock starts with the yes, and nothing is played before`() {
        people(ApprovalChoices(), ApprovalChoices(askJoin = true))
        start("Ann", 3)
        assertTrue(match.notStarted)
        assertEquals(emptyList<Match>(), Stats.matches(d))
        assertEquals(listOf(match), questionsFor(d, "Ben"))
        assertEquals(emptyList<Match>(), questionsFor(d, "Ann"))
        assertEquals("Something in this match is still waiting for an answer.", refused("Ann", point("Ann", 1, t0 + min)))
        assertEquals("This question is for someone else.", refused("Ann", answer(true, t0 + min)))
        assertSame("the server decides when a request lapses", d, Ops.expireStale(d, t0 + 24 * 60 * min))
        run("Ben", answer(true, t0 + 4 * min))
        assertEquals(1, Stats.matches(d).size)
        assertEquals(t0 + 4 * min, match.startedAt)
        assertEquals(min, matchElapsedMs(match, t0 + 5 * min))
    }

    @Test
    fun `joining - a no is told to whoever asked, and then the match is gone`() {
        people(ApprovalChoices(), ApprovalChoices(askJoin = true))
        start("Ann")
        run("Ben", answer(false, t0 + min))
        assertEquals("This match did not start.", refused("Ann", point("Ann", 1, t0 + 2 * min)))
        assertEquals(listOf(match), questionsFor(d, "Ann"))
        assertEquals("Ben did not approve: Ann vs Ben", questionText(d, match)!!.closed)
        run("Ann", CancelWaiting(id(), m, match.waiting!!.id, t0 + 2 * min))
        assertNull(d.matches[m])
    }

    @Test
    fun `a point waits, the next round's clock runs, and a pause meanwhile counts for that one`() {
        people(ApprovalChoices(), ApprovalChoices(askPoints = true))
        start("Ann")
        run("Ann", point("Ann", 2, t0 + 5 * min))
        assertEquals(0 to 0, score)
        assertEquals(2, match.playingRound)
        assertEquals(min, playingMs(match, t0 + 6 * min))
        run("Ann", SetPaused(id(), m, true, t0 + 6 * min))
        run("Ann", SetPaused(id(), m, false, t0 + 9 * min))
        run("Ben", answer(true, t0 + 10 * min))
        assertEquals(2 to 0, score)
        assertEquals(5 * 60, d.roundsOf(m).single().durationSeconds)
        assertEquals(2 * min, roundElapsedMs(match, t0 + 10 * min))
        // A yes of his own, and points in his favour, need no question.
        run("Ben", point("Ann", 1, t0 + 11 * min))
        run("Ann", point("Ben", 1, t0 + 12 * min))
        assertEquals(3 to 1, score)
        run("Ann", UndoLastRound(id(), m, 3, t0 + 13 * min))
        assertEquals("Take back +1 from Ben?", questionText(d, match)!!.title)
        assertEquals(3 to 0, questionText(d, match)!!.score)
        run("Ben", answer(false, t0 + 14 * min))
        assertEquals(3 to 1, score)
        assertEquals("Ben did not approve: take back +1 from Ben", questionText(d, match)!!.closed)
    }

    @Test
    fun `the last point and the final score are one question, and a no lets play go on`() {
        people(ApprovalChoices(askMatch = true), ApprovalChoices(askFinal = true, askPoints = true))
        start("Ann", 2)
        assertTrue(match.player1AskFinal && match.player1AskPoints)
        run("Ann", point("Ann", 2, t0 + 5 * min))
        assertTrue(match.waiting!!.ends)
        assertEquals("the board's clock stops", 5 * min, matchElapsedMs(match, t0 + 30 * min))
        run("Ben", answer(false, t0 + 10 * min))
        assertEquals("the wait counts as a pause", 5 * min, matchElapsedMs(match, t0 + 10 * min))
        run("Ann", point("Ann", 2, t0 + 11 * min))
        run("Ben", answer(true, t0 + 20 * min))
        assertEquals(MatchStatus.completed, match.status)
        assertEquals("Ann", match.winnerUid)
        assertEquals(6 * 60, match.durationSeconds)
        assertNull(match.waiting)
    }

    @Test
    fun `a match taken up again goes by what its players choose now`() {
        people(ApprovalChoices(), ApprovalChoices())
        start("Ann")
        run("Ann", point("Ann", 1, t0 + 5 * min))
        run("Ann", FinishMatch(id(), m, t0 + 6 * min))
        d = d.copy(players = d.players + ("Ben" to d.players.getValue("Ben").copy(askPoints = true)))
        run("Ann", ResumeMatch(id(), m, t0 + 7 * min))
        run("Ann", point("Ann", 1, t0 + 8 * min))
        assertEquals(listOf("Ben"), match.waiting!!.askUids)
        run("Ann", CancelWaiting(id(), m, match.waiting!!.id, t0 + 9 * min))
        run("Ann", point("Ben", 1, t0 + 10 * min))
        // And an undo of a match that has just ended, the other way round: nobody asks any more.
        run("Ann", FinishMatch(id(), m, t0 + 11 * min))
        d = d.copy(players = d.players + ("Ben" to d.players.getValue("Ben").copy(askPoints = false)))
        run("Ann", UndoLastRound(id(), m, 2, t0 + 12 * min))
        assertNull(match.waiting)
        assertEquals(1 to 0, score)
        assertEquals(MatchStatus.active, match.status)
    }

    @Test
    fun `finishing waits for everyone who asks for it, or for an admin`() {
        people(ApprovalChoices(askFinal = true), ApprovalChoices(askFinal = true))
        start("Ann")
        run("Ann", point("Ann", 1, t0 + 5 * min))
        run("Ref", FinishMatch(id(), m, t0 + 6 * min), Role.referee)
        assertEquals(listOf("Ann", "Ben"), match.waiting!!.askUids)
        assertEquals(0, Elo.of(d).matches.size)
        run("Ann", answer(true, t0 + 7 * min))
        assertEquals(listOf("Ben"), match.waiting!!.askUids)
        assertEquals("This question is for someone else.", refused("Ref", answer(true, t0 + 8 * min, asAdmin = true)))
        run("Boss", answer(true, t0 + 9 * min, asAdmin = true), Role.admin)
        assertEquals(MatchStatus.completed, match.status)
        assertEquals(t0 + 6 * min, match.endedAt)
        assertEquals(1, Elo.of(d).matches.size)
    }

    @Test
    fun `the app listens closely only when a question may come`() {
        people(ApprovalChoices(), ApprovalChoices())
        start("Ann")
        assertFalse(mayHaveQuestions(d, d.players["Ann"]))
        assertTrue(mayHaveQuestions(d, d.players["Ann"]!!.copy(askJoin = true)))
        people(ApprovalChoices(), ApprovalChoices(askPoints = true))
        start("Ann")
        assertTrue(mayHaveQuestions(d, d.players["Ann"]))
        assertFalse(mayHaveQuestions(d, null))
    }

    @Test
    fun `whoever has not answered about a final score is asked once more before it counts`() {
        val hour = 60 * min
        val w = Waiting(id = "q", kind = WaitingKind.finish, at = t0, asked = t0)
        assertEquals(t0 + 24 * hour, w.countsAt)
        assertFalse(w.lastCall(t0 + 21 * hour - 1))
        assertTrue(w.lastCall(t0 + 21 * hour))
        assertEquals("q", w.promptKey(t0 + 20 * hour))
        assertEquals("asked again, once", listOf("q/last", "q/last"), listOf(21, 23).map { w.promptKey(t0 + it * hour) })
        assertTrue("the last point settles the final score too", w.copy(kind = WaitingKind.round, ends = true).lastCall(t0 + 22 * hour))
        for (other in listOf(w.copy(kind = WaitingKind.round), w.copy(kind = WaitingKind.join), w.copy(closedAt = t0 + min, refusedByUid = "Ben"))) {
            assertNull(other.countsAt)
            assertEquals(other.key, other.promptKey(t0 + 22 * hour))
        }
    }
}
