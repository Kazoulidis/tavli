package app.tavliscore.domain

import java.time.LocalDate
import java.time.ZoneId

/**
 * All time, this year or this month (the phone's timezone), as on the website
 * (src/lib/ranges.ts). Within a range, stats count only matches that finished
 * in it, and Elo is a season rating restarted at 1500 for the period.
 */
enum class TimeRange(private val english: String) {
    all("All time"), year("This year"), month("This month");

    val label: String get() = t(english)

    /** First moment of the range, or null for all time. */
    fun start(today: LocalDate = LocalDate.now()): Long? {
        val first = when (this) {
            all -> return null
            year -> today.withDayOfYear(1)
            month -> today.withDayOfMonth(1)
        }
        return first.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
    }
}
