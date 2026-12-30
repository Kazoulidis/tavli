package app.tavliscore

import app.tavliscore.domain.Names
import app.tavliscore.domain.PickPlayers
import app.tavliscore.model.*
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import java.io.File

class NamesTest {
    /** The same cases as the server's tests/names.test.ts. */
    @Test fun sameRulesAsTheServer() {
        val cases = Json.parseToJsonElement(File("../../tests/fixtures/name-cases.json").readText()).jsonObject
        fun rows(key: String) = cases.getValue(key).jsonArray.map { r -> r.jsonArray.map { it.jsonPrimitive.content } }
        val usernames = cases.getValue("usernames").jsonObject
        assertTrue(usernames.size > 10)
        for ((first, username) in usernames) assertEquals(first, username.jsonPrimitive.content, Names.username(first))
        for ((first, last, shown) in rows("short")) assertEquals(shown, Names.short(first, last))
        for ((whole, first, last) in rows("split")) assertEquals(first to last, Names.split(whole))
        assertEquals("Antonis#00001", Names.tag("antonis", 1))
        assertEquals("#123456", Names.tag(null, 123456))
    }

    // Ten people, p0 being the one who picks; p1 is played most, p9 last.
    private val people = (0..9).map { Player("p$it", "Name$it X.", firstName = "Name$it", username = "name$it", number = it + 1) } +
        Player("a", "Αντώνης Κ.", firstName = "Αντώνης", username = "antonis", number = 77) +
        Player("b", "Antonis R.", firstName = "Antonis", lastName = "Rossi", username = "antonis", number = 78) +
        Player("old", "Baba Yaga", number = 79) + Player("ref", "Ref R.", role = Role.referee)
    private var n = 0L
    private fun match(x: String, y: String) = Match(uid = "m${n++}", player1Uid = x, player2Uid = y, startedAt = n * 1000, roundStartedAt = 0)
    private val data = TavliData(
        players = people.associateBy { it.uid },
        matches = (List(9) { match("p1", "p0") } + List(5) { match("p0", "p2") } + (3..9).map { match("p$it", "p0") } + match("a", "b")).associateBy { it.uid },
    )

    @Test fun theLastFourThenTheMostPlayed() {
        val s = PickPlayers.sections(data, "p0", null)
        assertEquals(listOf("p0"), s.me.map { it.uid })
        assertEquals(listOf("p9", "p8", "p7", "p6"), s.recent.map { it.uid })
        assertEquals(listOf("p1", "p2", "p5", "p4"), s.top.map { it.uid })
        assertTrue(s.rest.isEmpty())
        assertEquals(9, s.met["p1"])
        // Someone already on the other side is not offered, and makes room.
        assertEquals(listOf("p8", "p7", "p6", "p5"), PickPlayers.sections(data, "p0", "p9").recent.map { it.uid })
        // Someone new here sees whoever there is; offline, everyone's matches count.
        assertEquals(8, PickPlayers.sections(data, "old", null).rest.size)
        assertEquals(listOf("b", "a"), PickPlayers.sections(data, null, null).recent.take(2).map { it.uid }.sortedDescending())
        assertTrue((s.recent + s.top + s.rest).none { it.uid == "ref" })
    }

    @Test fun searchByNameOrUsername() {
        val all = data.players.values.filter { it.role == Role.player }
        fun name(f: String, l: String = "") = PickPlayers.byName(all, f, l).map { it.uid }
        assertEquals(listOf("a"), name("αντ"))
        assertEquals("a private last name is found by its letter", listOf("a"), name("", "Καζ"))
        assertEquals("a public one by all of it", listOf("b"), name("ant", "ross"))
        assertEquals(emptyList<String>(), name("ant", "rosso"))
        assertEquals(listOf("old"), name("baba", "yag"))
        fun user(q: String) = PickPlayers.byUsername(all, q).map { it.uid }
        assertEquals(listOf("a", "b"), user("Ant"))
        assertEquals(listOf("b"), user("antonis#00078"))
        assertEquals(listOf("b"), user("ANTONIS#00078"))
        assertEquals(listOf("a"), user("#77"))
        assertEquals("the number is still being typed", listOf("a", "b"), user("antonis#"))
        assertEquals(listOf("a", "b"), user("Αντώνης"))
    }
}
