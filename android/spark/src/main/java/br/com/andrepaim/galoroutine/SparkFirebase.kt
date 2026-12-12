package br.com.andrepaim.galoroutine

import android.app.Activity
import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.Timestamp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MemoryCacheSettings
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.Source
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.tasks.await
import java.time.LocalDate

internal class SparkFirebase private constructor(app: FirebaseApp, private val webClientId: String) {
    val projectId = checkNotNull(app.options.projectId)
    val auth: FirebaseAuth = FirebaseAuth.getInstance(app)
    private val firestore = FirebaseFirestore.getInstance(app).apply {
        firestoreSettings = FirebaseFirestoreSettings.Builder()
            .setLocalCacheSettings(MemoryCacheSettings.newBuilder().build())
            .build()
    }

    val uid: String?
        get() = auth.currentUser?.takeIf { user ->
            user.providerData.any { it.providerId == GoogleAuthProvider.PROVIDER_ID }
        }?.uid

    val signedInAt: Long? get() = auth.currentUser?.metadata?.lastSignInTimestamp?.takeIf { it > 0 }

    suspend fun signIn(activity: Activity, manager: CredentialManager) {
        val google = GetSignInWithGoogleOption.Builder(webClientId).build()
        val request = GetCredentialRequest.Builder().addCredentialOption(google).build()
        val credential = manager.getCredential(activity, request).credential
        check(credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL)
        val token = GoogleIdTokenCredential.createFrom(credential.data).idToken
        auth.signInWithCredential(GoogleAuthProvider.getCredential(token, null)).await()
        check(uid != null)
    }

    suspend fun readToday(uid: String): FamilyView? {
        check(this.uid == uid)
        val member = membership(uid).get(Source.SERVER).await()
        val familyId = sparkFamilyId(member.data) ?: return null
        check(this.uid == uid)
        val snapshot = firestore.collection("families").document(familyId)
            .collection("views").document("today").get(Source.SERVER).await()
        val base = snapshot.data?.let(SparkToday::parse) ?: return FamilyView(familyId, null)
        while (true) {
            val result = readSparkRoutine(firestore, uid, familyId, base)
            check(this.uid == uid)
            if (result.date == sparkDay()) return result
        }
    }

    fun progressFamily(familyId: String) = firestore.collection("families").document(familyId)

    fun watchClubFeed(onArticles: (List<SparkArticle>?, List<Map<String, String>>) -> Unit): ListenerRegistration =
        firestore.collection("clubFeed").document("current").addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
            if (error != null) {
                onArticles(null, emptyList())
            } else if (snapshot != null && !snapshot.metadata.isFromCache && !snapshot.metadata.hasPendingWrites()) {
                onArticles(runCatching { snapshot.sparkArticles() }.getOrNull(), sparkClubMatches(snapshot.get("matches")))
            }
        }

    fun watchNewsHistory(familyId: String, onHistory: (List<SparkSeenArticle>?) -> Unit): ListenerRegistration =
        newsHistory(familyId).orderBy("seenAt", Query.Direction.DESCENDING).limit(60)
            .addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
                if (error != null) {
                    onHistory(null)
                } else if (snapshot != null && !snapshot.metadata.isFromCache && !snapshot.metadata.hasPendingWrites()) {
                    onHistory(snapshot.documents.mapNotNull { document ->
                        val timestamp = document.get("seenAt") as? Timestamp ?: return@mapNotNull null
                        SparkSeenArticle(document.id, timestamp)
                    })
                }
            }

    suspend fun markArticleSeen(uid: String, familyId: String, articleId: String) {
        check(this.uid == uid)
        val operation = checkNotNull(currentCoroutineContext()[Job])
        val article = newsHistory(familyId).document(articleId)
        firestore.runTransaction { transaction ->
            check(operation.isActive && this.uid == uid)
            if (sparkFamilyId(transaction.get(membership(uid)).data) == familyId && operation.isActive && this.uid == uid) {
                transaction.set(article, mapOf("seenAt" to FieldValue.serverTimestamp()))
            }
        }.await()
    }

    private fun newsHistory(familyId: String) = firestore.collection("families").document(familyId).collection("newsHistory")

    suspend fun completeTask(
        uid: String, familyId: String, command: SparkAction.CompleteTask, proof: SparkTaskProof? = null,
    ): SparkSubmission {
        check(this.uid == uid)
        val operation = currentCoroutineContext()[Job]
        return submitSparkTask(firestore, uid, familyId, command, proof) { operation?.isActive == true && this.uid == uid }
    }

    suspend fun withdrawTask(uid: String, familyId: String, command: SparkAction.WithdrawTask): SparkWithdrawal {
        check(this.uid == uid)
        val operation = checkNotNull(currentCoroutineContext()[Job])
        return withdrawSparkTask(firestore, uid, familyId, command) { operation.isActive && this.uid == uid }
    }

    suspend fun requestReward(
        uid: String, familyId: String, action: SparkAction.RequestReward, expected: SparkRewardDetails,
    ): SparkRewardChange {
        check(this.uid == uid)
        return requestSparkReward(firestore, uid, familyId, action, expected) { this.uid == uid }
    }

    suspend fun readRewardManager(uid: String, familyId: String): SparkRewardManagerData {
        check(this.uid == uid)
        return readSparkRewardManager(firestore, uid, familyId)
    }

    suspend fun editReward(
        uid: String, familyId: String, action: SparkAction.EditReward, current: SparkRewardOffer?, isUnlocked: () -> Boolean,
    ): SparkRewardChange = editSparkReward(firestore, uid, familyId, action, current) { this.uid == uid && isUnlocked() }

    suspend fun reviewReward(
        uid: String, familyId: String, action: SparkAction.ReviewReward, isUnlocked: () -> Boolean,
    ): SparkRewardChange = reviewSparkReward(firestore, uid, familyId, action) { this.uid == uid && isUnlocked() }

    suspend fun readTaskReview(uid: String, familyId: String, day: LocalDate): List<SparkTaskReviewItem> {
        check(this.uid == uid)
        return readSparkTaskReview(firestore, familyId, day)
    }

    suspend fun readTaskProof(uid: String, familyId: String, action: SparkAction.LoadTaskProof): SparkTaskProof? {
        check(this.uid == uid)
        val proof = firestore.collection("families").document(familyId)
            .collection("taskDays").document(action.day.toString()).collection("tasks").document(action.taskId)
            .collection("submissions").document(action.submissionId).proofDocument().get(Source.SERVER).await()
        check(this.uid == uid)
        if (!proof.exists()) return null
        return SparkTaskProof(proof.getString("note"), proof.getBlob("photo"))
    }

    suspend fun reviewTask(
        uid: String, familyId: String, action: SparkAction.ReviewTask, isUnlocked: () -> Boolean,
    ): Boolean = reviewSparkTask(firestore, uid, familyId, action) { this.uid == uid && isUnlocked() }

    suspend fun readRoutineManager(uid: String, familyId: String): List<SparkRoutineTask> {
        check(this.uid == uid)
        return readSparkRoutineManager(firestore, uid, familyId)
    }

    suspend fun editRoutineTask(
        uid: String, familyId: String, action: SparkAction.EditRoutine, current: SparkRoutineTask?, isUnlocked: () -> Boolean,
    ): Boolean = changeSparkRoutineTask(firestore, uid, familyId, action, current) { this.uid == uid && isUnlocked() }

    fun watchRoutineTemplates(
        familyId: String,
        initialRevisions: Map<String, Int>,
        onChanged: () -> Unit,
        onFailure: (Throwable) -> Unit,
    ) = watchRevisions(familyId, "routineTasks", initialRevisions, onChanged, onFailure)

    fun watchRewardCatalog(
        familyId: String,
        initialRevisions: Map<String, Int>,
        onChanged: () -> Unit,
        onFailure: (Throwable) -> Unit,
    ) = watchRevisions(familyId, "rewardCatalog", initialRevisions, onChanged, onFailure)

    private fun watchRevisions(
        familyId: String,
        collection: String,
        initialRevisions: Map<String, Int>,
        onChanged: () -> Unit,
        onFailure: (Throwable) -> Unit,
    ): ListenerRegistration {
        var revisions = initialRevisions
        return firestore.collection("families").document(familyId).collection(collection)
            .addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
                if (error != null) {
                    onFailure(error)
                } else if (snapshot != null && !snapshot.metadata.isFromCache && !snapshot.metadata.hasPendingWrites()) {
                    val updated = snapshot.documents.associate { it.id to (it.getLong("revision")?.toInt() ?: 0) }
                    if (updated != revisions) {
                        revisions = updated
                        onChanged()
                    }
                }
            }
    }

    fun watchRewardRequest(
        familyId: String, reward: SparkReward, onChanged: () -> Unit, onFailure: (Throwable) -> Unit,
    ) = watchFamilyField(
        firestore.collection("families").document(familyId).collection("rewardRequests").document(reward.id),
        "status", reward.requestStatus?.value, onChanged, onFailure,
    )

    fun watchPlayer(
        familyId: String, revision: Long?, onChanged: () -> Unit, onFailure: (Throwable) -> Unit,
    ) = watchFamilyField(
        firestore.document("families/$familyId/views/player"), "revision", revision, onChanged, onFailure,
    )

    fun watchStarBalance(
        familyId: String, balance: Int, onChanged: () -> Unit, onFailure: (Throwable) -> Unit,
    ) = watchFamilyField(
        firestore.collection("families").document(familyId).collection("views").document("today"),
        "starBalance", balance.toLong(), onChanged, onFailure,
    )

    private fun watchFamilyField(
        document: DocumentReference, field: String, initial: Any?, onChanged: () -> Unit, onFailure: (Throwable) -> Unit,
    ): ListenerRegistration {
        var observed = initial
        return document.addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
            if (error != null) {
                onFailure(error)
            } else if (snapshot != null && !snapshot.metadata.isFromCache && !snapshot.metadata.hasPendingWrites()) {
                val updated = snapshot.get(field)
                if (updated != observed) {
                    observed = updated
                    onChanged()
                }
            }
        }
    }

    fun watchReviewer(uid: String, familyId: String, onAccess: (Boolean) -> Unit): ListenerRegistration {
        var sawServer = false
        return firestore.collection("families").document(familyId).collection("reviewers").document(uid)
            .addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
                when {
                    error != null -> onAccess(false)
                    snapshot == null -> Unit
                    snapshot.metadata.isFromCache -> if (sawServer) onAccess(false)
                    else -> {
                        sawServer = true
                        onAccess(!snapshot.metadata.hasPendingWrites() && snapshot.get("active") == true)
                    }
                }
            }
    }

    fun watchAccess(
        uid: String,
        familyId: String,
        onMembershipChanged: () -> Unit,
        onConnectionLost: () -> Unit,
        onFailure: (Throwable) -> Unit,
    ): ListenerRegistration {
        var sawServer = false
        return membership(uid).addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
            when {
                error != null -> onFailure(error)
                snapshot == null -> Unit
                snapshot.metadata.isFromCache -> if (sawServer) onConnectionLost()
                else -> {
                    sawServer = true
                    if (sparkFamilyId(snapshot.data) != familyId) onMembershipChanged()
                }
            }
        }
    }

    val invitations = SparkInvitations(auth, firestore)

    private fun membership(uid: String) = firestore.collection("memberships").document(uid)

    data class FamilyView(
        val familyId: String, val today: SparkToday?, val extras: SparkExtras = SparkExtras(),
        val date: LocalDate? = null, val templateRevisions: Map<String, Int> = emptyMap(),
    )

    companion object {
        private var instance: SparkFirebase? = null

        @Synchronized
        fun create(context: Context): SparkFirebase? {
            instance?.let { return it }
            val project = context.getString(R.string.spark_firebase_project_id)
            val appId = context.getString(R.string.spark_firebase_app_id)
            val apiKey = context.getString(R.string.spark_firebase_api_key)
            val webClientId = context.getString(R.string.spark_google_web_client_id)
            if (listOf(project, appId, apiKey, webClientId).any(String::isBlank)) return null

            val name = "galo-spark"
            val app = FirebaseApp.getApps(context).firstOrNull { it.name == name }
                ?: FirebaseApp.initializeApp(
                    context,
                    FirebaseOptions.Builder().setProjectId(project).setApplicationId(appId).setApiKey(apiKey).build(),
                    name,
                )
            return SparkFirebase(app, webClientId).also { instance = it }
        }
    }
}
