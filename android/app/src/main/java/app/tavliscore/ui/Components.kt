package app.tavliscore.ui

import app.tavliscore.domain.caps
import androidx.compose.ui.text.TextStyle
import androidx.compose.material3.LocalTextStyle
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.text.BasicText
import app.tavliscore.domain.t
import android.graphics.BitmapFactory
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.tavliscore.data.Repository
import app.tavliscore.domain.GAME_GREEK
import app.tavliscore.domain.GAME_LABEL
import app.tavliscore.domain.MatchResult
import app.tavliscore.model.GameType
import app.tavliscore.model.Player
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun TCard(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, border: Color? = null, content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier
            .clip(shape)
            .background(T.surface)
            .border(BorderStroke(1.dp, border ?: T.line), shape)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(14.dp),
        content = content,
    )
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier, action: (@Composable () -> Unit)? = null) {
    Row(modifier.fillMaxWidth().padding(top = 20.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = T.ink, modifier = Modifier.weight(1f))
        action?.invoke()
    }
}

@Composable
fun Muted(text: String, modifier: Modifier = Modifier, size: Int = 12, align: TextAlign? = null) =
    // Help text is shown whole; a two-line cap cut explanations off mid-sentence.
    Text(text, modifier = modifier, fontSize = size.sp, color = T.muted, textAlign = align)

/** Switch colours in the app's palette; the off position is clearly off in both themes. */
@Composable
fun tavliSwitchColors() = SwitchDefaults.colors(
    checkedTrackColor = T.felt, checkedThumbColor = T.onFelt,
    uncheckedTrackColor = T.surface2, uncheckedThumbColor = T.muted, uncheckedBorderColor = T.muted,
)

@Composable
fun EmptyCard(text: String) = TCard(Modifier.fillMaxWidth()) {
    Muted(text, Modifier.fillMaxWidth().padding(vertical = 16.dp), size = 14, align = TextAlign.Center)
}

/** A count with its share underneath in small grey type, like the website's tiles. */
@Composable
fun Tile(value: String, label: String, modifier: Modifier = Modifier, sub: String? = null) {
    Column(
        modifier.clip(RoundedCornerShape(10.dp)).background(T.surface2).padding(vertical = 8.dp, horizontal = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(value, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = T.ink, maxLines = 1)
        if (sub != null) Text(sub, fontSize = 12.sp, color = T.muted, maxLines = 1)
        Text(label.caps(), fontSize = 9.sp, fontWeight = FontWeight.SemiBold, color = T.muted, letterSpacing = 0.5.sp, maxLines = 1)
    }
}

@Composable
fun BigStat(label: String, value: String, hint: String? = null, modifier: Modifier = Modifier, tone: Color? = null) {
    val shape = RoundedCornerShape(14.dp)
    Column(modifier.clip(shape).background(tone ?: T.surface).border(1.dp, T.line, shape).padding(12.dp)) {
        Text(label.caps(), fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = T.muted, letterSpacing = 0.5.sp)
        Text(value, fontSize = 22.sp, fontWeight = FontWeight.Bold, color = T.ink)
        if (hint != null) Text(hint, fontSize = 11.sp, color = T.muted)
    }
}

@Composable
fun gameColor(g: GameType) = when (g) {
    GameType.portes -> T.portes
    GameType.plakoto -> T.plakoto
    GameType.fevga -> T.fevga
}

@Composable
fun GameBadge(g: GameType, greek: Boolean = false) {
    val c = gameColor(g)
    Text(
        if (greek) GAME_GREEK.getValue(g) else GAME_LABEL.getValue(g),
        Modifier.clip(CircleShape).background(c.copy(alpha = 0.12f)).border(1.dp, c.copy(alpha = 0.4f), CircleShape).padding(horizontal = 8.dp, vertical = 2.dp),
        color = c, fontSize = 11.sp, fontWeight = FontWeight.SemiBold,
    )
}

@Composable
fun PointsBadge(points: Int) {
    val (text, bg, fg) = when (points) {
        3 -> Triple(t("Backgammon · 3"), T.danger, Color.White)
        2 -> Triple(t("Gammon · 2"), T.wood, Color.White)
        else -> Triple(t("1 pt"), Color.Transparent, T.muted)
    }
    Text(text, Modifier.clip(CircleShape).background(bg).border(1.dp, if (points == 1) T.line else bg, CircleShape).padding(horizontal = 8.dp, vertical = 2.dp), color = fg, fontSize = 11.sp, fontWeight = FontWeight.Bold)
}

@Composable
fun ResultPill(r: MatchResult, modifier: Modifier = Modifier.width(22.dp)) {
    val (bg, fg) = when (r) {
        MatchResult.W -> T.felt to T.onFelt
        MatchResult.L -> T.dangerSoft to T.danger
        MatchResult.D -> T.surface2 to T.muted
    }
    Box(modifier.height(22.dp).clip(RoundedCornerShape(6.dp)).background(bg), contentAlignment = Alignment.Center) {
        Text(r.name, color = fg, fontSize = 11.sp, lineHeight = 12.sp, fontWeight = FontWeight.Bold)
    }
}

/** A player's photo if the phone has it, otherwise their initials. */
@Composable
fun Avatar(repo: Repository, player: Player?, size: Dp = 36.dp) {
    val name = player?.name ?: "?"
    val file = player?.let { repo.avatarFile(it.uid) }
    val photoTick by repo.photoTick.collectAsStateWithLifecycle()
    val bitmap = remember(file?.path, player?.avatarVersion, photoTick) {
        file?.takeIf { it.exists() && player.avatarVersion != null }?.let { BitmapFactory.decodeFile(it.path)?.asImageBitmap() }
    }
    if (bitmap != null) {
        Image(bitmap, null, Modifier.size(size).clip(CircleShape), contentScale = ContentScale.Crop)
    } else {
        val initials = name.split(Regex("\\s+")).mapNotNull { it.firstOrNull()?.toString() }.joinToString("").take(2).uppercase()
        Box(Modifier.size(size).clip(CircleShape).background(T.felt), contentAlignment = Alignment.Center) {
            Text(initials, color = T.onFelt, fontWeight = FontWeight.Bold, fontSize = (size.value * 0.36f).sp)
        }
    }
}

@Composable
fun ChoiceChip(text: String, selected: Boolean, modifier: Modifier = Modifier, sub: String? = null, onClick: () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Column(
        modifier
            .clip(shape)
            .background(if (selected) T.feltSoft else T.surface)
            .border(1.dp, if (selected) T.felt else T.line, shape)
            .clickable(onClick = onClick)
            // Narrow side padding: five chips share a phone's width on New Match ("Open 3 5 7 Custom").
            .padding(horizontal = 8.dp, vertical = 9.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // Shrinks rather than cuts off when the chip is narrow: large text, a 360 dp phone, longer Greek words.
        BasicText(
            text,
            style = LocalTextStyle.current.merge(TextStyle(fontWeight = FontWeight.Bold, fontSize = 14.sp, lineHeight = 20.sp, color = if (selected) T.felt else T.ink)),
            maxLines = 1, overflow = TextOverflow.Ellipsis,
            autoSize = TextAutoSize.StepBased(minFontSize = 10.sp, maxFontSize = 14.sp, stepSize = 0.5.sp),
        )
        if (sub != null) Text(sub, fontSize = 11.sp, color = T.muted, maxLines = 1)
    }
}

@Composable
fun PrimaryButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) =
    Button(onClick, modifier.heightIn(min = 48.dp), enabled = enabled, shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(containerColor = T.felt, contentColor = T.onFelt)) {
        Text(text, fontWeight = FontWeight.SemiBold)
    }

@Composable
fun SecondaryButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, danger: Boolean = false, icon: androidx.compose.ui.graphics.vector.ImageVector? = null, onClick: () -> Unit) =
    OutlinedButton(onClick, modifier.heightIn(min = 48.dp), enabled = enabled, shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, if (danger) T.danger.copy(alpha = 0.5f) else T.line),
        colors = ButtonDefaults.outlinedButtonColors(containerColor = if (danger) T.dangerSoft else T.surface, contentColor = if (danger) T.danger else T.ink)) {
        if (icon != null) { Icon(icon, null, Modifier.size(20.dp)); Spacer(Modifier.width(8.dp)) }
        Text(text, fontWeight = FontWeight.SemiBold)
    }

@Composable
fun ErrorText(text: String?) {
    if (text == null) return
    // t() also catches the rule and server messages that arrive here in English.
    Text(t(text), Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(T.dangerSoft).padding(10.dp), color = T.danger, fontSize = 14.sp)
}

/** All time / This year / This month, shared by the leaderboard and player screens. */
@Composable
fun RangeChips(value: app.tavliscore.domain.TimeRange, modifier: Modifier = Modifier, onPick: (app.tavliscore.domain.TimeRange) -> Unit) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (r in app.tavliscore.domain.TimeRange.entries) ChoiceChip(r.label, r == value, Modifier.weight(1f)) { onPick(r) }
    }
}

/**
 * A value worked out from the data, such as a leaderboard. The first time it is computed straight away (so a
 * screen never opens empty); after that, whenever a key changes, it is recomputed off the main thread while
 * the screen keeps showing the previous value. Keys are compared by identity: the data is replaced, never changed.
 */
@Composable
fun <T> rememberComputed(vararg keys: Any?, compute: () -> T): T {
    val state = remember { mutableStateOf(compute()) }
    val computedFor = remember { arrayOf(keys.toList()) }
    LaunchedEffect(*keys) {
        val now = keys.toList()
        val same = now.size == computedFor[0].size && now.indices.all { now[it] === computedFor[0][it] }
        if (same) return@LaunchedEffect
        state.value = withContext(Dispatchers.Default) { compute() }
        computedFor[0] = now
    }
    return state.value
}
