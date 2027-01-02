package app.tavliscore.domain

import app.tavliscore.model.GameType
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToLong

private val GAME_EN = mapOf(GameType.portes to "Portes", GameType.plakoto to "Plakoto", GameType.fevga to "Fevga")
val GAME_GREEK = mapOf(GameType.portes to "Πόρτες", GameType.plakoto to "Πλακωτό", GameType.fevga to "Φεύγα")

/** Game names in the app's language. */
val GAME_LABEL: Map<GameType, String> get() = if (I18n.greek) GAME_GREEK else GAME_EN

fun formatDuration(seconds: Number?): String {
    if (seconds == null) return "—"
    val s = max(0, seconds.toDouble().roundToLong())
    val h = s / 3600; val m = (s % 3600) / 60; val sec = s % 60
    val (hu, mu, su) = if (I18n.greek) Triple("ώ", "λ", "δ") else Triple("h", "m", "s")
    return when {
        h > 0 -> "$h$hu ${"%02d".format(m)}$mu"
        m > 0 -> "$m$mu ${"%02d".format(sec)}$su"
        else -> "$sec$su"
    }
}

fun formatClock(ms: Long): String {
    val s = max(0, ms) / 1000
    val h = s / 3600; val m = (s % 3600) / 60; val sec = s % 60
    return if (h > 0) "$h:${"%02d".format(m)}:${"%02d".format(sec)}" else "${"%02d".format(m)}:${"%02d".format(sec)}"
}

private val dateFmt = DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm", Locale.UK)
private val dateFmtGreek = DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm", Locale.forLanguageTag("el-GR"))

fun formatDate(ms: Long?): String =
    ms?.let { (if (I18n.greek) dateFmtGreek else dateFmt).format(Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault())) } ?: "—"

/** "18 October 2026", "18 Οκτωβρίου 2026" */
fun formatDay(day: LocalDate): String = DateTimeFormatter.ofPattern("d MMMM yyyy", if (I18n.greek) Locale.forLanguageTag("el-GR") else Locale.UK).format(day)

/** "18:05" */
fun formatTime(ms: Long): String = DateTimeFormatter.ofPattern("HH:mm").format(Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()))

fun dayOf(ms: Long): LocalDate = Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()).toLocalDate()

/** "1 match", "3 matches"; the unit words are translated, so pass the English forms. */
fun plural(n: Int, one: String, many: String = "${one}s") = "$n ${t(if (n == 1) one else many)}"
