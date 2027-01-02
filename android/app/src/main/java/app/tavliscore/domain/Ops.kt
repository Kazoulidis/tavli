package app.tavliscore.domain

import app.tavliscore.model.*
import kotlin.math.max
import kotlin.math.roundToInt

/** A rule said no; the message is shown to the user as is. */
class DomainException(message: String) : Exception(message)

object Rules {
    const val UNDO_WINDOW_MS = 2 * 60_000L
    const val EXTEND_WINDOW_MS = 15 * 60_000L
    const val REMATCH_WINDOW_MS = 60 * 60_000L
    const val MAX_ROUND_MS = 60 * 60_000L
    const val MAX_PAUSE_MS = 12 * 60 * 60_000L
}

private fun fail(message: String): Nothing = throw DomainException(message)

/**
 * The match rules, ported one to one from the server's src/lib/match-ops.ts so
 * the phone and the server always agree. Pure functions: data in, data out.
 */
object Ops {

    fun apply(d: TavliData, actor: Actor, c: Command): TavliData {
        if (!actor.canPlay) fail("You do not have permission to do that.")
        return when (c) {
            is CreatePlayer -> createPlayer(d, c)
            is CreateMatch -> createMatch(d, actor, c)
            is LogRound -> logRound(d, actor, c)
            is SetPaused -> setPaused(d, c)
            is SetNextGame -> setNextGame(d, c)
            is FinishMatch -> finishMatch(d, actor, c)
            is AnswerWaiting -> answerWaiting(d, actor, c)
            is CancelWaiting -> cancelWaiting(d, actor, c)
            is UndoLastRound -> undoLastRound(d, actor, c)
            is ResumeMatch -> resumeMatch(d, actor, c)
            is ExtendMatch -> extendMatch(d, actor, c)
            is UpdateRound -> updateRound(d, actor, c)
            is DeleteRound -> deleteRound(d, actor, c)
            is AddRound -> admin(actor) { addRound(d, c) }
            is UpdateMatch -> admin(actor) { updateMatch(d, c) }
            is DeleteMatch -> admin(actor) { deleteMatch(d, c.matchUid) }
            is ReopenMatch -> admin(actor) { reopenMatch(d, c) }
            is AddPastMatch -> admin(actor) { addPastMatch(d, actor, c) }
            is SetAvatar -> d.updatePlayer(c.playerUid) { it.copy(avatarVersion = (it.avatarVersion ?: 0) + 1) }
            is RemoveAvatar -> d.updatePlayer(c.playerUid) { it.copy(avatarVersion = null) }
            is RenamePlayer -> admin(actor) { renamePlayer(d, c) }
            is DeletePlayer -> admin(actor) { deletePlayer(d, c) }
            is MergePlayers -> admin(actor) { mergePlayers(d, c) }
        }
    }

    private inline fun admin(actor: Actor, block: () -> TavliData): TavliData {
        if (!actor.isAdmin) fail("Only an admin can do that.")
        return block()
    }

    // ------------------------------------------------------------ helpers

    private fun TavliData.match(uid: String) = matches[uid] ?: fail("Match not found.")
    private fun TavliData.round(uid: String) = rounds[uid] ?: fail("Round not found.")
    private fun TavliData.put(m: Match) = copy(matches = matches + (m.uid to m))
    private fun TavliData.put(r: Round) = copy(rounds = rounds + (r.uid to r))
    private fun TavliData.updatePlayer(uid: String, f: (Player) -> Player): TavliData {
        val p = players[uid] ?: fail("Player not found.")
        return copy(players = players + (uid to f(p)))
    }

    private fun gameOrFail(g: GameType?) = g ?: fail("Pick Portes, Plakoto or Fevga.")
    private fun pointsOrFail(n: Int) = if (n in 1..3) n else fail("Points must be 1 (normal), 2 (gammon) or 3 (backgammon).")

    private fun assertPlayer(d: TavliData, uid: String): Player {
        val p = d.players[uid] ?: fail("Player not found.")
        if (p.role !in PLAYER_ROLES) fail("Referees and guests cannot play in a match.")
        return p
    }

    private fun assertPlayerOf(m: Match, uid: String) {
        if (uid != m.player1Uid && uid != m.player2Uid) fail("The winner must be one of the two players.")
    }

    private fun assertCanEdit(actor: Actor, m: Match) {
        if (actor.isAdmin || m.status == MatchStatus.active) return
        fail("Only an admin can change a finished match.")
    }

    /** Scores, round counts and (if finished) the winner, rebuilt from the rounds. */
    fun recompute(d: TavliData, matchUid: String): TavliData {
        val m = d.matches[matchUid] ?: return d
        var s1 = 0; var s2 = 0; var r1 = 0; var r2 = 0; var count = 0
        for (r in d.rounds.values) {
            if (r.matchUid != matchUid) continue
            count++
            if (r.winnerUid == m.player1Uid) { s1 += r.points; r1++ } else if (r.winnerUid == m.player2Uid) { s2 += r.points; r2++ }
        }
        val winner = if (m.status == MatchStatus.completed) when {
            s1 > s2 -> m.player1Uid
            s2 > s1 -> m.player2Uid
            else -> null
        } else null
        return d.put(m.copy(player1Score = s1, player2Score = s2, player1Rounds = r1, player2Rounds = r2, roundsPlayed = count, winnerUid = winner))
    }

    /** Marks a match finished at `now`, freezing its clock. */
    private fun complete(m: Match, now: Long): Match {
        val t = settlePause(m, now)
        return t.copy(
            status = MatchStatus.completed,
            endedAt = now,
            durationSeconds = (matchElapsedMs(t.copy(pausedAt = null), now) / 1000.0).roundToInt(),
            pausedAt = null,
            waiting = null,
        )
    }

    /** Puts a finished match back in play; the time since it ended counts as a pause. */
    private fun reopen(m: Match, now: Long): Match {
        val gap = max(0, now - (m.endedAt ?: now))
        return m.copy(
            status = MatchStatus.active,
            endedAt = null,
            durationSeconds = null,
            winnerUid = null,
            pausedAt = null,
            pausedMs = m.pausedMs + gap,
            roundPausedMs = m.roundPausedMs + gap,
        )
    }

    /**
     * Deletes a round and renumbers the rest. Deleting the latest round of a
     * live match hands its time back to the round clock and restores its game.
     */
    private fun removeRound(d: TavliData, r: Round, m: Match): TavliData {
        var out = d.copy(rounds = d.rounds - r.uid)
        val later = out.rounds.values.filter { it.matchUid == r.matchUid && it.roundNumber > r.roundNumber }
        for (l in later) out = out.put(l.copy(roundNumber = l.roundNumber - 1))
        if (m.status == MatchStatus.active && later.isEmpty()) {
            val roundPausedMs = m.roundPausedMs + (m.roundStartedAt - r.startedAt) - r.durationSeconds * 1000L
            out = out.put(m.copy(roundStartedAt = r.startedAt, roundPausedMs = max(0, roundPausedMs), nextGameType = r.gameType))
        }
        return out
    }

    // ------------------------------------------------------------ approvals

    /** One question at a time: until it is answered, nothing else about the score may change. */
    private fun assertNothingWaiting(m: Match) {
        if (m.question != null) fail("Something in this match is still waiting for an answer.")
        if (m.notStarted) fail("This match did not start.")
    }

    /** Puts a question to the players in [ask]. The board is done after some of them, so the clock stops then. */
    private fun askPlayers(m: Match, w: Waiting) = m.copy(waiting = w, pausedAt = if (w.stopsClock) w.at else m.pausedAt)

    /** The clock runs again; the time a question kept it still counts as a pause. */
    private fun restartClock(m: Match, now: Long): Match {
        val paused = m.pausedAt ?: return m
        val gap = max(0, now - paused)
        return m.copy(pausedAt = null, pausedMs = m.pausedMs + gap, roundPausedMs = m.roundPausedMs + gap)
    }

    /** Everyone agreed: does what was waiting. */
    private fun applyWaiting(d: TavliData, m: Match, w: Waiting, now: Long): TavliData {
        val free = m.copy(waiting = null)
        return when (w.kind) {
            // The match starts now, not when it was asked for.
            WaitingKind.join -> d.put(free.copy(startedAt = now, roundStartedAt = now, pausedAt = null, pausedMs = 0, roundPausedMs = 0))
            WaitingKind.round -> enterRound(d, m, w.roundUid!!, w.winnerUid!!, w.points!!, w.gameType!!, w.at, w.roundPausedMs, w.ends)
            WaitingKind.finish -> recompute(d.put(complete(m, w.at)), m.uid)
            WaitingKind.undo -> d.rounds[w.roundUid]?.let { takeBack(d, free, it, now) } ?: d.put(free)
            WaitingKind.edit -> d.rounds[w.roundUid]?.let {
                recompute(d.put(free).put(it.copy(winnerUid = w.winnerUid!!, points = w.points!!, gameType = w.gameType!!, durationSeconds = w.durationSeconds ?: it.durationSeconds)), m.uid)
            } ?: d.put(free)
        }
    }

    private fun answerWaiting(d: TavliData, actor: Actor, c: AnswerWaiting): TavliData {
        val m = d.match(c.matchUid)
        val w = m.question?.takeIf { it.id == c.waitingId } ?: fail("That question has been answered already.")
        val all = c.asAdmin && actor.isAdmin
        if (!all && actor.uid !in w.askUids) fail("This question is for someone else.")
        if (!c.approve) {
            val on = if (w.isFinal) restartClock(m, c.at) else m
            // An abandoned match was ended by nobody, so there is nobody to tell.
            return d.put(on.copy(waiting = if (w.byUid == null) null else w.copy(closedAt = c.at, refusedByUid = actor.uid)))
        }
        val left = if (all) emptyList() else w.askUids - actor.uid!!
        return if (left.isNotEmpty()) d.put(m.copy(waiting = w.copy(askUids = left))) else applyWaiting(d, m, w, c.at)
    }

    private fun cancelWaiting(d: TavliData, actor: Actor, c: CancelWaiting): TavliData {
        val m = d.match(c.matchUid)
        val w = m.waiting?.takeIf { it.id == c.waitingId } ?: fail("That question has been answered already.")
        if ((w.byUid == null || w.byUid != actor.uid) && !actor.isAdmin) fail("Only whoever entered it can cancel it.")
        if (w.kind == WaitingKind.join) return deleteMatch(d, m.uid)
        return d.put((if (w.closedAt == null && w.isFinal) restartClock(m, c.at) else m).copy(waiting = null))
    }

    // ------------------------------------------------------------ players

    private fun isNamed(p: Player, who: Names.Typed) =
        if (who.first != null && who.last != null) p.firstName != null && p.lastName != null && Names.same(p.firstName, who.first) && Names.same(p.lastName, who.last)
        else p.firstOnly && Names.same(p.name, who.shown)

    /** A player from before 1.8 whose one name is this. */
    private fun isCalled(p: Player, name: String) = p.firstName == null && Names.same(p.name, name)

    private fun plays(d: TavliData) = d.players.values.filter { it.role in PLAYER_ROLES }

    /** The one player with exactly this name, or null when there is none, or more than one. */
    private fun samePerson(d: TavliData, who: Names.Typed): Player? =
        plays(d).filter { isNamed(it, who) || isCalled(it, who.whole) }.singleOrNull()

    /**
     * Players the typed person may already be, to ask about before adding someone. Others' last names are
     * mostly private, so on a server everyone shown the same way counts; the server knows the whole names.
     */
    fun maybeSame(d: TavliData, who: Names.Typed): List<Player> = plays(d).filter {
        isNamed(it, who) || isCalled(it, who.whole) || (who.first != null && (isCalled(it, who.first) || (it.firstOnly && Names.same(it.name, who.first)))) ||
            (it.firstName != null && it.lastName == null && Names.same(it.name, who.shown))
    }

    private fun createPlayer(d: TavliData, c: CreatePlayer): TavliData {
        val who = Names.typed(c.firstName, c.lastName, c.name)
        if (!c.isNew && samePerson(d, who) != null) return d
        return d.copy(players = d.players + (c.playerUid to Player(uid = c.playerUid, name = who.shown, firstName = who.first, lastName = who.last)))
    }

    private fun renamePlayer(d: TavliData, c: RenamePlayer): TavliData {
        val who = Names.typed(c.firstName, c.lastName, c.name)
        if (plays(d).any { it.uid != c.playerUid && (isNamed(it, who) || isCalled(it, who.whole)) }) {
            fail("There is already someone called \"${who.whole}\".")
        }
        return d.updatePlayer(c.playerUid) { it.copy(name = who.shown, firstName = who.first, lastName = who.last) }
    }

    private fun deletePlayer(d: TavliData, c: DeletePlayer): TavliData {
        if (d.matches.values.any { it.player1Uid == c.playerUid || it.player2Uid == c.playerUid }) {
            fail("This player has match history. Delete their matches first, or keep the profile.")
        }
        return d.copy(players = d.players - c.playerUid)
    }

    /** Folds a duplicate into the player who stays; every match and round moves over. */
    private fun mergePlayers(d: TavliData, c: MergePlayers): TavliData {
        if (c.fromUid == c.intoUid) fail("Pick two different people.")
        val from = d.players[c.fromUid] ?: fail("Player not found.")
        val into = d.players[c.intoUid] ?: fail("Player not found.")
        val between = d.matches.values.count {
            (it.player1Uid == from.uid && it.player2Uid == into.uid) || (it.player1Uid == into.uid && it.player2Uid == from.uid)
        }
        if (between > 0) fail("${from.name} and ${into.name} have played each other; delete those matches first.")
        fun swap(uid: String?) = if (uid == from.uid) into.uid else uid
        val matches = d.matches.mapValues { (_, m) ->
            m.copy(player1Uid = swap(m.player1Uid)!!, player2Uid = swap(m.player2Uid)!!, winnerUid = swap(m.winnerUid), createdByUid = swap(m.createdByUid))
        }
        val rounds = d.rounds.mapValues { (_, r) -> r.copy(winnerUid = swap(r.winnerUid)!!) }
        val kept = if (into.avatarVersion == null && from.avatarVersion != null) into.copy(avatarVersion = from.avatarVersion) else into
        return d.copy(players = d.players - from.uid + (into.uid to kept), matches = matches, rounds = rounds)
    }

    // ------------------------------------------------------------ live match

    private fun createMatch(d: TavliData, actor: Actor, c: CreateMatch): TavliData {
        val target = c.targetScore
        if (target != null && target !in 1..99) fail("Target score must be between 1 and 99.")
        val one = assertPlayer(d, c.player1Uid).choices
        val two = assertPlayer(d, c.player2Uid).choices
        if (c.player1Uid == c.player2Uid) fail("Pick two different players.")
        val rules1 = rulesFor(one, two)
        val rules2 = rulesFor(two, one)
        val m = Match(
            uid = c.matchUid,
            player1Uid = c.player1Uid,
            player2Uid = c.player2Uid,
            targetScore = target,
            startedAt = c.at,
            roundStartedAt = c.at,
            nextGameType = gameOrFail(c.gameType),
            inTurn = c.inTurn,
            createdByUid = actor.uid,
            createdAt = c.at,
            player1AskPoints = rules1.points,
            player2AskPoints = rules2.points,
            player1AskFinal = rules1.final,
            player2AskFinal = rules2.final,
        )
        val ask = listOfNotNull(c.player1Uid.takeIf { one.askJoin }, c.player2Uid.takeIf { two.askJoin }) - setOfNotNull(actor.uid)
        return d.put(if (ask.isEmpty()) m else askPlayers(m, Waiting(c.id, WaitingKind.join, at = c.at, asked = c.at, byUid = actor.uid, askUids = ask)))
    }

    private fun logRound(d: TavliData, actor: Actor, c: LogRound): TavliData {
        val pts = pointsOrFail(c.points)
        val game = gameOrFail(c.gameType)
        val loaded = d.match(c.matchUid)
        if (loaded.status != MatchStatus.active) fail("This match is already finished.")
        assertNothingWaiting(loaded)
        if (loaded.roundsPlayed != c.expectedRounds) fail("Someone else just logged a round. The board has been refreshed.")
        assertPlayerOf(loaded, c.winnerUid)
        // Counts a pause that is still on, so this moment can be the end of a round while the match stays paused.
        val m = settlePause(loaded, c.at)
        val goal = m.targetScore
        val score = pts + if (c.winnerUid == m.player1Uid) m.player1Score else m.player2Score
        val ends = goal != null && maxOf(score, m.player1Score, m.player2Score) >= goal
        val ask = mustAgree(m, worseFor(m, null, c.winnerUid to pts), ends, actor.uid)
        if (ask.isEmpty()) return enterRound(d, m, c.roundUid, c.winnerUid, pts, game, c.at, m.roundPausedMs, false)
        return d.put(askPlayers(m, Waiting(
            c.id, WaitingKind.round, at = c.at, asked = c.at, byUid = actor.uid, askUids = ask,
            winnerUid = c.winnerUid, points = pts, gameType = game, roundUid = c.roundUid, roundPausedMs = m.roundPausedMs, ends = ends,
        )))
    }

    /** Adds the round that ended at [at], and finishes the match when that was the last one. */
    private fun enterRound(d: TavliData, m: Match, uid: String, winner: String, points: Int, game: GameType, at: Long, roundPausedMs: Long, ends: Boolean): TavliData {
        var out = d.put(
            Round(
                uid = uid,
                matchUid = m.uid,
                roundNumber = m.roundsPlayed + 1,
                gameType = game,
                winnerUid = winner,
                points = points,
                startedAt = m.roundStartedAt,
                endedAt = at,
                durationSeconds = (max(0, at - m.roundStartedAt - roundPausedMs) / 1000.0).roundToInt(),
            ),
        )
        // The end of this round is the start of the next, which is the next game in turn or else Portes. Pauses since then, while
        // the round waited to be approved, belong to the next one.
        out = out.put(m.copy(roundStartedAt = at, roundPausedMs = max(0, m.roundPausedMs - roundPausedMs), nextGameType = if (m.inTurn) game.next else GameType.portes, waiting = null))
        out = recompute(out, m.uid)
        val updated = out.matches.getValue(m.uid)
        val goal = updated.targetScore
        if (ends || (goal != null && max(updated.player1Score, updated.player2Score) >= goal)) {
            out = recompute(out.put(complete(updated, at)), m.uid)
        }
        return out
    }

    private fun setPaused(d: TavliData, c: SetPaused): TavliData {
        val m = d.match(c.matchUid)
        if (m.status != MatchStatus.active) fail("This match is already finished.")
        if (m.waiting?.stopsClock == true) assertNothingWaiting(m)
        val paused = m.pausedAt
        return when {
            c.paused && paused == null -> d.put(m.copy(pausedAt = c.at))
            !c.paused && paused != null -> {
                val gap = max(0, c.at - paused)
                d.put(m.copy(pausedAt = null, pausedMs = m.pausedMs + gap, roundPausedMs = m.roundPausedMs + gap))
            }
            else -> d
        }
    }

    private fun setNextGame(d: TavliData, c: SetNextGame): TavliData {
        val m = d.matches[c.matchUid] ?: return d
        assertNothingWaiting(m)
        if (m.status != MatchStatus.active) return d
        return d.put(m.copy(nextGameType = gameOrFail(c.gameType), inTurn = c.inTurn ?: m.inTurn))
    }

    /** Ends the match; a level score is a draw; a match without rounds is discarded. */
    private fun finishMatch(d: TavliData, actor: Actor, c: FinishMatch): TavliData {
        val m = d.match(c.matchUid)
        if (m.status != MatchStatus.active) fail("This match is already finished.")
        assertNothingWaiting(m)
        if (m.roundsPlayed == 0) return deleteMatch(d, m.uid)
        val ask = mustAgree(m, null, true, actor.uid)
        if (ask.isNotEmpty()) return d.put(askPlayers(settlePause(m, c.at), Waiting(c.id, WaitingKind.finish, at = c.at, asked = c.at, byUid = actor.uid, askUids = ask)))
        return recompute(d.put(complete(m, c.at)), m.uid)
    }

    private fun undoLastRound(d: TavliData, actor: Actor, c: UndoLastRound): TavliData {
        val m = d.match(c.matchUid)
        assertNothingWaiting(m)
        if (m.roundsPlayed != c.expectedRounds || m.roundsPlayed == 0) {
            fail("The rounds changed in the meantime. The board has been refreshed.")
        }
        if (m.status == MatchStatus.completed) {
            val recent = m.endedAt != null && c.at - m.endedAt < Rules.UNDO_WINDOW_MS
            if (!recent && !actor.isAdmin) fail("Too late to undo; ask an admin.")
        }
        // A finished match does not follow its players' choices; taking it up again does.
        val now = if (m.status == MatchStatus.completed) d.withRulesOfNow(m) else m
        return askOrTakeBack(d, actor, now, d.roundsOf(m.uid).last(), c.at, c.id)
    }

    /** Removes a round, unless the player who loses its points wants to be asked first. */
    private fun askOrTakeBack(d: TavliData, actor: Actor, m: Match, r: Round, now: Long, id: String): TavliData {
        val ask = mustAgree(m, worseFor(m, r.result, null), false, actor.uid)
        if (ask.isEmpty()) return takeBack(d, m.copy(waiting = null), r, now)
        return d.put(askPlayers(m, Waiting(id, WaitingKind.undo, at = now, asked = now, byUid = actor.uid, askUids = ask, roundUid = r.uid)))
    }

    private fun takeBack(d: TavliData, m: Match, r: Round, now: Long): TavliData {
        val live = if (m.status == MatchStatus.completed) d.withRulesOfNow(reopen(m, now)) else m
        return recompute(removeRound(d.put(live), r, live), m.uid)
    }

    private fun resumeMatch(d: TavliData, actor: Actor, c: ResumeMatch): TavliData {
        val m = d.match(c.matchUid)
        if (m.status != MatchStatus.completed) fail("This match is still going.")
        assertNothingWaiting(m)
        val recent = m.endedAt != null && c.at - m.endedAt < Rules.UNDO_WINDOW_MS
        if (!recent && !actor.isAdmin) fail("Too late to resume; ask an admin.")
        return recompute(d.put(d.withRulesOfNow(reopen(m, c.at))), m.uid)
    }

    private fun extendMatch(d: TavliData, actor: Actor, c: ExtendMatch): TavliData {
        val m = d.match(c.matchUid)
        if (m.status != MatchStatus.completed || m.targetScore == null) fail("Only a finished match with a target can be extended.")
        assertNothingWaiting(m)
        val recent = m.endedAt != null && c.at - m.endedAt < Rules.EXTEND_WINDOW_MS
        if (!recent && !actor.isAdmin) fail("Too late to extend this match; start a new one.")
        val leading = max(m.player1Score, m.player2Score)
        if (c.target <= leading || c.target > 99) fail("The new target must be more than $leading (and at most 99).")
        return recompute(d.put(d.withRulesOfNow(reopen(m, c.at)).copy(targetScore = c.target)), m.uid)
    }

    // ------------------------------------------------------------ round corrections

    private fun updateRound(d: TavliData, actor: Actor, c: UpdateRound): TavliData {
        val pts = pointsOrFail(c.points)
        val r = d.round(c.roundUid)
        val m = d.match(r.matchUid)
        assertCanEdit(actor, m)
        assertNothingWaiting(m)
        assertPlayerOf(m, c.winnerUid)
        val duration = if (actor.isAdmin && c.durationSeconds != null) {
            if (c.durationSeconds < 0) fail("Check the round duration.")
            c.durationSeconds
        } else r.durationSeconds
        // A finished match is an admin's correction, which nobody is asked about.
        val ask = if (m.status == MatchStatus.active) mustAgree(m, worseFor(m, r.result, c.winnerUid to pts), false, actor.uid) else emptyList()
        if (ask.isNotEmpty()) return d.put(askPlayers(m, Waiting(
            c.id, WaitingKind.edit, at = System.currentTimeMillis(), asked = System.currentTimeMillis(), byUid = actor.uid, askUids = ask,
            winnerUid = c.winnerUid, points = pts, gameType = gameOrFail(c.gameType), roundUid = r.uid, durationSeconds = duration,
        )))
        return recompute(
            d.put(r.copy(winnerUid = c.winnerUid, points = pts, gameType = gameOrFail(c.gameType), durationSeconds = duration)),
            m.uid,
        )
    }

    private fun deleteRound(d: TavliData, actor: Actor, c: DeleteRound): TavliData {
        val r = d.round(c.roundUid)
        val m = d.match(r.matchUid)
        assertCanEdit(actor, m)
        assertNothingWaiting(m)
        if (m.status == MatchStatus.active) return askOrTakeBack(d, actor, m, r, System.currentTimeMillis(), c.id)
        return recompute(removeRound(d, r, m), m.uid)
    }

    // ------------------------------------------------------------ admin overrides

    private fun addRound(d: TavliData, c: AddRound): TavliData {
        val pts = pointsOrFail(c.points)
        val m = d.match(c.matchUid)
        assertNothingWaiting(m)
        assertPlayerOf(m, c.winnerUid)
        if (c.durationSeconds < 0) fail("Check the round duration.")
        val list = d.roundsOf(m.uid)
        val number = c.position ?: (list.size + 1)
        if (number < 1 || number > list.size + 1) fail("The round number must be between 1 and ${list.size + 1}.")
        var out = d
        val later = list.filter { it.roundNumber >= number }
        for (r in later) out = out.put(r.copy(roundNumber = r.roundNumber + 1))
        val before = list.firstOrNull { it.roundNumber == number - 1 }
        val at = later.firstOrNull()?.startedAt ?: before?.endedAt ?: m.endedAt ?: c.at
        out = out.put(
            Round(c.roundUid, m.uid, number, gameOrFail(c.gameType), c.winnerUid, pts, at, at, c.durationSeconds),
        )
        // The missed round's time was never counted, so it joins the match's playing time.
        if (m.status == MatchStatus.completed && m.durationSeconds != null) {
            out = out.put(out.matches.getValue(m.uid).copy(durationSeconds = m.durationSeconds + c.durationSeconds))
        }
        return recompute(out, m.uid)
    }

    private fun updateMatch(d: TavliData, c: UpdateMatch): TavliData {
        if (c.endedAt != null && c.endedAt < c.startedAt) fail("End time is before the start time.")
        val m = d.match(c.matchUid)
        assertNothingWaiting(m)
        val completed = m.status == MatchStatus.completed
        if (completed && c.endedAt == null) fail("A finished match needs an end time.")
        if (c.targetScore != null && c.targetScore !in 1..99) fail("Target score must be between 1 and 99.")
        val updated = m.copy(
            startedAt = c.startedAt,
            targetScore = c.targetScore,
            endedAt = if (completed) c.endedAt else m.endedAt,
            durationSeconds = if (completed) c.durationSeconds else m.durationSeconds,
        )
        return recompute(d.put(updated), m.uid)
    }

    fun deleteMatch(d: TavliData, matchUid: String): TavliData {
        d.match(matchUid)
        return d.copy(matches = d.matches - matchUid, rounds = d.rounds.filterValues { it.matchUid != matchUid })
    }

    private fun reopenMatch(d: TavliData, c: ReopenMatch): TavliData {
        val m = d.match(c.matchUid)
        if (m.status != MatchStatus.completed) fail("Match is not finished.")
        assertNothingWaiting(m)
        return recompute(d.put(d.withRulesOfNow(reopen(m, c.at)).copy(roundStartedAt = c.at, roundPausedMs = 0)), m.uid)
    }

    private fun addPastMatch(d: TavliData, actor: Actor, c: AddPastMatch): TavliData {
        if (c.rounds.isEmpty()) fail("Add at least one round.")
        c.rounds.forEachIndexed { i, r ->
            if (r.winner != 1 && r.winner != 2) fail("Round ${i + 1}: pick the winner.")
            if (r.durationSeconds !in 0..24 * 3600) fail("Round ${i + 1}: check the duration.")
            pointsOrFail(r.points)
        }
        val playing = c.rounds.sumOf { it.durationSeconds }
        val end = c.endedAt ?: (c.startedAt + playing * 1000L)
        if (end < c.startedAt + playing * 1000L) fail("The end time is earlier than the start plus the rounds' playing time.")
        if (end > c.at + 60_000) fail("A past match cannot end in the future.")
        if (c.targetScore != null && c.targetScore !in 1..99) fail("Target score must be between 1 and 99.")
        assertPlayer(d, c.player1Uid)
        assertPlayer(d, c.player2Uid)
        if (c.player1Uid == c.player2Uid) fail("Pick two different players.")
        var out = d.put(
            Match(
                uid = c.matchUid,
                player1Uid = c.player1Uid,
                player2Uid = c.player2Uid,
                status = MatchStatus.completed,
                targetScore = c.targetScore,
                startedAt = c.startedAt,
                endedAt = end,
                durationSeconds = playing,
                roundStartedAt = end,
                createdByUid = actor.uid,
                createdAt = c.startedAt,
            ),
        )
        var t = c.startedAt
        c.rounds.forEachIndexed { i, r ->
            out = out.put(
                Round(
                    r.roundUid, c.matchUid, i + 1, r.gameType,
                    if (r.winner == 1) c.player1Uid else c.player2Uid,
                    r.points, t, t + r.durationSeconds * 1000L, r.durationSeconds,
                ),
            )
            t += r.durationSeconds * 1000L
        }
        return recompute(out, c.matchUid)
    }

    // ------------------------------------------------------------ abandoned matches

    /**
     * Finishes live matches whose current round passed an hour (pauses excluded)
     * or that sat paused for 12 hours: the unfinished round is dropped and the
     * match ends when the previous round was logged. Empty ones are discarded.
     */
    fun expireStale(d: TavliData, now: Long): TavliData {
        var out = d
        for (m in d.matches.values) {
            if (m.status != MatchStatus.active) continue
            // Questions, their time limits, and who still has to agree are the server's business.
            if (m.waiting?.stopsClock == true || m.question != null || mustAgree(m, null, true, null).isNotEmpty()) continue
            val pausedTooLong = m.pausedAt != null && now - m.pausedAt > Rules.MAX_PAUSE_MS
            if (roundElapsedMs(m, now) <= Rules.MAX_ROUND_MS && !pausedTooLong) continue
            if (m.roundsPlayed == 0) {
                out = deleteMatch(out, m.uid)
                continue
            }
            val pausedBefore = max(0, m.pausedMs - m.roundPausedMs)
            val ended = m.copy(
                status = MatchStatus.completed,
                endedAt = m.roundStartedAt,
                durationSeconds = max(0, ((m.roundStartedAt - m.startedAt - pausedBefore) / 1000.0).roundToInt()),
                pausedAt = null,
                pausedMs = pausedBefore,
                roundPausedMs = 0,
                waiting = null,
            )
            out = recompute(out.put(ended), m.uid)
        }
        return out
    }
}
