package app.tavliscore.domain

import app.tavliscore.model.Player
import app.tavliscore.model.TavliData

/** Who a player picker offers; the same as the website's src/lib/pick-players.ts. */
object PickPlayers {
    private const val EACH = 4

    class Sections(val me: List<Player>, val recent: List<Player>, val top: List<Player>, val rest: List<Player>, val met: Map<String, Int>)

    /**
     * Before any searching: the person themselves, the 4 they played last, the 4 they play most, and others
     * while there is room. Offline nobody is signed in, so [me] is null and everyone's matches count.
     * [people] are those to pick from.
     */
    fun sections(d: TavliData, me: String?, exclude: String?, people: List<Player> = Stats.players(d)): Sections {
        val times = mutableMapOf<String, Int>()
        val last = mutableMapOf<String, Long>()
        for (m in d.matches.values) {
            val people = when (me) {
                null -> listOf(m.player1Uid, m.player2Uid)
                m.player1Uid -> listOf(m.player2Uid)
                m.player2Uid -> listOf(m.player1Uid)
                else -> continue
            }
            for (uid in people) { times[uid] = (times[uid] ?: 0) + 1; last[uid] = maxOf(last[uid] ?: 0, m.startedAt) }
        }
        val free = people.filter { it.uid != exclude }
        val others = free.filter { it.uid != me }
        val met = others.filter { it.uid in times }
        val recent = met.sortedByDescending { last[it.uid] }.take(EACH)
        val top = (met - recent.toSet()).sortedWith(compareByDescending<Player> { times[it.uid] }.thenByDescending { last[it.uid] }).take(EACH)
        val rest = (others - recent.toSet() - top.toSet()).take(2 * EACH - recent.size - top.size)
        return Sections(free.filter { it.uid == me }, recent, top, rest, times)
    }

    private val LETTER = Regex("^\\p{L}\\.$")

    /** By first and last name; either may be empty or half typed. A private last name is found by its first letter. */
    fun byName(players: List<Player>, first: String, last: String): List<Player> {
        val f = Names.fold(first).trim(); val l = Names.fold(last).trim()
        return players.filter { p ->
            val words = Names.fold(p.name).split(" ")
            val letter = words.last().takeIf { LETTER.matches(it) }?.first()
            val firstName = (if (letter != null) words.dropLast(1) else words).joinToString(" ")
            val known = p.lastName
            val lastFits = l.isEmpty() || when {
                known != null -> Names.fold(known).startsWith(l)
                letter != null -> l.first() == letter
                else -> " $l" in firstName
            }
            (f.isEmpty() || firstName.startsWith(f) || " $f" in firstName) && lastFits
        }
    }

    private val TAG = Regex("^\\s*([^#]*?)\\s*(?:#\\s*(\\d{0,9})\\s*)?$")

    /** By username, half typed or with its number: "ant", "Antonis#00001", "#1". */
    fun byUsername(players: List<Player>, typed: String): List<Player> {
        val m = TAG.matchEntire(typed) ?: return emptyList()
        val name = m.groupValues[1].lowercase().let { n -> if (Regex("[a-z0-9._-]*").matches(n)) n else Names.username(n) }
        val number = m.groupValues[2].toIntOrNull()
        return players.filter { it.username.orEmpty().startsWith(name) && (number == null || it.number == number) }
    }
}
