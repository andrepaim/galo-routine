package br.com.andrepaim.galoroutine

import com.google.firebase.firestore.DocumentReference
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
import java.time.ZoneId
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
private val saoPaulo = ZoneId.of("America/Sao_Paulo")

private suspend fun DocumentReference.rows(): List<Map<*, *>> {
    val data = get(Source.SERVER).await()
    if (!data.exists()) return emptyList()
    val items = data.get("items") as? List<*> ?: error("Expected published items")
    return items.map { it as? Map<*, *> ?: error("Invalid published item") }
}

private fun Map<*, *>.text(key: String) = (this[key] as String).also { require(it.isNotBlank()) }
private fun Map<*, *>.itemId() = text("id").also { require(documentId.matches(it)) }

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

internal suspend fun readSparkRoutine(db: FirebaseFirestore, familyId: String, base: SparkToday) = coroutineScope {
    val family = db.collection("families").document(familyId)
    val rewardData = async { section { rewards(family) } }
    val newsData = async { section { news(db) } }
    val details = async { family.collection("views").document("taskDetails").rows().associateBy { it.itemId() } }
    val date = LocalDate.now(saoPaulo).toString()
    val day = family.collection("taskDays").document(date)
    val window = day.get(Source.SERVER).await()
    val now = Instant.now()
    val open = window.getTimestamp("opensAt")?.toDate()?.toInstant()
    val close = window.getTimestamp("closesAt")?.toDate()?.toInstant()
    val available = open != null && close != null && now >= open && now < close
    val assignments = if (available) {
        day.collection("tasks").get(Source.SERVER).await().documents.associateBy { it.id }
    } else emptyMap()
    val metadata = details.await()
    val tasks = base.tasks.map { task ->
        async {
            val row = metadata[task.id]
            val assignment = assignments[task.id]
            val status = if (assignment != null) {
                val saved = day.collection("completions").document(task.id).get(Source.SERVER).await()
                when (saved.getString("status")) {
                    "approved" -> "done"
                    "pending" -> "submitted"
                    "rejected" -> "rejected"
                    else -> task.status
                }
            } else task.status
            val stars = assignment?.getLong("starValue") ?: task.stars.toLong()
            require(stars in 0..1000)
            task.copy(
                name = assignment?.getString("name") ?: task.name, stars = stars.toInt(),
                done = status == "done", status = status, day = date.takeIf { assignment != null },
                emoji = row?.get("emoji") as? String, startTime = row?.get("startTime") as? String,
            )
        }
    }.awaitAll()
    val (rewardStatus, catalog) = rewardData.await()
    val (newsStatus, stories) = newsData.await()
    SparkFirebase.FamilyView(familyId, base.copy(tasks = tasks), SparkExtras(catalog, stories, rewardStatus, newsStatus))
}

internal suspend fun submitSparkTask(
    db: FirebaseFirestore, uid: String, familyId: String, dayId: String, taskId: String, requestId: String,
): Boolean {
    require(documentId.matches(familyId) && documentId.matches(taskId) && LocalDate.parse(dayId).toString() == dayId)
    require(UUID.fromString(requestId).toString() == requestId)
    val day = db.collection("families").document(familyId).collection("taskDays").document(dayId)
    val receipt = day.collection("tasks").document(taskId).collection("submissions").document(requestId)
    val completion = day.collection("completions").document(taskId)
    return db.runTransaction { transaction ->
        if (transaction.get(receipt).getString("submittedBy") == uid) return@runTransaction false
        val previous = transaction.get(completion)
        check(!previous.exists() || previous.getString("status") == "rejected")
        val serverTime = FieldValue.serverTimestamp()
        transaction.set(completion, mapOf("status" to "pending", "submittedBy" to uid, "submissionId" to requestId, "submittedAt" to serverTime))
        transaction.set(receipt, mapOf("submittedBy" to uid, "createdAt" to serverTime))
        true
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
