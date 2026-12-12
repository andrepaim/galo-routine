package br.com.andrepaim.galoroutine

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

private val saoPaulo = ZoneId.of("America/Sao_Paulo")
private val routineId = Regex("[A-Za-z0-9_-]{1,80}")
private val clockTime = Regex("(?:[01][0-9]|2[0-3]):[0-5][0-9]")
private val everyDay = (1..7).toList()

internal fun sparkDay(now: Instant = Instant.now()): LocalDate = now.atZone(saoPaulo).toLocalDate()

internal fun sparkNextDay(now: Instant = Instant.now()): Instant =
    sparkDay(now).plusDays(1).atStartOfDay(saoPaulo).toInstant()

internal data class SparkTaskDetails(
    val name: String, val stars: Int, val emoji: String? = null, val startTime: String? = null,
) {
    fun routineFields() = mapOf(
        "name" to name, "starValue" to stars, "emoji" to checkNotNull(emoji), "startTime" to startTime.orEmpty(),
    )

    companion object {
        fun fromRoutineFields(fields: Map<String, Any?>): SparkTaskDetails {
            val name = fields["name"] as? String
            val emoji = fields["emoji"] as? String
            val startTime = fields["startTime"] as? String
            val stars = fields["starValue"].scheduleInteger()
            require(name != null && name.isNotBlank() && name.codePointCount(0, name.length) <= 120)
            require(emoji != null && emoji.isNotBlank() && emoji.codePointCount(0, emoji.length) <= 16)
            require(startTime != null && (startTime.isEmpty() || clockTime.matches(startTime)))
            require(stars != null && stars in 0..1_000)
            return SparkTaskDetails(name, stars, emoji, startTime)
        }
    }
}

internal data class SparkRoutineTask(
    val id: String, val details: SparkTaskDetails, val weekdays: List<Int>, val archived: Boolean, val revision: Int,
    val matchDay: LocalDate? = null,
) {
    fun isDue(day: LocalDate) = !archived && (matchDay == null || day == matchDay) && day.dayOfWeek.value in weekdays

    fun snapshotFields() = details.routineFields() + ("revision" to revision)

    fun fields() = snapshotFields() + mapOf("weekdays" to weekdays, "archived" to archived) + matchDayField(matchDay)

    fun toJson() = JSONObject(fields()).put("id", id).put("weekdays", JSONArray(weekdays))

    companion object {
        fun fromFields(id: String, fields: Map<String, Any?>): SparkRoutineTask {
            val revision = fields["revision"].scheduleInteger()
            val archived = fields["archived"] as? Boolean
            require(routineId.matches(id) && revision != null && revision > 0 && archived != null)
            val weekdays = requireNotNull(sparkWeekdays(fields["weekdays"] as? List<*>))
            return SparkRoutineTask(id, SparkTaskDetails.fromRoutineFields(fields), weekdays, archived, revision,
                fields["matchDay"]?.let { requireNotNull(parseMatchDay(it)) })
        }

        fun legacy(task: SparkTask, metadata: Map<*, *>?): SparkRoutineTask {
            val emoji = (metadata?.get("emoji") as? String)?.takeIf {
                it.isNotBlank() && it.codePointCount(0, it.length) <= 16
            } ?: "⭐"
            val time = (metadata?.get("startTime") as? String)?.takeIf(clockTime::matches).orEmpty()
            return SparkRoutineTask(task.id, SparkTaskDetails(task.name, task.stars, emoji, time), everyDay, false, 0)
        }
    }
}

internal fun Any?.scheduleInteger(): Int? = when (this) {
    is Int -> this
    is Long -> takeIf { it in Int.MIN_VALUE.toLong()..Int.MAX_VALUE.toLong() }?.toInt()
    else -> null
}

internal fun sparkWeekdays(raw: List<*>?): List<Int>? {
    if (raw == null || raw.size !in 1..7) return null
    val weekdays = raw.map { it.scheduleInteger()?.takeIf(everyDay::contains) ?: return null }.sorted()
    return weekdays.takeIf { it.distinct() == it }
}

internal data class SparkSavedTask(
    val status: String?, val snapshot: SparkTaskDetails?, val revision: Int? = null,
    val withdrawal: SparkPendingSubmission? = null,
)

internal fun projectSparkTasks(
    date: LocalDate,
    legacy: List<SparkTask>,
    templates: List<SparkRoutineTask>,
    assignments: Map<String, SparkTaskDetails>,
    available: Boolean,
    completions: Map<String, SparkSavedTask>,
): List<SparkTask> {
    val base = legacy.associateBy { it.id }
    val scheduled = templates.associateBy { it.id }
    return (base.keys + scheduled.keys).mapNotNull { id ->
        val old = base[id]
        val template = scheduled[id]
        val assignment = assignments[id]
        val saved = completions[id]
        val templateDue = template?.isDue(date) == true
        val hasCompletion = saved?.status != null
        if (!hasCompletion && template != null && !templateDue) return@mapNotNull null
        val legacyAvailable = available && assignment != null
        val details = saved?.snapshot
            ?: assignment?.takeIf { (template == null && legacyAvailable) || hasCompletion }
            ?: template?.details
            ?: checkNotNull(old).let { SparkTaskDetails(it.name, it.stars, it.emoji, it.startTime) }
        val status = saved?.status ?: if (template == null) checkNotNull(old).status else "pending"
        val canSubmit = when {
            template == null -> legacyAvailable
            hasCompletion && saved.snapshot == null -> templateDue && legacyAvailable
            else -> templateDue
        }
        val revision = when {
            saved?.snapshot != null -> saved.revision
            hasCompletion -> null
            else -> template?.revision
        }
        SparkTask(
            details.name, details.stars, status == "done", id, status, date.toString().takeIf { canSubmit },
            details.emoji, details.startTime?.takeIf(String::isNotEmpty),
            revision, saved?.withdrawal,
        )
    }.sortedBy { it.startTime ?: "24:00" }
}
