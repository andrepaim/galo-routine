package br.com.andrepaim.galoroutine

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File
import java.time.LocalDate
import java.time.ZoneId

class RoutineContractTest {
    @Test
    fun completionAttachmentsAndOldOutboxRecordsRoundTrip() {
        val legacy = jsonObject("id" to "old", "taskId" to "task", "date" to "2026-12-10", "undo" to false)
        val ordinary = CompletionCommand(legacy)
        assertNull(ordinary.proofNote)
        assertEquals(false, ordinary.hasProofPhoto)
        assertEquals(false, ordinary.json().has("hasProofPhoto"))

        val note = ordinary.copy(proofNote = "Separei os livros.")
        val photo = ordinary.copy(hasProofPhoto = true)
        assertEquals(note, CompletionCommand(note.json()))
        assertEquals(photo, CompletionCommand(photo.json()))

        assertEquals(false, jsonObject("tasks" to JSONArray()).supportsCompletionProof())
        val newSnapshot = jsonObject("capabilities" to jsonObject("completionProof" to true))
        assertEquals(true, newSnapshot.supportsCompletionProof())
    }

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
        assertEquals(2_800L, program.celebrationDelayMs)
        assertNull(program.next("today", "unlock"))
    }

    @Test
    fun publisherFooterIsRemovedOnlyWhenItRepeatsThisStory() {
        val title = "Paulo Bracks deixa o comando do futebol do Atlético"
        val excerpt = "Executivo se despede do Clube após dois anos"
        val footer = "O post $title apareceu primeiro em Clube Atlético Mineiro."
        assertEquals(excerpt, headlineExcerpt(title, "$excerpt $footer"))
        assertEquals("", headlineExcerpt(title, footer))
        assertEquals("", headlineExcerpt(title, "$title!"))
        assertEquals(footer, headlineExcerpt("Outra manchete", footer))
    }

    @Test
    fun exhaustedNewsReturnsARealPreviouslyReadStoryWithoutSpoilingFreshHeadlines() {
        fun article(id: String) = jsonObject("id" to id, "title" to id, "kind" to "news")
        val old = article("old")
        val recent = article("recent")
        val data = jsonObject("previousNews" to JSONArray(listOf(recent, old)))
        val replay = chooseHeadline(data, setOf("old", "recent"), listOf("old", "recent"))!!
        assertEquals("old", replay.getString("id"))
        assertEquals(true, replay.getBoolean("revisited"))
        assertEquals(false, old.has("revisited"))
        data.put("feed", JSONArray(listOf(article("fresh"))))
        assertEquals("fresh", chooseHeadline(data, setOf("old", "recent"), emptyList())?.getString("id"))
        assertNull(chooseHeadline(null, emptySet(), emptyList()))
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

        assertEquals(1, projected.rows("tasks").sentTaskCount())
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
    fun queuedUndoTargetsOnlyTheOccurrenceThatWasAcknowledged() {
        val issue = CompletionCommand("complete", "task", "2026-12-10", undo = false)
        val other = CompletionCommand("other", "different", issue.date, undo = true)
        val undo = CompletionCommand("undo", issue.taskId, issue.date, undo = true)
        val following = CompletionCommand("again", issue.taskId, issue.date, undo = false)

        val updated = assignCompletionToUndo(listOf(other, undo, following), issue, "server-id")
        assertEquals(listOf(null, "server-id", null), updated.map { it.completionId })
        assertEquals("server-id", CompletionCommand(updated[1].json()).completionId)
        assertEquals(listOf(following, undo), assignCompletionToUndo(listOf(following, undo), issue, "server-id"))
    }

    @Test
    fun childSnapshotRestoresOnlyWithinTheSamePairingAndFamily() {
        val session = DeviceSession("private-token", "parent", "family", "https://family.example", "paired-device")
        val item = jsonObject("id" to "headline-a", "title" to "Notícia do Galo")
        val task = jsonObject(
            "name" to "Ler", "starValue" to 3, "sentToday" to 2, "totalToday" to 3,
            "requiresProof" to true, "proofRecorded" to true, "proofNote" to "Nota privada."
        )
        val encoded = checkNotNull(SavedChildScreen.encode("celebration", session, item, task, 10_000, offline = true))

        assertNull(SavedChildScreen.restore(encoded, session.copy(localId = "paired-again")))
        assertNull(SavedChildScreen.restore(encoded, session.copy(familyId = "other-family")))
        assertNull(SavedChildScreen.restore(encoded, null))
        val saved = checkNotNull(SavedChildScreen.restore(encoded, session))
        assertEquals("celebration", saved.screen)
        assertEquals("headline-a", saved.headline?.optString("id"))
        assertEquals("Ler", saved.task?.optString("name"))
        assertEquals(3, saved.task?.optInt("starValue"))
        assertEquals(2, saved.task?.optInt("sentToday"))
        assertEquals(3, saved.task?.optInt("totalToday"))
        assertEquals(true, saved.task?.optBoolean("proofRecorded"))
        assertEquals(10_000L, saved.celebrationDeadline)
        assertEquals(true, saved.offline)
        assertEquals(false, encoded.contains("private-token"))
        assertEquals(false, encoded.contains("requiresProof"))
        assertEquals(false, encoded.contains("Nota privada."))

        for (screen in listOf("pin", "review", "manage", "periods", "pair")) {
            assertNull(SavedChildScreen.encode(screen, session, item, task, 0, offline = false))
        }
        for (screen in listOf("rewards", "news")) {
            val viewer = SavedChildScreen.encode(screen, session, item, task, 0, offline = false)
            val restored = SavedChildScreen.restore(viewer, session)
            assertEquals(screen, restored?.screen)
            if (screen == "news") assertEquals("Ler", restored?.task?.optString("name"))
            else assertNull(restored?.task)
        }
        val standaloneNews = SavedChildScreen.encode("news", session, item, null, 0, false)
        assertNull(SavedChildScreen.restore(standaloneNews, session)?.task)
    }

    @Test
    fun nativeParentPinAcceptsTheServerRangeAndPreservesLeadingZeros() {
        assertEquals(true, ParentPin.isValid("0123"))
        assertEquals(true, ParentPin.isValid("01234567"))
        assertEquals(false, ParentPin.isValid("123"))
        assertEquals(false, ParentPin.isValid("012345678"))
        assertEquals(false, ParentPin.isValid("0123456x"))
    }

    @Test
    fun todayMutationsRequireTheCurrentHouseholdDateAndAnOpenPeriod() {
        val day = LocalDate.parse("2026-12-10")
        val snapshot = jsonObject("date" to day.toString(), "timeZone" to "America/Sao_Paulo")
        val period = jsonObject("startDay" to "2026-12-06", "endDay" to "2026-12-12", "status" to "active")

        assertEquals(false, canChangeTodayTasks(snapshot, day))
        snapshot.put("period", period)
        assertEquals(true, canChangeTodayTasks(snapshot, day))
        assertEquals(false, canChangeTodayTasks(snapshot, day.plusDays(1)))
        period.put("status", "completed")
        assertEquals(false, canChangeTodayTasks(snapshot, day))
        period.put("status", "active").put("endDay", "2026-12-09")
        assertEquals(false, canChangeTodayTasks(snapshot, day))
    }

    @Test
    fun aClosedPeriodShowsItsHouseholdLocalEndPlusOneAsTheNextStart() {
        val zone = ZoneId.of("America/Sao_Paulo")
        val day = LocalDate.parse("2026-12-10")
        val closed = jsonObject("startDate" to "2026-12-06T03:00:00Z", "endDate" to "2026-12-13T02:59:59.999Z",
            "status" to "completed")
        val next = LocalDate.parse("2026-12-13")
        assertEquals(next, nextManualPeriodStart(listOf(closed), day, zone))
        assertEquals(next, nextManualPeriodStart(listOf(closed), next, zone))
        assertEquals(day, nextManualPeriodStart(emptyList(), day, zone))
        closed.put("status", "active")
        assertNull(nextManualPeriodStart(listOf(closed), day, zone))
    }

    @Test
    fun deploymentOriginAllowsTlsAndLocalCleartext() {
        assertEquals("https://family.example:8443", apiOrigin(" https://family.example:8443/ "))
        assertEquals("http://127.0.0.1:3203", apiOrigin("http://127.0.0.1:3203"))
        assertNull(apiOrigin("http://family.example"))
        assertNull(apiOrigin("http://10.0.2.2:3203"))
        assertEquals("http://10.0.2.2:3203", apiOrigin("http://10.0.2.2:3203", allowEmulatorHost = true))
        assertNull(apiOrigin("https://someone@family.example"))
        assertNull(apiOrigin("https://family.example/path"))
        assertNull(apiOrigin("https://family.example:99999"))
    }
}
