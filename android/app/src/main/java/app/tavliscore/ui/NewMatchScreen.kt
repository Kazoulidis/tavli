package app.tavliscore.ui

import app.tavliscore.domain.caps
import app.tavliscore.domain.t
import app.tavliscore.domain.I18n
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.data.Repository
import app.tavliscore.domain.GAME_GREEK
import app.tavliscore.domain.GAME_LABEL
import app.tavliscore.domain.Ops
import app.tavliscore.domain.Stats
import app.tavliscore.model.CreateMatch
import app.tavliscore.model.CreatePlayer
import app.tavliscore.model.GameType

private const val NEW = "__new__"

/** Picks an existing player or types a new one; returns the uid to use (creating the player). */
@Composable
fun PlayerChooser(
    label: String,
    repo: Repository,
    value: String?,
    exclude: String?,
    newName: String,
    onValue: (String) -> Unit,
    onNewName: (String) -> Unit,
) {
    val data by repo.data.collectAsStateWithLifecycle()
    var open by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth()) {
        Muted(label.caps(), size = 11)
        Box {
            val text = when (value) {
                null -> t("Choose a player…")
                NEW -> t("+ New player")
                else -> data.playerName(value)
            }
            ChoiceChip(text, value != null, Modifier.fillMaxWidth()) { open = true }
            DropdownMenu(open, { open = false }) {
                for (p in Stats.players(data)) if (p.uid != exclude) DropdownMenuItem({ Text(p.name) }, { onValue(p.uid); open = false })
                DropdownMenuItem({ Text(t("+ New player…")) }, { onValue(NEW); open = false })
            }
        }
        if (value == NEW) OutlinedTextField(newName, onNewName, Modifier.fillMaxWidth().padding(top = 6.dp), label = { Text(t("New player's name")) }, singleLine = true)
    }
}

/** Turns a chooser's value into a player uid, creating a typed new player. Returns uid or error. */
fun resolveChosen(repo: Repository, value: String?, newName: String): Result<String> {
    if (value == null) return Result.failure(IllegalStateException(t("Pick both players.")))
    if (value != NEW) return Result.success(value)
    val name = Ops.tidyName(newName)
    if (name.isEmpty()) return Result.failure(IllegalStateException(t("Type a name for the new player.")))
    repo.data.value.players.values.firstOrNull { it.name.equals(name, ignoreCase = true) }?.let { return Result.success(it.uid) }
    val uid = repo.newId()
    repo.run(CreatePlayer(repo.newId(), uid, name))?.let { return Result.failure(IllegalStateException(it)) }
    return Result.success(uid)
}

@Composable
fun NewMatchScreen(repo: Repository, onStarted: (String) -> Unit) {
    var p1 by remember { mutableStateOf(repo.actor.uid?.takeIf { repo.data.value.players[it]?.role in app.tavliscore.model.PLAYER_ROLES }) }
    var p2 by remember { mutableStateOf<String?>(null) }
    var n1 by remember { mutableStateOf("") }
    var n2 by remember { mutableStateOf("") }
    var target by remember { mutableStateOf<Int?>(null) }
    var custom by remember { mutableStateOf(false) }
    var customText by remember { mutableStateOf("") }
    var game by remember { mutableStateOf(GameType.portes) }
    var error by remember { mutableStateOf<String?>(null) }

    Page {
        PageTitle(t("New Match"), t("Pick the two players, an optional target and the first game."))
        TCard(Modifier.fillMaxWidth()) {
            PlayerChooser(t("Player {0}", 1), repo, p1, p2, n1, { p1 = it }, { n1 = it })
            Spacer(Modifier.height(10.dp))
            PlayerChooser(t("Player {0}", 2), repo, p2, p1, n2, { p2 = it }, { n2 = it })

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
            Muted(t("Each new round starts as Portes; change it on the board when you play something else."), Modifier.padding(top = 4.dp))

            Spacer(Modifier.height(14.dp))
            ErrorText(error)
            PrimaryButton(t("Start match"), Modifier.fillMaxWidth().padding(top = 6.dp)) {
                error = null
                val goal = if (custom) customText.toIntOrNull() ?: run { error = t("Type the target score."); return@PrimaryButton } else target
                val a = resolveChosen(repo, p1, n1).getOrElse { error = it.message; return@PrimaryButton }
                val b = resolveChosen(repo, p2, n2).getOrElse { error = it.message; return@PrimaryButton }
                val uid = repo.newId()
                error = repo.run(CreateMatch(repo.newId(), uid, a, b, goal, game, repo.now()))
                if (error == null) onStarted(uid)
            }
        }
    }
}
