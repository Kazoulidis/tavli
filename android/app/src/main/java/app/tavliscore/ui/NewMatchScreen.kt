package app.tavliscore.ui

import app.tavliscore.domain.t
import app.tavliscore.domain.I18n
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.tavliscore.data.Repository
import app.tavliscore.domain.GAME_GREEK
import app.tavliscore.domain.GAME_LABEL
import app.tavliscore.model.CreateMatch
import app.tavliscore.model.GameType

@Composable
fun NewMatchScreen(repo: Repository, onStarted: (String) -> Unit) {
    val p1 = remember { PlayerPick(repo.actor.uid?.takeIf { repo.data.value.players[it]?.role in app.tavliscore.model.PLAYER_ROLES }) }
    val p2 = remember { PlayerPick() }
    var target by remember { mutableStateOf<Int?>(null) }
    var custom by remember { mutableStateOf(false) }
    var customText by remember { mutableStateOf("") }
    var game by remember { mutableStateOf(GameType.portes) }
    // As in this person's latest match; on a phone of its own, the latest of all.
    var inTurn by remember { mutableStateOf(repo.data.value.matches.values.filter { m -> repo.actor.uid.let { it == null || it == m.player1Uid || it == m.player2Uid || it == m.createdByUid } }.maxByOrNull { it.startedAt }?.inTurn == true) }
    var error by remember { mutableStateOf<String?>(null) }

    Page {
        PageTitle(t("New Match"), t("Pick the two players, an optional target and the first game."))
        TCard(Modifier.fillMaxWidth()) {
            PlayerChooser(t("Player {0}", 1), repo, p1, p2.uid)
            Spacer(Modifier.height(10.dp))
            PlayerChooser(t("Player {0}", 2), repo, p2, p1.uid)

            Spacer(Modifier.height(14.dp))
            Muted(t("PLAY TO"), size = 11)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 4.dp)) {
                ChoiceChip(t("Open"), !custom && target == null, Modifier.weight(1f)) { custom = false; target = null }
                for (t in listOf(3, 5, 7)) ChoiceChip("$t", !custom && target == t, Modifier.weight(1f)) { custom = false; target = t }
                ChoiceChip(t("Custom"), custom, Modifier.weight(1.3f)) { custom = true }
            }
            if (custom) OutlinedTextField(customText, { customText = it.filter(Char::isDigit).take(2) }, Modifier.padding(top = 6.dp).width(140.dp),
                label = { Text(t("Points")) }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            Muted(t("The match ends by itself at the target. An open match you finish yourself."), Modifier.padding(top = 4.dp))

            Spacer(Modifier.height(14.dp))
            Muted(t("FIRST GAME"), size = 11)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 4.dp)) {
                for (g in GameType.entries) ChoiceChip(GAME_LABEL.getValue(g), game == g, Modifier.weight(1f), sub = if (I18n.greek) null else GAME_GREEK.getValue(g)) { game = g }
            }
            InTurnSwitch(t("Play the games in turn"), inTurn, Modifier.fillMaxWidth().padding(top = 4.dp)) { inTurn = it }
            Muted(
                if (inTurn) t("{0}, then {1}, then {2}, and again. You can still change a round on the board.", GAME_LABEL.getValue(game), GAME_LABEL.getValue(game.next), GAME_LABEL.getValue(game.next.next))
                else t("Each new round starts as Portes; change it on the board when you play something else."),
            )

            Spacer(Modifier.height(14.dp))
            ErrorText(error)
            PrimaryButton(t("Start match"), Modifier.fillMaxWidth().padding(top = 6.dp)) {
                error = null
                val goal = if (custom) customText.toIntOrNull() ?: run { error = t("Type the target score."); return@PrimaryButton } else target
                val (a, b) = try {
                    resolveBoth(repo, p1, p2)
                } catch (e: PickProblem) { error = e.message; return@PrimaryButton }
                val uid = repo.newId()
                error = repo.run(CreateMatch(repo.newId(), uid, a, b, goal, game, repo.now(), inTurn))
                if (error == null) onStarted(uid)
            }
        }
    }
}

/** Whether the games take turns, for New Match and the board. The whole row can be tapped. */
@Composable
fun InTurnSwitch(text: String, on: Boolean, modifier: Modifier = Modifier, onChange: (Boolean) -> Unit) {
    Row(
        modifier.toggleable(on, role = androidx.compose.ui.semantics.Role.Switch, onValueChange = onChange).heightIn(min = 44.dp),
        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
    ) {
        Text(text, Modifier.weight(1f), fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold, color = T.ink, fontSize = 14.sp)
        Switch(on, null, colors = tavliSwitchColors())
    }
}
