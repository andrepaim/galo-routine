package br.com.andrepaim.galoroutine

import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

internal fun canChangeTodayTasks(
    snapshot: JSONObject,
    day: LocalDate = LocalDate.now(familyZone(snapshot))
): Boolean {
    val period = snapshot.optJSONObject("period") ?: return false
    return snapshot.optString("date") == day.toString() &&
        period.optString("status") == "active" && coversDay(period, day, familyZone(snapshot))
}

internal fun nextManualPeriodStart(periods: List<JSONObject>, day: LocalDate, zone: ZoneId): LocalDate? {
    val covering = periods.filter { coversDay(it, day, zone) }
    if (covering.any { it.optString("status") == "active" }) return null
    val closedThrough = covering.filter { it.optString("status") == "completed" }
        .mapNotNull { periodEnd(it, zone) }.maxOrNull()
    return closedThrough?.plusDays(1) ?: day
}

internal fun periodStart(period: JSONObject, zone: ZoneId): LocalDate? =
    periodDate(period, "startDay", "startDate", zone)

internal fun periodEnd(period: JSONObject, zone: ZoneId): LocalDate? =
    periodDate(period, "endDay", "endDate", zone)

private fun coversDay(period: JSONObject, day: LocalDate, zone: ZoneId): Boolean {
    val start = periodStart(period, zone) ?: return false
    val end = periodEnd(period, zone) ?: return false
    return day in start..end
}

private fun periodDate(period: JSONObject, localKey: String, legacyKey: String, zone: ZoneId): LocalDate? {
    fun parse(value: String): LocalDate? = runCatching { LocalDate.parse(value) }
        .recoverCatching { Instant.parse(value).atZone(zone).toLocalDate() }.getOrNull()

    return period.text(localKey)?.let(::parse) ?: period.text(legacyKey)?.let(::parse)
}
