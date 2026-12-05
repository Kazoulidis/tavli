package app.tavliscore

import app.tavliscore.domain.History
import app.tavliscore.domain.Ops
import app.tavliscore.model.*
import org.junit.Assert.*
import org.junit.Test
import java.util.UUID

/** Offline undo: the phone's version of the server's admin history. */
class HistoryTest {
    private fun id() = UUID.randomUUID().toString()
    private val me = Actor.OFFLINE

    /** Applies a command the way the Repository does in offline mode, recording corrections. */
    private fun run(d: TavliData, log: MutableList<LocalChangeRef>, c: Command): TavliData {
        val next = Ops.apply(d, me, c)
        History.describe(d, c)?.let { summary -> History.record(id(), 0, summary, d, next)?.let { log.add(0, LocalChangeRef(it)) } }
        return next
    }
    data class LocalChangeRef(val c: app.tavliscore.domain.LocalChange)

    private fun session(): Triple<TavliData, String, List<String>> {
        var d = TavliData()
        val a = id(); val b = id(); val m = id()
        d = Ops.apply(d, me, CreatePlayer(id(), a, "Anna"))
        d = Ops.apply(d, me, CreatePlayer(id(), b, "Bob"))
        d = Ops.apply(d, me, CreateMatch(id(), m, a, b, 3, GameType.portes, 1_000))
        d = Ops.apply(d, me, LogRound(id(), m, id(), a, 1, GameType.portes, 0, 61_000))
        d = Ops.apply(d, me, LogRound(id(), m, id(), b, 1, GameType.plakoto, 1, 121_000))
        d = Ops.apply(d, me, LogRound(id(), m, id(), a, 2, GameType.fevga, 2, 181_000))
        return Triple(d, m, listOf(a, b))
    }

    @Test
    fun `ordinary play is not recorded, corrections are`() {
        val (d, m, _) = session()
        assertNull(History.describe(d, SetPaused(id(), m, true, 0)))
        val r = d.roundsOf(m).first()
        assertEquals("Edited round 1: Anna vs Bob, 3–1 on ${app.tavliscore.domain.formatDate(1_000)}", History.describe(d, UpdateRound(id(), r.uid, r.winnerUid, 1, GameType.portes, null)))
    }

    @Test
    fun `a deleted match comes back exactly`() {
        val (d0, m, _) = session()
        val log = mutableListOf<LocalChangeRef>()
        val d1 = run(d0, log, DeleteMatch(id(), m))
        assertFalse(m in d1.matches)
        val c = log.single().c
        assertTrue(History.canUndo(d1, c))
        assertEquals(d0, History.undo(d1, c))
    }

    @Test
    fun `an older change cannot be undone over a newer one`() {
        val (d0, m, _) = session()
        val log = mutableListOf<LocalChangeRef>()
        val rounds = d0.roundsOf(m)
        val d1 = run(d0, log, UpdateRound(id(), rounds[1].uid, rounds[0].winnerUid, 1, GameType.plakoto, null))
        val d2 = run(d1, log, DeleteRound(id(), rounds[2].uid))
        val (newer, older) = log.map { it.c }
        assertFalse("the round edit's match changed again since", History.canUndo(d2, older))
        val back1 = History.undo(d2, newer)
        assertTrue(History.canUndo(back1, older))
        assertEquals(d0, History.undo(back1, older))
    }

    @Test
    fun `merging players can be undone`() {
        val (d0, _, players) = session()
        val log = mutableListOf<LocalChangeRef>()
        var d = run(d0, log, CreatePlayer(id(), id(), "Chris")) // not a correction: not recorded
        assertTrue(log.isEmpty())
        val c = d.players.values.single { it.name == "Chris" }.uid
        val m2 = id()
        d = Ops.apply(d, me, CreateMatch(id(), m2, c, players[1], 1, GameType.portes, 500_000))
        d = Ops.apply(d, me, LogRound(id(), m2, id(), c, 1, GameType.portes, 0, 560_000))
        val before = d
        d = run(d, log, MergePlayers(id(), c, players[0]))
        assertFalse(c in d.players)
        assertEquals(players[0], d.matches.getValue(m2).player1Uid)
        assertEquals(before, History.undo(d, log.first().c))
    }
}
