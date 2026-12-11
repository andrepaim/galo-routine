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
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MemoryCacheSettings
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.Source
import kotlinx.coroutines.tasks.await
import java.time.LocalDate

internal class SparkFirebase private constructor(app: FirebaseApp, private val webClientId: String) {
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
            val result = readSparkRoutine(firestore, familyId, base)
            check(this.uid == uid)
            if (result.date == sparkDay()) return result
        }
    }

    suspend fun completeTask(uid: String, familyId: String, action: SparkAction.CompleteTask): SparkSubmission {
        check(this.uid == uid)
        return submitSparkTask(firestore, uid, familyId, action)
    }

    suspend fun requestReward(uid: String, familyId: String, rewardId: String, requestId: String): Boolean {
        check(this.uid == uid)
        return requestSparkReward(firestore, uid, familyId, rewardId, requestId)
    }

    suspend fun readTaskReview(uid: String, familyId: String, day: LocalDate): List<SparkTaskReviewItem> {
        check(this.uid == uid)
        return readSparkTaskReview(firestore, familyId, day)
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
    ): ListenerRegistration {
        var revisions = initialRevisions
        return firestore.collection("families").document(familyId).collection("routineTasks")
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
        onAccessChanged: () -> Unit,
        onFailure: (Throwable) -> Unit,
    ): ListenerRegistration {
        var sawServer = false
        return membership(uid).addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
            when {
                error != null -> onFailure(error)
                snapshot == null -> Unit
                snapshot.metadata.isFromCache -> if (sawServer) onAccessChanged()
                else -> {
                    sawServer = true
                    if (sparkFamilyId(snapshot.data) != familyId) onAccessChanged()
                }
            }
        }
    }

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
