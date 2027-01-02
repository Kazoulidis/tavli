package app.tavliscore

import app.tavliscore.domain.*
import app.tavliscore.model.*
import org.junit.Assert.*
import org.junit.Test
import java.util.UUID

class OpsTest {
    private val me = Actor.OFFLINE
    private val player = Actor(uid = "p", role = Role.player)
    private fun id() = UUID.randomUUID().toString()
    private val min = 60_000L

    private fun twoPlayers(): Triple<TavliData, String, String> {
        val a = id(); val b = id()
        var d = TavliData()
        d = Ops.apply(d, me, CreatePlayer(id(), a, "Vasilis"))
        d = Ops.apply(d, me, CreatePlayer(id(), b, "Antonis"))
        return Triple(d, a, b)
    }

    @Test
    fun `offline session matches the server - pause excluded, auto-finish at target`() {
        var (d, a, b) = twoPlayers()
        val m = id(); val t0 = 1_000_000_000L
        d = Ops.apply(d, me, CreateMatch(id(), m, a, b, 3, GameType.portes, t0))
        d = Ops.apply(d, me, LogRound(id(), m, id(), a, 1, GameType.portes, 0, t0 + 5 * min))
        d = Ops.apply(d, me, SetPaused(id(), m, true, t0 + 6 * min))
        d = Ops.apply(d, me, SetPaused(id(), m, false, t0 + 9 * min))
        d = Ops.apply(d, me, LogRound(id(), m, id(), b, 1, GameType.plakoto, 1, t0 + 12 * min))
        d = Ops.apply(d, me, LogRound(id(), m, id(), a, 2, GameType.fevga, 2, t0 + 15 * min))
        val match = d.matches.getValue(m)
        assertEquals(MatchStatus.completed, match.status)
        assertEquals(a, match.winnerUid)
        assertEquals(3 to 1, match.player1Score to match.player2Score)
        assertEquals(12 * 60, match.durationSeconds)
        assertEquals(listOf(300, 240, 180), d.roundsOf(m).map { it.durationSeconds })
    }

    @Test
    fun `stale round count is rejected like on the server`() {
        var (d, a, b) = twoPlayers()
        val m = id()
        d = Ops.apply(d, me, CreateMatch(id(), m, a, b, null, GameType.portes, 0))
        d = Ops.apply(d, me, LogRound(id(), m, id(), a, 1, GameType.portes, 0, min))
        val e = assertThrows(DomainException::class.java) {
            Ops.apply(d, me, LogRound(id(), m, id(), a, 1, GameType.portes, 0, 2 * min))
        }
        assertTrue(e.message!!.contains("Someone else"))
    }

    @Test
    fun `undo hands the time back to the round clock and restores the game`() {
        var (d, a, b) = twoPlayers()
        val m = id()
        d = Ops.apply(d, me, CreateMatch(id(), m, a, b, null, GameType.portes, 0))
        d = Ops.apply(d, me, LogRound(id(), m, id(), a, 1, GameType.portes, 0, 5 * min))
        d = Ops.apply(d, me, SetNextGame(id(), m, GameType.fevga))
        d = Ops.apply(d, me, LogRound(id(), m, id(), b, 2, GameType.fevga, 1, 8 * min))
        d = Ops.apply(d, me, UndoLastRound(id(), m, 2, 9 * min))
        val match = d.matches.getValue(m)
        assertEquals(1, match.roundsPlayed)
        assertEquals(GameType.fevga, match.nextGameType)
        // Round 2 had been going 3 minutes when logged, plus 1 minute since: 4 minutes.
        assertEquals(4 * min, roundElapsedMs(match, 9 * min))
    }

    @Test
    fun `games take turns after the game that was played`() {
        var (d, a, b) = twoPlayers()
        val m = id()
        var at = 0L
        fun next() = d.matches.getValue(m).nextGameType
        fun play(g: GameType = next()) { at += min; d = Ops.apply(d, me, LogRound(id(), m, id(), a, 1, g, d.matches.getValue(m).roundsPlayed, at)) }
        d = Ops.apply(d, me, CreateMatch(id(), m, a, b, null, GameType.portes, 0, inTurn = true))
        val seen = List(4) { next().also { play() } }
        assertEquals(listOf(GameType.portes, GameType.plakoto, GameType.fevga, GameType.portes), seen)
        play(GameType.fevga) // played instead of Plakoto
        assertEquals("on from what was played", GameType.portes, next())
        d = Ops.apply(d, me, UndoLastRound(id(), m, 5, at))
        assertEquals("undo brings back that round's game", GameType.fevga, next())
        d = Ops.apply(d, me, SetNextGame(id(), m, GameType.plakoto))
        assertTrue("choosing a game leaves the turns on", d.matches.getValue(m).inTurn)
        d = Ops.apply(d, me, SetNextGame(id(), m, GameType.plakoto, inTurn = false))
        play()
        assertEquals("off: every round starts as Portes", GameType.portes, next())
    }

    @Test
    fun `players may edit rounds only while the match is live`() {
        var (d, a, b) = twoPlayers()
        val m = id(); val r = id()
        d = Ops.apply(d, me, CreateMatch(id(), m, a, b, null, GameType.portes, 0))
        d = Ops.apply(d, me, LogRound(id(), m, r, a, 1, GameType.portes, 0, min))
        d = Ops.apply(d, player, UpdateRound(id(), r, b, 3, GameType.plakoto))
        assertEquals(0 to 3, d.matches.getValue(m).let { it.player1Score to it.player2Score })
        d = Ops.apply(d, me, FinishMatch(id(), m, 2 * min))
        assertEquals(b, d.matches.getValue(m).winnerUid)
        assertThrows(DomainException::class.java) { Ops.apply(d, player, DeleteRound(id(), r)) }
        assertThrows(DomainException::class.java) { Ops.apply(d, Actor(null, Role.guest), SetPaused(id(), m, true, 0)) }
    }

    @Test
    fun `adding a missed round at a position moves later rounds up`() {
        var (d, a, b) = twoPlayers()
        val m = id(); val r1 = id(); val r2 = id(); val missed = id()
        d = Ops.apply(d, me, CreateMatch(id(), m, a, b, null, GameType.portes, 0))
        d = Ops.apply(d, me, LogRound(id(), m, r1, a, 1, GameType.portes, 0, min))
        d = Ops.apply(d, me, LogRound(id(), m, r2, b, 1, GameType.portes, 1, 2 * min))
        d = Ops.apply(d, me, FinishMatch(id(), m, 3 * min))
        d = Ops.apply(d, me, AddRound(id(), m, missed, 1, b, 2, GameType.fevga, 300, 4 * min))
        assertEquals(listOf(missed, r1, r2), d.roundsOf(m).map { it.uid })
        assertEquals(3 * 60 + 300, d.matches.getValue(m).durationSeconds)
        assertEquals(b, d.matches.getValue(m).winnerUid)
    }

    @Test
    fun `abandoned rounds and long pauses finish the match`() {
        var (d, a, b) = twoPlayers()
        val m = id(); val empty = id()
        d = Ops.apply(d, me, CreateMatch(id(), m, a, b, 5, GameType.portes, 0))
        d = Ops.apply(d, me, LogRound(id(), m, id(), a, 1, GameType.portes, 0, 10 * min))
        d = Ops.apply(d, me, CreateMatch(id(), empty, a, b, null, GameType.portes, 0))
        d = Ops.expireStale(d, 10 * min + 61 * min)
        val match = d.matches.getValue(m)
        assertEquals(MatchStatus.completed, match.status)
        assertEquals(10 * 60, match.durationSeconds)
        assertNull("empty abandoned match is discarded", d.matches[empty])
    }

    @Test
    fun `stats - draws left out of win rate, point streaks, alphabetical sides`() {
        var (d, a, b) = twoPlayers() // a = Vasilis, b = Antonis
        fun play(at: Long, vararg rounds: Pair<String, Int>, target: Int? = null) {
            val m = id()
            d = Ops.apply(d, me, CreateMatch(id(), m, a, b, target, GameType.portes, at))
            rounds.forEachIndexed { i, (w, p) -> d = Ops.apply(d, me, LogRound(id(), m, id(), w, p, GameType.portes, i, at + (i + 1) * min)) }
            if (d.matches.getValue(m).status == MatchStatus.active) d = Ops.apply(d, me, FinishMatch(id(), m, at + 10 * min))
        }
        play(0, b to 1, b to 2, a to 1)           // Antonis 3-1
        play(100 * min, b to 3, b to 1, a to 2)   // Antonis 4-2
        play(200 * min, b to 1, a to 1)           // draw
        val antonis = Stats.player(d, b)!!
        assertEquals(2 to 1, antonis.matchesWon to antonis.matchesDrawn)
        assertEquals(1.0, Stats.winRate(antonis), 0.0)
        assertEquals("100%", pct(antonis.matchesWon, antonis.matchesWon + antonis.matchesLost))
        assertEquals(4, antonis.bestPointStreak) // +3 then +1 in the second match
        val pair = Stats.pair(d, a, b)!!
        assertEquals("Antonis", pair.a.name) // alphabetical, though Vasilis was player 1
        assertEquals(2 to 0, pair.aMatchWins to pair.bMatchWins)
        assertEquals("a period counts only what ended in it", listOf(3, 1), listOf(null, 150 * min).map { Stats.pairs(d, it).single().matchesPlayed })
        assertTrue(Stats.pairs(d, 400 * min).isEmpty())
        val (left, right) = d.sides(d.matches.values.first())
        assertEquals("Antonis" to "Vasilis", left.player.name to right.player.name)
    }

    @Test
    fun `merging players moves every match and round`() {
        var (d, a, b) = twoPlayers()
        val dup = id(); val m = id()
        d = Ops.apply(d, me, CreatePlayer(id(), dup, "Vasilis2"))
        d = Ops.apply(d, me, CreateMatch(id(), m, dup, b, null, GameType.portes, 0))
        d = Ops.apply(d, me, LogRound(id(), m, id(), dup, 1, GameType.portes, 0, min))
        d = Ops.apply(d, me, MergePlayers(id(), dup, a))
        assertNull(d.players[dup])
        assertEquals(a, d.matches.getValue(m).player1Uid)
        assertTrue(d.rounds.values.all { it.winnerUid != dup })
    }

    @Test
    fun `new and renamed players get the server's display-name rules`() {
        val a = id()
        var d = Ops.apply(TavliData(), me, CreatePlayer(id(), a, "  Kyra   Maria \t"))
        // An action from before 1.8 has one name; its last word becomes the last name, which is kept but not shown.
        assertEquals(listOf("Kyra M.", "Kyra", "Maria"), d.players.getValue(a).let { listOf(it.name, it.firstName, it.lastName) })
        d = Ops.apply(d, me, CreatePlayer(id(), id(), "x".repeat(60)))
        assertTrue("a long old name is shortened, not refused", d.players.values.any { it.name == "x".repeat(40) })
        val long = "x".repeat(Names.PART_MAX + 1)
        for ((first, last) in listOf(long to "Rossi", "Anna" to long, "" to "Rossi", "Anna" to "7", "?" to "Rossi")) {
            assertThrows(DomainException::class.java) { Ops.apply(d, me, CreatePlayer(id(), id(), "$first $last", first, last)) }
        }
        d = Ops.apply(d, me, RenamePlayer(id(), a, "Kyra Rossi", "Kyra", "Rossi"))
        assertEquals("Kyra R.", d.players.getValue(a).name)
    }

    @Test
    fun `someone without a last name, where the server allows it`() {
        assertThrows(DomainException::class.java) { Names.clean("Antonis", " ") }
        assertThrows(DomainException::class.java) { Names.clean("", "Karas", needLast = false) }
        val only = Names.clean(" Antonis ", "", needLast = false)
        assertEquals(listOf("Antonis", null, "Antonis", "Antonis"), listOf(only.first, only.last, only.shown, only.whole))
        val a = id()
        var d = Ops.apply(TavliData(), me, CreatePlayer(id(), a, only.whole, only.first, only.last))
        assertTrue(d.players.getValue(a).firstOnly)
        // The same first name alone is the same person; with a last name it is someone else, but worth asking about.
        d = Ops.apply(d, me, CreatePlayer(id(), id(), "ANTONIS", "ANTONIS", null))
        assertEquals(setOf(a), d.players.keys)
        assertEquals(listOf(a), Ops.maybeSame(d, only).map { it.uid })
        assertEquals(listOf(a), Ops.maybeSame(d, Names.clean("Antonis", "Karas")).map { it.uid })
        val b = id()
        d = Ops.apply(d, me, CreatePlayer(id(), b, "Antonis Karas", "Antonis", "Karas"))
        assertEquals(setOf(a, b), d.players.keys)
        // A private last name is not a missing one.
        assertFalse(Player("c", "Antonis K.", firstName = "Antonis").firstOnly)
    }

    @Test
    fun `a second player with the same name is only added when the user said so`() {
        val a = id(); val b = id()
        var d = Ops.apply(TavliData(), me, CreatePlayer(id(), a, "Antonis Karas", "Antonis", "Karas"))
        d = Ops.apply(d, me, CreatePlayer(id(), b, "ΑΝΤΟΝΙΣ Karas", "antonis", "KARAS"))
        assertEquals(setOf(a), d.players.keys)
        // Shown the same, but someone else: no question offline, where the whole names are known.
        assertTrue(Ops.maybeSame(d, Names.clean("Antonis", "Kazoulidis")).isEmpty())
        assertEquals(listOf(a), Ops.maybeSame(d, Names.clean("Antonis", "Karas")).map { it.uid })
        d = Ops.apply(d, me, CreatePlayer(id(), b, "Antonis Karas", "Antonis", "Karas", isNew = true))
        assertEquals(setOf(a, b), d.players.keys)
        // On a server others' last names are private, so everyone shown the same way is asked about.
        val hidden = TavliData(players = mapOf(a to Player(a, "Antonis K.", firstName = "Antonis", number = 1)))
        assertEquals(1, Ops.maybeSame(hidden, Names.clean("Antonis", "Kazoulidis")).size)
        // And an old player known by one name.
        val old = TavliData(players = mapOf(a to Player(a, "Antonis")))
        assertEquals(1, Ops.maybeSame(old, Names.clean("Antonis", "Kazoulidis")).size)
    }

    @Test
    fun `names match without case or accents, like the server`() {
        val maria = id()
        var d = Ops.apply(TavliData(), me, CreatePlayer(id(), maria, "Μαρία"))
        // Greek capitals are usually typed without accents: still the same person.
        d = Ops.apply(d, me, CreatePlayer(id(), id(), "ΜΑΡΙΑ"))
        assertEquals(1, d.players.size)
        assertTrue(Names.same("ΓΙΩΡΓΟΣ", "Γιώργος"))
        assertFalse(Names.same("Μαρία", "Μαρίνα"))
        val other = id()
        d = Ops.apply(d, me, CreatePlayer(id(), other, "Eleni"))
        assertThrows(DomainException::class.java) { Ops.apply(d, me, RenamePlayer(id(), other, "μαρια")) }
    }

    @Test
    fun `an accent on the first letter does not change the order of names`() {
        val elena = Player("e", "Έλενα"); val antonis = Player("a", "Αντώνης"); val vasilis = Player("v", "βασίλης")
        assertEquals(antonis to elena, app.tavliscore.domain.Stats.alphabetical(elena, antonis))
        val d = TavliData(players = listOf(elena, vasilis, antonis).associateBy { it.uid })
        assertEquals(listOf("Αντώνης", "βασίλης", "Έλενα"), app.tavliscore.domain.Stats.players(d).map { it.name })
    }
}
