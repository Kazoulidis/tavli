package app.tavliscore.ui

import app.tavliscore.domain.t
import app.tavliscore.domain.I18n
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.data.Repository
import app.tavliscore.domain.*
import app.tavliscore.model.GameType
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream

@Composable
fun PlayersScreen(repo: Repository, open: (String) -> Unit) {
    val data by repo.data.collectAsStateWithLifecycle()
    val range by repo.range.collectAsStateWithLifecycle()
    val players = rememberComputed(data, range) { Stats.allPlayers(data, range.start()).sortedWith(compareByDescending<PlayerStats> { it.matchesPlayed }.thenBy { Names.fold(it.player.name) }) }
    var menu by remember { mutableStateOf(false) }
    Page {
        PageTitle(t("Players"), plural(players.size, "player") + if (range == TimeRange.all) "" else " · " + t("stats and Elo for {0}", range.label.lowercase()))
        RangeChips(range, Modifier.fillMaxWidth().padding(bottom = 10.dp)) { repo.range.value = it }
        if (players.isEmpty()) EmptyCard(t("No players yet."))
        else Column(Modifier.padding(bottom = 10.dp)) {
            ChoiceChip(t("Choose a player…"), menu, Modifier.fillMaxWidth()) { menu = !menu }
            if (menu) PlayerMenu(repo) { menu = false; open("player/$it") }
        }
        for (p in players) {
            TCard(Modifier.fillMaxWidth().padding(bottom = 10.dp), onClick = { open("player/${p.player.uid}") }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Avatar(repo, p.player, 40.dp)
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        PlayerName(p.player, weight = FontWeight.Bold)
                        Row {
                            Text("Elo ${Elo.text(p.elo.rating)}", fontWeight = FontWeight.SemiBold, color = T.ink, fontSize = 12.sp)
                            Muted(" · " + if (p.matchesPlayed > 0) t("Last played {0}", formatDate(p.lastPlayedAt)) else t("No finished matches"))
                        }
                    }
                    if (p.activeMatches > 0) Text(t("Playing"), color = T.felt, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
                Spacer(Modifier.height(10.dp))
                TileGrid(
                    listOf(
                        Triple("${p.matchesPlayed}", t("Matches"), plural(p.roundsPlayed, "round")),
                        Triple("${p.matchesWon}–${p.matchesLost}", t("W–L"), pct(p.matchesWon, p.matchesWon + p.matchesLost)),
                        Triple("${p.pointsFor}–${p.pointsAgainst}", t("Points"), pct(p.pointsFor, p.pointsFor + p.pointsAgainst)),
                        Triple("${p.roundsWon}", t("Rounds won"), pct(p.roundsWon, p.roundsPlayed)),
                        Triple("${p.gammonsWon}", t("Gammons"), pct(p.gammonsWon, p.roundsWon)),
                        Triple("${p.bestPointStreak}", t("Streak"), t("points in a row")),
                    ),
                )
                if (p.form.isNotEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    // Ten equal slots across the card (the last 10 results, newest first), lined up from the left.
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        for (i in 0 until 10) p.form.getOrNull(i)?.let { ResultPill(it, Modifier.weight(1f)) } ?: Spacer(Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

/** Tiles three to a row: value, grey share, label. */
@Composable
fun TileGrid(items: List<Triple<String, String, String?>>, columns: Int = 3) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        // Each row is as tall as its tallest tile, and every tile in it stretches to match.
        for (row in items.chunked(columns)) Row(Modifier.height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for ((value, label, sub) in row) Tile(value, label, Modifier.weight(1f).fillMaxHeight(), sub)
            repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
        }
    }
}

@Composable
fun PlayerScreen(repo: Repository, uid: String, open: (String) -> Unit) {
    val data by repo.data.collectAsStateWithLifecycle()
    val range by repo.range.collectAsStateWithLifecycle()
    val settings by repo.settings.collectAsStateWithLifecycle()
    val alerts = settings.alerts
    val since = range.start()
    val s = rememberComputed(data, uid, range) { Stats.player(data, uid, since) }
    if (s == null) {
        Page { EmptyCard(t("This player no longer exists.")) }
        return
    }
    val pairs = rememberComputed(data, uid) { Stats.pairs(data).filter { it.a.uid == uid || it.b.uid == uid } }
    val recent = remember(data, uid) { Stats.matches(data, uid).take(10) }
    val ratingPoints = remember(s) {
        val changes = Elo.of(data, since).matches
        s.elo.history.mapNotNull { h ->
            val m = data.matches[h.matchUid] ?: return@mapNotNull null
            val c = changes[h.matchUid]?.get(uid) ?: return@mapNotNull null
            RatingPoint(
                rating = h.rating,
                delta = Elo.delta(c),
                opponent = data.playerName(if (m.player1Uid == uid) m.player2Uid else m.player1Uid),
                result = when (m.winnerUid) { null -> t("drew"); uid -> t("won"); else -> t("lost") },
                date = formatDate(m.endedAt),
            )
        }
    }

    Page {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 8.dp)) {
            Avatar(repo, s.player, 72.dp)
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                // The only page that shows a last name, and the server only sends it when its owner wants that.
                val title = if (s.player.number != null) s.player.wholeName else s.player.name
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(title, Modifier.weight(1f, fill = false), fontSize = 24.sp, fontWeight = FontWeight.Bold, color = T.ink)
                    if (s.player.needsAccount) NoAccountMark(Modifier.padding(start = 8.dp))
                }
                s.player.tag?.let { Text(it, color = T.muted, fontSize = 14.sp, fontWeight = FontWeight.SemiBold) }
                Muted(if (s.matchesPlayed > 0) plural(s.matchesPlayed, "match", "matches") + " · " + t("last played {0}", formatDate(s.lastPlayedAt)) else t("No finished matches yet"))
                if (repo.actor.canPlay) PhotoButtons(repo, uid, s.player.avatarVersion != null)
            }
            AlertBell(repo, alerts.follows(uid), alerts.everyMatch, open) { it, on -> it.withPlayer(uid, on) }
        }
        // The last 10 results in ten equal slots across the page, like the Players cards.
        if (s.form.isNotEmpty()) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            for (i in 0 until 10) s.form.getOrNull(i)?.let { ResultPill(it, Modifier.weight(1f)) } ?: Spacer(Modifier.weight(1f))
        }

        if (s.player.mayInvite) InvitePlayerCard(repo, s.player)

        RangeChips(range, Modifier.fillMaxWidth().padding(top = 10.dp)) { repo.range.value = it }
        if (range != TimeRange.all) Muted(t("Matches that finished {0}; Elo restarts at 1500 for the period.", range.label.lowercase()), Modifier.padding(top = 4.dp))

        SectionTitle(t("Elo rating"))
        StatRow(
            Triple(t("Rating"), Elo.text(s.elo.rating), if (s.elo.played < Elo.PROVISIONAL) t("Provisional · {0} of {1} matches", s.elo.played, Elo.PROVISIONAL) else t("{0} rated matches", s.elo.played)),
            Triple(t("Peak"), Elo.text(s.elo.peak), null),
            Triple(t("Last match"), s.eloLast?.let { Elo.delta(it) } ?: "–", s.eloLast?.let { t("from {0}", Elo.text(it.before)) } ?: t("No finished matches")),
        )
        if (ratingPoints.size > 1) TCard(Modifier.fillMaxWidth().padding(bottom = 8.dp)) { RatingChart(ratingPoints, Elo.START) }

        SectionTitle(t("Matches"))
        StatRow(
            Triple(t("Win rate"), pct(s.matchesWon, s.matchesWon + s.matchesLost), plural(s.matchesPlayed, "match", "matches") + if (s.matchesDrawn > 0) t(", draws not counted") else ""),
            Triple(t("Won"), "${s.matchesWon}", null),
        )
        StatRow(
            Triple(t("Lost"), "${s.matchesLost}", if (s.matchesDrawn > 0) t("{0} drawn", s.matchesDrawn) else null),
            Triple(t("Best streak"), plural(s.bestPointStreak, "point"), t("Points in a row · now {0}", s.currentPointStreak)),
        )
        SectionTitle(t("Rounds & points"))
        StatRow(
            Triple(t("Round win %"), pct(s.roundsWon, s.roundsPlayed), t("{0} of {1} rounds", s.roundsWon, s.roundsPlayed)),
            Triple(t("Point win %"), pct(s.pointsFor, s.pointsFor + s.pointsAgainst), t("{0} of {1} points", s.pointsFor, s.pointsFor + s.pointsAgainst)),
        )
        StatRow(
            Triple(t("Points"), "${s.pointsFor}–${s.pointsAgainst}", t("Difference {0}", (if (s.pointsFor >= s.pointsAgainst) "+" else "") + (s.pointsFor - s.pointsAgainst))),
            Triple(t("Rounds won"), "${s.roundsWon}", t("{0} lost", s.roundsPlayed - s.roundsWon)),
        )
        StatRow(
            Triple(t("Gammons won"), "${s.gammonsWon}", t("{0} of won rounds · {1} conceded", pct(s.gammonsWon, s.roundsWon), s.gammonsConceded)),
            Triple(t("Backgammons won"), "${s.backgammonsWon}", t("{0} of won rounds · {1} conceded", pct(s.backgammonsWon, s.roundsWon), s.backgammonsConceded)),
        )
        SectionTitle(t("Time at the board"))
        StatRow(
            Triple(t("Total"), formatDuration(s.totalPlaySeconds), null),
            Triple(t("Avg match"), formatDuration(s.avgMatchSeconds), null),
            Triple(t("Avg round"), formatDuration(s.avgRoundSeconds), null),
        )
        SectionTitle(t("By game"))
        TCard(Modifier.fillMaxWidth()) {
            for (g in GameType.entries) {
                val b = s.byGame.getValue(g)
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 6.dp)) {
                    GameBadge(g); Spacer(Modifier.width(6.dp)); Muted(if (I18n.greek) "" else GAME_GREEK.getValue(g), Modifier.weight(1f))
                    Text(pct(b.won, b.played), fontWeight = FontWeight.Bold, color = T.ink)
                }
                LinearProgressIndicator(
                    progress = { if (b.played == 0) 0f else b.won.toFloat() / b.played },
                    modifier = Modifier.fillMaxWidth().height(6.dp), color = gameColor(g), trackColor = T.surface2,
                )
                Muted(t("{0} of {1} rounds won", b.won, b.played) + " · " + plural(b.gammons, "gammon") + if (b.backgammons > 0) " · ${plural(b.backgammons, "backgammon")}" else "", Modifier.padding(top = 4.dp))
                val ge = s.gameElo.getValue(g)
                Text(
                    "Elo ${Elo.text(ge.rating)}" + if (ge.played in 1 until Elo.ROUND_PROVISIONAL) " · " + t("provisional") else "",
                    Modifier.padding(bottom = 6.dp), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = T.ink,
                )
            }
        }
        SectionTitle(t("Head-to-Head"))
        if (pairs.isEmpty()) EmptyCard(t("No finished matches against anyone yet."))
        for (p in pairs) {
            val meA = p.a.uid == uid
            val won = if (meA) p.aMatchWins else p.bMatchWins
            val lost = if (meA) p.bMatchWins else p.aMatchWins
            TCard(Modifier.fillMaxWidth().padding(bottom = 8.dp), onClick = { open("pair/${p.a.uid}/${p.b.uid}") }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(t("vs {0}", if (meA) p.b.name else p.a.name), fontWeight = FontWeight.SemiBold, color = T.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Muted("${plural(p.matchesPlayed, "match", "matches")} · ${t("points")} ${if (meA) p.aScore else p.bScore}–${if (meA) p.bScore else p.aScore}")
                    }
                    CountWithShare("$won–$lost", pct(won, won + lost))
                }
            }
        }
        SectionTitle(t("Calendar"))
        MatchCalendar(data, Stats.matches(data, uid), Perspective.Player(uid)) { open("match/$it") }
        SectionTitle(t("Recent matches"))
        if (recent.isEmpty()) EmptyCard(t("No matches yet."))
        for (m in recent) MatchRow(data, m) { open("match/${m.uid}") }
    }
}

@Composable
fun StatRow(vararg items: Triple<String, String, String?>) {
    // Boxes in a row share the tallest one's height, whether or not each has a hint (or a hint that wraps).
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max).padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for ((label, value, hint) in items) BigStat(label, value, hint, Modifier.weight(1f).fillMaxHeight())
    }
}

private const val PHOTO_SIDE = 384

/** Halves the decode size while the shorter side stays at least [PHOTO_SIDE], so a 50 MP photo never sits whole in memory. */
private fun sampleSize(width: Int, height: Int): Int {
    var n = 1
    while (minOf(width, height) / (n * 2) >= PHOTO_SIDE) n *= 2
    return n
}

/** Reads a picked photo already shrunk, cropped square to [PHOTO_SIDE] and saved as JPEG. Runs off the main thread. */
private fun photoJpeg(context: Context, uri: Uri): ByteArray {
    val resolver = context.contentResolver
    val bitmap: Bitmap = if (Build.VERSION.SDK_INT >= 28) {
        // ImageDecoder also turns the photo upright from its camera orientation.
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri)) { d, info, _ ->
            d.setTargetSampleSize(sampleSize(info.size.width, info.size.height))
            d.isMutableRequired = false; d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        }
    } else {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it, null, bounds) }
        val opts = BitmapFactory.Options().apply { inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight) }
        resolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it, null, opts) } ?: error("not an image")
    }
    val side = minOf(bitmap.width, bitmap.height)
    val square = Bitmap.createBitmap(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side)
    val small = Bitmap.createScaledBitmap(square, PHOTO_SIDE, PHOTO_SIDE, true)
    return ByteArrayOutputStream().also { small.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()
}

/** Pick a photo, crop it square and shrink it on the phone, then save. */
@Composable
private fun PhotoButtons(repo: Repository, uid: String, hasPhoto: Boolean) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        busy = true; error = null
        scope.launch {
            error = try {
                val jpeg = withContext(Dispatchers.Default) { photoJpeg(context, uri) }
                repo.setAvatar(uid, jpeg)
            } catch (e: Exception) {
                t("Could not read that picture.")
            }
            busy = false
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        TextButton({ picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, enabled = !busy) {
            Text(if (busy) t("Saving photo…") else if (hasPhoto) t("Change photo") else t("Add photo"), color = T.felt)
        }
        if (hasPhoto) TextButton({ error = repo.removeAvatar(uid) }) { Text(t("Remove"), color = T.danger) }
    }
    if (error != null) Text(error!!, color = T.danger, fontSize = 12.sp)
}
