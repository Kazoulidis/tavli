package app.tavliscore

import app.tavliscore.domain.Ops
import app.tavliscore.model.*
import java.time.LocalDateTime
import java.time.ZoneId
import kotlin.random.Random

/**
 * Made-up players and two months of matches for the screenshot tests and the Play listing.
 * Fixed seed and dates, so the pictures only change when the app does; the one live match
 * is set relative to now, as the app ends rounds left open for an hour.
 */
object SampleData {
    private val people = listOf("Nikos" to "Papas", "Maria" to "Kosta", "Giorgos" to "Vlachos", "Eleni" to "Dimou", "Kostas" to "Raptis")
    val names = people.map { (first, last) -> app.tavliscore.domain.Names.short(first, last) }

    fun build(now: Long = System.currentTimeMillis()): TavliData {
        val rnd = Random(7)
        var n = 0
        fun id() = "s" + (n++).toString().padStart(5, '0')
        val me = Actor.OFFLINE
        var d = TavliData()
        val uids = people.map { (first, last) -> id().also { d = Ops.apply(d, me, CreatePlayer(id(), it, "$first $last", first, last)) } }
        // A rough strength per player, so the leaderboard and Elo look like a real club.
        val strength = listOf(0.62, 0.55, 0.5, 0.47, 0.4)
        val games = GameType.entries

        fun play(match: String, a: Int, b: Int, start: Long, target: Int?, rounds: Int?) {
            var at = start
            var played = 0
            var scoreA = 0; var scoreB = 0
            while (true) {
                if (target != null && (scoreA >= target || scoreB >= target)) break
                if (rounds != null && played >= rounds) break
                at += (4 + rnd.nextInt(9)) * 60_000L + rnd.nextInt(60) * 1000L
                val p = strength[a] / (strength[a] + strength[b])
                val aWins = rnd.nextDouble() < p
                val roll = rnd.nextDouble()
                val points = if (roll < 0.7) 1 else if (roll < 0.94) 2 else 3
                if (aWins) scoreA += points else scoreB += points
                d = Ops.apply(d, me, LogRound(id(), match, id(), uids[if (aWins) a else b], points, games[rnd.nextInt(3)], played, at))
                played++
            }
        }

        var day = LocalDateTime.of(2026, 10, 1, 19, 30)
        repeat(34) {
            val a = rnd.nextInt(names.size)
            var b = rnd.nextInt(names.size - 1); if (b >= a) b++
            val start = day.plusMinutes(rnd.nextLong(120)).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
            val match = id()
            val target = listOf(3, 5, 5, 7)[rnd.nextInt(4)]
            d = Ops.apply(d, me, CreateMatch(id(), match, uids[a], uids[b], target, GameType.portes, start))
            play(match, a, b, start, target, null)
            day = day.plusDays(1L + rnd.nextInt(2))
        }

        // The match being played now: Nikos against Maria, three rounds in.
        val live = id()
        val start = now - 26 * 60_000L
        d = Ops.apply(d, me, CreateMatch(id(), live, uids[0], uids[1], 7, GameType.portes, start))
        d = Ops.apply(d, me, LogRound(id(), live, id(), uids[1], 2, GameType.portes, 0, now - 19 * 60_000L))
        d = Ops.apply(d, me, LogRound(id(), live, id(), uids[0], 1, GameType.plakoto, 1, now - 12 * 60_000L))
        d = Ops.apply(d, me, LogRound(id(), live, id(), uids[0], 2, GameType.fevga, 2, now - 5 * 60_000L))
        return d
    }
}
