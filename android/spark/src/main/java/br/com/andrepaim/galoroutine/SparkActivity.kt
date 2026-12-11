package br.com.andrepaim.galoroutine

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import com.google.firebase.FirebaseNetworkException
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.FirebaseFirestoreException.Code
import com.google.firebase.firestore.ListenerRegistration
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.util.UUID

class SparkActivity : AppCompatActivity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val connectivity by lazy { getSystemService(ConnectivityManager::class.java) }
    private val credentialManager by lazy { CredentialManager.create(applicationContext) }
    private lateinit var views: SparkWebView
    private lateinit var review: SparkReviewSession
    private var baseSnapshot = JSONObject().put("state", "boot")
    private val pronto by lazy { SparkPronto(this) }
    private var cloud: SparkFirebase? = null
    private var foreground = false
    private var online = false
    private var accountBusy = false
    private var signInMessage: Int? = null
    private var uid: String? = null
    private var generation = 0L
    private var readJob: Job? = null
    private var accessWatch: ListenerRegistration? = null
    private var changeJob: Job? = null
    private var family: SparkFirebase.FamilyView? = null
    private var priorFamilyId: String? = null
    private var familyScope: String? = null

    private val authListener = FirebaseAuth.AuthStateListener { reconcileSession() }
    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = networkChanged()
        override fun onLost(network: Network) = networkChanged()
        override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) = networkChanged()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) {
            setRecentsScreenshotEnabled(false)
        } else {
            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
        WindowCompat.setDecorFitsSystemWindows(window, false)
        views = SparkWebView(this, ::handleAction)
        review = SparkReviewSession(this, scope, ::publishSnapshot, ::refreshAfterReview) { id ->
            family?.today?.tasks?.firstOrNull { it.id == id }?.emoji
        }
        setContentView(views.root)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                views.back { if (!isFinishing && !isDestroyed) finish() }
            }
        })
        cloud = SparkFirebase.create(applicationContext)
        if (cloud == null) showPublic("setupError", R.string.spark_unconfigured_details, canRetry = false)
    }

    override fun onStart() {
        super.onStart()
        val firebase = cloud ?: return
        foreground = true
        online = hasInternet()
        connectivity.registerDefaultNetworkCallback(networkCallback)
        reconcileSession(force = true, keepReviewPrompt = true)
        firebase.auth.addAuthStateListener(authListener)
    }

    override fun onResume() {
        super.onResume()
        review.resume()
    }

    override fun onPause() {
        review.pause()
        super.onPause()
    }

    override fun onStop() {
        if (foreground) {
            foreground = false
            connectivity.unregisterNetworkCallback(networkCallback)
            cloud?.auth?.removeAuthStateListener(authListener)
            endRead(keepReviewPrompt = true)
            if (uid != null) showPublic("checking")
        }
        super.onStop()
    }

    override fun onDestroy() {
        review.unbind()
        scope.cancel()
        views.destroy()
        super.onDestroy()
    }

    private fun handleAction(action: SparkAction) {
        if (!foreground || accountBusy) return
        when (action) {
            SparkAction.Ready -> Unit
            SparkAction.Login -> signIn()
            SparkAction.Retry -> refresh()
            SparkAction.SignOut -> if (uid != null) signOut()
            SparkAction.SwitchAccount -> if (uid != null) signOut(switchAccount = true)
            SparkAction.OpenTaskReview -> if (online && hasInternet()) review.open()
            SparkAction.CloseTaskReview -> review.lock()
            is SparkAction.LoadTaskReview -> review.load(action.day)
            is SparkAction.ReviewTask -> review.decide(action)
            is SparkAction.OpenArticle -> if (!review.isOpen) openArticle(action.articleId)
            is SparkAction.Change -> if (!review.isOpen) changeFamily(action)
        }
    }

    private fun signIn() {
        val firebase = cloud ?: return
        if (accountBusy || firebase.uid != null) return
        signInMessage = null
        if (!hasInternet()) {
            showPublic("loginError", R.string.spark_sign_in_offline)
            return
        }
        accountBusy = true
        showPublic("choosing")
        scope.launch {
            try {
                firebase.signIn(this@SparkActivity, credentialManager)
            } catch (_: GetCredentialCancellationException) {
                signInMessage = null
            } catch (_: NoCredentialException) {
                signInMessage = R.string.spark_no_google_account
            } catch (_: FirebaseNetworkException) {
                signInMessage = if (hasInternet()) R.string.spark_sign_in_error else R.string.spark_sign_in_offline
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                signInMessage = R.string.spark_sign_in_error
            } finally {
                accountBusy = false
                reconcileSession(force = true)
            }
        }
    }

    private fun signOut(switchAccount: Boolean = false, message: Int? = null) {
        val firebase = cloud ?: return
        if (accountBusy) return
        accountBusy = true
        signInMessage = message
        endRead()
        uid = null
        clearFamilyScope()
        showPublic("loggingOut")
        firebase.auth.signOut()
        scope.launch {
            try {
                withTimeoutOrNull(5_000) { credentialManager.clearCredentialState(ClearCredentialStateRequest()) }
            } catch (_: ClearCredentialException) {
                // Firebase has already ended this app's session.
            } finally {
                accountBusy = false
                reconcileSession(force = true)
            }
            if (switchAccount && foreground) signIn()
        }
    }

    private fun refresh() {
        online = hasInternet()
        reconcileSession(force = true)
    }

    private fun networkChanged() = runOnUiThread {
        if (!foreground) return@runOnUiThread
        val available = hasInternet()
        if (available == online) return@runOnUiThread
        online = available
        if (available && signInMessage == R.string.spark_sign_in_offline) signInMessage = null
        reconcileSession(force = true)
    }

    private fun hasInternet(): Boolean = connectivity.getNetworkCapabilities(connectivity.activeNetwork)
        ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true

    private fun reconcileSession(force: Boolean = false, keepReviewPrompt: Boolean = false) {
        val firebase = cloud ?: return
        if (!foreground || accountBusy) return
        val current = firebase.uid
        if (!force && current == uid) return
        endRead(keepReviewPrompt = keepReviewPrompt && current != null && current == uid && online)
        if (current != uid) clearFamilyScope()
        uid = current
        when {
            current == null -> {
                if (online && signInMessage == R.string.spark_sign_in_offline) signInMessage = null
                val message = signInMessage ?: R.string.spark_sign_in_offline.takeUnless { online }
                showPublic(if (message == null) "login" else "loginError", message)
            }
            !online -> showPublic("offline")
            else -> readToday(firebase, current)
        }
    }

    private fun readToday(firebase: SparkFirebase, uid: String) {
        showPublic("checking")
        val request = generation
        readJob = scope.launch {
            try {
                val view = withTimeout(15_000) { firebase.readToday(uid) }
                if (!isCurrentRead(firebase, uid, request)) return@launch
                if (view == null) {
                    clearFamilyScope()
                    showPublic("denied")
                } else {
                    showFamily(view)
                    review.bind(firebase, uid, view.familyId)
                    accessWatch = firebase.watchAccess(uid, view.familyId, onAccessChanged = {
                        if (isCurrentRead(firebase, uid, request)) refresh()
                    }, onFailure = { error ->
                        if (isCurrentRead(firebase, uid, request)) showReadError(error)
                    })
                }
            } catch (_: TimeoutCancellationException) {
                if (isCurrentRead(firebase, uid, request)) showReadError()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (isCurrentRead(firebase, uid, request)) showReadError(error)
            }
        }
    }

    private fun showReadError(error: Throwable? = null) {
        endRead()
        val code = (error as? FirebaseFirestoreException)?.code
        when {
            code == Code.UNAUTHENTICATED -> signOut(message = R.string.spark_session_expired)
            !hasInternet() -> showPublic("offline")
            code == Code.PERMISSION_DENIED -> {
                clearFamilyScope()
                showPublic("denied")
            }
            else -> showPublic("error")
        }
    }

    private fun showPublic(state: String, detail: Int? = null, canRetry: Boolean? = null) {
        baseSnapshot = JSONObject()
            .put("state", state)
            .put("authenticated", uid != null)
            .put("canRetry", canRetry)
            .put("detail", detail?.let(::getString))
        publishSnapshot()
    }

    private fun publishSnapshot() {
        baseSnapshot.remove("review")
        review.snapshot?.let { baseSnapshot.put("review", it) }
        views.show(baseSnapshot)
    }

    private fun showFamily(view: SparkFirebase.FamilyView, action: SparkAction.Change? = null, result: JSONObject? = null) {
        val today = view.today
        family = view.takeIf { today != null }
        if (today == null) {
            clearFamilyScope()
            showPublic("unpublished")
            return
        }
        if (priorFamilyId != view.familyId) {
            priorFamilyId = view.familyId
            familyScope = UUID.randomUUID().toString()
        }
        val tasks = today.tasks.map { task ->
            JSONObject().put("id", task.id).put("name", task.name).put("starValue", task.stars)
                .put("status", task.status).put("day", task.day).put("emoji", task.emoji).put("startTime", task.startTime)
        }
        val extras = view.extras
        val snapshot = JSONObject()
            .put("state", "today")
            .put("authenticated", true)
            .put("scope", familyScope)
            .put("today", JSONObject().put("childName", today.childName).put("starBalance", today.starBalance)
                .put("tasks", JSONArray(tasks)))
            .put("labels", pronto.labels(today.childName))
            .put("rewards", JSONObject().put("status", extras.rewardsStatus)
                .put("items", JSONArray(extras.rewards.map { it.toJson() })))
            .put("news", JSONObject().put("status", extras.newsStatus)
                .put("items", JSONArray(extras.news.map { it.toJson() })))
        if (action != null && result != null) snapshot.put(action.resultKey, result)
        baseSnapshot = snapshot
        publishSnapshot()
    }

    private fun refreshAfterReview() {
        val firebase = cloud ?: return
        val account = uid ?: return
        val current = family ?: return
        val request = generation
        readJob?.cancel()
        readJob = scope.launch {
            try {
                val updated = withTimeout(15_000) { firebase.readToday(account) }
                if (!isCurrentRead(firebase, account, request)) return@launch
                if (updated?.familyId == current.familyId) showFamily(updated) else refresh()
            } catch (_: TimeoutCancellationException) {
                if (isCurrentRead(firebase, account, request)) showReadError()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (isCurrentRead(firebase, account, request)) showReadError(error)
            }
        }
    }

    private fun openArticle(id: String) {
        val firebase = cloud ?: return
        val account = uid ?: return
        if (!isCurrentRead(firebase, account, generation) || !hasInternet()) return
        val article = family?.extras?.news?.firstOrNull { it.id == id } ?: return
        val url = runCatching { URI(article.url) }.getOrNull() ?: return
        if (url.scheme != "https" || url.host.isNullOrEmpty() || url.userInfo != null || url.port !in setOf(-1, 443)) return
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url.toASCIIString())).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, R.string.spark_no_browser, Toast.LENGTH_SHORT).show()
        }
    }

    private fun changeFamily(action: SparkAction.Change) {
        val firebase = cloud ?: return
        val account = uid ?: return
        val view = family ?: return
        val request = generation
        if (!isCurrentRead(firebase, account, request)) return
        if (changeJob?.isActive == true) {
            showFamily(view, action, changeResult(action, message = R.string.spark_change_busy))
            return
        }
        val isAvailable = when (action) {
            is SparkAction.CompleteTask -> view.today?.tasks?.any { it.id == action.taskId && it.day == action.day } == true
            is SparkAction.RequestReward -> view.extras.rewards.any { it.id == action.rewardId }
        }
        if (!isAvailable) {
            showFamily(view, action, changeResult(action, message = R.string.spark_change_unavailable))
            return
        }
        if (!hasInternet()) {
            refresh()
            return
        }
        changeJob = scope.launch {
            val result = try {
                val fresh = withTimeout(15_000) {
                    when (action) {
                        is SparkAction.CompleteTask -> firebase.completeTask(account, view.familyId, action.day, action.taskId, action.requestId)
                        is SparkAction.RequestReward -> firebase.requestReward(account, view.familyId, action.rewardId, action.requestId)
                    }
                }
                changeResult(action, ok = true, fresh = fresh)
            } catch (_: TimeoutCancellationException) {
                changeResult(action, message = R.string.spark_change_error)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if ((error as? FirebaseFirestoreException)?.code == Code.UNAUTHENTICATED) {
                    if (isCurrentRead(firebase, account, request)) showReadError(error)
                    return@launch
                }
                changeResult(action, message = R.string.spark_change_error)
            }
            try {
                val updated = withTimeout(15_000) { firebase.readToday(account) }
                if (!isCurrentRead(firebase, account, request)) return@launch
                if (updated == null || updated.familyId != view.familyId) {
                    refresh()
                } else {
                    showFamily(updated, action, result)
                    if (result.optBoolean("fresh")) views.confirmAction()
                }
            } catch (_: TimeoutCancellationException) {
                if (isCurrentRead(firebase, account, request)) showReadError()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (isCurrentRead(firebase, account, request)) showReadError(error)
            }
        }
    }

    private fun changeResult(action: SparkAction.Change, ok: Boolean = false, fresh: Boolean = false, message: Int? = null) =
        JSONObject().put("requestId", action.requestId).put("ok", ok).put("fresh", fresh)
            .put("celebrate", fresh && action is SparkAction.CompleteTask).put("message", message?.let(::getString))

    private fun clearFamilyScope() {
        priorFamilyId = null
        familyScope = null
    }

    private fun isCurrentRead(firebase: SparkFirebase, uid: String, request: Long) =
        foreground && !accountBusy && generation == request && firebase.uid == uid

    private fun endRead(keepReviewPrompt: Boolean = false) {
        generation++
        review.unbind(keepReviewPrompt)
        readJob?.cancel()
        readJob = null
        accessWatch?.remove()
        accessWatch = null
        changeJob?.cancel()
        changeJob = null
        family = null
    }
}
