package app.tavliscore

import app.tavliscore.domain.Elo
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import java.io.File

class EloTest {
    private fun g(uid: String, a: String, b: String, s1: Int, s2: Int, at: Long) = Elo.Game(uid, a, b, s1, s2, at)

    @Test
    fun `two newcomers move 20 points after a whitewash, at the faster K`() {
        val r = Elo.compute(listOf(g("x", "a", "b", 5, 0, 1)))
        assertEquals(1520.0, r.players.getValue("a").rating, 0.0)
        assertEquals(1480.0, r.players.getValue("b").rating, 0.0)
        assertEquals("+20", Elo.delta(r.matches.getValue("x").getValue("a")))
        assertEquals("−20", Elo.delta(r.matches.getValue("x").getValue("b")))
    }

    @Test
    fun `a draw between equals changes nothing, a close win moves little`() {
        assertEquals(1500.0, Elo.compute(listOf(g("x", "a", "b", 3, 3, 1))).players.getValue("a").rating, 0.0)
        assertEquals(1500 + 40 * Math.sqrt(9.0 / 5) * ((1 + 5.0 / 9) / 2 - 0.5), Elo.compute(listOf(g("x", "a", "b", 5, 4, 1))).players.getValue("a").rating, 1e-9)
    }

    @Test
    fun `a match scores half the result and half the point share, gammons included`() {
        assertEquals(1.0, Elo.matchScore(5, 0), 0.0)
        assertEquals((1 + 5.0 / 9) / 2, Elo.matchScore(5, 4), 1e-12)
        assertEquals((4.0 / 9) / 2, Elo.matchScore(4, 5), 1e-12)
        assertEquals(0.5, Elo.matchScore(3, 3), 0.0)
        assertTrue("doubles beat single wins", Elo.matchScore(6, 2) > Elo.matchScore(3, 2))
    }

    @Test
    fun `beating a stronger player gains more than beating a weaker one`() {
        val setup = listOf(g("1", "s", "x", 5, 0, 1), g("2", "s", "y", 5, 0, 2), g("3", "z", "w", 5, 0, 3), g("4", "v", "w", 5, 0, 4))
        fun gain(opp: String) = Elo.compute(setup + g("9", "a", opp, 5, 3, 9)).matches.getValue("9").getValue("a").let { it.after - it.before }
        assertTrue(gain("s") > gain("w"))
    }

    @Test
    fun `match length weighs short matches less and long ones more, up to twice`() {
        assertEquals(1.0, Elo.lengthWeight(5, 0), 0.0)
        assertEquals(Math.sqrt(1.0 / 5), Elo.lengthWeight(1, 0), 1e-12)
        assertEquals(2.0, Elo.lengthWeight(12, 8), 0.0)
        assertEquals(2.0, Elo.lengthWeight(30, 25), 0.0)
        assertEquals(0.0, Elo.lengthWeight(0, 0), 0.0)
        assertEquals(1500 + 20 * Math.sqrt(1.0 / 5), Elo.compute(listOf(g("x", "a", "b", 1, 0, 1))).players.getValue("a").rating, 1e-9)
    }

    @Test
    fun `matches the website's shared fixture exactly`() {
        // tests/fixtures/elo-cases.json in the website project, made by src/lib/elo.ts.
        val file = File("../../tests/fixtures/elo-cases.json")
        assertTrue("fixture missing: ${file.absolutePath}", file.exists())
        val fx = Json.parseToJsonElement(file.readText()).jsonObject
        val games = fx.getValue("matches").jsonArray.map { it.jsonObject }.map {
            g(it.str("uid")!!, it.str("player1")!!, it.str("player2")!!,
                it.getValue("score1").jsonPrimitive.int, it.getValue("score2").jsonPrimitive.int, it.getValue("endedAt").jsonPrimitive.long)
        }
        val r = Elo.compute(games.reversed())
        for ((id, want) in fx.getValue("players").jsonObject) {
            val got = r.players.getValue(id)
            assertEquals("$id rating", want.jsonObject.num("rating"), got.rating, 1e-9)
            assertEquals("$id peak", want.jsonObject.num("peak"), got.peak, 1e-9)
            assertEquals(want.jsonObject.getValue("played").jsonPrimitive.int, got.played)
        }
        for ((uid, sides) in fx.getValue("changes").jsonObject) for ((id, want) in sides.jsonObject) {
            assertEquals("$uid $id", want.jsonObject.num("after"), r.matches.getValue(uid).getValue(id).after, 1e-9)
        }
    }

    @Test
    fun `per-game ratings match the website's shared fixture exactly`() {
        val fx = Json.parseToJsonElement(File("../../tests/fixtures/elo-cases.json").readText()).jsonObject
        val rounds = fx.getValue("rounds").jsonArray.map { it.jsonObject }.map {
            Elo.RoundGame(it.str("uid")!!, it.str("game")!!, it.str("player1")!!, it.str("player2")!!, it.str("winner")!!,
                it.getValue("points").jsonPrimitive.int, it.getValue("endedAt").jsonPrimitive.long)
        }
        val games = Elo.computeGames(rounds.reversed())
        for ((g, table) in fx.getValue("games").jsonObject) for ((id, want) in table.jsonObject) {
            val got = games.getValue(g).getValue(id)
            assertEquals("$g $id", want.jsonObject.num("rating"), got.rating, 1e-9)
            assertEquals(want.jsonObject.getValue("played").jsonPrimitive.int, got.played)
        }
    }

    private fun JsonObject.str(k: String) = this[k]?.jsonPrimitive?.contentOrNull
    private fun JsonObject.num(k: String) = getValue(k).jsonPrimitive.double
}
