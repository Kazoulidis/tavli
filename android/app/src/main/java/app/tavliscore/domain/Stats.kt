package app.tavliscore.domain

import app.tavliscore.model.*

/** Ported from the server's src/lib/stats.ts; the same numbers in the app and on the website. */

enum class MatchResult { W, L, D }

data class GameBreakdown(val played: Int = 0, val won: Int = 0, val gammons: Int = 0, val backgammons: Int = 0)

data class PlayerStats(
    val player: Player,
    val matchesPlayed: Int,
    val matchesWon: Int,
    val matchesLost: Int,
    val matchesDrawn: Int,
    val roundsPlayed: Int,
    val roundsWon: Int,
    val gammonsWon: Int,
    val gammonsConceded: Int,
    val backgammonsWon: Int,
    val backgammonsConceded: Int,
    val pointsFor: Int,
    val pointsAgainst: Int,
    /** Most points scored in a row from consecutive won rounds, across matches. */
    val bestPointStreak: Int,
    val currentPointStreak: Int,
    /** Newest first, up to 10. */
    val form: List<MatchResult>,
    val byGame: Map<GameType, GameBreakdown>,
    val totalPlaySeconds: Int,
    val avgMatchSeconds: Double?,
    val avgRoundSeconds: Double?,
    val lastPlayedAt: Long?,
    val activeMatches: Int,
    /** Elo rating (see Elo.kt); 1500 before the first finished match. */
    val elo: Elo.Rating,
    /** How the latest finished match moved the rating. */
    val eloLast: Elo.Change?,
    /** Round-by-round rating per game type. */
    val gameElo: Map<GameType, Elo.GameRating>,
)

data class PairStats(
    val a: Player,
    val b: Player,
    val matchesPlayed: Int,
    val aMatchWins: Int,
    val bMatchWins: Int,
    val roundsPlayed: Int,
    val aRoundsWon: Int,
    val bRoundsWon: Int,
    val aScore: Int,
    val bScore: Int,
    val aGammons: Int,
    val bGammons: Int,
    val aBackgammons: Int,
    val bBackgammons: Int,
    val aBestStreak: Int,
    val bBestStreak: Int,
    /** Who won the latest matches in a row (null after a draw). */
    val currentStreakHolder: Player?,
    val currentStreak: Int,
    val totalDurationSeconds: Int,
    val lastPlayedAt: Long?,
    val byGame: Map<GameType, Pair<GameBreakdown, GameBreakdown>>,
)

fun pct(part: Int, whole: Int): String =
    if (whole == 0) "—" else "${Math.round(part * 1000.0 / whole) / 10.0}".removeSuffix(".0") + "%"

/** Best and current run of points scored before the opponent scores. */
fun pointStreaks(roundsInOrder: List<Round>, playerUid: String): Pair<Int, Int> {
    var best = 0; var run = 0
    for (r in roundsInOrder) {
        run = if (r.winnerUid == playerUid) run + r.points else 0
        best = maxOf(best, run)
    }
    return best to run
}

private fun resultFor(m: Match, uid: String) = when (m.winnerUid) {
    null -> MatchResult.D
    uid -> MatchResult.W
    else -> MatchResult.L
}

private fun emptyBreakdown() = GameType.entries.associateWith { GameBreakdown() }

object Stats {

    /** Finished matches, oldest first; with [since], only those that ended from then on. */
    fun completedInOrder(d: TavliData, since: Long? = null): List<Match> =
        d.matches.values.filter { it.status == MatchStatus.completed && (since == null || (it.endedAt ?: 0) >= since) }
            .sortedWith(compareBy<Match>({ it.endedAt ?: 0 }, { it.startedAt }))

    fun players(d: TavliData): List<Player> =
        d.players.values.filter { it.role in PLAYER_ROLES }.sortedBy { Names.fold(it.name) }

    fun player(d: TavliData, uid: String, since: Long? = null): PlayerStats? {
        val p = d.players[uid]?.takeIf { it.role in PLAYER_ROLES } ?: return null
        return compute(d, p, completedInOrder(d, since), Elo.of(d, since), Elo.gamesOf(d, since))
    }

    fun allPlayers(d: TavliData, since: Long? = null): List<PlayerStats> {
        val done = completedInOrder(d, since)
        val elo = Elo.of(d, since)
        val games = Elo.gamesOf(d, since)
        return players(d).map { compute(d, it, done, elo, games) }
    }

    private fun compute(
        d: TavliData,
        p: Player,
        done: List<Match>,
        ratings: Elo.Result<String>,
        games: Map<GameType, Map<String, Elo.GameRating>>,
    ): PlayerStats {
        val mine = done.filter { it.player1Uid == p.uid || it.player2Uid == p.uid }
        val results = mine.map { resultFor(it, p.uid) }
        val byGame = emptyBreakdown().toMutableMap()
        var roundsPlayed = 0; var roundsWon = 0; var gWon = 0; var gConc = 0; var bgWon = 0; var bgConc = 0
        var pointsFor = 0; var pointsAgainst = 0; var roundSeconds = 0L
        val ordered = mutableListOf<Round>()
        for (m in mine) {
            val isP1 = m.player1Uid == p.uid
            pointsFor += if (isP1) m.player1Score else m.player2Score
            pointsAgainst += if (isP1) m.player2Score else m.player1Score
            for (r in d.roundsOf(m.uid)) {
                ordered += r
                roundsPlayed++
                roundSeconds += r.durationSeconds
                val g = byGame.getValue(r.gameType)
                if (r.winnerUid == p.uid) {
                    roundsWon++
                    byGame[r.gameType] = g.copy(
                        played = g.played + 1, won = g.won + 1,
                        gammons = g.gammons + (if (r.points == 2) 1 else 0),
                        backgammons = g.backgammons + (if (r.points == 3) 1 else 0),
                    )
                    if (r.points == 2) gWon++ else if (r.points == 3) bgWon++
                } else {
                    byGame[r.gameType] = g.copy(played = g.played + 1)
                    if (r.points == 2) gConc++ else if (r.points == 3) bgConc++
                }
            }
        }
        val (best, current) = pointStreaks(ordered, p.uid)
        val playSeconds = mine.sumOf { it.durationSeconds ?: 0 }
        val elo = ratings.players[p.uid] ?: Elo.Rating()
        return PlayerStats(
            player = p,
            matchesPlayed = mine.size,
            matchesWon = results.count { it == MatchResult.W },
            matchesLost = results.count { it == MatchResult.L },
            matchesDrawn = results.count { it == MatchResult.D },
            roundsPlayed = roundsPlayed,
            roundsWon = roundsWon,
            gammonsWon = gWon,
            gammonsConceded = gConc,
            backgammonsWon = bgWon,
            backgammonsConceded = bgConc,
            pointsFor = pointsFor,
            pointsAgainst = pointsAgainst,
            bestPointStreak = best,
            currentPointStreak = current,
            form = results.takeLast(10).reversed(),
            byGame = byGame,
            totalPlaySeconds = playSeconds,
            avgMatchSeconds = if (mine.isEmpty()) null else playSeconds.toDouble() / mine.size,
            avgRoundSeconds = if (roundsPlayed == 0) null else roundSeconds.toDouble() / roundsPlayed,
            lastPlayedAt = mine.lastOrNull()?.endedAt,
            activeMatches = d.matches.values.count {
                it.status == MatchStatus.active && !it.notStarted && (it.player1Uid == p.uid || it.player2Uid == p.uid)
            },
            elo = elo,
            eloLast = elo.history.lastOrNull()?.let { ratings.matches[it.matchUid]?.get(p.uid) },
            gameElo = GameType.entries.associateWith { games[it]?.get(p.uid) ?: Elo.GameRating() },
        )
    }

    /** Highest Elo first, then most wins, win % (draws left out), round wins, name. */
    fun leaderboard(d: TavliData, since: Long? = null): List<PlayerStats> =
        allPlayers(d, since).filter { it.matchesPlayed > 0 }.sortedWith(
            compareByDescending<PlayerStats> { it.elo.rating }
                .thenByDescending { it.matchesWon }
                .thenByDescending { winRate(it) }
                .thenByDescending { it.roundsWon }
                .thenBy { Names.fold(it.player.name) },
        )

    fun winRate(s: PlayerStats): Double =
        if (s.matchesWon + s.matchesLost == 0) 0.0 else s.matchesWon.toDouble() / (s.matchesWon + s.matchesLost)

    /** Head-to-head for one pair; "a" is whoever comes first alphabetically. */
    fun pair(d: TavliData, x: String, y: String): PairStats? =
        pair(d, x, y, completedInOrder(d).filter { (it.player1Uid == x && it.player2Uid == y) || (it.player1Uid == y && it.player2Uid == x) })

    /** [list]: the finished matches between the two, in order. */
    private fun pair(d: TavliData, x: String, y: String, list: List<Match>): PairStats? {
        val px = d.players[x] ?: return null
        val py = d.players[y] ?: return null
        val (a, b) = alphabetical(px, py)
        if (list.isEmpty()) return null
        fun score(m: Match, uid: String) = if (m.player1Uid == uid) m.player1Score else m.player2Score
        fun rounds(m: Match, uid: String) = if (m.player1Uid == uid) m.player1Rounds else m.player2Rounds
        val roundList = list.flatMap { d.roundsOf(it.uid) }
        val byGame = GameType.entries.associateWith { g ->
            val inGame = roundList.filter { it.gameType == g }
            fun side(uid: String) = GameBreakdown(
                played = inGame.size,
                won = inGame.count { it.winnerUid == uid },
                gammons = inGame.count { it.winnerUid == uid && it.points == 2 },
                backgammons = inGame.count { it.winnerUid == uid && it.points == 3 },
            )
            side(a.uid) to side(b.uid)
        }
        val winners = list.map { it.winnerUid }
        val last = winners.last()
        var current = 0
        if (last != null) for (w in winners.asReversed()) if (w == last) current++ else break
        return PairStats(
            a = a, b = b,
            matchesPlayed = list.size,
            aMatchWins = winners.count { it == a.uid },
            bMatchWins = winners.count { it == b.uid },
            roundsPlayed = list.sumOf { it.roundsPlayed },
            aRoundsWon = list.sumOf { rounds(it, a.uid) },
            bRoundsWon = list.sumOf { rounds(it, b.uid) },
            aScore = list.sumOf { score(it, a.uid) },
            bScore = list.sumOf { score(it, b.uid) },
            aGammons = roundList.count { it.winnerUid == a.uid && it.points == 2 },
            bGammons = roundList.count { it.winnerUid == b.uid && it.points == 2 },
            aBackgammons = roundList.count { it.winnerUid == a.uid && it.points == 3 },
            bBackgammons = roundList.count { it.winnerUid == b.uid && it.points == 3 },
            aBestStreak = pointStreaks(roundList, a.uid).first,
            bBestStreak = pointStreaks(roundList, b.uid).first,
            currentStreakHolder = last?.let { d.players[it] },
            currentStreak = current,
            totalDurationSeconds = list.sumOf { it.durationSeconds ?: 0 },
            lastPlayedAt = list.last().endedAt,
            byGame = byGame,
        )
    }

    /** Every pairing with a finished match, most played first. */
    fun pairs(d: TavliData, since: Long? = null): List<PairStats> =
        completedInOrder(d, since).groupBy { LiveAlerts.pairKey(it.player1Uid, it.player2Uid) }.values
            .mapNotNull { list -> pair(d, list[0].player1Uid, list[0].player2Uid, list) }
            .sortedWith(compareByDescending<PairStats> { it.matchesPlayed }.thenByDescending { it.lastPlayedAt ?: 0 })

    /** As on the website: without case or accents, or "Έλενα" would come before "Αντώνης". */
    fun alphabetical(x: Player, y: Player): Pair<Player, Player> =
        if (Names.fold(x.name) <= Names.fold(y.name)) x to y else y to x

    /** Matches newest first, optionally only one player's or one pair's. Without those that still wait to start. */
    fun matches(d: TavliData, playerUid: String? = null, status: MatchStatus? = null): List<Match> =
        d.matches.values
            .filter { !it.notStarted && (status == null || it.status == status) }
            .filter { playerUid == null || it.player1Uid == playerUid || it.player2Uid == playerUid }
            .sortedWith(compareByDescending<Match> { it.startedAt }.thenByDescending { it.createdAt })
}

/** A match as displayed: the two sides in alphabetical order, whoever was entered first. */
data class Side(val player: Player, val score: Int, val rounds: Int)

fun TavliData.sides(m: Match): Pair<Side, Side> {
    val p1 = Side(players[m.player1Uid] ?: Player(m.player1Uid, "?"), m.player1Score, m.player1Rounds)
    val p2 = Side(players[m.player2Uid] ?: Player(m.player2Uid, "?"), m.player2Score, m.player2Rounds)
    return if (Stats.alphabetical(p1.player, p2.player).first === p1.player) p1 to p2 else p2 to p1
}
