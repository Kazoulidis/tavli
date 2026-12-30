package app.tavliscore.ui

import app.tavliscore.domain.t
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.data.Repository
import app.tavliscore.domain.*
import app.tavliscore.model.Match
import app.tavliscore.model.MatchStatus
import app.tavliscore.model.TavliData

// ---------------------------------------------------------------- home

@Composable
fun HomeScreen(repo: Repository, open: (String) -> Unit) {
    val data by repo.data.collectAsStateWithLifecycle()
    val range by repo.range.collectAsStateWithLifecycle()
    val board = rememberComputed(data, range) { Stats.leaderboard(data, range.start()) }
    val live = remember(data) { Stats.matches(data, status = MatchStatus.active) }
    // Matches that start once everyone in them agrees: shown to those people and to whoever asked.
    val me = repo.actor.uid
    val joining = remember(data, me) { data.matches.values.filter { m -> m.notStarted && m.question != null && me != null && me in setOf(m.player1Uid, m.player2Uid, m.createdByUid) } }
    val recent = remember(data) { Stats.matches(data, status = MatchStatus.completed).take(6) }
    val rivalRange by repo.rivalRange.collectAsStateWithLifecycle()
    val rivalries = rememberComputed(data, rivalRange) { Stats.pairs(data, rivalRange.start()).take(4) }

    // Phones narrower than 400dp leave the player's name too little room next to five columns, so
    // Gammons is left out there, as the website does.
    val wide = LocalConfiguration.current.screenWidthDp >= 400

    Page {
        PageTitle(t("Tavli Score"), t("Portes · Plakoto · Fevga"))
        if (live.isEmpty() && recent.isEmpty()) {
            EmptyCard(if (repo.actor.canPlay) t("No matches yet. Tap New Match to start the first one.") else t("No matches yet."))
        }
        if (joining.isNotEmpty()) {
            SectionTitle(t("Waiting to start"))
            for (m in joining) TCard(Modifier.fillMaxWidth().padding(bottom = 8.dp), onClick = { open("match/${m.uid}") }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    val (l, r) = data.sides(m)
                    Text(t("{0} vs {1}", l.player.name, r.player.name), Modifier.weight(1f), fontWeight = FontWeight.SemiBold, color = T.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    StatusPill(m)
                }
            }
        }
        if (live.isNotEmpty()) {
            SectionTitle(t("Being played now"))
            for (m in live) LiveCard(data, m) { open("match/${m.uid}") }
        }
        if (recent.isNotEmpty()) {
            SectionTitle(t("Leaderboard"), action = { TextButton({ open("players") }) { Text(t("All players →"), color = T.felt) } })
            RangeChips(range, Modifier.fillMaxWidth().padding(bottom = 8.dp)) { repo.range.value = it }
            if (board.isEmpty()) EmptyCard(t("No finished matches {0}.", range.label.lowercase()))
        }
        if (board.isNotEmpty()) {
            TCard(Modifier.fillMaxWidth()) {
                Row(Modifier.fillMaxWidth().padding(bottom = 6.dp)) {
                    Muted("#", Modifier.width(22.dp), size = 11)
                    Muted(t("PLAYER"), Modifier.weight(1f), size = 11)
                    Muted(t("ELO"), Modifier.width(54.dp), size = 11, align = TextAlign.Center)
                    Muted(t("W–L"), Modifier.width(52.dp), size = 11, align = TextAlign.Center)
                    Muted(t("POINTS"), Modifier.width(60.dp), size = 11, align = TextAlign.Center)
                    if (wide) Muted(t("GAMMONS"), Modifier.width(60.dp), size = 11, align = TextAlign.Center)
                }
                board.forEachIndexed { i, p ->
                    HorizontalDivider(color = T.line)
                    Row(Modifier.fillMaxWidth().clickable { open("player/${p.player.uid}") }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("${i + 1}", Modifier.width(22.dp), color = T.muted, fontWeight = FontWeight.Bold)
                        PlayerName(p.player, Modifier.weight(1f).padding(end = 4.dp))
                        CountWithShare(Elo.text(p.elo.rating) + if (Elo.isProvisional(p.elo.played)) "?" else "", p.eloLast?.let { Elo.delta(it) } ?: "", Modifier.width(54.dp))
                        CountWithShare("${p.matchesWon}–${p.matchesLost}", pct(p.matchesWon, p.matchesWon + p.matchesLost), Modifier.width(52.dp))
                        CountWithShare("${p.pointsFor}–${p.pointsAgainst}", pct(p.pointsFor, p.pointsFor + p.pointsAgainst), Modifier.width(60.dp))
                        if (wide) CountWithShare("${p.gammonsWon}", pct(p.gammonsWon, p.roundsWon), Modifier.width(60.dp))
                    }
                }
            }
        }
        if (board.any { Elo.isProvisional(it.elo.played) }) {
            Muted(t("? Fewer than {0} matches, so this rating can still change a lot.", Elo.PROVISIONAL), Modifier.padding(top = 6.dp), size = 11)
        }
        if (recent.isNotEmpty()) {
            SectionTitle(t("Top rivalries"), action = { TextButton({ open("h2h") }) { Text(t("Head-to-Head →"), color = T.felt) } })
            RangeChips(rivalRange, Modifier.fillMaxWidth().padding(bottom = 8.dp)) { repo.rivalRange.value = it }
            if (rivalries.isEmpty()) EmptyCard(t("No finished matches {0}.", rivalRange.label.lowercase()))
            for (r in rivalries) {
                TCard(Modifier.fillMaxWidth().padding(bottom = 8.dp), onClick = { open("pair/${r.a.uid}/${r.b.uid}") }) {
                    // Equal side widths keep the score centred, however long either name is.
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(r.a.name, Modifier.weight(1f), fontWeight = FontWeight.SemiBold, color = T.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${r.aMatchWins} – ${r.bMatchWins}", Modifier.padding(horizontal = 8.dp), fontSize = 20.sp, fontWeight = FontWeight.Black, color = T.ink)
                        Text(r.b.name, Modifier.weight(1f), fontWeight = FontWeight.SemiBold, color = T.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.End)
                    }
                    Muted(
                        plural(r.matchesPlayed, "match", "matches") + " · " + t("{0} played", formatDuration(r.totalDurationSeconds)),
                        Modifier.fillMaxWidth(),
                        align = TextAlign.Center,
                    )
                }
            }
        }
        if (recent.isNotEmpty()) {
            SectionTitle(t("Recent matches"))
            for (m in recent) MatchRow(data, m) { open("match/${m.uid}") }
            SecondaryButton(t("Show more matches"), Modifier.fillMaxWidth()) { open("history") }
        }
    }
}

@Composable
fun CountWithShare(count: String, share: String, modifier: Modifier = Modifier) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(count, fontWeight = FontWeight.SemiBold, color = T.ink, fontSize = 14.sp, maxLines = 1)
        Text(share, color = T.muted, fontSize = 11.sp, maxLines = 1)
    }
}

@Composable
private fun LiveCard(data: TavliData, m: Match, onClick: () -> Unit) {
    val (l, r) = data.sides(m)
    TCard(Modifier.fillMaxWidth().padding(bottom = 8.dp), onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            StatusPill(m)
            Spacer(Modifier.weight(1f))
            Muted(t("Round {0}", m.playingRound) + (m.targetScore?.let { " · " + t("to {0}", it) } ?: ""))
        }
        for (s in listOf(l, r)) Row(verticalAlignment = Alignment.CenterVertically) {
            Text(s.player.name, Modifier.weight(1f), fontWeight = FontWeight.SemiBold, color = T.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${s.score}", fontSize = 22.sp, fontWeight = FontWeight.Black, color = T.ink)
        }
    }
}

@Composable
fun StatusPill(m: Match) {
    val (text, bg, fg) = when {
        m.status == MatchStatus.completed -> Triple(t("Finished"), T.surface2, T.muted)
        m.question != null || m.notStarted -> Triple(t("Waiting"), T.woodSoft, T.wood)
        m.pausedAt != null -> Triple(t("Paused"), T.woodSoft, T.wood)
        else -> Triple("● " + t("Live"), T.feltSoft, T.felt)
    }
    Text(text, Modifier.clip(CircleShape).background(bg).padding(horizontal = 8.dp, vertical = 2.dp), color = fg, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
}

/** One match in a list: names alphabetical, the winner in bold. */
@Composable
fun MatchRow(data: TavliData, m: Match, onClick: () -> Unit) {
    val (l, r) = data.sides(m)
    TCard(Modifier.fillMaxWidth().padding(bottom = 8.dp), onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Muted(formatDate(m.startedAt), Modifier.weight(1f))
            if (m.status == MatchStatus.active) StatusPill(m) else Muted(formatDuration(m.durationSeconds))
        }
        Spacer(Modifier.height(4.dp))
        for (s in listOf(l, r)) {
            val won = m.status == MatchStatus.completed && m.winnerUid == s.player.uid
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(s.player.name, Modifier.weight(1f), color = T.ink, fontWeight = if (won) FontWeight.Bold else FontWeight.Normal, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("${s.score}", color = T.ink, fontWeight = FontWeight.Bold)
            }
        }
        val outcome = when {
            m.status == MatchStatus.active -> ""
            m.winnerUid == null -> " · " + t("Draw")
            else -> " · " + t("{0} won by {1}", data.playerName(m.winnerUid), kotlin.math.abs(m.player1Score - m.player2Score))
        }
        Muted(plural(m.roundsPlayed, "round") + (m.targetScore?.let { " · " + t("first to {0}", it) } ?: "") + outcome, Modifier.padding(top = 4.dp))
    }
}

// ---------------------------------------------------------------- history

@Composable
fun HistoryScreen(repo: Repository, open: (String) -> Unit) {
    val data by repo.data.collectAsStateWithLifecycle()
    val settings by repo.settings.collectAsStateWithLifecycle()
    // Kept while a match is open, so coming back finds the same list.
    var status by rememberSaveable { mutableStateOf<MatchStatus?>(null) }
    var picked by rememberSaveable { mutableStateOf<String?>(null) }
    val player = picked?.takeIf { it in data.players }
    var menu by remember { mutableStateOf(false) }
    val list = remember(data, status, player) { Stats.matches(data, player, status) }
    val tools = settings.tools && repo.actor.isAdmin

    Page {
        // New matches start from the round + button; the calendar opens from here, as on the website.
        PageTitle(t("Match History"), plural(list.size, "match", "matches"))
        Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SecondaryButton(t("Calendar"), Modifier.weight(1f)) { open("calendar") }
            if (tools) SecondaryButton(t("+ Add past match"), Modifier.weight(1f)) { open("past") }
        }
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ChoiceChip(t("All"), status == null) { status = null }
            ChoiceChip(t("Live"), status == MatchStatus.active) { status = MatchStatus.active }
            ChoiceChip(t("Finished"), status == MatchStatus.completed) { status = MatchStatus.completed }
            ChoiceChip(player?.let { data.playerName(it) } ?: t("All players"), player != null) { menu = !menu }
        }
        if (menu) Box(Modifier.padding(bottom = 10.dp)) {
            PlayerMenu(repo, onEveryone = if (player == null) null else { { picked = null; menu = false } }) { picked = it; menu = false }
        }
        if (list.isEmpty()) EmptyCard(t("No matches match this filter."))
        for (m in list) MatchRow(data, m) { open("match/${m.uid}") }
    }
}

// ---------------------------------------------------------------- calendar

@Composable
fun CalendarScreen(repo: Repository, open: (String) -> Unit) {
    val data by repo.data.collectAsStateWithLifecycle()
    Page {
        PageTitle(t("Calendar"), t("Tap a day to see the matches played on it."))
        MatchCalendar(data, data.matches.values.toList(), Perspective.All) { open("match/$it") }
    }
}
