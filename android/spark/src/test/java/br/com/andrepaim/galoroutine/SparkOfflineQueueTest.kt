package br.com.andrepaim.galoroutine

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

class SparkOfflineQueueTest {
    private val first = SparkAction.CompleteTask(
        "escovar", "2026-12-13", "0b7e1c2a-3f4d-4e5f-8a9b-0c1d2e3f4a5b", SparkAction.TaskExpectation("Escovar", 2), 3,
    )
    private val second = first.copy(taskId = "mochila", requestId = "1c8f2d3b-4a5e-4f60-9bac-1d2e3f4a5b6c")

    @Test
    fun retriesOnlyFailuresThatCanClear() {
        // FirebaseFirestoreException.Code needs the Android runtime, so local tests cover the other branches only.
        assertTrue(queuedTaskRetryable(IOException("offline")))
        // Client validation of a document fails the same way on every attempt.
        assertFalse(queuedTaskRetryable(IllegalArgumentException("emoji")))
        assertFalse(queuedTaskRetryable(IllegalStateException("name")))
    }

    @Test
    fun backsOffFromFiveSecondsToFiveMinutes() {
        assertEquals(listOf(5_000L, 10_000L, 20_000L, 40_000L, 80_000L, 160_000L, 300_000L, 300_000L),
            (1..8).map(::queueRetryDelayMs))
    }

    @Test
    fun roundTripsTheEnvelopeWithItsVersion() {
        val data = SparkOfflineData("uid", "family", queue = listOf(first, second), notice = SparkSubmission.CLOSED)
        val json = data.toJson()
        assertEquals(SPARK_OFFLINE_VERSION, json.getInt("v"))
        assertEquals(data, JSONObject(json.toString()).offlineData())
    }

    @Test
    fun keepsTheQueueWhenOtherPartsNoLongerParse() {
        val json = SparkOfflineData("uid", "family", queue = listOf(first, second)).toJson()
            .put("routine", JSONObject().put("date", "not a date"))
            .put("notice", "RENAMED_OUTCOME")
        json.getJSONArray("queue").put(1, JSONObject().put("taskId", "mochila"))
        val restored = json.offlineData()
        assertNull(restored.routine)
        assertNull(restored.notice)
        assertEquals(listOf(first), restored.queue)
    }

    @Test
    fun readsAnEnvelopeWrittenBeforeVersioning() {
        val json = SparkOfflineData("uid", "family", queue = listOf(first)).toJson().apply { remove("v") }
        assertEquals(listOf(first), json.offlineData().queue)
        assertEquals(emptyList<SparkAction.CompleteTask>(), JSONObject().put("account", "uid").put("familyId", "f")
            .put("queue", JSONArray()).offlineData().queue)
    }
}
