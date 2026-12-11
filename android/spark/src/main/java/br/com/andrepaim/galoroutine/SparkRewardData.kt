package br.com.andrepaim.galoroutine

import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.FirebaseFirestoreException.Code
import com.google.firebase.firestore.Source
import com.google.firebase.firestore.Transaction
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.tasks.await
import java.util.concurrent.atomic.AtomicBoolean

private suspend fun DocumentReference.readLegacyRewards() =
    collection("views").document("rewards").rows().map(SparkRewardOffer::legacy).associateBy { it.id }

private suspend fun DocumentReference.readManagedRewards() =
    collection("rewardCatalog").get(Source.SERVER).await().documents.map { it.rewardOffer() }.associateBy { it.id }

private fun DocumentSnapshot.rewardOffer() = SparkRewardOffer.managed(id, requireNotNull(data))

private fun DocumentReference.rewardOffer(id: String) = collection("rewardOffers").document(id)
private fun DocumentReference.rewardCatalog(id: String) = collection("rewardCatalog").document(id)
private fun DocumentReference.rewardRequest(id: String) = collection("rewardRequests").document(id)
private fun DocumentReference.today() = collection("views").document("today")

private suspend fun DocumentReference.parseRewardRequest(
    request: DocumentSnapshot, legacy: Map<String, SparkRewardOffer>,
): SparkRequestedReward? {
    if (!request.exists()) return null
    val id = request.id
    val status = requireNotNull(SparkRewardStatus.entries.firstOrNull { it.value == request.getString("status") })
    val details = (request.get("offer") as? Map<*, *>)?.let(SparkRewardDetails::fromFields) ?: legacy[id]?.details ?: run {
        val price = rewardOffer(id).get(Source.SERVER).await().rewardPrice()
        SparkRewardDetails(id, "🎁", "", price)
    }
    return SparkRequestedReward(id, requireNotNull(request.getString("requestId")), details, status,
        request.getTimestamp("requestedAt")?.toDate()?.toInstant()?.toString())
}

private fun DocumentSnapshot.rewardPrice(): Int = requireNotNull(getLong("starCost")).also {
    require(it in 1..1_000_000)
}.toInt()

internal data class SparkRewardProjection(val rewards: List<SparkReward>, val revisions: Map<String, Int>)

internal suspend fun readSparkRewards(family: DocumentReference): SparkRewardProjection = coroutineScope {
    val published = async { family.readLegacyRewards() }
    val managed = family.readManagedRewards()
    val legacy = published.await()
    val offers = (legacy + managed).values.toList()
    val requests = offers.map { offer ->
        async { family.parseRewardRequest(family.rewardRequest(offer.id).get(Source.SERVER).await(), legacy) }
    }.awaitAll().filterNotNull()
    SparkRewardProjection(projectSparkRewards(offers, requests), managed.mapValues { it.value.revision })
}

internal suspend fun readSparkRewardManager(
    db: FirebaseFirestore, uid: String, familyId: String,
): SparkRewardManagerData = coroutineScope {
    val family = db.collection("families").document(familyId)
    if (family.collection("reviewers").document(uid).get(Source.SERVER).await().get("active") != true) {
        throw FirebaseFirestoreException("Active family reviewer required", Code.PERMISSION_DENIED)
    }
    val published = async { family.readLegacyRewards() }
    val managed = async { family.readManagedRewards() }
    val requests = family.collection("rewardRequests").get(Source.SERVER).await().documents
    val legacy = published.await()
    val catalog = (legacy + managed.await()).values.sortedWith(compareBy({ it.archived }, { it.details.name }, { it.id }))
    val queue = requests.map { request -> async { family.parseRewardRequest(request, legacy) } }
        .awaitAll().filterNotNull().sortedByDescending { it.requestedAt }
    SparkRewardManagerData(catalog, queue)
}

internal suspend fun requestSparkReward(
    db: FirebaseFirestore, uid: String, familyId: String, action: SparkAction.RequestReward, expected: SparkRewardDetails,
    isCurrentAccount: () -> Boolean,
): SparkRewardChange {
    val family = db.collection("families").document(familyId)
    val request = family.rewardRequest(action.rewardId)
    val catalog = family.rewardCatalog(action.rewardId)
    return db.runTransaction { tx ->
        check(isCurrentAccount())
        val existing = tx.get(request)
        if (existing.exists()) {
            return@runTransaction if (existing.getString("requestId") == action.requestId &&
                existing.getString("requestedBy") == uid) SparkRewardChange.ACKNOWLEDGED else SparkRewardChange.STALE
        }
        val offer = tx.get(catalog).takeIf(DocumentSnapshot::exists)?.rewardOffer()
        if (offer != null && (offer.archived || offer.details != expected)) return@runTransaction SparkRewardChange.STALE
        val price = offer?.details?.starCost ?: tx.get(family.rewardOffer(action.rewardId))
            .takeIf(DocumentSnapshot::exists)?.rewardPrice() ?: return@runTransaction SparkRewardChange.STALE
        if (price != expected.starCost) return@runTransaction SparkRewardChange.STALE
        val balance = requireNotNull(tx.get(family.today()).getLong("starBalance"))
        if (balance < price) return@runTransaction SparkRewardChange.INSUFFICIENT
        val fields = mutableMapOf(
            "status" to SparkRewardStatus.PENDING.value, "requestedBy" to uid,
            "requestId" to action.requestId, "requestedAt" to FieldValue.serverTimestamp(),
        )
        offer?.let { fields["offer"] = it.details.fields() }
        check(isCurrentAccount())
        tx.set(request, fields)
        SparkRewardChange.FRESH
    }.await()
}

internal suspend fun editSparkReward(
    db: FirebaseFirestore, uid: String, familyId: String, action: SparkAction.EditReward,
    current: SparkRewardOffer?, isUnlocked: () -> Boolean,
): SparkRewardChange {
    val family = db.collection("families").document(familyId)
    val id = action.rewardId ?: action.requestId
    if (action.revision == Int.MAX_VALUE) return SparkRewardChange.STALE
    val updated = when (action) {
        is SparkAction.SaveReward -> SparkRewardOffer(id, action.details, false, action.revision + 1)
        is SparkAction.ArchiveReward -> checkNotNull(current).copy(archived = true, revision = action.revision + 1)
    }
    val ref = family.rewardCatalog(id)
    return db.transactAsRewardReviewer(uid, family, isUnlocked) { tx ->
        val saved = tx.get(ref).takeIf(DocumentSnapshot::exists)?.rewardOffer()
        if (saved == updated) return@transactAsRewardReviewer SparkRewardChange.ACKNOWLEDGED
        if ((saved?.revision ?: 0) != action.revision || saved?.archived == true) {
            return@transactAsRewardReviewer SparkRewardChange.STALE
        }
        if (saved == null) {
            val legacy = tx.get(family.rewardOffer(id))
            if ((action.rewardId != null) != legacy.exists() ||
                (updated.archived && legacy.rewardPrice() != updated.details.starCost)) {
                return@transactAsRewardReviewer SparkRewardChange.STALE
            }
        }
        check(isUnlocked())
        tx.set(ref, updated.fields())
        SparkRewardChange.FRESH
    }
}

internal suspend fun reviewSparkReward(
    db: FirebaseFirestore, uid: String, familyId: String, action: SparkAction.ReviewReward, isUnlocked: () -> Boolean,
): SparkRewardChange {
    val family = db.collection("families").document(familyId)
    val request = family.rewardRequest(action.rewardId)
    val decision = action.decision
    val actor = if (decision == SparkRewardDecision.DELIVER) "deliveredBy" else "reviewedBy"
    val time = if (decision == SparkRewardDecision.DELIVER) "deliveredAt" else "reviewedAt"
    return db.transactAsRewardReviewer(uid, family, isUnlocked) { tx ->
        val current = tx.get(request)
        if (current.getString("requestId") != action.rewardRequestId) return@transactAsRewardReviewer SparkRewardChange.STALE
        val status = current.getString("status")
        if (status == decision.after.value && current.getString(actor) == uid) {
            return@transactAsRewardReviewer SparkRewardChange.ACKNOWLEDGED
        }
        if (status != decision.before.value) return@transactAsRewardReviewer SparkRewardChange.STALE
        val serverTime = FieldValue.serverTimestamp()
        if (decision == SparkRewardDecision.APPROVE) {
            val price = (current.get("offer") as? Map<*, *>)?.let(SparkRewardDetails::fromFields)?.starCost
                ?: tx.get(family.rewardOffer(action.rewardId)).rewardPrice()
            val balance = requireNotNull(tx.get(family.today()).getLong("starBalance"))
            if (balance < price) return@transactAsRewardReviewer SparkRewardChange.INSUFFICIENT
            val ledger = family.collection("rewardLedger").document(action.rewardRequestId)
            if (tx.get(ledger).exists()) return@transactAsRewardReviewer SparkRewardChange.STALE
            check(isUnlocked())
            tx.set(family.collection("private").document("rewardApproval"), mapOf(
                "rewardId" to action.rewardId, "requestId" to action.rewardRequestId,
            ))
            tx.set(ledger, mapOf(
                "rewardId" to action.rewardId, "requestId" to action.rewardRequestId,
                "stars" to price, "reviewedBy" to uid, "createdAt" to serverTime,
            ))
            tx.update(family.today(), "starBalance", FieldValue.increment(-price.toLong()))
        }
        check(isUnlocked())
        tx.update(request, mapOf("status" to decision.after.value, actor to uid, time to serverTime))
        SparkRewardChange.FRESH
    }
}

private suspend fun FirebaseFirestore.transactAsRewardReviewer(
    uid: String, family: DocumentReference, isUnlocked: () -> Boolean, change: (Transaction) -> SparkRewardChange,
): SparkRewardChange {
    val member = collection("memberships").document(uid)
    val reviewer = family.collection("reviewers").document(uid)
    val preparedWrite = AtomicBoolean(false)
    suspend fun transact(): SparkRewardChange = runTransaction { tx ->
        check(isUnlocked())
        if (sparkFamilyId(tx.get(member).data) != family.id || tx.get(reviewer).get("active") != true) {
            throw FirebaseFirestoreException("Active family reviewer required", Code.PERMISSION_DENIED)
        }
        change(tx).also { preparedWrite.set(it == SparkRewardChange.FRESH) }
    }.await()
    return try {
        transact()
    } catch (error: FirebaseFirestoreException) {
        if (error.code != Code.PERMISSION_DENIED || !preparedWrite.get() || !isUnlocked()) throw error
        transact()
    }
}
