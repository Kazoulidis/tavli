@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package app.tavliscore.ui

import app.tavliscore.domain.caps
import app.tavliscore.domain.t
import app.tavliscore.domain.I18n
import app.tavliscore.domain.plural
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.tavliscore.domain.dayOf
import app.tavliscore.domain.formatDuration
import app.tavliscore.domain.sides
import app.tavliscore.model.Match
import app.tavliscore.model.MatchStatus
import app.tavliscore.model.TavliData
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Whose point of view colours the days. */
sealed interface Perspective {
    data object All : Perspective
    data class Player(val uid: String) : Perspective
    data class Pair(val a: String, val aName: String, val b: String, val bName: String) : Perspective
}

private enum class Tone { Good, Bad, Other, Even, Busy }

private fun tone(list: List<Match>, p: Perspective): Tone {
    if (p is Perspective.All) return Tone.Busy
    val done = list.filter { it.status == MatchStatus.completed }
    if (done.isEmpty()) return Tone.Busy
    val mine = if (p is Perspective.Player) p.uid else (p as Perspective.Pair).a
    var good = 0; var bad = 0
    for (m in done) {
        val w = m.winnerUid ?: continue
        if (w == mine) good++ else bad++
    }
    return when {
        good == bad -> Tone.Even
        good > bad -> Tone.Good
        p is Perspective.Pair -> Tone.Other
        else -> Tone.Bad
    }
}

/** Month view of matches; tap a day to list its matches. */
@Composable
fun MatchCalendar(data: TavliData, matches: List<Match>, perspective: Perspective, onOpen: (String) -> Unit) {
    val byDay = remember(matches) { matches.groupBy { dayOf(it.startedAt) } }
    val latest = byDay.keys.maxOrNull()
    var month by remember { mutableStateOf(YearMonth.from(latest ?: LocalDate.now())) }
    var selected by remember { mutableStateOf(latest) }

    @Composable
    fun toneColors(t: Tone): kotlin.Pair<Color, Color> = when (t) {
        Tone.Good -> T.felt to T.onFelt
        Tone.Bad -> T.danger to Color.White
        Tone.Other -> T.wood to Color.White
        Tone.Even -> T.woodSoft to T.wood
        Tone.Busy -> T.feltSoft to T.felt
    }

    TCard(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SecondaryButton("‹", Modifier.width(52.dp)) { month = month.minusMonths(1) }
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(month.format(DateTimeFormatter.ofPattern(if (I18n.greek) "LLLL yyyy" else "MMMM yyyy", I18n.locale)), fontWeight = FontWeight.Bold, color = T.ink)
                val n = matches.count { YearMonth.from(dayOf(it.startedAt)) == month }
                Muted(plural(n, "match", "matches"))
            }
            SecondaryButton("›", Modifier.width(52.dp)) { month = month.plusMonths(1) }
        }
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth()) {
            for (d in (if (I18n.greek) listOf("Δε", "Τρ", "Τε", "Πε", "Πα", "Σα", "Κυ") else listOf("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"))) {
                Muted(d.caps(), Modifier.weight(1f), size = 11, align = androidx.compose.ui.text.style.TextAlign.Center)
            }
        }
        val first = month.atDay(1)
        val lead = first.dayOfWeek.value - 1
        val cells = List(lead) { null } + (1..month.lengthOfMonth()).map { month.atDay(it) }
        cells.chunked(7).forEach { week ->
            Row(Modifier.fillMaxWidth().padding(vertical = 2.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                for (i in 0 until 7) {
                    val day = week.getOrNull(i)
                    Box(Modifier.weight(1f).aspectRatio(1f)) {
                        if (day != null) {
                            val list = byDay[day]
                            val shape = RoundedCornerShape(8.dp)
                            val (bg, fg) = list?.let { toneColors(tone(it, perspective)) } ?: (Color.Transparent to T.muted)
                            Column(
                                Modifier.fillMaxSize().clip(shape).background(bg)
                                    .then(if (day == selected) Modifier.border(2.dp, T.ink, shape) else if (day == LocalDate.now() && list == null) Modifier.border(1.dp, T.felt, shape) else Modifier)
                                    .clickable { selected = day },
                                verticalArrangement = Arrangement.Center,
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Text("${day.dayOfMonth}", color = fg, fontSize = 13.sp, fontWeight = if (list != null) FontWeight.Bold else FontWeight.Normal)
                                if ((list?.size ?: 0) > 1) Text("×${list!!.size}", color = fg, fontSize = 8.sp)
                            }
                        }
                    }
                }
            }
        }
        val legend = when (perspective) {
            is Perspective.All -> listOf(Tone.Busy to t("Matches played"))
            is Perspective.Player -> listOf(Tone.Good to t("Won more"), Tone.Bad to t("Lost more"), Tone.Even to t("Even"), Tone.Busy to t("Still playing"))
            is Perspective.Pair -> listOf(Tone.Good to t("{0} won more", perspective.aName), Tone.Other to t("{0} won more", perspective.bName), Tone.Even to t("Even"))
        }
        FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            for ((t, label) in legend) Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(10.dp).clip(RoundedCornerShape(3.dp)).background(toneColors(t).first))
                Spacer(Modifier.width(4.dp)); Muted(label, size = 11)
            }
        }
        val day = selected
        if (day != null) {
            Spacer(Modifier.height(10.dp))
            Text(day.format(DateTimeFormatter.ofPattern("EEEE, d MMMM yyyy", I18n.locale)), fontWeight = FontWeight.Bold, fontSize = 14.sp, color = T.ink)
            val list = byDay[day].orEmpty()
            if (list.isEmpty()) Muted(t("No matches this day."), size = 13)
            for (m in list) {
                val (l, r) = data.sides(m)
                Row(Modifier.fillMaxWidth().clickable { onOpen(m.uid) }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        t("{0} vs {1}", l.player.name, r.player.name), Modifier.weight(1f), color = T.ink, fontSize = 14.sp,
                        fontWeight = FontWeight.Normal, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                    )
                    Column(horizontalAlignment = Alignment.End) {
                        Text("${l.score}–${r.score}", fontWeight = FontWeight.Bold, color = T.ink)
                        Muted(if (m.status == MatchStatus.active) t("Live") else (if (m.winnerUid == null) t("Draw") + " · " else "") + formatDuration(m.durationSeconds))
                    }
                }
            }
        }
    }
}
