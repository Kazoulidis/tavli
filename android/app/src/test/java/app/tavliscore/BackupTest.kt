package app.tavliscore

import app.tavliscore.data.Backup
import app.tavliscore.domain.Ops
import app.tavliscore.model.*
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.util.UUID

class BackupTest {
    private fun id() = UUID.randomUUID().toString()

    @Test
    fun `export then import gives back the same players, matches and rounds`() {
        var d = TavliData()
        val a = id(); val b = id(); val m = id()
        val me = Actor.OFFLINE
        d = Ops.apply(d, me, CreatePlayer(id(), a, "Antonis"))
        d = Ops.apply(d, me, CreatePlayer(id(), b, "Vasilis Rossi", "Vasilis", "Rossi"))
        d = Ops.apply(d, me, CreateMatch(id(), m, a, b, 3, GameType.plakoto, 1_000, inTurn = true))
        d = Ops.apply(d, me, LogRound(id(), m, id(), a, 3, GameType.plakoto, 0, 61_000))
        val photo = byteArrayOf(1, 2, 3, 4)
        val (back, photos) = Backup.import(Backup.export(d, mapOf(a to photo), "test"))
        assertEquals(d.matches, back.matches)
        assertEquals(d.rounds, back.rounds)
        assertEquals(d.players.mapValues { listOf(it.value.name, it.value.wholeName) }, back.players.mapValues { listOf(it.value.name, it.value.wholeName) })
        assertArrayEquals(photo, photos[a])
    }

    @Test
    fun `reads the server's own backup fixture`() {
        // tests/fixtures/backup-v1.json in the website project: a server backup with logins.
        val fixture = File("../../tests/fixtures/backup-v1.json")
        if (!fixture.exists()) return
        val (d, photos) = Backup.import(fixture.readText())
        assertEquals(2, d.players.size)
        assertEquals(2, d.matches.size)
        assertEquals(3, d.rounds.size)
        assertEquals(1, photos.size)
        // Logins are dropped on the phone; the admin is just a player there.
        assertTrue(d.players.values.all { it.role == Role.player })
    }

    @Test
    fun `refuses files from a newer app`() {
        val e = assertThrows(Backup.BackupException::class.java) {
            Backup.import("""{"format":"tavli-backup","version":99,"users":[]}""")
        }
        assertTrue(e.message!!.contains("newer"))
    }
}
