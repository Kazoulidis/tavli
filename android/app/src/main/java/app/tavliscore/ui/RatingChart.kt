package app.tavliscore.ui

import app.tavliscore.domain.t
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt
import app.tavliscore.domain.plural

/** One match on a player's rating line. */
data class RatingPoint(val rating: Double, val delta: String, val opponent: String, val result: String, val date: String)

/**
 * A player's Elo rating after each finished match, oldest on the left, as on the
 * website's player page. Tap or drag across it to read a match; the latest is
 * shown until then.
 */
@Composable
fun RatingChart(points: List<RatingPoint>, start: Double, modifier: Modifier = Modifier) {
    var picked by remember(points) { mutableStateOf<Int?>(null) }
    val measurer = rememberTextMeasurer()
    val felt = T.felt; val line = T.line; val muted = T.muted; val surface = T.surface
    val values = listOf(start) + points.map { it.rating }
    val lo = floor((values.min() - 10) / 50) * 50
    val hi = ceil((values.max() + 10) / 50) * 50
    val step = if (hi - lo > 300) 100 else 50
    val shown = picked ?: values.lastIndex
    val p = points.getOrNull(shown - 1)

    Column(modifier) {
        // The selected match, in text: no floating tooltip to cover the line on a small screen.
        Row(verticalAlignment = androidx.compose.ui.Alignment.Bottom) {
            Text("${p?.rating?.roundToInt() ?: start.roundToInt()}", fontWeight = FontWeight.Bold, fontSize = 18.sp, color = T.ink)
            if (p != null) Text("  ${p.delta}", fontSize = 13.sp, color = T.muted, modifier = Modifier.padding(bottom = 2.dp))
        }
        Muted(if (p == null) t("Starting rating") else t("Match {0} · {1} vs {2} · {3}", shown, p.result, p.opponent, p.date), size = 12)
        Spacer(Modifier.height(6.dp))
        Canvas(
            Modifier.fillMaxWidth().height(170.dp).pointerInput(values.size) {
                val left = 40.dp.toPx(); val right = 8.dp.toPx()
                fun pick(x: Float) {
                    val i = (((x - left) / (size.width - left - right)) * (values.size - 1)).roundToInt()
                    picked = i.coerceIn(1, values.lastIndex)
                }
                awaitEachGesture {
                    val down = awaitFirstDown()
                    pick(down.position.x)
                    do {
                        val e = awaitPointerEvent()
                        e.changes.forEach { pick(it.position.x); it.consume() }
                    } while (e.changes.any { it.pressed })
                }
            },
        ) {
            val left = 40.dp.toPx(); val right = 8.dp.toPx(); val top = 8.dp.toPx(); val bottom = 20.dp.toPx()
            val w = size.width - left - right; val h = size.height - top - bottom
            fun x(i: Int) = left + if (values.size > 1) i.toFloat() / (values.size - 1) * w else w / 2
            fun y(v: Double) = top + ((1 - (v - lo) / (hi - lo)) * h).toFloat()
            val label = TextStyle(fontSize = 10.sp, color = muted)

            var t = lo
            while (t <= hi) {
                drawLine(line, Offset(left, y(t)), Offset(size.width - right, y(t)), strokeWidth = 1.dp.toPx())
                val text = measurer.measure("${t.toInt()}", label)
                drawText(text, topLeft = Offset(left - 6.dp.toPx() - text.size.width, y(t) - text.size.height / 2))
                t += step
            }
            if (start > lo && start < hi) drawLine(
                muted, Offset(left, y(start)), Offset(size.width - right, y(start)), strokeWidth = 1.dp.toPx(),
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 4.dp.toPx())),
            )
            drawText(measurer.measure(t("Start"), label), topLeft = Offset(left, size.height - 14.dp.toPx()))
            val end = measurer.measure(plural(points.size, "match", "matches"), label)
            drawText(end, topLeft = Offset(size.width - right - end.size.width, size.height - 14.dp.toPx()))

            val path = Path().apply { values.forEachIndexed { i, v -> if (i == 0) moveTo(x(i), y(v)) else lineTo(x(i), y(v)) } }
            drawPath(path, felt, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            if (picked != null) drawLine(muted, Offset(x(shown), top), Offset(x(shown), top + h), strokeWidth = 1.dp.toPx())
            drawCircle(surface, 6.dp.toPx(), Offset(x(shown), y(values[shown])))
            drawCircle(felt, 4.dp.toPx(), Offset(x(shown), y(values[shown])))
        }
    }
}

/** One match between two players: both overall ratings right after it. */
data class PairRatingPoint(val a: Double, val b: Double, val score: String, val date: String)

/**
 * Two players' overall Elo across the matches they played against each other,
 * as on the website's Head-to-Head page: where both stood before their first
 * meeting, then after each one. Blue is the player on the left, orange the one
 * on the right; the legend names them with their rating at the selected match.
 */
@Composable
fun PairRatingChart(nameA: String, nameB: String, startA: Double, startB: Double, points: List<PairRatingPoint>, modifier: Modifier = Modifier) {
    var picked by remember(points) { mutableStateOf<Int?>(null) }
    val measurer = rememberTextMeasurer()
    val colorA = T.seriesA; val colorB = T.seriesB; val line = T.line; val muted = T.muted; val surface = T.surface
    val seriesA = listOf(startA) + points.map { it.a }
    val seriesB = listOf(startB) + points.map { it.b }
    val all = seriesA + seriesB
    val lo = floor((all.min() - 10) / 50) * 50
    val hi = ceil((all.max() + 10) / 50) * 50
    val step = if (hi - lo > 300) 100 else 50
    val shown = picked ?: seriesA.lastIndex
    val p = points.getOrNull(shown - 1)

    Column(modifier) {
        Muted(if (p == null) t("Before their first match") else t("Match {0} · {1} · {2}", shown, p.score, p.date), size = 12)
        Row(Modifier.padding(top = 4.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            for ((name, color, value) in listOf(Triple(nameA, colorA, seriesA[shown]), Triple(nameB, colorB, seriesB[shown]))) {
                Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Canvas(Modifier.width(16.dp).height(3.dp)) { drawRect(color) }
                    Text("  $name ", fontWeight = FontWeight.SemiBold, color = T.ink, fontSize = 14.sp)
                    Text("${value.roundToInt()}", color = T.muted, fontSize = 14.sp)
                }
            }
        }
        Canvas(
            Modifier.fillMaxWidth().height(180.dp).pointerInput(seriesA.size) {
                val left = 40.dp.toPx(); val right = 8.dp.toPx()
                fun pick(x: Float) {
                    val i = (((x - left) / (size.width - left - right)) * (seriesA.size - 1)).roundToInt()
                    picked = i.coerceIn(1, seriesA.lastIndex)
                }
                awaitEachGesture {
                    val down = awaitFirstDown()
                    pick(down.position.x)
                    do {
                        val e = awaitPointerEvent()
                        e.changes.forEach { pick(it.position.x); it.consume() }
                    } while (e.changes.any { it.pressed })
                }
            },
        ) {
            val left = 40.dp.toPx(); val right = 8.dp.toPx(); val top = 8.dp.toPx(); val bottom = 20.dp.toPx()
            val w = size.width - left - right; val h = size.height - top - bottom
            fun x(i: Int) = left + if (seriesA.size > 1) i.toFloat() / (seriesA.size - 1) * w else w / 2
            fun y(v: Double) = top + ((1 - (v - lo) / (hi - lo)) * h).toFloat()
            val label = TextStyle(fontSize = 10.sp, color = muted)

            var t = lo
            while (t <= hi) {
                drawLine(line, Offset(left, y(t)), Offset(size.width - right, y(t)), strokeWidth = 1.dp.toPx())
                val text = measurer.measure("${t.toInt()}", label)
                drawText(text, topLeft = Offset(left - 6.dp.toPx() - text.size.width, y(t) - text.size.height / 2))
                t += step
            }
            drawText(measurer.measure(t("Before"), label), topLeft = Offset(left, size.height - 14.dp.toPx()))
            val end = measurer.measure(plural(points.size, "match", "matches"), label)
            drawText(end, topLeft = Offset(size.width - right - end.size.width, size.height - 14.dp.toPx()))

            if (picked != null) drawLine(muted, Offset(x(shown), top), Offset(x(shown), top + h), strokeWidth = 1.dp.toPx())
            for ((series, color) in listOf(seriesB to colorB, seriesA to colorA)) {
                val path = Path().apply { series.forEachIndexed { i, v -> if (i == 0) moveTo(x(i), y(v)) else lineTo(x(i), y(v)) } }
                drawPath(path, color, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
            // A ring in the surface colour keeps the two dots apart where the lines meet.
            for ((series, color) in listOf(seriesB to colorB, seriesA to colorA)) {
                drawCircle(surface, 6.dp.toPx(), Offset(x(shown), y(series[shown])))
                drawCircle(color, 4.dp.toPx(), Offset(x(shown), y(series[shown])))
            }
        }
    }
}
