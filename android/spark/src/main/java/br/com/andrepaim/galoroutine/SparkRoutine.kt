package br.com.andrepaim.galoroutine

import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.net.URI
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

internal data class SparkReward(
    val id: String, val name: String, val starCost: Int, val emoji: String,
    val description: String, val requested: Boolean,
) {
    fun toJson(): JSONObject = JSONObject().put("id", id).put("name", name).put("starCost", starCost)
        .put("emoji", emoji).put("description", description).put("requested", requested)
}

internal data class SparkArticle(
    val id: String, val title: String, val summary: String, val source: String,
    val publishedAt: String, val url: String,
) {
    fun toJson(): JSONObject = JSONObject().put("id", id).put("title", title).put("summary", summary)
        .put("source", source).put("publishedAt", publishedAt).put("url", url)
}

internal data class SparkExtras(
    val rewards: List<SparkReward> = emptyList(), val news: List<SparkArticle> = emptyList(),
    val rewardsStatus: String = "ready", val newsStatus: String = "ready",
)

private val documentId = Regex("[A-Za-z0-9_-]{1,80}")

internal suspend fun DocumentReference.rows(): List<Map<*, *>> {
    val data = get(Source.SERVER).await()
    if (!data.exists()) return emptyList()
    val items = data.get("items") as? List<*> ?: error("Expected published items")
    return items.map { it as? Map<*, *> ?: error("Invalid published item") }
}

private fun Map<*, *>.text(key: String) = (this[key] as String).also { require(it.isNotBlank()) }
internal fun Map<*, *>.itemId() = text("id").also { require(documentId.matches(it)) }

private suspend fun rewards(family: DocumentReference) = coroutineScope {
    family.collection("views").document("rewards").rows().map { row ->
        async {
            val id = row.itemId()
            val cost = row["starCost"] as Long
            require(cost in 1..1_000_000)
            val request = family.collection("rewardRequests").document(id).get(Source.SERVER).await()
            SparkReward(id, row.text("name"), cost.toInt(), row["emoji"] as? String ?: "🎁",
                row["description"] as? String ?: "", request.getString("status") == "pending")
        }
    }.awaitAll()
}

private suspend fun news(db: FirebaseFirestore) = db.collection("clubFeed").document("current").rows().map { row ->
    val url = URI(row.text("url"))
    require(url.scheme == "https" && !url.host.isNullOrBlank() && url.userInfo == null)
    val date = row.text("publishedAt")
    Instant.parse(date)
    SparkArticle(row.itemId(), row.text("title"), row["summary"] as? String ?: "", row.text("source"), date, url.toString())
}

private suspend fun <T> section(load: suspend () -> List<T>): Pair<String, List<T>> = try {
    "ready" to load()
} catch (error: FirebaseFirestoreException) {
    // An access failure invalidates the whole family view, including any previous account's data.
    if (error.code == FirebaseFirestoreException.Code.PERMISSION_DENIED ||
        error.code == FirebaseFirestoreException.Code.UNAUTHENTICATED) throw error
    "error" to emptyList()
} catch (_: IllegalArgumentException) {
    "error" to emptyList()
}

internal suspend fun readSparkRoutine(
    db: FirebaseFirestore, familyId: String, base: SparkToday, now: Instant = Instant.now(),
) = coroutineScope {
    val family = db.collection("families").document(familyId)
    val rewardData = async { section { rewards(family) } }
    val newsData = async { section { news(db) } }
    val details = async { family.collection("views").document("taskDetails").rows().associateBy { it.itemId() } }
    val templates = async { family.readSparkTemplates() }
    val date = sparkDay(now)
    val day = family.collection("taskDays").document(date.toString())
    val window = async { day.get(Source.SERVER).await() }
    val assignmentRows = async { day.collection("tasks").get(Source.SERVER).await().documents }
    val snapshots = day.collection("scheduledSnapshots")
    val frozenRows = async { snapshots.get(Source.SERVER).await().documents }
    val metadata = details.await()
    val legacy = base.tasks.map { task ->
        val row = metadata[task.id]
        task.copy(emoji = row?.get("emoji") as? String, startTime = row?.get("startTime") as? String)
    }
    val scheduled = templates.await()
    val frozen = frozenRows.await().associate { it.id to SparkTaskDetails.fromRoutineFields(checkNotNull(it.data)) }
    val dueIds = scheduled.filter { it.isDue(date) }.map { it.id }
    val saved = (legacy.map { it.id } + dueIds + frozen.keys).distinct().map { id ->
        async {
            val completion = day.collection("completions").document(id).get(Source.SERVER).await()
            val status = when (completion.getString("status")) {
                "approved" -> "done"
                "pending" -> "submitted"
                "rejected" -> "rejected"
                else -> null
            }
            // A completion can arrive between the collection and document reads.
            val submitted = frozen[id] ?: if (status != null && id in dueIds) {
                snapshots.document(id).get(Source.SERVER).await().data?.let(SparkTaskDetails::fromRoutineFields)
            } else null
            if (status != null || submitted != null) id to SparkSavedTask(status, submitted) else null
        }
    }.awaitAll().filterNotNull().toMap()
    val assignments = assignmentRows.await().associate { assignment ->
        val stars = checkNotNull(assignment.getLong("starValue"))
        require(stars in 0..1000)
        val row = metadata[assignment.id]
        assignment.id to SparkTaskDetails(
            checkNotNull(assignment.getString("name")), stars.toInt(),
            row?.get("emoji") as? String, row?.get("startTime") as? String,
        )
    }
    val publishedWindow = window.await()
    val available = opensFor(publishedWindow, now)
    val tasks = projectSparkTasks(date, legacy, scheduled, assignments, available, saved)
    val (rewardStatus, catalog) = rewardData.await()
    val (newsStatus, stories) = newsData.await()
    SparkFirebase.FamilyView(
        familyId, base.copy(tasks = tasks), SparkExtras(catalog, stories, rewardStatus, newsStatus),
        date, scheduled.associate { it.id to it.revision },
    )
}

private fun opensFor(window: DocumentSnapshot, now: Instant): Boolean {
    val open = window.getTimestamp("opensAt")?.toDate()?.toInstant()
    val close = window.getTimestamp("closesAt")?.toDate()?.toInstant()
    return open != null && close != null && now >= open && now < close
}

internal enum class SparkSubmission { FRESH, ACKNOWLEDGED, CHANGED }

internal suspend fun submitSparkTask(
    db: FirebaseFirestore, uid: String, familyId: String, action: SparkAction.CompleteTask,
): SparkSubmission {
    val (taskId, dayId, requestId, expectation) = action
    require(documentId.matches(familyId) && documentId.matches(taskId) && LocalDate.parse(dayId).toString() == dayId)
    require(UUID.fromString(requestId).toString() == requestId)
    val family = db.collection("families").document(familyId)
    val day = family.collection("taskDays").document(dayId)
    val assignment = day.collection("tasks").document(taskId)
    val receipt = assignment.collection("submissions").document(requestId)
    val completion = day.collection("completions").document(taskId)
    val snapshot = day.collection("scheduledSnapshots").document(taskId)
    val template = family.collection("routineTasks").document(taskId)
    return db.runTransaction { transaction ->
        if (transaction.get(receipt).getString("submittedBy") == uid) return@runTransaction SparkSubmission.ACKNOWLEDGED
        val previous = transaction.get(completion)
        check(!previous.exists() || previous.getString("status") == "rejected")
        val now = Instant.now()
        val date = sparkDay(now)
        check(date.toString() == dayId)
        val scheduled = transaction.get(template).data?.let { SparkRoutineTask.fromFields(taskId, it) }
        check(scheduled == null || scheduled.isDue(date))
        val frozen = if (scheduled != null) transaction.get(snapshot).data?.let(SparkTaskDetails::fromRoutineFields) else null
        val useLegacy = scheduled == null || (previous.exists() && frozen == null)
        val effective = if (useLegacy) {
            check(opensFor(transaction.get(day), now))
            val saved = transaction.get(assignment)
            SparkTaskDetails(checkNotNull(saved.getString("name")), checkNotNull(saved.getLong("starValue")).toInt())
        } else {
            frozen ?: checkNotNull(scheduled).details
        }
        if (expectation != null && (expectation.name != effective.name || expectation.stars != effective.stars)) {
            return@runTransaction SparkSubmission.CHANGED
        }
        if (!useLegacy && frozen == null) {
            transaction.set(snapshot, checkNotNull(scheduled).snapshotFields())
        }
        val serverTime = FieldValue.serverTimestamp()
        transaction.set(completion, mapOf("status" to "pending", "submittedBy" to uid, "submissionId" to requestId, "submittedAt" to serverTime))
        transaction.set(receipt, mapOf("submittedBy" to uid, "createdAt" to serverTime))
        SparkSubmission.FRESH
    }.await()
}

internal suspend fun requestSparkReward(
    db: FirebaseFirestore, uid: String, familyId: String, rewardId: String, requestId: String,
): Boolean {
    require(documentId.matches(familyId) && documentId.matches(rewardId) && UUID.fromString(requestId).toString() == requestId)
    val ref = db.collection("families").document(familyId).collection("rewardRequests").document(rewardId)
    return db.runTransaction { tx ->
        val existing = tx.get(ref)
        if (existing.exists()) {
            check(existing.getString("requestId") == requestId && existing.getString("requestedBy") == uid)
            return@runTransaction false
        }
        tx.set(ref, mapOf("status" to "pending", "requestedBy" to uid, "requestId" to requestId, "requestedAt" to FieldValue.serverTimestamp()))
        true
    }.await()
}
