package br.com.andrepaim.galoroutine

import java.time.LocalDate
import java.time.LocalTime

internal fun parseMatchDay(value: Any?): LocalDate? =
    (value as? String)?.takeIf { it.length == 10 }?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

internal fun matchDayField(day: LocalDate?): Map<String, String> =
    if (day == null) emptyMap() else mapOf("matchDay" to day.toString())

// Club data is optional. A malformed calendar row must never hide a headline.
internal fun sparkClubMatches(rows: Any?): List<Map<String, String>> {
    val keys = listOf("date", "time", "side", "opponent", "competition", "venue", "source")
    return (rows as? List<*>)?.take(12)?.mapNotNull { value ->
        val row = value as? Map<*, *> ?: return@mapNotNull null
        val game = keys.associateWith { key ->
            (row[key] as? String)?.takeIf { it.length <= 90 && (key == "venue" || it.isNotBlank()) }
                ?: return@mapNotNull null
        }
        val time = game.getValue("time")
        game.takeIf {
            parseMatchDay(it["date"]) != null && time.length == 5 && runCatching { LocalTime.parse(time) }.isSuccess &&
                it["side"] in listOf("home", "away") && it["source"] in listOf("Atlético", "ESPN")
        }
    }.orEmpty()
}
