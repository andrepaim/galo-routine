package br.com.andrepaim.galoroutine

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File

class RoutineContractTest {
    @Test
    fun projectedFlowAdvancesAutomaticallyAndBackFromCelebrationAlsoShowsNews() {
        val root = generateSequence(File(".").canonicalFile) { it.parentFile }
            .first { File(it, "pronto/generated/galo.json").exists() }
        val program = ProntoProgram(File(root, "pronto/generated/galo.json").readText())
        assertEquals("today", program.initial)
        assertEquals("celebration", program.next(program.initial, "complete"))
        assertEquals("news", program.next("celebration", "advance"))
        assertEquals("news", program.next("celebration", "back"))
        assertEquals("today", program.next("news", "dismiss"))
        assertEquals(1_800L, program.celebrationDelayMs)
        assertNull(program.next("today", "unlock"))
    }

    @Test
    fun queuedCommandsPreserveTheBalanceAndIgnoreOtherDates() {
        val snapshot = jsonObject("date" to "2026-12-10", "starBalance" to 3,
            "tasks" to JSONArray(listOf(
                jsonObject("id" to "a", "status" to "available", "starValue" to 4),
                jsonObject("id" to "b", "status" to "pending", "starValue" to 2),
                jsonObject("id" to "c", "status" to "available", "starValue" to 1)
            )))
        val projected = overlayCommands(snapshot, listOf(
            CompletionCommand("one", "a", "2026-12-10", undo = false),
            CompletionCommand("two", "b", "2026-12-10", undo = true),
            CompletionCommand("three", "c", "2026-12-09", undo = false)
        ))

        assertEquals(3, projected.getInt("starBalance"))
        assertEquals(listOf("pending", "available", "available"), projected.rows("tasks").map { it.getString("status") })
        assertEquals(listOf(true, true, false), projected.rows("tasks").map { it.optBoolean("queued") })
        assertEquals("available", snapshot.rows("tasks").first().getString("status"))
    }

    @Test
    fun textBindingsPreserveQuotesAndNeverRewriteActions() {
        val title = "Galo: \"@" + "{danger}\""
        val card = JSONObject("""{"items":[{"text":"{headline}","actions":[{"url":"pronto://event/NAVIGATE?screen=today"}]}]}""")
        bindCardText(card, mapOf("headline" to title))
        val item = card.rows("items").single()
        assertEquals(title.replace("@{", "@\u200B{"), item.getString("text"))
        assertEquals("pronto://event/NAVIGATE?screen=today", item.rows("actions").single().getString("url"))
    }

    @Test
    fun deploymentOriginAllowsTlsAndLocalCleartext() {
        assertEquals("https://family.example:8443", apiOrigin(" https://family.example:8443/ "))
        assertEquals("http://127.0.0.1:3203", apiOrigin("http://127.0.0.1:3203"))
        assertNull(apiOrigin("http://family.example"))
        assertNull(apiOrigin("https://someone@family.example"))
        assertNull(apiOrigin("https://family.example/path"))
        assertNull(apiOrigin("https://family.example:99999"))
    }
}
