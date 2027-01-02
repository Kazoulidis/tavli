package app.tavliscore.ui

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.data.Repository
import app.tavliscore.domain.*
import app.tavliscore.model.*
import kotlinx.coroutines.delay

/** A second tap this soon is the same hand, not another round. */
private const val SAME_TAP_MS = 1_200L

/**
 * Table mode, for a phone lying next to the board. Upright, each player has the half in front of them, the far one
 * turned around; sideways, the halves are next to each other for two people on the same side.
 */
@Composable
fun TableScreen(repo: Repository, first: String, leave: (String) -> Unit) {
    // A rematch carries on here, with everyone in their place; leaving then goes to the page of the latest match.
    var uid by rememberSaveable { mutableStateOf(first) }
    val close = { leave(uid) }
    val data by repo.data.collectAsStateWithLifecycle()
    val settings by repo.settings.collectAsStateWithLifecycle()
    val m = data.matches[uid]
    if (m == null || m.notStarted) {
        LaunchedEffect(uid) { close() }
        return
    }
    val actor = repo.actor
    val (left, right) = data.sides(m)
    val over = m.status == MatchStatus.completed
    val paused = m.pausedAt != null && m.question?.isFinal != true
    val open = !over && m.question == null
    var now by remember { mutableLongStateOf(repo.now()) }
    LaunchedEffect(Unit) { while (true) { now = repo.now(); delay(250) } }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(error) { if (error != null) { delay(5_000); error = null } }
    // Whoever holds the phone has the near half.
    var swapped by rememberSaveable { mutableStateOf(left.player.uid == actor.uid) }
    var facing by rememberSaveable { mutableStateOf(true) }
    var finishing by remember { mutableStateOf(false) }
    var lastTap by remember { mutableLongStateOf(0L) }
    val context = LocalContext.current
    HideSystemBars()
    KeepScreenOn(settings.screenOn && !over && m.pausedAt == null)

    fun score(winner: String, points: Int) {
        val at = repo.now()
        if (at - lastTap in 0 until SAME_TAP_MS) return
        lastTap = at
        error = repo.run(LogRound(repo.newId(), m.uid, repo.newId(), winner, points, m.nextGameType, m.roundsPlayed, at))
        if (error == null) scored(context, points, settings.sound)
    }

    @Composable
    fun Half(s: Side, far: Boolean, turned: Boolean, edge: WindowInsetsSides, modifier: Modifier) {
        val won = over && m.winnerUid == s.player.uid
        val first = s === left
        val bg = if (first) T.felt else T.surface
        val fg = if (first) T.onFelt else T.ink
        BoxWithConstraints(
            modifier.background(bg)
                .clickable(enabled = open && actor.canPlay, onClickLabel = t("{0} wins, 1 point", s.player.name)) { score(s.player.uid, 1) }
                // The colour goes behind the camera, the contents stay clear of it.
                .windowInsetsPadding(WindowInsets.displayCutout.only(edge))
                .then(if (far && turned) Modifier.rotate(180f) else Modifier)
                .alpha(if (over && !won) 0.6f else 1f)
                .padding(horizontal = 12.dp, vertical = 6.dp),
            contentAlignment = Alignment.Center,
        ) {
            val digits = min(maxHeight * 0.48f, maxWidth * 0.5f)
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                // Sized by the screen and not by the phone's text size: everything here has to fit one half.
                Text(s.player.name, color = fg, fontSize = fixed(22.dp), lineHeight = fixed(28.dp), fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("${s.score}", color = fg, fontSize = fixed(digits), lineHeight = fixed(digits * 1.08f), fontWeight = FontWeight.Black, maxLines = 1)
                val note = when {
                    won -> t("Winner")
                    over -> ""
                    m.targetScore != null -> t("{0} to go", maxOf(0, m.targetScore - s.score))
                    actor.canPlay -> t("Tap here for +1")
                    else -> ""
                }
                Text(note, color = fg, fontSize = fixed(15.dp), lineHeight = fixed(20.dp), fontWeight = if (won) FontWeight.Bold else FontWeight.Normal)
                if (actor.canPlay && !over) Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    for (n in 2..3) Box(
                        Modifier.size(84.dp, 48.dp).alpha(if (open) 1f else 0.4f).clip(RoundedCornerShape(12.dp)).border(1.5.dp, fg, RoundedCornerShape(12.dp))
                            .clickable(enabled = open, onClickLabel = t(if (n == 2) "{0} wins with a gammon, 2 points" else "{0} wins with a backgammon, 3 points", s.player.name)) { score(s.player.uid, n) },
                        contentAlignment = Alignment.Center,
                    ) { Text("+$n", color = fg, fontSize = fixed(20.dp), fontWeight = FontWeight.Black) }
                }
            }
        }
    }

    @Composable
    fun Status(modifier: Modifier) {
        val canChange = open && actor.canPlay
        Column(
            modifier.clip(RoundedCornerShape(12.dp))
                .clickable(enabled = canChange, onClickLabel = t("Change the game")) { error = repo.run(SetNextGame(repo.newId(), m.uid, m.nextGameType.next)) }
                .padding(horizontal = 2.dp, vertical = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(formatClock(matchElapsedMs(m, now)), color = T.ink, fontSize = fixed(18.dp), lineHeight = fixed(22.dp), fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold)
            val text = when {
                over -> t("Finished")
                m.question != null -> questionText(data, m)?.waitingFor ?: t("Waiting")
                paused -> t("Paused")
                else -> t("Round {0}", m.playingRound) + " · " + GAME_LABEL.getValue(m.nextGameType)
            }
            Text(text, color = if (canChange && !paused) T.felt else T.muted, fontSize = fixed(12.dp), lineHeight = fixed(16.dp), fontWeight = FontWeight.SemiBold, maxLines = 2, textAlign = TextAlign.Center, overflow = TextOverflow.Ellipsis)
        }
    }

    val ended = m.endedAt ?: 0
    val again: (@Composable (Modifier) -> Unit)? = if (!over || !actor.canPlay || m.question != null || now - ended >= Rules.REMATCH_WINDOW_MS) null else { modifier ->
        val shape = RoundedCornerShape(12.dp)
        Box(
            modifier.height(44.dp).clip(shape).background(T.felt).clickable { startRematch(repo, m, { error = it }) { uid = it } }.padding(horizontal = 14.dp),
            contentAlignment = Alignment.Center,
        ) { Text(t("Rematch"), color = T.onFelt, fontSize = fixed(15.dp), lineHeight = fixed(20.dp), fontWeight = FontWeight.Bold, maxLines = 1) }
    }
    val canUndo = actor.canPlay && m.roundsPlayed > 0 && m.question == null && (!over || now - ended < Rules.UNDO_WINDOW_MS)
    fun tools(sideways: Boolean): List<@Composable () -> Unit> = buildList {
        if (!over) add { Tool(TavliIcons.Swap, t("Swap sides"), quarterTurn = sideways) { swapped = !swapped } }
        if (actor.canPlay && !over) add {
            Tool(if (paused) TavliIcons.Play else TavliIcons.Pause, if (paused) t("Resume") else t("Pause"), m.question == null) {
                error = repo.run(SetPaused(repo.newId(), m.uid, !paused, repo.now()))
            }
        }
        if (actor.canPlay) add { Tool(TavliIcons.Undo, t("Undo last round"), canUndo) { error = repo.run(UndoLastRound(repo.newId(), m.uid, m.roundsPlayed, repo.now())) } }
        // An open match has no last point, so it is finished by hand.
        if (actor.canPlay && open && m.targetScore == null && m.roundsPlayed > 0) add { Tool(TavliIcons.Check, t("Finish match")) { finishing = true } }
    }
    val turn: @Composable () -> Unit = { Tool(TavliIcons.Turn, t("Turn the far half around")) { facing = !facing } }
    val closing: @Composable () -> Unit = { Tool(TavliIcons.Close, t("Leave table mode")) { close() } }

    val a = if (swapped) right else left
    val b = if (swapped) left else right
    BoxWithConstraints(Modifier.fillMaxSize().background(T.bg)) {
        if (maxWidth > maxHeight) Row(Modifier.fillMaxSize()) {
            Half(a, far = true, turned = false, WindowInsetsSides.Left, Modifier.weight(1f).fillMaxHeight())
            Column(Modifier.width(116.dp).fillMaxHeight().padding(6.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.SpaceBetween) {
                closing()
                Status(Modifier.fillMaxWidth())
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    again?.invoke(Modifier.fillMaxWidth())
                    for (pair in tools(sideways = true).chunked(2)) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { pair.forEach { it() } }
                }
            }
            Half(b, far = false, turned = false, WindowInsetsSides.Right, Modifier.weight(1f).fillMaxHeight())
        } else Column(Modifier.fillMaxSize()) {
            Half(a, far = true, turned = facing, WindowInsetsSides.Top, Modifier.weight(1f).fillMaxWidth())
            Row(Modifier.fillMaxWidth().padding(6.dp), horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                closing()
                Status(Modifier.weight(1f))
                if (!over) turn()
                again?.invoke(Modifier)
                tools(sideways = false).forEach { it() }
            }
            Half(b, far = false, turned = false, WindowInsetsSides.Bottom, Modifier.weight(1f).fillMaxWidth())
        }
        error?.let { Box(Modifier.align(Alignment.BottomCenter).padding(12.dp)) { ErrorText(it) } }
    }

    if (finishing) AlertDialog(
        onDismissRequest = { finishing = false },
        title = { Text(t("Finish this match at {0}–{1}?", left.score, right.score)) },
        confirmButton = { TextButton({ finishing = false; error = repo.run(FinishMatch(repo.newId(), m.uid, repo.now())) }) { Text(t("Finish match")) } },
        dismissButton = { TextButton({ finishing = false }) { Text(t("Cancel")) } },
    )
}

/** A size that stays the same when the phone's text is set larger. */
@Composable
private fun fixed(size: Dp) = with(LocalDensity.current) { size.toSp() }

@Composable
private fun Tool(icon: ImageVector, label: String, enabled: Boolean = true, quarterTurn: Boolean = false, onClick: () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Box(
        Modifier.size(44.dp).alpha(if (enabled) 1f else 0.4f).clip(shape).background(T.surface).border(1.dp, T.line, shape)
            .semantics { contentDescription = label }.clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, null, if (quarterTurn) Modifier.rotate(90f) else Modifier, tint = T.ink) }
}

/** The whole screen for the two halves; a swipe from the edge shows the bars for a moment. */
@Composable
private fun HideSystemBars() {
    val window = LocalActivity.current?.window ?: return
    DisposableEffect(window) {
        val bars = WindowCompat.getInsetsController(window, window.decorView)
        bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        bars.hide(WindowInsetsCompat.Type.systemBars())
        onDispose { bars.show(WindowInsetsCompat.Type.systemBars()) }
    }
}
