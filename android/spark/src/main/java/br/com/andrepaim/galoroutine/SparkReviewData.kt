package br.com.andrepaim.galoroutine

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.FirebaseFirestoreException.Code
import com.google.firebase.firestore.Source
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.time.LocalDate
import java.util.concurrent.atomic.AtomicBoolean

internal data class SparkTaskReviewItem(
    val id: String,
    val submissionId: String,
    val name: String,
    val stars: Long,
    val submittedAt: String,
    val emoji: String?,
    val hasProof: Boolean,
) {
    fun toJson(): JSONObject = JSONObject().put("id", id).put("submissionId", submissionId)
        .put("name", name).put("starValue", stars).put("submittedAt", submittedAt).put("emoji", emoji)
        .put("hasProof", hasProof)
}

internal suspend fun readSparkTaskReview(
    db: FirebaseFirestore, familyId: String, date: LocalDate,
): List<SparkTaskReviewItem> = coroutineScope {
    val family = db.collection("families").document(familyId)
    val day = family.collection("taskDays").document(date.toString())
    val details = async { family.collection("views").document("taskDetails").rows().associateBy { it.itemId() } }
    val pending = day.collection("completions").whereEqualTo("status", "pending").get(Source.SERVER).await()
    pending.documents.map { completion ->
        async {
            val snapshot = day.collection("scheduledSnapshots").document(completion.id).get(Source.SERVER).await()
            val assignment = if (snapshot.exists()) snapshot else
                day.collection("tasks").document(completion.id).get(Source.SERVER).await()
            val name = checkNotNull(assignment.getString("name"))
            val stars = checkNotNull(assignment.getLong("starValue"))
            check(stars in 0..1_000)
            SparkTaskReviewItem(
                completion.id, checkNotNull(completion.getString("submissionId")), name, stars,
                checkNotNull(completion.getTimestamp("submittedAt")).toDate().toInstant().toString(),
                if (snapshot.exists()) snapshot.getString("emoji") else details.await()[completion.id]?.get("emoji") as? String,
                completion.getBoolean("hasProof") == true,
            )
        }
    }.awaitAll()
}

internal suspend fun reviewSparkTask(
    db: FirebaseFirestore, uid: String, familyId: String, action: SparkAction.ReviewTask,
    isUnlocked: () -> Boolean,
): Boolean {
    val family = db.collection("families").document(familyId)
    val dayId = action.day.toString()
    val day = family.collection("taskDays").document(dayId)
    val member = db.collection("memberships").document(uid)
    val reviewer = family.collection("reviewers").document(uid)
    val completion = day.collection("completions").document(action.taskId)
    val decision = if (action.approve) "approved" else "rejected"
    val preparedWrite = AtomicBoolean(false)

    suspend fun transact(): Boolean = db.runTransaction { tx ->
        check(isUnlocked())
        if (sparkFamilyId(tx.get(member).data) != familyId || tx.get(reviewer).get("active") != true) {
            throw FirebaseFirestoreException("Active family reviewer required", Code.PERMISSION_DENIED)
        }
        val current = tx.get(completion)
        if (current.getString("submissionId") != action.submissionId) return@runTransaction false
        val status = current.getString("status")
        if (status == decision && current.getString("reviewedBy") == uid) return@runTransaction true
        if (status != "pending") return@runTransaction false

        val serverTime = FieldValue.serverTimestamp()
        if (action.approve) {
            val assignment = day.collection("tasks").document(action.taskId)
            val snapshot = day.collection("scheduledSnapshots").document(action.taskId)
            val ledger = family.collection("taskLedger").document("${dayId}_${action.taskId}")
            val today = family.collection("views").document("today")
            val frozen = tx.get(snapshot)
            val stars = checkNotNull((if (frozen.exists()) frozen else tx.get(assignment)).getLong("starValue"))
            check(stars in 0..1_000 && !tx.get(ledger).exists())
            val balance = checkNotNull(tx.get(today).getLong("starBalance"))
            check(balance in 0..(1_000_000 - stars))
            check(isUnlocked())
            tx.set(family.collection("private").document("taskApproval"), mapOf("dayId" to dayId, "taskId" to action.taskId))
            tx.set(ledger, mapOf(
                "dayId" to dayId, "taskId" to action.taskId, "submissionId" to action.submissionId,
                "stars" to stars, "reviewedBy" to uid, "createdAt" to serverTime,
            ))
            tx.update(today, "starBalance", FieldValue.increment(stars))
        }
        check(isUnlocked())
        tx.update(completion, mapOf("status" to decision, "reviewedBy" to uid, "reviewedAt" to serverTime))
        preparedWrite.set(true)
        true
    }.await()

    return try {
        transact()
    } catch (error: FirebaseFirestoreException) {
        // Rules can see a racing commit before the SDK checks the transaction's read versions.
        if (error.code != Code.PERMISSION_DENIED || !preparedWrite.get() || !isUnlocked()) throw error
        transact()
    }
}
