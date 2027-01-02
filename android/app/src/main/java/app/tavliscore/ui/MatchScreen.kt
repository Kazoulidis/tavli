@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package app.tavliscore.ui

import android.view.WindowManager
import androidx.activity.compose.LocalActivity
import app.tavliscore.domain.caps
import app.tavliscore.domain.t
import app.tavliscore.domain.I18n
import android.content.Context
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.data.Repository
import app.tavliscore.domain.*
import app.tavliscore.model.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@Composable
fun MatchScreen(repo: Repository, uid: String, open: (String) -> Unit, close: () -> Unit) {
    val data by repo.data.collectAsStateWithLifecycle()
    val settings by repo.settings.collectAsStateWithLifecycle()
    val m = data.matches[uid]
    if (m == null) {
        Page { EmptyCard(t("This match no longer exists.")) }
        return
    }
    val actor = repo.actor
    val tools = settings.tools && actor.isAdmin
    val (left, right) = data.sides(m)
    val rounds = data.roundsOf(uid)
    var error by remember { mutableStateOf<String?>(null) }
    val run: (Command) -> Unit = { c -> error = repo.run(c) }

    Page {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp, bottom = 8.dp)) {
            Text(t("{0} vs {1}", left.player.name, right.player.name), Modifier.weight(1f), fontSize = 20.sp, fontWeight = FontWeight.Bold, color = T.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            StatusPill(m)
        }
        Muted(formatDate(m.startedAt) + (m.targetScore?.let { " · " + t("to {0}", it) } ?: ""), Modifier.padding(bottom = 8.dp))
        ErrorText(error)
        WaitingCard(repo, data, m, tools, close) { error = it }
        // Asked for, but not everyone has agreed (yet): there is no board.
        if (m.notStarted) {
            if (m.question == null && m.waiting?.byUid != actor.uid) EmptyCard(t("This match did not start."))
            return@Page
        }

        if (m.status == MatchStatus.active) {
            KeepScreenOn(settings.screenOn && m.pausedAt == null)
            LiveTracker(repo, m, left, right, rounds.lastOrNull(), actor.canPlay, settings.sound, { open("table/${m.uid}") }) { error = it }
        } else {
            FinishedSummary(repo, data, m, left, right)
            val now = repo.now()
            val ended = m.endedAt ?: 0
            val firstGame = rounds.firstOrNull()?.gameType ?: GameType.portes
            if (actor.canPlay && m.question == null && now - ended < Rules.REMATCH_WINDOW_MS) Rematch(m, firstGame) {
                startRematch(repo, m, { error = it }) { close(); open("match/$it") }
            }
            if (m.question == null && rounds.isNotEmpty()) {
                val context = LocalContext.current
                val scope = rememberCoroutineScope()
                SecondaryButton(t("Share result"), Modifier.fillMaxWidth().padding(top = 8.dp), icon = TavliIcons.Share) {
                    scope.launch { error = if (ResultCard.share(context, repo, m)) null else t("The picture could not be made.") }
                }
            }
            if (actor.canPlay && m.question == null && m.targetScore != null && (tools || now - ended < Rules.EXTEND_WINDOW_MS)) ExtendCard(repo, m) { error = it }
            if (actor.canPlay && m.question == null && rounds.isNotEmpty() && now - ended < Rules.UNDO_WINDOW_MS) {
                TCard(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                    Muted(t("Finished by mistake?"), size = 13)
                    Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        SecondaryButton(t("Resume match"), Modifier.weight(1f)) { run(ResumeMatch(repo.newId(), m.uid, repo.now())) }
                        SecondaryButton(t("Undo last round"), Modifier.weight(1f)) { run(UndoLastRound(repo.newId(), m.uid, m.roundsPlayed, repo.now())) }
                    }
                }
            }
        }

        SectionTitle(t("Rounds"))
        if (rounds.isEmpty()) EmptyCard(t("No rounds yet."))
        val editable = ((m.status == MatchStatus.active && actor.canPlay) || tools) && m.question == null
        var running1 = 0; var running2 = 0
        val withScore = rounds.map { r ->
            if (r.winnerUid == left.player.uid) running1 += r.points else running2 += r.points
            r to "$running1–$running2"
        }
        if (rounds.isNotEmpty()) TCard(Modifier.fillMaxWidth()) {
            for ((r, score) in withScore.reversed()) RoundRow(repo, data, m, r, score, editable, tools) { error = it }
        }
        if (rounds.isNotEmpty()) Muted(
            GameType.entries.joinToString(" · ") { g -> "${GAME_LABEL.getValue(g)} ${rounds.count { it.gameType == g }}" } +
                " · " + t("Gammons {0} · Backgammons {1}", rounds.count { it.points == 2 }, rounds.count { it.points == 3 }),
            Modifier.padding(top = 6.dp),
        )

        if (tools) AdminPanel(repo, m, rounds.size, close) { error = it }
    }
}

/** A phone beside the board can be tapped without unlocking it first. */
@Composable
internal fun KeepScreenOn(on: Boolean) {
    val window = LocalActivity.current?.window ?: return
    // The window's own flag: a view's keepScreenOn sticks once the app has been in the background and back.
    DisposableEffect(window, on) {
        if (on) { keepers++; window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
        onDispose { if (on && --keepers == 0) window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }
}

/** Live matches on screen: two while one page slides over another, and the one leaving must not let the screen sleep. */
private var keepers = 0

// ---------------------------------------------------------------- live

@Composable
private fun LiveTracker(
    repo: Repository,
    m: Match,
    left: Side,
    right: Side,
    last: Round?,
    canPlay: Boolean,
    sound: Boolean,
    openTable: () -> Unit,
    onError: (String?) -> Unit,
) {
    val context = LocalContext.current
    var now by remember { mutableLongStateOf(repo.now()) }
    LaunchedEffect(Unit) { while (true) { now = System.currentTimeMillis(); delay(250) } }
    // Done at the board, and only the final score is still to be agreed.
    val over = m.question?.isFinal == true
    val paused = m.pausedAt != null && !over
    // Nobody can score until the question is answered.
    val free = m.question == null
    val roundMs = playingMs(m, now)
    val roundLong = !over && roundMs > 50 * 60_000

    fun score(winner: String, points: Int) {
        val err = repo.run(LogRound(repo.newId(), m.uid, repo.newId(), winner, points, m.nextGameType, m.roundsPlayed, repo.now()))
        onError(err)
        // Sound and buzz confirm a scored round, so not for a refused one (a double tap after the last round, say).
        if (err == null) scored(context, points, sound)
    }

    @Composable
    fun PlayerCard(s: Side, modifier: Modifier) {
        val toGo = m.targetScore?.let { maxOf(0, it - s.score) }
        TCard(modifier) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                Avatar(repo, s.player, 26.dp); Spacer(Modifier.width(6.dp))
                Text(s.player.name, fontWeight = FontWeight.Bold, color = T.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Text("${s.score}", Modifier.fillMaxWidth(), fontSize = 60.sp, fontWeight = FontWeight.Black, textAlign = TextAlign.Center, color = T.ink, lineHeight = 62.sp)
            Muted(plural(s.rounds, "round") + (toGo?.let { " · " + t("{0} to go", it) } ?: ""), Modifier.fillMaxWidth(), align = TextAlign.Center)
            if (canPlay) {
                Spacer(Modifier.height(10.dp))
                Button({ score(s.player.uid, 1) }, Modifier.fillMaxWidth().height(56.dp), enabled = free, shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = T.felt, contentColor = T.onFelt)) {
                    Text("+1", fontSize = 24.sp, fontWeight = FontWeight.Black)
                }
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    SmallPoints("+2", T.woodSoft, T.wood, Modifier.weight(1f), free) { score(s.player.uid, 2) }
                    SmallPoints("+3", T.dangerSoft, T.danger, Modifier.weight(1f), free) { score(s.player.uid, 3) }
                }
            }
        }
    }

    @Composable
    fun Controls(modifier: Modifier) {
        Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            TCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    FlowRow(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Clock(t("Match"), matchElapsedMs(m, now), true, false)
                        if (!over) Clock(t("Round {0}", m.playingRound), roundMs, false, roundLong)
                    }
                    IconToggle(if (sound) TavliIcons.Sound else TavliIcons.Mute, if (sound) t("Sound on") else t("Sound off"), if (sound) T.felt else T.muted) { repo.setSound(!sound) }
                    if (canPlay && !over) {
                        Spacer(Modifier.width(6.dp))
                        if (paused) IconToggle(TavliIcons.Play, t("Resume"), T.onFelt, T.felt) { onError(repo.run(SetPaused(repo.newId(), m.uid, false, repo.now()))) }
                        else IconToggle(TavliIcons.Pause, t("Pause"), T.ink) { onError(repo.run(SetPaused(repo.newId(), m.uid, true, repo.now()))) }
                    }
                }
            }
            if (roundLong) Banner(t("This round has run for almost an hour. At one hour it is dropped and the match finishes at the current score."), T.dangerSoft, T.danger)
            if (paused) Banner(t("Paused. The clocks are stopped."), T.woodSoft, T.wood)
            if (free) TCard(Modifier.fillMaxWidth()) {
                Muted(t("ROUND {0} GAME", m.roundsPlayed + 1), size = 11)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 4.dp)) {
                    for (g in GameType.entries) ChoiceChip(GAME_LABEL.getValue(g), m.nextGameType == g, Modifier.weight(1f), sub = if (I18n.greek) null else GAME_GREEK.getValue(g)) {
                        if (canPlay) onError(repo.run(SetNextGame(repo.newId(), m.uid, g)))
                    }
                }
                if (canPlay) InTurnSwitch(t("Play the games in turn"), m.inTurn, Modifier.fillMaxWidth().padding(top = 4.dp)) {
                    onError(repo.run(SetNextGame(repo.newId(), m.uid, m.nextGameType, it)))
                } else if (m.inTurn) Muted(t("Games in turn"), Modifier.padding(top = 4.dp))
            }
            if (canPlay) TCard(Modifier.fillMaxWidth()) {
                // Always present, so the layout does not jump when the first round is logged.
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.heightIn(min = 40.dp)) {
                    if (last != null) {
                        Text(
                            t("Round {0}", last.roundNumber) + ": ${repo.data.value.playerName(last.winnerUid)} +${last.points} · ${GAME_LABEL.getValue(last.gameType)}",
                            Modifier.weight(1f), color = T.muted, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        )
                        if (free) TextButton({ onError(repo.run(UndoLastRound(repo.newId(), m.uid, m.roundsPlayed, repo.now()))) }) {
                            Text(t("Undo"), color = T.felt, fontWeight = FontWeight.Bold)
                        }
                    } else Muted(if (free) t("First round in progress") else t("Waiting"), size = 14)
                }
            }
            SecondaryButton(t("Table mode"), Modifier.fillMaxWidth(), icon = TavliIcons.Table, onClick = openTable)
            if (canPlay) Row(verticalAlignment = Alignment.CenterVertically) {
                Muted(m.targetScore?.let { t("First to {0} wins.", it) } ?: t("Open match."), Modifier.weight(1f))
                if (free) SecondaryButton(if (m.roundsPlayed == 0) t("Discard match") else t("Finish match")) {
                    onError(repo.run(FinishMatch(repo.newId(), m.uid, repo.now())))
                }
            }
        }
    }

    // Upright: scores on top, controls below. Sideways: the players flank the controls.
    val config = LocalConfiguration.current
    if (config.screenWidthDp > config.screenHeightDp && config.screenWidthDp >= 600) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PlayerCard(left, Modifier.weight(1f))
            Controls(Modifier.weight(1.2f))
            PlayerCard(right, Modifier.weight(1f))
        }
    } else {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PlayerCard(left, Modifier.weight(1f))
            PlayerCard(right, Modifier.weight(1f))
        }
        Spacer(Modifier.height(10.dp))
        Controls(Modifier.fillMaxWidth())
    }
}

/** The dice and a buzz, more of both for a gammon or backgammon. */
internal fun scored(context: Context, points: Int, sound: Boolean) {
    if (sound) DiceSound.play(points + 1)
    vibrate(context, points)
}

private fun vibrate(context: Context, points: Int) {
    val v = context.getSystemService(Vibrator::class.java) ?: return
    val pattern = when (points) {
        1 -> longArrayOf(0, 30)
        2 -> longArrayOf(0, 30, 40, 30)
        else -> longArrayOf(0, 30, 40, 30, 40, 30)
    }
    v.vibrate(VibrationEffect.createWaveform(pattern, -1))
}

@Composable
private fun SmallPoints(text: String, bg: Color, fg: Color, modifier: Modifier, enabled: Boolean, onClick: () -> Unit) {
    Box(
        modifier.height(40.dp).alpha(if (enabled) 1f else 0.4f).clip(RoundedCornerShape(12.dp)).background(bg).clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Text(text, color = fg, fontWeight = FontWeight.Black, fontSize = 15.sp) }
}

@Composable
private fun IconToggle(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, tint: Color, bg: Color = T.surface2, onClick: () -> Unit) {
    Box(
        Modifier.size(48.dp).clip(RoundedCornerShape(12.dp)).background(bg).clickable(onClickLabel = label, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, label, tint = tint) }
}

@Composable
private fun Clock(label: String, ms: Long, big: Boolean, warn: Boolean) {
    Column {
        Text(label.caps(), fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = T.muted)
        Text(
            formatClock(ms), fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold,
            fontSize = if (big) 24.sp else 18.sp, color = if (warn) T.danger else if (big) T.ink else T.muted,
        )
    }
}

@Composable
private fun Banner(text: String, bg: Color, fg: Color) {
    Text(text, Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(bg).padding(10.dp), color = fg, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
}

// ---------------------------------------------------------------- finished

@Composable
private fun FinishedSummary(repo: Repository, data: TavliData, m: Match, left: Side, right: Side) {
    val elo = remember(data, m.uid) { Elo.of(data).matches[m.uid] }
    TCard(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            for ((i, s) in listOf(left, right).withIndex()) {
                if (i == 1) Text("–", fontSize = 24.sp, color = T.muted)
                val won = m.winnerUid == s.player.uid
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Avatar(repo, s.player, 40.dp)
                    Text(s.player.name, fontWeight = if (won) FontWeight.Black else FontWeight.Normal, color = if (won) T.ink else T.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("${s.score}", fontSize = 36.sp, fontWeight = if (won) FontWeight.Black else FontWeight.SemiBold, color = if (won) T.ink else T.muted)
                    Muted(plural(s.rounds, "round"))
                    elo?.get(s.player.uid)?.let { Muted("Elo ${Elo.text(it.after)} (${Elo.delta(it)})") }
                }
            }
        }
        HorizontalDivider(color = T.line, modifier = Modifier.padding(vertical = 8.dp))
        Muted(
            (if (m.winnerUid != null) t("{0} won", data.playerName(m.winnerUid)) else t("Draw")) +
                " · ${plural(m.roundsPlayed, "round")} · ${formatDuration(m.durationSeconds)} · " + t("finished {0}", formatDate(m.endedAt)),
            Modifier.fillMaxWidth(), size = 13, align = TextAlign.Center,
        )
    }
}

/** Starts [m] again: the same players, target, first game and turns. */
internal fun startRematch(repo: Repository, m: Match, onError: (String?) -> Unit, started: (String) -> Unit) {
    val data = repo.data.value
    // The two may already have a match on, started from another phone: that one is the rematch.
    val pair = setOf(m.player1Uid, m.player2Uid)
    val live = data.matches.values.firstOrNull { it.status == MatchStatus.active && it.question?.isFinal != true && !(it.notStarted && it.question == null) && setOf(it.player1Uid, it.player2Uid) == pair }
    val next = live?.uid ?: repo.newId()
    val firstGame = data.roundsOf(m.uid).firstOrNull()?.gameType ?: GameType.portes
    val error = if (live != null) null else repo.run(CreateMatch(repo.newId(), next, m.player1Uid, m.player2Uid, m.targetScore, firstGame, repo.now(), m.inTurn))
    onError(error)
    if (error == null) started(next)
}

/** Starts another match with the same players, target and first game. */
@Composable
private fun Rematch(m: Match, game: GameType, start: () -> Unit) {
    PrimaryButton(t("Rematch"), Modifier.fillMaxWidth().padding(top = 8.dp), onClick = start)
    Muted(
        (m.targetScore?.let { t("to {0}", it) } ?: t("Open match")) + " · " + GAME_LABEL.getValue(game) + if (m.inTurn) " · " + t("Games in turn") else "",
        Modifier.fillMaxWidth().padding(top = 2.dp), align = TextAlign.Center,
    )
}

@Composable
private fun ExtendCard(repo: Repository, m: Match, onError: (String?) -> Unit) {
    var custom by remember { mutableStateOf("") }
    val base = maxOf(m.targetScore ?: 0, m.player1Score, m.player2Score)
    TCard(Modifier.fillMaxWidth().padding(top = 8.dp)) {
        Text(t("Keep playing?"), fontWeight = FontWeight.Bold, color = T.ink)
        Muted(t("Extend this match beyond {0} points. Play to:", m.targetScore), size = 13)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 6.dp)) {
            for (n in listOf(base + 2, base + 3, base + 5).filter { it <= 99 }) {
                ChoiceChip("$n", false, Modifier.weight(1f)) { onError(repo.run(ExtendMatch(repo.newId(), m.uid, n, repo.now()))) }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
            OutlinedTextField(custom, { custom = it.filter(Char::isDigit).take(2) }, Modifier.width(110.dp), singleLine = true,
                label = { Text(t("Target")) }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            Spacer(Modifier.width(8.dp))
            PrimaryButton(t("Extend"), enabled = custom.isNotEmpty()) { onError(repo.run(ExtendMatch(repo.newId(), m.uid, custom.toInt(), repo.now()))) }
        }
    }
}

// ---------------------------------------------------------------- rounds

@Composable
private fun RoundRow(repo: Repository, data: TavliData, m: Match, r: Round, score: String, editable: Boolean, tools: Boolean, onError: (String?) -> Unit) {
    var editing by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Text("${r.roundNumber}", Modifier.width(24.dp), color = T.muted, textAlign = TextAlign.End)
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(2.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                Text(data.playerName(r.winnerUid), fontWeight = FontWeight.SemiBold, color = T.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                PointsBadge(r.points)
                GameBadge(r.gameType)
            }
            Muted(formatDuration(r.durationSeconds) + " · " + t("score {0}", score))
        }
        if (editable) {
            IconButton({ editing = true }) { Icon(Icons.Filled.Edit, t("Edit round {0}", r.roundNumber), tint = T.felt) }
            IconButton({ onError(repo.run(DeleteRound(repo.newId(), r.uid))) }) { Icon(Icons.Filled.Delete, t("Delete round {0}", r.roundNumber), tint = T.danger) }
        }
    }
    if (editing) RoundDialog(
        title = t("Edit round {0}", r.roundNumber),
        m = m, data = data, initialWinner = r.winnerUid, initialPoints = r.points, initialGame = r.gameType,
        initialSeconds = r.durationSeconds, showDuration = tools, showPosition = 0,
        onDismiss = { editing = false },
    ) { winner, points, game, seconds, _ ->
        val err = repo.run(UpdateRound(repo.newId(), r.uid, winner, points, game, if (tools) seconds else null))
        onError(err); if (err == null) editing = false
    }
}

/** Shared editor for a round: winner, points, game and (admins) duration and position. */
@Composable
private fun RoundDialog(
    title: String,
    m: Match,
    data: TavliData,
    initialWinner: String?,
    initialPoints: Int,
    initialGame: GameType,
    initialSeconds: Int,
    showDuration: Boolean,
    /** Number of existing rounds when choosing a position; 0 hides the choice. */
    showPosition: Int,
    onDismiss: () -> Unit,
    onSave: (winner: String, points: Int, game: GameType, seconds: Int, position: Int?) -> Unit,
) {
    var winner by remember { mutableStateOf(initialWinner) }
    var points by remember { mutableIntStateOf(initialPoints) }
    var game by remember { mutableStateOf(initialGame) }
    var minutes by remember { mutableStateOf((initialSeconds / 60).toString()) }
    var seconds by remember { mutableStateOf((initialSeconds % 60).toString()) }
    var position by remember { mutableIntStateOf(showPosition + 1) }
    val (l, r) = data.sides(m)
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        confirmButton = {
            TextButton({
                val w = winner ?: return@TextButton
                onSave(w, points, game, (minutes.toIntOrNull() ?: 0) * 60 + (seconds.toIntOrNull() ?: 0), if (showPosition > 0) position else null)
            }, enabled = winner != null) { Text(t("Save")) }
        },
        dismissButton = { TextButton(onDismiss) { Text(t("Cancel")) } },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (showPosition > 0) {
                    Muted(t("THIS IS ROUND"), size = 11)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        for (n in 1..(showPosition + 1)) ChoiceChip("$n", position == n) { position = n }
                    }
                    Muted(if (position <= showPosition) t("Round {0} and later move up one.", position) else t("After the last round."))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (s in listOf(l, r)) ChoiceChip(s.player.name, winner == s.player.uid, Modifier.weight(1f)) { winner = s.player.uid }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (p in 1..3) ChoiceChip("+$p", points == p, Modifier.weight(1f)) { points = p }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (g in GameType.entries) ChoiceChip(GAME_LABEL.getValue(g), game == g, Modifier.weight(1f)) { game = g }
                }
                if (showDuration) Row(verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(minutes, { minutes = it.filter(Char::isDigit).take(3) }, Modifier.width(90.dp), label = { Text(t("min")) }, singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                    Spacer(Modifier.width(8.dp))
                    OutlinedTextField(seconds, { seconds = it.filter(Char::isDigit).take(2) }, Modifier.width(90.dp), label = { Text(t("sec")) }, singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                }
            }
        },
    )
}

// ---------------------------------------------------------------- admin tools

private val inputFormat = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")

fun toInput(ms: Long?): String = ms?.let { inputFormat.format(Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault())) } ?: ""
fun fromInput(s: String): Long? = runCatching {
    LocalDateTime.parse(s.trim(), inputFormat).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
}.getOrNull()

@Composable
private fun AdminPanel(repo: Repository, m: Match, roundCount: Int, close: () -> Unit, onError: (String?) -> Unit) {
    var start by remember(m.uid) { mutableStateOf(toInput(m.startedAt)) }
    var end by remember(m.uid) { mutableStateOf(toInput(m.endedAt)) }
    val d = m.durationSeconds ?: 0
    var minutes by remember(m.uid) { mutableStateOf((d / 60).toString()) }
    var seconds by remember(m.uid) { mutableStateOf((d % 60).toString()) }
    var target by remember(m.uid) { mutableStateOf(m.targetScore?.toString() ?: "") }
    var adding by remember { mutableStateOf(false) }
    val completed = m.status == MatchStatus.completed

    SectionTitle(t("Admin tools"))
    TCard(Modifier.fillMaxWidth(), border = T.wood.copy(alpha = 0.5f)) {
        Muted(t("Changes here rewrite history; totals and stats are recalculated."), size = 13)
        OutlinedTextField(start, { start = it }, Modifier.fillMaxWidth(), label = { Text(t("Started (yyyy-mm-dd hh:mm)")) }, singleLine = true)
        if (completed) OutlinedTextField(end, { end = it }, Modifier.fillMaxWidth(), label = { Text(t("Ended (yyyy-mm-dd hh:mm)")) }, singleLine = true)
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (completed) {
                OutlinedTextField(minutes, { minutes = it.filter(Char::isDigit).take(4) }, Modifier.width(110.dp), label = { Text(t("Play min")) }, singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                Spacer(Modifier.width(6.dp))
                OutlinedTextField(seconds, { seconds = it.filter(Char::isDigit).take(2) }, Modifier.width(90.dp), label = { Text(t("sec")) }, singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                Spacer(Modifier.width(6.dp))
            }
            OutlinedTextField(target, { target = it.filter(Char::isDigit).take(2) }, Modifier.width(100.dp), label = { Text(t("Target")) }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
        }
        PrimaryButton(t("Save match"), Modifier.padding(top = 6.dp)) {
            val s = fromInput(start) ?: return@PrimaryButton onError(t("Start time: use yyyy-mm-dd hh:mm."))
            val e = if (completed) fromInput(end) ?: return@PrimaryButton onError(t("End time: use yyyy-mm-dd hh:mm.")) else null
            onError(repo.run(UpdateMatch(repo.newId(), m.uid, s, e, (minutes.toIntOrNull() ?: 0) * 60 + (seconds.toIntOrNull() ?: 0), target.toIntOrNull())))
        }
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            SecondaryButton(t("Add a missed round"), Modifier.weight(1f)) { adding = true }
            if (completed) SecondaryButton(t("Re-open"), Modifier.weight(1f)) { onError(repo.run(ReopenMatch(repo.newId(), m.uid, repo.now()))) }
        }
        SecondaryButton(t("Delete match"), Modifier.fillMaxWidth().padding(top = 6.dp), danger = true) {
            val err = repo.run(DeleteMatch(repo.newId(), m.uid))
            onError(err); if (err == null) close()
        }
    }
    if (adding) RoundDialog(
        title = t("Add a missed round"), m = m, data = repo.data.value, initialWinner = null, initialPoints = 1,
        initialGame = GameType.portes, initialSeconds = 0, showDuration = true, showPosition = roundCount,
        onDismiss = { adding = false },
    ) { winner, points, game, secs, position ->
        val err = repo.run(AddRound(repo.newId(), m.uid, repo.newId(), position, winner, points, game, secs, repo.now()))
        onError(err); if (err == null) adding = false
    }
}
