package app.tavliscore.ui

import app.tavliscore.domain.caps
import app.tavliscore.domain.t
import kotlin.math.roundToInt
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.data.Repository
import app.tavliscore.domain.*
import app.tavliscore.model.GameType
import app.tavliscore.model.Match
import app.tavliscore.model.MatchStatus

@Composable
fun HeadToHeadScreen(repo: Repository, open: (String) -> Unit) {
    val data by repo.data.collectAsStateWithLifecycle()
    val pairs = rememberComputed(data) { Stats.pairs(data) }
    var a by remember { mutableStateOf<String?>(null) }
    var b by remember { mutableStateOf<String?>(null) }
    /** Which of the two is being chosen, 1 or 2. */
    var side by remember { mutableIntStateOf(0) }

    Page {
        PageTitle(t("Head-to-Head"), t("Every pairing that has finished a match, most played first."))
        TCard(Modifier.fillMaxWidth().padding(bottom = 12.dp)) {
            Muted(t("COMPARE"), size = 11)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                ChoiceChip(a?.let { data.playerName(it) } ?: t("Player…"), a != null || side == 1, Modifier.weight(1f)) { side = if (side == 1) 0 else 1 }
                Muted(t("vs"))
                ChoiceChip(b?.let { data.playerName(it) } ?: t("Player…"), b != null || side == 2, Modifier.weight(1f)) { side = if (side == 2) 0 else 2 }
            }
            if (side != 0) key(side) {
                PlayerMenu(repo, exclude = if (side == 1) b else a) { if (side == 1) a = it else b = it; side = 0 }
            }
            Spacer(Modifier.height(6.dp))
            PrimaryButton(t("Show"), Modifier.fillMaxWidth(), enabled = a != null && b != null) { open("pair/$a/$b") }
        }
        if (pairs.isEmpty()) EmptyCard(t("No finished matches yet."))
        for (p in pairs) {
            TCard(Modifier.fillMaxWidth().padding(bottom = 10.dp), onClick = { open("pair/${p.a.uid}/${p.b.uid}") }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Avatar(repo, p.a, 28.dp); Spacer(Modifier.width(6.dp))
                    Text(p.a.name, Modifier.weight(1f), fontWeight = FontWeight.Bold, color = T.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("${p.aMatchWins} – ${p.bMatchWins}", Modifier.padding(horizontal = 8.dp), fontSize = 22.sp, fontWeight = FontWeight.Black, color = T.ink)
                    Text(p.b.name, Modifier.weight(1f), fontWeight = FontWeight.Bold, color = T.ink, textAlign = TextAlign.End, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Spacer(Modifier.width(6.dp)); Avatar(repo, p.b, 28.dp)
                }
                val total = (p.aMatchWins + p.bMatchWins).coerceAtLeast(1)
                Row(Modifier.fillMaxWidth().padding(vertical = 8.dp).height(6.dp).clip(RoundedCornerShape(3.dp)).background(T.surface2)) {
                    if (p.aMatchWins > 0) Box(Modifier.weight(p.aMatchWins.toFloat() / total).fillMaxHeight().background(T.felt))
                    if (p.bMatchWins > 0) Box(Modifier.weight(p.bMatchWins.toFloat() / total).fillMaxHeight().background(T.wood))
                }
                TileGrid(
                    listOf(
                        Triple("${p.matchesPlayed}", t("Matches"), plural(p.roundsPlayed, "round")),
                        Triple("${p.aScore}–${p.bScore}", t("Points"), "${pct(p.aScore, p.aScore + p.bScore)} – ${pct(p.bScore, p.aScore + p.bScore)}"),
                        // Rounds won stay on the pair's own page; next to points they read as a second score.
                        Triple("${p.aGammons}–${p.bGammons}", t("Gammons"), "${pct(p.aGammons, p.aRoundsWon)} – ${pct(p.bGammons, p.bRoundsWon)}"),
                        Triple("${p.aBestStreak}–${p.bBestStreak}", t("Best streak"), t("points in a row")),
                    ),
                    columns = 2,
                )
                Spacer(Modifier.height(6.dp))
                Muted(
                    (p.currentStreakHolder?.let { t("{0} has won the last {1}", it.name, p.currentStreak) } ?: t("Last match drawn")) +
                        " · " + t("{0} played", formatDuration(p.totalDurationSeconds)) + " · " + t("last {0}", formatDate(p.lastPlayedAt)),
                )
            }
        }
    }
}

@Composable
fun PlayerPicker(players: List<app.tavliscore.model.Player>, value: String?, exclude: String?, modifier: Modifier = Modifier, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box(modifier) {
        ChoiceChip(players.firstOrNull { it.uid == value }?.name ?: t("Player…"), value != null, Modifier.fillMaxWidth()) { open = true }
        DropdownMenu(open, { open = false }) {
            for (p in players) if (p.uid != exclude) DropdownMenuItem({
                Column {
                    Text(p.name)
                    tellApart(p, players)?.let { Muted(it, size = 11) }
                }
            }, { onPick(p.uid); open = false })
        }
    }
}

@Composable
fun PairScreen(repo: Repository, x: String, y: String, open: (String) -> Unit) {
    val data by repo.data.collectAsStateWithLifecycle()
    val s = rememberComputed(data, x, y) { Stats.pair(data, x, y) }
    val settings by repo.settings.collectAsStateWithLifecycle()
    val alerts = settings.alerts
    val px = data.players[x]; val py = data.players[y]
    if (px == null || py == null) {
        Page { EmptyCard(t("These players no longer exist.")) }
        return
    }
    val (a, b) = Stats.alphabetical(px, py)
    val history = remember(data, x, y) {
        Stats.matches(data).filter { (it.player1Uid == x && it.player2Uid == y) || (it.player1Uid == y && it.player2Uid == x) }
    }

    val elo = remember(data) { Elo.of(data) }
    val ratings = elo.players
    // Both players' overall Elo after each of their matches together, in the order the ratings were replayed.
    val together = remember(data, a.uid, b.uid) {
        history.filter { it.status == MatchStatus.completed }
            .sortedWith(compareBy<Match>({ it.endedAt ?: 0 }, { it.uid }))
            .mapNotNull { m ->
                val c = elo.matches[m.uid] ?: return@mapNotNull null
                val ca = c[a.uid] ?: return@mapNotNull null
                val cb = c[b.uid] ?: return@mapNotNull null
                val aScore = if (m.player1Uid == a.uid) m.player1Score else m.player2Score
                val bScore = if (m.player1Uid == a.uid) m.player2Score else m.player1Score
                Triple(ca.before, cb.before, PairRatingPoint(ca.after, cb.after, "$aScore–$bScore", formatDate(m.endedAt)))
            }
    }
    val eloA = ratings[a.uid]?.rating ?: Elo.START
    val eloB = ratings[b.uid]?.rating ?: Elo.START
    Page {
        TCard(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Avatar(repo, a, 56.dp); Text(a.name, fontWeight = FontWeight.Bold, color = T.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Muted("Elo ${Elo.text(eloA)}")
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("${s?.aMatchWins ?: 0} – ${s?.bMatchWins ?: 0}", fontSize = 36.sp, fontWeight = FontWeight.Black, color = T.ink)
                    AlertBell(repo, alerts.follows(x, y), alerts.everyMatch, open) { it, on -> it.withPair(x, y, on) }
                }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Avatar(repo, b, 56.dp); Text(b.name, fontWeight = FontWeight.Bold, color = T.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Muted("Elo ${Elo.text(eloB)}")
                }
            }
            Muted(
                if (s == null) t("These two have not finished a match against each other yet.")
                else "${plural(s.matchesPlayed, "match", "matches")} · ${plural(s.roundsPlayed, "round")} · " + t("{0} together", formatDuration(s.totalDurationSeconds)) + " · " + t("last {0}", formatDate(s.lastPlayedAt)),
                Modifier.fillMaxWidth().padding(top = 8.dp), size = 13, align = TextAlign.Center,
            )
            val chanceA = (Elo.expectedScore(eloA, eloB) * 100).roundToInt()
            Muted(t("Expected score by Elo: {0}% – {1}%", chanceA, 100 - chanceA), Modifier.fillMaxWidth().padding(top = 2.dp), size = 13, align = TextAlign.Center)
        }
        if (s != null) {
            SectionTitle(t("Tale of the tape"))
            fun share(n: Int, other: Int) = pct(n, n + other)
            TCard(Modifier.fillMaxWidth()) {
                Row(Modifier.fillMaxWidth().padding(bottom = 4.dp)) {
                    Muted(a.name.caps(), Modifier.weight(1f), size = 11, align = TextAlign.End)
                    Spacer(Modifier.width(140.dp))
                    Muted(b.name.caps(), Modifier.weight(1f), size = 11)
                }
                TapeRow(t("Matches won"), "${s.aMatchWins}", share(s.aMatchWins, s.bMatchWins), "${s.bMatchWins}", share(s.bMatchWins, s.aMatchWins), t("{0} total · win %", s.matchesPlayed))
                TapeRow(t("Points scored"), "${s.aScore}", share(s.aScore, s.bScore), "${s.bScore}", share(s.bScore, s.aScore), t("{0} total · win %", s.aScore + s.bScore))
                TapeRow(t("Rounds won"), "${s.aRoundsWon}", share(s.aRoundsWon, s.bRoundsWon), "${s.bRoundsWon}", share(s.bRoundsWon, s.aRoundsWon), t("{0} total · win %", s.roundsPlayed))
                TapeRow(t("Gammons"), "${s.aGammons}", pct(s.aGammons, s.aRoundsWon), "${s.bGammons}", pct(s.bGammons, s.bRoundsWon), t("share of round wins"))
                TapeRow(t("Backgammons"), "${s.aBackgammons}", pct(s.aBackgammons, s.aRoundsWon), "${s.bBackgammons}", pct(s.bBackgammons, s.bRoundsWon), t("share of round wins"))
                TapeRow(t("Best streak"), "${s.aBestStreak}", null, "${s.bBestStreak}", null, t("points in a row"))
            }
            if (together.isNotEmpty()) {
                SectionTitle(t("Elo over their matches"))
                TCard(Modifier.fillMaxWidth()) {
                    PairRatingChart(a.name, b.name, together.first().first, together.first().second, together.map { it.third })
                    Muted(t("Each player's overall rating (all their matches count) before their first meeting and after each match between them."), Modifier.padding(top = 6.dp))
                }
            }
            SectionTitle(t("By game"))
            TCard(Modifier.fillMaxWidth()) {
                for (g in GameType.entries) {
                    val (ga, gb) = s.byGame.getValue(g)
                    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), horizontalAlignment = Alignment.End) {
                            Text("${ga.won}", fontWeight = FontWeight.Bold, color = T.ink); Muted(plural(ga.gammons, "gammon"))
                        }
                        Column(Modifier.width(120.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            GameBadge(g); Muted(plural(ga.played, "round"))
                        }
                        Column(Modifier.weight(1f)) {
                            Text("${gb.won}", fontWeight = FontWeight.Bold, color = T.ink); Muted(plural(gb.gammons, "gammon"))
                        }
                    }
                }
            }
        }
        SectionTitle(t("Calendar"))
        MatchCalendar(data, history, Perspective.Pair(a.uid, a.name, b.uid, b.name)) { open("match/$it") }
        SectionTitle(t("Match history"))
        if (history.isEmpty()) EmptyCard(t("No matches between these two."))
        for (m in history) MatchRow(data, m) { open("match/${m.uid}") }
    }
}

@Composable
private fun TapeRow(label: String, a: String, aSub: String?, b: String, bSub: String?, note: String) {
    HorizontalDivider(color = T.line)
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), horizontalAlignment = Alignment.End) {
            Text(a, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = T.ink)
            if (aSub != null) Muted(aSub)
        }
        Column(Modifier.width(140.dp).padding(horizontal = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(label.caps(), fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = T.muted, textAlign = TextAlign.Center)
            Muted(note, size = 11, align = TextAlign.Center)
        }
        Column(Modifier.weight(1f)) {
            Text(b, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = T.ink)
            if (bSub != null) Muted(bSub)
        }
    }
}
