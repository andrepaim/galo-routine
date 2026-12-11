package br.com.andrepaim.galoroutine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Instant
import java.time.LocalDate

class SparkScheduleTest {
    private val monday = LocalDate.parse("2026-12-07")
    private val reading = SparkRoutineTask.fromFields("read", mapOf(
        "name" to "Ler", "starValue" to 2L, "emoji" to "📖", "startTime" to "16:00",
        "weekdays" to listOf(1L, 5L), "archived" to false, "revision" to 1L,
    ))

    @Test
    fun recurringTaskUsesSaoPauloWeekdaysAndReappearsAutomatically() {
        val justBeforeMonday = Instant.parse("2026-12-07T02:59:59.999Z")
        val midnight = Instant.parse("2026-12-07T03:00:00Z")
        assertEquals(monday.minusDays(1), sparkDay(justBeforeMonday))
        assertEquals(midnight, sparkNextDay(justBeforeMonday))
        assertEquals(monday, sparkDay(midnight))
        assertEquals(Instant.parse("2026-12-08T03:00:00Z"), sparkNextDay(midnight))

        assertEquals(emptyList<SparkTask>(), project(sparkDay(justBeforeMonday)))
        assertEquals("2026-12-07", project(sparkDay(midnight)).single().day)
        assertEquals(emptyList<SparkTask>(), project(monday.plusDays(1)))
        assertEquals("2026-12-11", project(monday.plusDays(4)).single().day)
        assertEquals("2026-12-14", project(monday.plusWeeks(1)).single().day)
    }

    @Test
    fun scheduledTimesOrderCurrentlyDueTasksIncludingTasksLaterToday() {
        val breakfast = reading.copy(id = "breakfast", details = reading.details.copy(name = "Café", startTime = "07:00"))
        val freeTime = reading.copy(id = "free", details = reading.details.copy(name = "Brincar", startTime = ""))
        val tuesday = reading.copy(id = "tuesday", weekdays = listOf(2))
        val projected = project(monday, templates = listOf(reading, freeTime, tuesday, breakfast))
        assertEquals(listOf("breakfast", "read", "free"), projected.map { it.id })
        assertEquals(listOf(monday.toString()), projected.map { it.day }.distinct())
        assertNull(projected.last().startTime)
    }

    @Test
    fun archivedTemplatePreservesSubmittedAndApprovedDetailsOnlyOnTheirDay() {
        val changed = reading.copy(
            details = SparkTaskDetails("Ler em voz alta", 9, "📗", "12:00"),
            weekdays = listOf(2), archived = true, revision = 2,
        )
        val published = SparkTask("Ler o livro", 4, false, reading.id)
        val pending = project(monday, listOf(published), listOf(changed),
            saved = mapOf(reading.id to SparkSavedTask("submitted", reading.details))).single()
        assertEquals(SparkTask("Ler", 2, false, "read", "submitted", emoji = "📖", startTime = "16:00"), pending)
        val done = project(monday, listOf(published), listOf(changed),
            saved = mapOf(reading.id to SparkSavedTask("done", reading.details))).single()
        assertEquals(pending.copy(status = "done", done = true), done)
        assertEquals(emptyList<SparkTask>(), project(monday.plusDays(1), listOf(published), listOf(changed)))
    }

    @Test
    fun previousLegacySubmissionKeepsDatedAssignmentAfterTemplateEdit() {
        val published = SparkTask("Nome da lista", 1, false, reading.id)
        val dated = SparkTaskDetails("Nome da tarefa enviada", 5, "📗", "08:00")
        val projected = project(monday, listOf(published), listOf(reading),
            assignments = mapOf(reading.id to dated),
            saved = mapOf(reading.id to SparkSavedTask("submitted", null))).single()
        assertEquals(SparkTask(
            dated.name, dated.stars, false, reading.id, "submitted", emoji = dated.emoji, startTime = dated.startTime,
        ), projected)
        assertEquals(reading.details.name, project(monday, listOf(published), listOf(reading),
            assignments = mapOf(reading.id to dated)).single().name)
    }

    @Test
    fun withdrawnSnapshotKeepsItsOriginalDetailsOnlyWhenTheCurrentTemplateIsDue() {
        val edited = reading.copy(details = reading.details.copy(stars = 9), revision = 2)
        val withdrawn = mapOf(reading.id to SparkSavedTask(null, reading.details))
        val pending = project(monday, templates = listOf(edited), saved = withdrawn).single()
        assertEquals(reading.details.stars, pending.stars)
        assertEquals("pending", pending.status)
        assertEquals(monday.toString(), pending.day)
        assertEquals(emptyList<SparkTask>(), project(monday.plusDays(1), templates = listOf(edited), saved = withdrawn))
    }

    private fun project(
        date: LocalDate,
        legacy: List<SparkTask> = emptyList(),
        templates: List<SparkRoutineTask> = listOf(reading),
        assignments: Map<String, SparkTaskDetails> = emptyMap(),
        saved: Map<String, SparkSavedTask> = emptyMap(),
    ) = projectSparkTasks(date, legacy, templates, assignments, false, saved)
}
