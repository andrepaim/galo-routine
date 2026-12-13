package br.com.andrepaim.galoroutine

import com.google.firebase.FirebaseNetworkException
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
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

internal data class SparkExtras(
    val rewards: List<SparkReward> = emptyList(), val rewardsStatus: String = "ready",
    val rewardRevisions: Map<String, Int> = emptyMap(),
)

private val documentId = Regex("[A-Za-z0-9_-]{1,80}")

internal suspend fun DocumentReference.rows() = get(Source.SERVER).await().rows()

internal fun DocumentSnapshot.rows(): List<Map<*, *>> {
    if (!exists()) return emptyList()
    val items = get("items") as? List<*> ?: error("Expected published items")
    return items.map { it as? Map<*, *> ?: error("Invalid published item") }
}

internal fun Map<*, *>.text(key: String) = (this[key] as String).also { require(it.isNotBlank()) }
internal fun Map<*, *>.itemId() = text("id").also { require(documentId.matches(it)) }

private suspend fun <T> section(empty: T, load: suspend () -> T): Pair<String, T> = try {
    "ready" to load()
} catch (error: FirebaseFirestoreException) {
    // An access failure invalidates the whole family view, including any previous account's data.
    if (error.code == FirebaseFirestoreException.Code.PERMISSION_DENIED ||
        error.code == FirebaseFirestoreException.Code.UNAUTHENTICATED) throw error
    "error" to empty
} catch (_: IllegalArgumentException) {
    "error" to empty
}

internal suspend fun readSparkRoutine(
    db: FirebaseFirestore, uid: String, familyId: String, base: SparkToday, now: Instant = Instant.now(),
) = coroutineScope {
    val family = db.collection("families").document(familyId)
    val player = async { family.collection("views").document("player").get(Source.SERVER).await() }
    val rewardData = async { section(SparkRewardProjection(emptyList(), emptyMap())) { readSparkRewards(family) } }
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
    val frozen = frozenRows.await().associateBy { it.id }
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
                snapshots.document(id).get(Source.SERVER).await().takeIf(DocumentSnapshot::exists)
            } else null
            val withdrawal = completion.getString("submissionId")?.takeIf {
                status == "submitted" && completion.getString("submittedBy") == uid && isSubmissionId(it)
            }?.let { SparkPendingSubmission(date.toString(), it) }
            if (status != null || submitted != null) id to SparkSavedTask(
                status, submitted?.data?.let(SparkTaskDetails::fromRoutineFields), submitted?.getLong("revision")?.toInt(),
                withdrawal,
            ) else null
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
    val profile = player.await()
    val display = profile.getString("nickname")?.takeIf { it.isNotBlank() } ?: profile.getString("name")?.trim()?.substringBefore(' ')
        ?: base.childName
    val today = base.copy(childName = display, tasks = tasks, avatar = profile.getString("avatar"),
        playerRevision = profile.getLong("revision"))
    SparkFirebase.FamilyView(
        familyId, today, SparkExtras(catalog.rewards, rewardStatus, catalog.revisions),
        date, scheduled.associate { it.id to it.revision },
    )
}

private fun opensFor(window: DocumentSnapshot, now: Instant): Boolean {
    val open = window.getTimestamp("opensAt")?.toDate()?.toInstant()
    val close = window.getTimestamp("closesAt")?.toDate()?.toInstant()
    return open != null && close != null && now >= open && now < close
}

internal enum class SparkSubmission { FRESH, ACKNOWLEDGED, CHANGED, CLOSED, UNAVAILABLE, DENIED, PROOF_MISMATCH }

/**
 * Whether a failed attempt to send a saved task can succeed later without changes. Connectivity,
 * quota and contention failures can. Validation failures and unexpected document contents repeat
 * on every attempt, so the queue must drop that item instead of retrying it ahead of the others.
 */
internal fun queuedTaskRetryable(error: Throwable): Boolean = when (error) {
    is FirebaseFirestoreException -> error.code in setOf(
        FirebaseFirestoreException.Code.UNAVAILABLE, FirebaseFirestoreException.Code.DEADLINE_EXCEEDED,
        FirebaseFirestoreException.Code.ABORTED, FirebaseFirestoreException.Code.RESOURCE_EXHAUSTED,
        FirebaseFirestoreException.Code.CANCELLED, FirebaseFirestoreException.Code.INTERNAL,
        FirebaseFirestoreException.Code.UNKNOWN,
    )
    is FirebaseNetworkException, is java.io.IOException -> true
    else -> false
}

/** Delay before the next attempt after [failures] consecutive unsuccessful ones: 5 s doubling to 5 min. */
internal fun queueRetryDelayMs(failures: Int): Long =
    (5_000L shl (failures - 1).coerceIn(0, 6)).coerceAtMost(300_000L)

internal enum class SparkWithdrawal { WITHDRAWN, ACKNOWLEDGED, STALE, DENIED }

private fun isSubmissionId(value: String): Boolean = runCatching { UUID.fromString(value).toString() == value }.getOrDefault(false)

internal suspend fun withdrawSparkTask(
    db: FirebaseFirestore, uid: String, familyId: String, action: SparkAction.WithdrawTask, isCurrent: () -> Boolean,
): SparkWithdrawal {
    val (dayId, submissionId) = action.submission
    require(documentId.matches(familyId) && documentId.matches(action.taskId) && LocalDate.parse(dayId).toString() == dayId)
    require(isSubmissionId(submissionId))
    val day = db.collection("families").document(familyId).collection("taskDays").document(dayId)
    val member = db.collection("memberships").document(uid)
    val completion = day.collection("completions").document(action.taskId)
    val receipt = day.collection("tasks").document(action.taskId).collection("submissions").document(submissionId)
    val preparedWrite = AtomicBoolean()
    suspend fun transact(): SparkWithdrawal = db.runTransaction { transaction ->
        check(isCurrent())
        if (sparkFamilyId(transaction.get(member).data) != familyId) return@runTransaction SparkWithdrawal.DENIED
        val current = transaction.get(completion)
        if (!current.exists()) {
            return@runTransaction if (transaction.get(receipt).getString("submittedBy") == uid) {
                SparkWithdrawal.ACKNOWLEDGED
            } else SparkWithdrawal.STALE
        }
        if (current.getString("submissionId") != submissionId || current.getString("status") != "pending") {
            return@runTransaction SparkWithdrawal.STALE
        }
        if (current.getString("submittedBy") != uid) return@runTransaction SparkWithdrawal.DENIED
        check(isCurrent())
        // Preserve the original receipt, dated assignment, and any private proof.
        transaction.delete(completion)
        preparedWrite.set(true)
        SparkWithdrawal.WITHDRAWN
    }.await()

    return try {
        transact()
    } catch (error: FirebaseFirestoreException) {
        // Rules can observe a concurrent approval or withdrawal before the transaction detects the conflict.
        if (error.code != FirebaseFirestoreException.Code.PERMISSION_DENIED || !preparedWrite.get() || !isCurrent()) throw error
        transact()
    }
}

internal suspend fun submitSparkTask(
    db: FirebaseFirestore, uid: String, familyId: String, action: SparkAction.CompleteTask,
    proof: SparkTaskProof? = null, isCurrent: () -> Boolean,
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
    val member = db.collection("memberships").document(uid)
    return db.runTransaction { transaction ->
        check(isCurrent())
        if (sparkFamilyId(transaction.get(member).data) != familyId) return@runTransaction SparkSubmission.DENIED
        // Check the receipt even after the task day closes or the assignment changes.
        val existingReceipt = transaction.get(receipt)
        if (existingReceipt.getString("submittedBy") == uid) {
            return@runTransaction if (proof == null || existingReceipt.getBoolean("hasProof") == true)
                SparkSubmission.ACKNOWLEDGED else SparkSubmission.PROOF_MISMATCH
        }
        val now = Instant.now()
        val date = sparkDay(now)
        if (date.toString() != dayId) return@runTransaction SparkSubmission.CLOSED
        val previous = transaction.get(completion)
        if (previous.exists() && previous.getString("status") != "rejected") return@runTransaction SparkSubmission.UNAVAILABLE
        val scheduled = transaction.get(template).data?.let { SparkRoutineTask.fromFields(taskId, it) }
        if (scheduled != null && !scheduled.isDue(date)) return@runTransaction SparkSubmission.CHANGED
        val frozen = if (scheduled != null) transaction.get(snapshot).takeIf(DocumentSnapshot::exists) else null
        val useLegacy = scheduled == null || (previous.exists() && frozen == null)
        val effective = if (useLegacy) {
            if (!opensFor(transaction.get(day), now)) return@runTransaction SparkSubmission.CLOSED
            val saved = transaction.get(assignment)
            if (!saved.exists()) return@runTransaction SparkSubmission.UNAVAILABLE
            SparkTaskDetails(checkNotNull(saved.getString("name")), checkNotNull(saved.getLong("starValue")).toInt())
        } else {
            frozen?.data?.let(SparkTaskDetails::fromRoutineFields) ?: checkNotNull(scheduled).details
        }
        val revision = if (useLegacy) null else frozen?.getLong("revision")?.toInt() ?: scheduled.revision
        if (action.revision != revision ||
            (expectation != null && (expectation.name != effective.name || expectation.stars != effective.stars))) {
            return@runTransaction SparkSubmission.CHANGED
        }
        check(isCurrent())
        if (!useLegacy && frozen == null) {
            transaction.set(snapshot, checkNotNull(scheduled).snapshotFields())
        }
        val serverTime = FieldValue.serverTimestamp()
        val fields = mapOf("status" to "pending", "submittedBy" to uid, "submissionId" to requestId, "submittedAt" to serverTime)
        val receiptFields = mapOf("submittedBy" to uid, "createdAt" to serverTime)
        val proofMarker = if (proof == null) emptyMap() else mapOf("hasProof" to true)
        transaction.set(completion, fields + proofMarker)
        transaction.set(receipt, receiptFields + proofMarker)
        proof?.let { transaction.set(receipt.proofDocument(), it.fields()) }
        SparkSubmission.FRESH
    }.await()
}
