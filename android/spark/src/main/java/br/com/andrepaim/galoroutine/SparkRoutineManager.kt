package br.com.andrepaim.galoroutine

import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.FirebaseFirestoreException.Code
import com.google.firebase.firestore.Source
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.tasks.await
import java.util.concurrent.atomic.AtomicBoolean

internal suspend fun DocumentReference.readSparkTemplates(): List<SparkRoutineTask> =
    collection("routineTasks").get(Source.SERVER).await().documents.map { task ->
        SparkRoutineTask.fromFields(task.id, checkNotNull(task.data))
    }

internal suspend fun readSparkRoutineManager(
    db: FirebaseFirestore, uid: String, familyId: String,
): List<SparkRoutineTask> = coroutineScope {
    val family = db.collection("families").document(familyId)
    if (family.collection("reviewers").document(uid).get(Source.SERVER).await().get("active") != true) {
        throw FirebaseFirestoreException("Active family reviewer required", Code.PERMISSION_DENIED)
    }
    val views = family.collection("views")
    val today = async { views.document("today").get(Source.SERVER).await().data?.let(SparkToday::parse) }
    val details = async { views.document("taskDetails").rows().associateBy { it.itemId() } }
    val scheduled = family.readSparkTemplates()
    val ids = scheduled.mapTo(mutableSetOf()) { it.id }
    val metadata = details.await()
    val legacy = today.await()?.tasks.orEmpty()
        .filter { it.id !in ids }
        .map { SparkRoutineTask.legacy(it, metadata[it.id]) }
    (legacy + scheduled).sortedWith(
        compareBy<SparkRoutineTask> { it.archived }
            .thenBy { it.details.startTime.orEmpty().ifEmpty { "24:00" } }
            .thenBy { it.id },
    )
}

internal suspend fun changeSparkRoutineTask(
    db: FirebaseFirestore, uid: String, familyId: String, action: SparkAction.EditRoutine,
    current: SparkRoutineTask?, isUnlocked: () -> Boolean,
): Boolean {
    val family = db.collection("families").document(familyId)
    val member = db.collection("memberships").document(uid)
    val reviewer = family.collection("reviewers").document(uid)
    val id = action.taskId ?: action.requestId
    val template = family.collection("routineTasks").document(id)
    if (action.revision == Int.MAX_VALUE) return false
    val updated = when (action) {
        is SparkAction.SaveRoutineTask -> SparkRoutineTask(id, action.details, action.weekdays, false, action.revision + 1,
            action.matchDay ?: current?.matchDay)
        is SparkAction.ArchiveRoutineTask -> checkNotNull(current).copy(archived = true, revision = action.revision + 1)
    }
    val preparedWrite = AtomicBoolean(false)
    suspend fun transact(): Boolean = db.runTransaction { tx ->
        check(isUnlocked())
        if (sparkFamilyId(tx.get(member).data) != familyId || tx.get(reviewer).get("active") != true) {
            throw FirebaseFirestoreException("Active family reviewer required", Code.PERMISSION_DENIED)
        }
        val saved = tx.get(template).data?.let { SparkRoutineTask.fromFields(id, it) }
        if (action.taskId == null && saved == updated) return@runTransaction true
        if ((saved?.revision ?: 0) != action.revision || saved?.archived == true) return@runTransaction false
        if (action.taskId != null && saved == null) {
            val today = tx.get(family.collection("views").document("today")).data?.let(SparkToday::parse)
            if (today?.tasks?.none { it.id == id } != false) return@runTransaction false
        }
        check(isUnlocked())
        tx.set(template, updated.fields())
        preparedWrite.set(true)
        true
    }.await()
    return try {
        transact()
    } catch (error: FirebaseFirestoreException) {
        if (error.code != Code.PERMISSION_DENIED || !preparedWrite.get() || !isUnlocked()) throw error
        transact()
    }
}
