package br.com.andrepaim.galoroutine

import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.Source
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.tasks.await
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

private const val PAGE = 10
private const val MAX_CREDITS = 128
private val journals = listOf("taskLedger", "rewardLedger", "rewardRefunds")
private typealias Position = Map<String, DocumentSnapshot>

/** Session-local cursors never cross the WebView bridge or enter the saved routine. */
internal class SparkProgress {
    private var scope: String? = null
    private val starts = mutableMapOf<Int, Position>()

    suspend fun read(family: DocumentReference, request: SparkAction.LoadProgress, today: LocalDate): JSONObject {
        if (scope != request.scope || request.page <= 1) {
            starts.clear()
            scope = request.scope
        }
        if (request.page == 0) return overview(family, today)
        val position = if (request.page == 1) emptyMap() else checkNotNull(starts[request.page])
        val rows = coroutineScope {
            journals.filter { request.page == 1 || it in position }.map { journal ->
                async {
                    val query = family.collection(journal).orderBy("createdAt", Query.Direction.DESCENDING)
                    (position[journal]?.let { query.startAt(it) } ?: query)
                        .limit(PAGE + 1L).get(Source.SERVER).await().documents
                }
            }.awaitAll().flatten().sortedByDescending { requireNotNull(it.getTimestamp("createdAt")) }
        }
        // Stable sort preserves each journal's implicit document-id tie break.
        val page = rows.take(PAGE)
        val entries = coroutineScope { page.map { async { entry(family, it) } }.awaitAll() }
        // Anchor each remaining journal at its first unread row. Newer approvals cannot shift an older page.
        if (rows.size > PAGE) {
            starts[request.page + 1] = rows.drop(PAGE).distinctBy { it.reference.parent.id }
                .associateBy { it.reference.parent.id }
        }
        return JSONObject().put("entries", JSONArray(entries)).put("more", rows.size > PAGE)
    }

    private suspend fun overview(family: DocumentReference, today: LocalDate): JSONObject {
        // Four calendar weeks, including the current one. Count the task date even if a parent approved later.
        val start = today.minusDays(today.dayOfWeek.value - 1L).minusWeeks(3)
        val rows = family.collection("taskLedger")
            .whereGreaterThanOrEqualTo("dayId", start.toString()).whereLessThanOrEqualTo("dayId", today.toString())
            .orderBy("dayId", Query.Direction.DESCENDING)
            .limit(MAX_CREDITS + 1L).get(Source.SERVER).await().documents
        val byDate = rows.take(MAX_CREDITS).groupBy { requireNotNull(it.getString("dayId")) }
        val days = byDate.map { (day, credits) ->
            JSONObject().put("day", day).put("count", credits.size)
                .put("stars", credits.sumOf { requireNotNull(it.getLong("stars")) })
        }
        return JSONObject().put("today", today.toString()).put("days", JSONArray(days))
            .put("truncatedThrough", rows.getOrNull(MAX_CREDITS)?.getString("dayId"))
    }

    private suspend fun entry(family: DocumentReference, row: DocumentSnapshot): JSONObject {
        val journal = row.reference.parent.id
        val type = when (journal) {
            "taskLedger" -> "task"
            "rewardLedger" -> "reward"
            else -> "refund"
        }
        val day = row.getString("dayId")
        val detail = if (type == "task") {
            val date = family.collection("taskDays").document(requireNotNull(day))
            val id = requireNotNull(row.getString("taskId"))
            val frozen = date.collection("scheduledSnapshots").document(id).get(Source.SERVER).await()
            frozen.getString("name") ?: date.collection("tasks").document(id).get(Source.SERVER).await().getString("name")
        } else {
            val id = requireNotNull(row.getString("rewardId"))
            val current = family.collection("rewardRequests").document(id).get(Source.SERVER).await()
            val request = if (current.getString("requestId") == row.id) current
                else family.collection("rewardRequestHistory").document(row.id).get(Source.SERVER).await()
            request.getString("offer.name")
        }
        return JSONObject().put("type", type).put("name", detail).put("day", day)
            .put("createdAt", requireNotNull(row.getTimestamp("createdAt")).toDate().time)
            .put("stars", requireNotNull(row.getLong("stars")))
    }
}
