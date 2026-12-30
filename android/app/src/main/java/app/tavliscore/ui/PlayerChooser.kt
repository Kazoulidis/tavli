package app.tavliscore.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.data.Mode
import app.tavliscore.data.Repository
import app.tavliscore.domain.DomainException
import app.tavliscore.domain.Names
import app.tavliscore.domain.Ops
import app.tavliscore.domain.PickPlayers
import app.tavliscore.domain.Stats
import app.tavliscore.domain.caps
import app.tavliscore.domain.plural
import app.tavliscore.domain.t
import app.tavliscore.model.CreatePlayer
import app.tavliscore.model.Player

/** Two people may look the same: small text with their number, or offline the whole name when it is needed. */
fun tellApart(p: Player, all: Collection<Player>): String? =
    p.tag ?: p.wholeName.takeIf { it != p.name && all.any { o -> o.uid != p.uid && o.name == p.name } }

/** One side of a match being set up: a player who is here, or a new one, typed in. */
@Stable
class PlayerPick(initial: String? = null) {
    var uid by mutableStateOf(initial)
    var isNew by mutableStateOf(false)
    var first by mutableStateOf("")
    var last by mutableStateOf("")
    /** People already here whom the new name may mean, while the user has not said. */
    var asking by mutableStateOf<List<Player>>(emptyList())
    private var someoneNew = false

    fun choose(player: String?) { uid = player; isNew = false; asking = emptyList(); someoneNew = false }
    fun startNew() { choose(null); isNew = true; first = ""; last = "" }
    fun type(f: String, l: String) { first = f.take(Names.PART_MAX); last = l.take(Names.PART_MAX); asking = emptyList(); someoneNew = false }
    fun saySomeoneNew() { asking = emptyList(); someoneNew = true }

    /** Throws what is missing; a null message when the question about [asking] says it all. */
    fun check(repo: Repository) {
        if (!isNew) { if (uid == null) throw PickProblem(t("Pick both players.")); return }
        val who = try { Names.clean(first, last, repo.lastNameRequired) } catch (e: DomainException) { throw PickProblem(e.message) }
        if (someoneNew) return
        asking = Ops.maybeSame(repo.data.value, who)
        if (asking.isNotEmpty()) throw PickProblem(null)
    }

    /** The player to use, added now if new. Call [check] on both sides first. */
    fun resolve(repo: Repository): String {
        uid?.let { return it }
        val who = Names.clean(first, last, repo.lastNameRequired)
        val made = repo.newId()
        repo.run(CreatePlayer(repo.newId(), made, who.whole, who.first, who.last, someoneNew))?.let { throw PickProblem(it) }
        choose(made)
        return made
    }
}

class PickProblem(message: String?) : Exception(message)

/** Both players of a match, new ones added only once every question about either side is settled. */
fun resolveBoth(repo: Repository, p1: PlayerPick, p2: PlayerPick): Pair<String, String> {
    p1.check(repo); p2.check(repo)
    if (p1.isNew && p2.isNew && listOf(p1, p2).map { Names.clean(it.first, it.last, needLast = false).whole }.let { (a, b) -> Names.same(a, b) }) {
        throw PickProblem(t("Pick two different players."))
    }
    return p1.resolve(repo) to p2.resolve(repo)
}

private enum class SearchBy { fullName, username }

/** Picks a player: the ones played with last and most, a search through everyone, or a new player. */
@Composable
fun PlayerChooser(label: String, repo: Repository, pick: PlayerPick, exclude: String?) {
    val data by repo.data.collectAsStateWithLifecycle()
    var open by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(12.dp)

    Column(Modifier.fillMaxWidth()) {
        Muted(label.caps(), size = 11)
        if (pick.isNew) {
            Column(Modifier.fillMaxWidth().padding(top = 4.dp).clip(shape).border(1.dp, T.line, shape).padding(10.dp)) {
                NameFields(pick.first, pick.last, { pick.type(it, pick.last) }, { pick.type(pick.first, it) })
                if (pick.asking.isNotEmpty()) Column(Modifier.fillMaxWidth().padding(top = 8.dp).clip(shape).background(T.woodSoft).padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(t("Someone with that name is already here. Is it the same person?"), fontWeight = FontWeight.SemiBold, color = T.ink, fontSize = 14.sp)
                    for (p in pick.asking) SecondaryButton(t("Yes, {0}", p.name) + (tellApart(p, data.players.values)?.let { " · $it" } ?: ""), Modifier.fillMaxWidth(), enabled = p.uid != exclude) { pick.choose(p.uid) }
                    SecondaryButton(t("No, someone new"), Modifier.fillMaxWidth()) { pick.saySomeoneNew() }
                }
                TextButton({ pick.choose(null); open = true }) { Text(t("Choose from the list"), color = T.felt) }
            }
            return@Column
        }
        ChoiceChip(pick.uid?.let { data.playerName(it) } ?: t("Choose a player…"), pick.uid != null, Modifier.fillMaxWidth()) { open = !open }
        if (open) PlayerMenu(repo, exclude, onNew = { pick.startNew(); open = false }) { pick.choose(it); open = false }
    }
}

/** Asks before [from] is merged into [into]. Namesakes are told apart by username, or by how much each has played. */
@Composable
fun MergeDialog(from: Player, into: Player, matches: (Player) -> Int, undo: String, onDismiss: () -> Unit, onMerge: () -> Unit) {
    fun label(p: Player) = when {
        from.name != into.name -> p.name
        p.tag != null -> "${p.name} (${p.tag})"
        from.wholeName != into.wholeName -> p.wholeName
        else -> "${p.name} (${plural(matches(p), "match", "matches")})"
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(t("Merge {0} into {1}?", label(from), label(into))) },
        text = { Text(t("{0} will be deleted, and all their matches move to {1}. You can undo it under {2}.", label(from), label(into), undo)) },
        confirmButton = { TextButton({ onDismiss(); onMerge() }) { Text(t("Merge"), color = T.danger) } },
        dismissButton = { TextButton(onDismiss) { Text(t("Cancel")) } },
    )
}

/**
 * Two players side by side, with one list under them for whichever is being chosen. Neither can be picked twice.
 * With [clearable], a side can go back to nobody; [never] is someone the first side cannot be.
 */
@Composable
fun TwoPlayers(
    repo: Repository, a: String?, b: String?, between: String, clearable: Boolean = false, never: String? = null,
    people: List<Player>? = null, detail: ((Player) -> Pair<String?, String>)? = null, onPick: (String?, String?) -> Unit,
) {
    val data by repo.data.collectAsStateWithLifecycle()
    val all = people ?: remember(data) { Stats.players(data) }
    var side by remember { mutableIntStateOf(0) }
    fun put(uid: String?) { if (side == 1) onPick(uid, b) else onPick(a, uid); side = 0 }
    @Composable fun RowScope.Side(n: Int, uid: String?) {
        val chosen = all.firstOrNull { it.uid == uid }
        val namesake = chosen != null && all.any { it.uid != uid && it.name == chosen.name }
        ChoiceChip(chosen?.name ?: t("Player…"), chosen != null || side == n, Modifier.weight(1f), sub = if (namesake) tellApart(chosen, all) else null) { side = if (side == n) 0 else n }
    }
    Column {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Side(1, a)
            Muted(between)
            Side(2, b)
        }
        if (side != 0) key(side) {
            val now = if (side == 1) a else b
            PlayerMenu(
                repo, exclude = if (side == 1) b else a, people = if (side == 1 && never != null) all.filter { it.uid != never } else all, detail = detail,
                onEveryone = if (clearable && now != null) { { put(null) } } else null,
            ) { put(it) }
        }
    }
}

/**
 * The people to pick from: the ones played with last and most, then a search through everyone. [detail] is what
 * stands under a name and at the end of its row, instead of the username and the matches together.
 */
@Composable
fun PlayerMenu(
    repo: Repository, exclude: String? = null, onEveryone: (() -> Unit)? = null, onNew: (() -> Unit)? = null,
    people: List<Player>? = null, detail: ((Player) -> Pair<String?, String>)? = null, onPick: (String) -> Unit,
) {
    val data by repo.data.collectAsStateWithLifecycle()
    var search by remember { mutableStateOf<SearchBy?>(null) }
    var first by remember { mutableStateOf("") }
    var last by remember { mutableStateOf("") }
    var user by remember { mutableStateOf("") }
    val shape = RoundedCornerShape(12.dp)
    val all = people ?: remember(data) { Stats.players(data) }
    val free = remember(all, exclude) { all.filter { it.uid != exclude } }
    val lists = remember(data, all, exclude) { PickPlayers.sections(data, repo.actor.uid, exclude, all) }
    @Composable fun PlayerRow(p: Player) {
        HorizontalDivider(color = T.line)
        Row(Modifier.fillMaxWidth().clickable { onPick(p.uid) }.padding(horizontal = 10.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Avatar(repo, p, 32.dp)
            Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                Text(p.name + if (p.uid == repo.actor.uid) t(" (you)") else "", color = T.ink, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                (if (detail != null) detail(p).first else tellApart(p, free))?.let { Muted(it) }
            }
            (if (detail != null) detail(p).second else lists.met[p.uid]?.let { plural(it, "match", "matches") })?.let { Muted(it) }
        }
    }
    @Composable fun Heading(text: String) = Text(text.caps(), Modifier.fillMaxWidth().background(T.surface2).padding(horizontal = 10.dp, vertical = 4.dp), color = T.muted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)

    // Opened, the list scrolls up far enough that its buttons are clear of the round + button below.
    val intoView = remember { BringIntoViewRequester() }
    var size by remember { mutableStateOf(IntSize.Zero) }
    val clear = with(LocalDensity.current) { 64.dp.toPx() }
    LaunchedEffect(size != IntSize.Zero) {
        if (size != IntSize.Zero) intoView.bringIntoView(Rect(0f, 0f, size.width.toFloat(), size.height + clear))
    }
    Column(Modifier.bringIntoViewRequester(intoView).onSizeChanged { size = it }.fillMaxWidth().padding(top = 6.dp).clip(shape).background(T.surface).border(1.dp, T.line, shape)) {
        when (val by = search) {
            null -> {
                if (onEveryone != null) SecondaryButton(t("All players"), Modifier.fillMaxWidth().padding(8.dp)) { onEveryone() }
                for (p in lists.me) PlayerRow(p)
                if (lists.recent.isNotEmpty()) { Heading(t("Played recently")); for (p in lists.recent) PlayerRow(p) }
                if (lists.top.isNotEmpty()) { Heading(t("Play most often")); for (p in lists.top) PlayerRow(p) }
                if (lists.rest.isNotEmpty()) { if (lists.recent.isNotEmpty()) Heading(t("Other players")); for (p in lists.rest) PlayerRow(p) }
                if (free.isEmpty()) Muted(t("No players yet."), Modifier.padding(12.dp), size = 14)
            }
            else -> {
                Column(Modifier.padding(10.dp)) {
                    // Usernames come from a server; offline there are only names.
                    if (repo.mode == Mode.server) Row(Modifier.padding(bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        ChoiceChip(t("By name"), by == SearchBy.fullName, Modifier.weight(1f)) { search = SearchBy.fullName }
                        ChoiceChip(t("By username"), by == SearchBy.username, Modifier.weight(1f)) { search = SearchBy.username }
                    }
                    if (by == SearchBy.fullName) NameFields(first, last, { first = it }, { last = it })
                    else OutlinedTextField(user, { user = it }, Modifier.fillMaxWidth(), label = { Text(t("Username or number")) }, singleLine = true,
                        keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, capitalization = KeyboardCapitalization.None))
                }
                val found = if (by == SearchBy.fullName) PickPlayers.byName(free, first, last) else PickPlayers.byUsername(free, user)
                // A longer list than this is searched further, not scrolled.
                for (p in found.take(MOST_FOUND)) PlayerRow(p)
                if (found.isEmpty()) Muted(t("Nobody found."), Modifier.padding(12.dp), size = 14)
                if (found.size > MOST_FOUND) Muted(t("{0} more: type more of the name.", found.size - MOST_FOUND), Modifier.padding(12.dp), size = 13)
            }
        }
        val canSearch = search == null && free.isNotEmpty()
        if (canSearch || onNew != null) {
            HorizontalDivider(color = T.line)
            Column(Modifier.padding(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (canSearch) SecondaryButton(t("Search players"), Modifier.fillMaxWidth()) { search = SearchBy.fullName }
                if (onNew != null) SecondaryButton(t("+ New player"), Modifier.fillMaxWidth()) { onNew() }
            }
        }
    }
}

private const val MOST_FOUND = 12
