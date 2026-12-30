package app.tavliscore.domain

import app.tavliscore.model.GameType
import app.tavliscore.model.Match
import app.tavliscore.model.MatchStatus
import app.tavliscore.model.TavliData
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * Elo ratings, a line-for-line port of the website's src/lib/elo.ts (see there
 * for the reasoning). Replayed from every finished match in the order they
 * ended, scoring each match half by the result and half by the share of the
 * points (5–0 is 1, a 5–4 win about 0.78, gammons and backgammons count as their
 * points); the rating gap sets the expected score; start 1500, K 40 for a player's first 10 matches and 20 after,
 * weighted by the match's length (√(points played ÷ 5), at most 2). A win never costs rating.
 * EloTest checks this against the same tests/fixtures/elo-cases.json.
 */
object Elo {
    const val START = 1500.0
    const val K_NEW = 40.0
    const val K = 20.0
    const val PROVISIONAL = 10
    const val REFERENCE_POINTS = 5.0
    const val MAX_WEIGHT = 2.0

    data class Game<Id>(val uid: String, val player1: Id, val player2: Id, val score1: Int, val score2: Int, val endedAt: Long)
    data class Change(val before: Double, val after: Double)
    data class Point(val matchUid: String, val at: Long, val rating: Double)
    data class Rating(val rating: Double = START, val peak: Double = START, val played: Int = 0, val history: List<Point> = emptyList())
    data class Result<Id>(val players: Map<Id, Rating>, val matches: Map<String, Map<Id, Change>>)

    /** Player 1's share of the points (0.5 when nobody scored). */
    fun pointShare(score1: Int, score2: Int) = if (score1 + score2 > 0) score1.toDouble() / (score1 + score2) else 0.5

    /** Player 1's match score: half the result (1, 0.5 or 0), half their share of the points. */
    fun matchScore(score1: Int, score2: Int) =
        ((if (score1 > score2) 1.0 else if (score1 < score2) 0.0 else 0.5) + pointShare(score1, score2)) / 2

    /** Expected score of a player rated [a] against one rated [b] (100 points ahead ≈ 0.64). */
    fun expectedScore(a: Double, b: Double) = 1 / (1 + 10.0.pow((b - a) / 400))

    /** How much a match counts, by its length: √(points played ÷ 5), at most 2. */
    fun lengthWeight(score1: Int, score2: Int) = minOf(MAX_WEIGHT, kotlin.math.sqrt((score1 + score2) / REFERENCE_POINTS))

    /** The winner did so much worse than expected of them that the win would cost rating. */
    private fun winWouldCost(score1: Int, score2: Int, expected1: Double) =
        (score1 - score2) * (matchScore(score1, score2) - expected1) < 0

    /** Few matches so far, so the rating can still be far off. Shown as "1520?". */
    fun isProvisional(played: Int) = played < PROVISIONAL

    private fun kFor(played: Int) = if (played < PROVISIONAL) K_NEW else K

    fun <Id> compute(list: List<Game<Id>>): Result<Id> {
        val ordered = list.sortedWith(compareBy<Game<Id>> { it.endedAt }.thenBy { it.uid })
        val players = mutableMapOf<Id, Rating>()
        val matches = mutableMapOf<String, Map<Id, Change>>()
        // Histories grow in place and are attached at the end; adding to an immutable list each match
        // copied it every time.
        val histories = mutableMapOf<Id, MutableList<Point>>()
        for (m in ordered) {
            val a = players[m.player1] ?: Rating()
            val b = players[m.player2] ?: Rating()
            val scoreA = matchScore(m.score1, m.score2)
            val expectedA = expectedScore(a.rating, b.rating)
            val weight = if (winWouldCost(m.score1, m.score2, expectedA)) 0.0 else lengthWeight(m.score1, m.score2)
            val newA = a.rating + kFor(a.played) * weight * (scoreA - expectedA)
            val newB = b.rating + kFor(b.played) * weight * (1 - scoreA - (1 - expectedA))
            matches[m.uid] = mapOf(m.player1 to Change(a.rating, newA), m.player2 to Change(b.rating, newB))
            fun next(id: Id, r: Rating, v: Double): Rating {
                histories.getOrPut(id) { mutableListOf() } += Point(m.uid, m.endedAt, v)
                return Rating(v, max(r.peak, v), r.played + 1)
            }
            players[m.player1] = next(m.player1, a, newA)
            players[m.player2] = next(m.player2, b, newB)
        }
        return Result(players.mapValues { (id, r) -> r.copy(history = histories[id].orEmpty()) }, matches)
    }

    /** Finished matches, ended at or after [since] (all of them for null). */
    private fun finished(d: TavliData, since: Long?) =
        d.matches.values.filter { it.status == MatchStatus.completed && (since == null || (it.endedAt ?: 0) >= since) }

    // Screens ask for the same ratings several times per data change (stats, chart, pairs), so the
    // results for the current data snapshot are kept and reused until the data changes.
    private val cacheLock = Any()
    private var cachedData: TavliData? = null
    private val ratingsCache = HashMap<Long?, Result<String>>()
    private val gamesCache = HashMap<Long?, Map<GameType, Map<String, GameRating>>>()

    private fun <T> cached(d: TavliData, since: Long?, cache: HashMap<Long?, T>, make: () -> T): T = synchronized(cacheLock) {
        if (cachedData !== d) { cachedData = d; ratingsCache.clear(); gamesCache.clear() }
        cache.getOrPut(since, make)
    }

    /** Ratings for the app's data, by player and match uid; with [since], a season rating for that period. */
    fun of(d: TavliData, since: Long? = null): Result<String> = cached(d, since, ratingsCache) {
        compute(finished(d, since).map { m: Match -> Game(m.uid, m.player1Uid, m.player2Uid, m.player1Score, m.player2Score, m.endedAt ?: 0) })
    }

    // ------------------------------------------------------------ per game type (computeGameElo in elo.ts)

    const val ROUND_K_NEW = 16.0
    const val ROUND_K = 8.0
    const val ROUND_PROVISIONAL = 20

    data class RoundGame<Id, G>(val uid: String, val game: G, val player1: Id, val player2: Id, val winner: Id, val points: Int, val endedAt: Long)
    data class GameRating(val rating: Double = START, val played: Int = 0)

    /** Round by round, a rating per game; a gammon moves it twice as far, a backgammon three times. */
    fun <Id, G> computeGames(list: List<RoundGame<Id, G>>): Map<G, Map<Id, GameRating>> {
        val games = mutableMapOf<G, MutableMap<Id, GameRating>>()
        for (r in list.sortedWith(compareBy<RoundGame<Id, G>> { it.endedAt }.thenBy { it.uid })) {
            val table = games.getOrPut(r.game) { mutableMapOf() }
            val a = table[r.player1] ?: GameRating()
            val b = table[r.player2] ?: GameRating()
            val scoreA = if (r.winner == r.player1) 1.0 else 0.0
            val expectedA = expectedScore(a.rating, b.rating)
            fun k(played: Int) = (if (played < ROUND_PROVISIONAL) ROUND_K_NEW else ROUND_K) * r.points
            table[r.player1] = GameRating(a.rating + k(a.played) * (scoreA - expectedA), a.played + 1)
            table[r.player2] = GameRating(b.rating + k(b.played) * (1 - scoreA - (1 - expectedA)), b.played + 1)
        }
        return games
    }

    fun gamesOf(d: TavliData, since: Long? = null): Map<GameType, Map<String, GameRating>> = cached(d, since, gamesCache) {
        val done = finished(d, since).associateBy { it.uid }
        computeGames(
            d.rounds.values.mapNotNull { r ->
                val m = done[r.matchUid] ?: return@mapNotNull null
                RoundGame(r.uid, r.gameType, m.player1Uid, m.player2Uid, r.winnerUid, r.points, r.endedAt)
            },
        )
    }

    fun text(rating: Double) = rating.roundToInt().toString()

    /** "+12" / "−8" / "±0", rounded the way the two ratings are shown. */
    fun delta(c: Change): String {
        val d = c.after.roundToInt() - c.before.roundToInt()
        return if (d > 0) "+$d" else if (d < 0) "−${-d}" else "±0"
    }
}
