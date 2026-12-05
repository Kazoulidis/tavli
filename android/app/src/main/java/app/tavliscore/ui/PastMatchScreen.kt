package app.tavliscore.ui

import app.tavliscore.domain.t
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.data.Repository
import app.tavliscore.domain.GAME_LABEL
import app.tavliscore.domain.formatDuration
import app.tavliscore.model.AddPastMatch
import app.tavliscore.model.GameType
import app.tavliscore.model.PastRound

private data class Draft(val key: Int, val winner: Int? = null, val points: Int = 1, val game: GameType = GameType.portes, val minutes: String = "", val seconds: String = "")

/** Records a match played without the app; playing time is the sum of the round durations. */
@Composable
fun PastMatchScreen(repo: Repository, onSaved: (String) -> Unit) {
    val data by repo.data.collectAsStateWithLifecycle()
    var p1 by remember { mutableStateOf<String?>(null) }
    var p2 by remember { mutableStateOf<String?>(null) }
    var n1 by remember { mutableStateOf("") }
    var n2 by remember { mutableStateOf("") }
    var start by remember { mutableStateOf(toInput(repo.now())) }
    var end by remember { mutableStateOf("") }
    var target by remember { mutableStateOf("") }
    var nextKey by remember { mutableIntStateOf(1) }
    val rounds: SnapshotStateList<Draft> = remember { mutableStateListOf(Draft(0)) }
    var error by remember { mutableStateOf<String?>(null) }

    fun secs(d: Draft) = (d.minutes.toIntOrNull() ?: 0) * 60 + (d.seconds.toIntOrNull() ?: 0)
    fun name(side: Int): String {
        val v = if (side == 1) p1 else p2
        return when (v) { null -> t("Player {0}", side); "__new__" -> (if (side == 1) n1 else n2).ifBlank { t("Player {0}", side) }; else -> data.playerName(v) }
    }
    val score1 = rounds.sumOf { if (it.winner == 1) it.points else 0 }
    val score2 = rounds.sumOf { if (it.winner == 2) it.points else 0 }

    Page {
        PageTitle(t("Add a past match"), t("Enter the rounds in the order they were played."))
        TCard(Modifier.fillMaxWidth()) {
            PlayerChooser(t("Player {0}", 1), repo, p1, p2, n1, { p1 = it }, { n1 = it })
            Spacer(Modifier.height(8.dp))
            PlayerChooser(t("Player {0}", 2), repo, p2, p1, n2, { p2 = it }, { n2 = it })
            OutlinedTextField(start, { start = it }, Modifier.fillMaxWidth().padding(top = 8.dp), label = { Text(t("Started (yyyy-mm-dd hh:mm)")) }, singleLine = true)
            OutlinedTextField(end, { end = it }, Modifier.fillMaxWidth(), label = { Text(t("Ended (empty = start + playing time)")) }, singleLine = true)
            OutlinedTextField(target, { target = it.filter(Char::isDigit).take(2) }, Modifier.width(180.dp), label = { Text(t("Played to (empty = open)")) },
                singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
        }
        SectionTitle(t("Rounds") + "  ·  ${name(1)} $score1 – $score2 ${name(2)}")
        rounds.forEachIndexed { i, d ->
            // Keyed by the draft, so moving a round up or down moves its text fields (and focus) with it.
            key(d.key) { TCard(Modifier.fillMaxWidth().padding(bottom = 8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(t("Round {0}", i + 1), Modifier.weight(1f), fontWeight = FontWeight.Bold, color = T.ink)
                    TextButton({ if (i > 0) { rounds.removeAt(i); rounds.add(i - 1, d) } }, enabled = i > 0) { Text("↑") }
                    TextButton({ if (i < rounds.lastIndex) { rounds.removeAt(i); rounds.add(i + 1, d) } }, enabled = i < rounds.lastIndex) { Text("↓") }
                    TextButton({ rounds.removeAt(i) }, enabled = rounds.size > 1) { Text("✕", color = T.danger) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (side in 1..2) ChoiceChip(t("{0} won", name(side)), d.winner == side, Modifier.weight(1f)) { rounds[i] = d.copy(winner = side) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 6.dp)) {
                    for (p in 1..3) ChoiceChip("+$p", d.points == p, Modifier.weight(1f)) { rounds[i] = d.copy(points = p) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 6.dp)) {
                    for (g in GameType.entries) ChoiceChip(GAME_LABEL.getValue(g), d.game == g, Modifier.weight(1f)) { rounds[i] = d.copy(game = g) }
                }
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
                    OutlinedTextField(d.minutes, { rounds[i] = d.copy(minutes = it.filter(Char::isDigit).take(3)) }, Modifier.width(100.dp), label = { Text(t("min")) },
                        singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                    Spacer(Modifier.width(6.dp))
                    OutlinedTextField(d.seconds, { rounds[i] = d.copy(seconds = it.filter(Char::isDigit).take(2)) }, Modifier.width(100.dp), label = { Text(t("sec")) },
                        singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                }
            } }
        }
        SecondaryButton(t("+ Add round"), Modifier.fillMaxWidth()) {
            val last = rounds.lastOrNull()
            rounds.add(Draft(nextKey++, game = last?.game ?: GameType.portes, minutes = last?.minutes ?: "", seconds = last?.seconds ?: ""))
        }
        Muted(
            t("Playing time {0}", formatDuration(rounds.sumOf { secs(it) })) + " · " +
                if (score1 == score2) t("level score: saved as a draw") else t("{0} is recorded as the winner", if (score1 > score2) name(1) else name(2)),
            Modifier.padding(vertical = 8.dp),
        )
        ErrorText(error)
        PrimaryButton(t("Save match"), Modifier.fillMaxWidth()) {
            error = null
            val missing = rounds.indexOfFirst { it.winner == null }
            if (missing >= 0) { error = t("Round {0}: pick the winner.", missing + 1); return@PrimaryButton }
            val s = fromInput(start) ?: run { error = t("Start time: use yyyy-mm-dd hh:mm."); return@PrimaryButton }
            val e = if (end.isBlank()) null else fromInput(end) ?: run { error = t("End time: use yyyy-mm-dd hh:mm."); return@PrimaryButton }
            val a = resolveChosen(repo, p1, n1).getOrElse { error = it.message; return@PrimaryButton }
            val b = resolveChosen(repo, p2, n2).getOrElse { error = it.message; return@PrimaryButton }
            val uid = repo.newId()
            error = repo.run(
                AddPastMatch(
                    repo.newId(), uid, a, b, target.toIntOrNull(), s, e,
                    rounds.map { PastRound(repo.newId(), it.winner!!, it.points, it.game, secs(it)) }, repo.now(),
                ),
            )
            if (error == null) onSaved(uid)
        }
    }
}
