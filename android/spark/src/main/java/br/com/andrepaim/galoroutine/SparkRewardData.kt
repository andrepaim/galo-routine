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
import java.time.Instant
import java.util.concurrent.atomic.AtomicBoolean

private suspend fun DocumentReference.readLegacyRewards() =
    collection("views").document("rewards").rows().map(SparkRewardOffer::legacy).associateBy { it.id }

private suspend fun DocumentReference.readManagedRewards() =
    collection("rewardCatalog").get(Source.SERVER).await().documents.map { it.rewardOffer() }.associateBy { it.id }

private fun DocumentSnapshot.rewardOffer() = SparkRewardOffer.managed(id, requireNotNull(data))

private fun DocumentReference.rewardOffer(id: String) = collection("rewardOffers").document(id)
private fun DocumentReference.rewardCatalog(id: String) = collection("rewardCatalog").document(id)
private fun DocumentReference.rewardRequest(id: String) = collection("rewardRequests").document(id)
private fun DocumentReference.rewardHistory(id: String) = collection("rewardRequestHistory").document(id)
private fun DocumentReference.rewardDebit(id: String) = collection("rewardLedger").document(id)
private fun DocumentReference.rewardRefund(id: String) = collection("rewardRefunds").document(id)
private fun DocumentReference.rewardApproval() = collection("private").document("rewardApproval")
private fun DocumentReference.today() = collection("views").document("today")

private suspend fun DocumentReference.parseRewardRequest(
    request: DocumentSnapshot, legacy: Map<String, SparkRewardOffer>, id: String = request.id,
): SparkRequestedReward? {
    if (!request.exists()) return null
    val status = requireNotNull(request.rewardStatus())
    val details = (request.get("offer") as? Map<*, *>)?.let(SparkRewardDetails::fromFields) ?: legacy[id]?.details ?: run {
        val price = rewardOffer(id).get(Source.SERVER).await().rewardPrice()
        SparkRewardDetails(id, "🎁", "", price)
    }
    return SparkRequestedReward(id, requireNotNull(request.getString("requestId")), details, status,
        request.getTimestamp("requestedAt")?.toDate()?.toInstant()?.toString())
}

private fun DocumentSnapshot.rewardStatus(): SparkRewardStatus? {
    val status = getString("status")
    return SparkRewardStatus.entries.firstOrNull { it.value == status }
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
    val requests = async { family.collection("rewardRequests").get(Source.SERVER).await().documents }
    val history = async { family.collection("rewardRequestHistory").get(Source.SERVER).await().documents }
    val legacy = published.await()
    val catalog = (legacy + managed.await()).values.sortedWith(compareBy({ it.archived }, { it.details.name }, { it.id }))
    val latest = requests.await().map { request -> async { family.parseRewardRequest(request, legacy) } }
    val archived = history.await().map { entry ->
        async { family.parseRewardRequest(entry, legacy, requireNotNull(entry.getString("rewardId"))) }
    }
    val queue = (latest + archived).awaitAll().filterNotNull().distinctBy { it.requestId }
        .sortedByDescending { it.requestedAt?.let(Instant::parse) }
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
        if (existing.getString("requestId") == action.requestId) {
            return@runTransaction if (existing.getString("requestedBy") == uid) SparkRewardChange.ACKNOWLEDGED
            else SparkRewardChange.STALE
        }
        val historical = tx.get(family.rewardHistory(action.requestId))
        if (historical.exists()) {
            return@runTransaction if (historical.getString("rewardId") == action.rewardId &&
                historical.getString("requestId") == action.requestId && historical.getString("requestedBy") == uid) {
                SparkRewardChange.ACKNOWLEDGED
            } else SparkRewardChange.STALE
        }
        if (existing.exists() && existing.rewardStatus()?.isTerminal != true) return@runTransaction SparkRewardChange.STALE
        val previousHistory = existing.getString("requestId")?.let(family::rewardHistory)
        if (previousHistory != null && tx.get(previousHistory).exists()) return@runTransaction SparkRewardChange.STALE
        val offer = tx.get(catalog).takeIf(DocumentSnapshot::exists)?.rewardOffer()
        if (offer != null && (offer.archived || offer.expired(sparkDay()) || offer.details != expected)) return@runTransaction SparkRewardChange.STALE
        if (offer?.stock == 0) return@runTransaction SparkRewardChange.OUT_OF_STOCK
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
        if (previousHistory != null) {
            tx.set(previousHistory, requireNotNull(existing.data) + ("rewardId" to action.rewardId))
        }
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
    val ref = family.rewardCatalog(id)
    return db.transactAsRewardReviewer(uid, family, isUnlocked) { tx ->
        val saved = tx.get(ref).takeIf(DocumentSnapshot::exists)?.rewardOffer()
        val updated = when (action) {
            is SparkAction.SaveReward -> SparkRewardOffer(id, action.details, false, action.revision + 1,
                if (action.updatesStock) action.stock else saved?.stock, action.matchDay ?: saved?.matchDay)
            is SparkAction.ArchiveReward -> checkNotNull(current).copy(archived = true, revision = action.revision + 1)
        }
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
        if (saved?.stock != null && (updated.stock == null || updated.stock == SPARK_REWARD_STOCK_LIMIT)) {
            val outstanding = tx.get(family.rewardRequest(id))
            if (outstanding.rewardStatus() == SparkRewardStatus.APPROVED &&
                tx.get(family.rewardDebit(requireNotNull(outstanding.getString("requestId")))).getBoolean("stockConsumed") == true) {
                return@transactAsRewardReviewer SparkRewardChange.STOCK_LOCKED
            }
        }
        check(isUnlocked())
        // Removing tracking is explicit so older clients cannot erase inventory by omitting the field.
        val fields = if (saved?.stock != null && updated.stock == null) updated.fields() + ("stock" to null)
        else updated.fields()
        tx.set(ref, fields)
        SparkRewardChange.FRESH
    }
}

internal suspend fun reviewSparkReward(
    db: FirebaseFirestore, uid: String, familyId: String, action: SparkAction.ReviewReward, isUnlocked: () -> Boolean,
): SparkRewardChange {
    val family = db.collection("families").document(familyId)
    val request = family.rewardRequest(action.rewardId)
    val decision = action.decision
    return db.transactAsRewardReviewer(uid, family, isUnlocked) { tx ->
        val current = tx.get(request)
        if (current.getString("requestId") != action.rewardRequestId) {
            val historical = tx.get(family.rewardHistory(action.rewardRequestId))
            return@transactAsRewardReviewer if (historical.getString("rewardId") == action.rewardId &&
                decision.applied(historical.getString("status")) && historical.getString(decision.actorField) == uid) {
                SparkRewardChange.ACKNOWLEDGED
            } else SparkRewardChange.STALE
        }
        val status = current.getString("status")
        if (decision.applied(status) && current.getString(decision.actorField) == uid) {
            return@transactAsRewardReviewer SparkRewardChange.ACKNOWLEDGED
        }
        if (status != decision.before.value) return@transactAsRewardReviewer SparkRewardChange.STALE
        val change = when (decision) {
            SparkRewardDecision.APPROVE -> tx.approveReward(family, action, current, uid, isUnlocked)
            SparkRewardDecision.REFUND -> tx.refundReward(family, action, uid, isUnlocked)
            SparkRewardDecision.DECLINE, SparkRewardDecision.DELIVER -> SparkRewardChange.FRESH
        }
        if (change != SparkRewardChange.FRESH) return@transactAsRewardReviewer change
        check(isUnlocked())
        tx.update(request, mapOf(
            "status" to decision.after.value, decision.actorField to uid, decision.timeField to FieldValue.serverTimestamp(),
        ))
        SparkRewardChange.FRESH
    }
}

private fun Transaction.approveReward(
    family: DocumentReference, action: SparkAction.ReviewReward, current: DocumentSnapshot, uid: String,
    isUnlocked: () -> Boolean,
): SparkRewardChange {
    val catalog = family.rewardCatalog(action.rewardId)
    val offer = get(catalog).takeIf(DocumentSnapshot::exists)?.rewardOffer()
    if (offer?.stock == 0) return SparkRewardChange.OUT_OF_STOCK
    val price = (current.get("offer") as? Map<*, *>)?.let(SparkRewardDetails::fromFields)?.starCost
        ?: get(family.rewardOffer(action.rewardId)).rewardPrice()
    val balance = requireNotNull(get(family.today()).getLong("starBalance"))
    if (balance < price) return SparkRewardChange.INSUFFICIENT
    val ledger = family.rewardDebit(action.rewardRequestId)
    if (get(ledger).exists()) return SparkRewardChange.STALE
    val stock = offer?.stock
    val pointer = mapOf("rewardId" to action.rewardId, "requestId" to action.rewardRequestId)
    val debit = pointer + mapOf("stars" to price, "reviewedBy" to uid, "createdAt" to FieldValue.serverTimestamp())
    check(isUnlocked())
    if (stock != null) {
        update(catalog, mapOf("stock" to stock - 1, "revision" to Math.incrementExact(offer.revision)))
    }
    set(family.rewardApproval(), pointer)
    set(ledger, if (stock == null) debit else debit + ("stockConsumed" to true))
    update(family.today(), "starBalance", FieldValue.increment(-price.toLong()))
    return SparkRewardChange.FRESH
}

private fun Transaction.refundReward(
    family: DocumentReference, action: SparkAction.ReviewReward, uid: String, isUnlocked: () -> Boolean,
): SparkRewardChange {
    val debit = get(family.rewardDebit(action.rewardRequestId))
    if (debit.getString("rewardId") != action.rewardId) return SparkRewardChange.STALE
    val price = requireNotNull(debit.getLong("stars"))
    val balance = requireNotNull(get(family.today()).getLong("starBalance"))
    if (balance + price > 1_000_000) return SparkRewardChange.BALANCE_LIMIT
    val receipt = family.rewardRefund(action.rewardRequestId)
    if (get(receipt).exists()) return SparkRewardChange.STALE
    val catalog = family.rewardCatalog(action.rewardId)
    val offer = if (debit.getBoolean("stockConsumed") == true) get(catalog).rewardOffer() else null
    val pointer = mapOf("rewardId" to action.rewardId, "requestId" to action.rewardRequestId)
    check(isUnlocked())
    if (offer != null) {
        val stock = requireNotNull(offer.stock)
        if (stock >= SPARK_REWARD_STOCK_LIMIT) return SparkRewardChange.STOCK_LOCKED
        update(catalog, mapOf("stock" to stock + 1, "revision" to Math.incrementExact(offer.revision)))
    }
    set(family.rewardApproval(), pointer + ("kind" to "refund"))
    set(receipt, pointer + mapOf("stars" to price, "refundedBy" to uid, "createdAt" to FieldValue.serverTimestamp()))
    update(family.today(), "starBalance", FieldValue.increment(price))
    return SparkRewardChange.FRESH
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
