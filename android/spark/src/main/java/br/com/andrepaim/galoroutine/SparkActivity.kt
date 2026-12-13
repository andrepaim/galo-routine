package br.com.andrepaim.galoroutine

import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.app.KeyguardManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.app.AlertDialog
import androidx.core.content.ContextCompat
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
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.time.Duration
import java.time.Instant
import java.util.UUID

class SparkActivity : AppCompatActivity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val connectivity by lazy { getSystemService(ConnectivityManager::class.java) }
    private val credentialManager by lazy { CredentialManager.create(applicationContext) }
    private lateinit var views: SparkWebView
    private lateinit var review: SparkReviewSession
    private lateinit var news: SparkNewsSession
    private lateinit var proofDraft: SparkTaskProofDraft
    private var baseSnapshot = JSONObject().put("state", "boot")
    private val pronto by lazy { SparkPronto(this) }
    private var cloud: SparkFirebase? = null
    private lateinit var savedRoutine: SparkOfflineStore
    private var foreground = false
    private var online = false
    private var accountBusy = false
    private var signInMessage: Int? = null
    private var uid: String? = null
    private var generation = 0L
    private var readJob: Job? = null
    private var accessWatch: ListenerRegistration? = null
    private var routineWatch: ListenerRegistration? = null
    private var rewardCatalogWatch: ListenerRegistration? = null
    private var playerWatch: ListenerRegistration? = null
    private var starBalanceWatch: ListenerRegistration? = null
    private val rewardRequestWatches = mutableMapOf<String, ListenerRegistration>()
    private var progress = SparkProgress()
    private var progressRead: Job? = null
    private var progressResult: JSONObject? = null
    private var observedRefresh: Job? = null
    private var dayRollover: Job? = null
    private var changeJob: Job? = null
    private var taskSync: Job? = null
    private var offlineRetry: Job? = null
    private var savedExpiry: Job? = null
    private var usingSaved = false
    private var liveTaskRequest: SparkAction.CompleteTask? = null
    private var proofWork: Job? = null
    private var proofInFlight: SparkAction.CompleteTask? = null
    private var interruptedProof: SparkAction.CompleteTask? = null
    private var pickerHidesRoutine = false
    private var signOutDialog: AlertDialog? = null
    private var family: SparkFirebase.FamilyView? = null
    private var priorFamilyId: String? = null
    private var familyScope: String? = null
    private val pickProofPhoto = registerForActivityResult(PickVisualMedia()) { uri -> proofDraft.receive(uri) }

    private val authListener = FirebaseAuth.AuthStateListener { reconcileSession() }
    private val clockChanges = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action == Intent.ACTION_SCREEN_OFF) {
                proofDraft.discard()
                review.clearProof()
            }
            if (usingSaved || intent.action == Intent.ACTION_USER_PRESENT) {
                if (!online) reconcileSession(force = true)
                else checkSavedAccess()
                return
            }
            val date = family?.date ?: return
            if (date == sparkDay()) scheduleRollover() else refreshVisibleFamily()
        }
    }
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
        review = SparkReviewSession(this, scope, ::publishSnapshot, ::refreshVisibleFamily)
        news = SparkNewsSession(scope, ::publishNewsSnapshot)
        proofDraft = SparkTaskProofDraft(contentResolver, scope, ::canAccessDraft, ::publishSnapshot)
        setContentView(views.root)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                views.back { if (!isFinishing && !isDestroyed) finish() }
            }
        })
        cloud = SparkFirebase.create(applicationContext)
        val firebase = cloud
        if (firebase == null) showPublic("setupError", R.string.spark_unconfigured_details, canRetry = false)
        else savedRoutine = SparkOfflineStore(applicationContext, firebase.projectId)
    }

    override fun onStart() {
        super.onStart()
        val firebase = cloud ?: return
        foreground = true
        online = hasInternet()
        connectivity.registerDefaultNetworkCallback(networkCallback)
        val clockFilter = IntentFilter(Intent.ACTION_TIME_CHANGED).apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_USER_PRESENT)
        }
        ContextCompat.registerReceiver(this, clockChanges, clockFilter, ContextCompat.RECEIVER_NOT_EXPORTED)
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
            unregisterReceiver(clockChanges)
            cloud?.auth?.removeAuthStateListener(authListener)
            dismissSignOutDialog()
            pickerHidesRoutine = proofDraft.pickerOpen
            if (pickerHidesRoutine) views.root.visibility = View.INVISIBLE
            endRead(keepReviewPrompt = true, keepProofPicker = pickerHidesRoutine)
            liveTaskRequest = null
            if (uid != null && !pickerHidesRoutine) showPublic("checking")
        }
        super.onStop()
    }

    override fun onDestroy() {
        review.unbind()
        news.unbind()
        proofDraft.discard()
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
            SparkAction.SignOut -> requestSignOut()
            SparkAction.SwitchAccount -> requestSignOut(switchAccount = true)
            SparkAction.OpenTaskReview -> if (canUseServer()) {
                proofDraft.discard()
                review.open()
            }
            is SparkAction.FamilyAction -> if (canUseServer()) review.manageFamily(action)
            is SparkAction.Invite -> if (canUseServer()) review.invite(action)
            is SparkAction.AnswerInvite -> answerInvite(action)
            SparkAction.ConfigurePin -> if (canUseServer()) review.configurePin()
            SparkAction.CloseTaskReview -> review.lock()
            is SparkAction.LoadTaskReview -> review.load(action.day)
            is SparkAction.LoadTaskProof -> if (canUseServer()) review.loadProof(action)
            SparkAction.ClearReviewProof -> review.clearProof()
            is SparkAction.ReviewTask -> review.decide(action)
            SparkAction.OpenRoutineManager -> if (canUseServer()) review.openManager()
            SparkAction.CloseRoutineManager -> review.closeManager()
            SparkAction.LoadRoutineManager -> if (canUseServer()) review.reloadManager()
            is SparkAction.EditRoutine -> if (canUseServer()) review.editRoutine(action)
            SparkAction.OpenRewardManager -> if (canUseServer()) review.openRewardManager()
            SparkAction.CloseRewardManager -> review.closeRewardManager()
            SparkAction.LoadRewardManager -> if (canUseServer()) review.reloadRewardManager()
            is SparkAction.ManageReward -> if (canUseServer()) review.manageReward(action)
            is SparkAction.LoadProgress -> if (!review.isOpen && action.scope == familyScope) loadProgress(action)
            is SparkAction.OpenArticle -> if (!review.isOpen) openArticle(action.articleId)
            is SparkAction.MarkArticleSeen -> if (!review.isOpen && canUseServer() && action.scope == familyScope) {
                news.markSeen(action.articleId)
            }
            is SparkAction.CompleteTask -> if (!review.isOpen) enqueueTask(action)
            is SparkAction.CompleteTaskWithProof -> if (!review.isOpen) submitWithProof(action)
            is SparkAction.PickTaskProof -> if (!review.isOpen && proofInFlight == null && proofDraft.begin(action)) {
                try {
                    pickProofPhoto.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly))
                } catch (_: ActivityNotFoundException) {
                    proofDraft.pickerFailed()
                }
            }
            is SparkAction.ClearTaskProof -> {
                val current = proofDraft.target
                if (current != null && canAccessDraft(current) && current.requestId == action.requestId &&
                    current.scope == action.scope && current.taskId == action.taskId && current.day == action.day) {
                    proofDraft.discard()
                    publishSnapshot()
                }
            }
            is SparkAction.WithdrawTask -> if (!review.isOpen) withdrawTask(action)
            is SparkAction.RequestReward -> if (!review.isOpen && canUseServer()) requestReward(action)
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

    private fun requestSignOut(switchAccount: Boolean = false) {
        val account = uid ?: return
        if (savedRoutine.ownedBy(account)?.queue.isNullOrEmpty()) {
            signOut(switchAccount)
            return
        }
        if (signOutDialog?.isShowing == true) return
        signOutDialog = AlertDialog.Builder(this)
            .setTitle(R.string.spark_pending_sign_out)
            .setMessage(R.string.spark_pending_sign_out_details)
            .setNegativeButton(R.string.spark_cancel, null)
            .setNeutralButton(R.string.spark_try_sync) { _, _ ->
                if (hasInternet()) refresh()
                else Toast.makeText(this, R.string.spark_sync_needs_connection, Toast.LENGTH_SHORT).show()
            }
            .setPositiveButton(R.string.spark_discard_sign_out) { _, _ ->
                if (uid == account && cloud?.uid == account) signOut(switchAccount)
            }.show()
    }

    private fun signOut(switchAccount: Boolean = false, message: Int? = null) {
        val firebase = cloud ?: return
        if (accountBusy) return
        accountBusy = true
        signInMessage = message
        dismissSignOutDialog()
        endRead()
        if (message == null) savedRoutine.clear()
        else uid?.let(savedRoutine::ownedBy)?.let { savedRoutine.save(it.copy(routine = null)) }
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

    private fun canUseServer() = online && !usingSaved && family != null && hasInternet()

    private fun reconcileSession(force: Boolean = false, keepReviewPrompt: Boolean = false) {
        val firebase = cloud ?: return
        if (!foreground || accountBusy) return
        val current = firebase.uid
        if (!force && current == uid) return
        val sameActiveAccount = current != null && current == uid && online
        endRead(keepReviewPrompt = keepReviewPrompt && sameActiveAccount, keepProofPicker = pickerHidesRoutine && sameActiveAccount)
        if (current != uid) {
            dismissSignOutDialog()
            clearFamilyScope()
            if (current != null) savedRoutine.clearOtherAccount(current)
        }
        uid = current
        when {
            current == null -> {
                if (online && signInMessage == R.string.spark_sign_in_offline) signInMessage = null
                val message = signInMessage ?: R.string.spark_sign_in_offline.takeUnless { online }
                showPublic(if (message == null) "login" else "loginError", message)
            }
            !online -> showSaved(current)
            else -> readToday(firebase, current)
        }
    }

    private fun readToday(firebase: SparkFirebase, uid: String) {
        if (usingSaved) showSaved(uid) else if (!pickerHidesRoutine) showPublic("checking")
        val request = generation
        readJob = scope.launch {
            try {
                val view = withTimeout(15_000) { firebase.readToday(uid) }
                if (!isCurrentRead(firebase, uid, request)) return@launch
                if (view == null) {
                    dismissSignOutDialog()
                    savedRoutine.clear()
                    clearFamilyScope()
                    showPublic("checking")
                    val offer = withTimeoutOrNull(8_000) { firebase.invitations.find(uid) }
                    if (!isCurrentRead(firebase, uid, request)) return@launch
                    showPublic("denied")
                    if (offer != null) {
                        baseSnapshot.put("invitation", offer)
                        publishSnapshot()
                    }
                } else {
                    acceptFamily(view, uid)
                    review.bind(firebase, uid, view.familyId)
                    accessWatch = firebase.watchAccess(uid, view.familyId, onMembershipChanged = {
                        if (isCurrentRead(firebase, uid, request)) {
                            denyAccess()
                            refresh()
                        }
                    }, onConnectionLost = {
                        if (isCurrentRead(firebase, uid, request)) refresh()
                    }, onFailure = { error ->
                        if (isCurrentRead(firebase, uid, request)) showReadError(error)
                    })
                    if (view.today != null) {
                        routineWatch = firebase.watchRoutineTemplates(view.familyId, view.templateRevisions, onChanged = {
                            if (isCurrentRead(firebase, uid, request)) refreshVisibleFamily()
                        }, onFailure = { error ->
                            if (isCurrentRead(firebase, uid, request)) showReadError(error)
                        })
                    }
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

    private fun answerInvite(action: SparkAction.AnswerInvite) {
        val offer = baseSnapshot.optJSONObject("invitation") ?: return
        val firebase = cloud ?: return
        val account = uid ?: return
        if (offer.optString("id") != action.id || baseSnapshot.optString("state") != "denied") return
        val request = generation
        showPublic("checking")
        readJob = scope.launch {
            try {
                withTimeout(15_000) { firebase.invitations.answer(account, action) }
                if (isCurrentRead(firebase, account, request)) refresh()
            } catch (_: TimeoutCancellationException) {
                if (isCurrentRead(firebase, account, request)) showReadError()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (isCurrentRead(firebase, account, request)) showReadError(error)
            }
        }
    }

    private fun showReadError(error: Throwable? = null) {
        endRead()
        val code = (error as? FirebaseFirestoreException)?.code
        when {
            code == Code.UNAUTHENTICATED -> signOut(message = R.string.spark_session_expired)
            code == Code.PERMISSION_DENIED -> denyAccess()
            !hasInternet() || error == null || error is FirebaseNetworkException || code == Code.UNAVAILABLE ||
                code == Code.DEADLINE_EXCEEDED -> {
                uid?.let(::showSaved) ?: showPublic("offline")
                if (hasInternet()) offlineRetry = scope.launch {
                    delay(5_000)
                    refresh()
                }
            }
            else -> showPublic("error")
        }
    }

    private fun showPublic(state: String, detail: Int? = null, canRetry: Boolean? = null) {
        abandonHiddenPicker()
        usingSaved = false
        baseSnapshot = JSONObject()
            .put("state", state)
            .put("authenticated", uid != null)
            .put("canRetry", canRetry)
            .put("detail", detail?.let(::getString))
        publishSnapshot()
    }

    private fun publishSnapshot() {
        baseSnapshot.remove("review")
        baseSnapshot.remove("progress")
        baseSnapshot.remove("proofAttachment")
        if (baseSnapshot.optString("state") == "today") {
            if (pickerHidesRoutine && !foreground) return
            if (!foreground || accountBusy || uid == null || uid != cloud?.uid) {
                views.show(JSONObject().put("state", "checking").put("authenticated", cloud?.uid != null))
                return
            }
            if (!usingSaved) {
                review.snapshot?.let { baseSnapshot.put("review", it) }
                news.addTo(baseSnapshot)
                progressResult?.let { baseSnapshot.put("progress", it) }
            }
            val proofEnabled = canUseServer()
            baseSnapshot.put("proofEnabled", proofEnabled)
            if (proofEnabled) proofDraft.snapshot(getString(R.string.spark_proof_pick_error))?.let {
                baseSnapshot.put("proofAttachment", it)
            }
        }
        views.show(baseSnapshot)
    }

    private fun publishNewsSnapshot() {
        val account = uid ?: return
        val view = family ?: return
        if (!foreground || !canUseServer() || cloud?.uid != account) return
        val data = savedRoutine.ownedBy(account)?.takeIf { it.familyId == view.familyId }
        val routine = data?.routine
        if (routine != null) {
            val latestNews = news.savedNews(account, view.familyId, routine.news)
            if (latestNews != routine.news) savedRoutine.save(data.copy(routine = routine.copy(news = latestNews)))
        }
        publishSnapshot()
    }

    private fun denyAccess() {
        dismissSignOutDialog()
        endRead()
        savedRoutine.clear()
        clearFamilyScope()
        showPublic("denied")
    }

    private fun savedView(data: SparkOfflineData): SparkSavedRoutine? = data.routine?.takeIf {
        cloud?.uid == data.account && cloud?.signedInAt == it.signedInAt &&
            !getSystemService(KeyguardManager::class.java).isDeviceLocked && savedRoutine.remaining(it) > 0
    }

    private fun showSaved(account: String) {
        val data = savedRoutine.ownedBy(account)
        val saved = data?.let(::savedView)
        if (data == null || saved == null) {
            family = null
            val detail = if (data?.routine != null) R.string.spark_saved_expired else null
            showPublic("offline", detail)
            return
        }
        savedExpiry?.cancel()
        savedExpiry = scope.launch {
            delay(savedRoutine.remaining(saved).coerceAtLeast(1))
            checkSavedAccess()
        }
        usingSaved = true
        val pending = liveTaskRequest?.takeIf { action -> data.queue.any { it.requestId == action.requestId } }
        if (pending != null) liveTaskRequest = null
        showFamily(saved.family(data.familyId), pending, pending?.let { changeResult(it, ok = true, fresh = true) })
    }

    private fun checkSavedAccess() {
        if (!usingSaved) return
        val account = uid ?: return
        if (savedRoutine.ownedBy(account)?.let(::savedView) == null) showSaved(account)
    }

    private fun savedData(view: SparkFirebase.FamilyView, account: String): SparkOfflineData {
        val existing = savedRoutine.ownedBy(account)
        val bound = existing?.takeIf { it.familyId == view.familyId } ?: SparkOfflineData(account, view.familyId)
        val today = view.today ?: return bound.copy(routine = null)
        val signedInAt = cloud?.signedInAt ?: return bound.copy(routine = null)
        val date = checkNotNull(view.date)
        val savedNews = news.savedNews(account, view.familyId, bound.routine?.news ?: SparkSavedNews())
        return bound.copy(routine = SparkSavedRoutine(date, today, savedNews, savedRoutine.lease(Instant.now()), signedInAt))
    }

    private fun acceptFamily(view: SparkFirebase.FamilyView, account: String, action: SparkAction.Change? = null,
                             result: JSONObject? = null) {
        if (savedRoutine.ownedBy(account)?.familyId != view.familyId) savedRoutine.clear()
        savedRoutine.save(savedData(view, account))
        usingSaved = false
        savedExpiry?.cancel()
        showFamily(view, action, result)
        startTaskSync()
    }

    private fun showFamily(view: SparkFirebase.FamilyView, action: SparkAction.Change? = null, result: JSONObject? = null) {
        val today = view.today
        family = view.takeIf { today != null }
        if (today == null) {
            news.unbind()
            clearFamilyScope()
            showPublic("unpublished")
            return
        }
        if (usingSaved || priorFamilyId != view.familyId) abandonHiddenPicker()
        if (priorFamilyId != view.familyId) {
            priorFamilyId = view.familyId
            familyScope = UUID.randomUUID().toString()
            interruptedProof = null
        }
        val firebase = cloud ?: return
        val account = uid ?: return
        if (!usingSaved) news.bind(firebase, account, view.familyId)
        if (proofDraft.target?.let { !canAccessDraft(it) } == true) proofDraft.discard()
        val local = savedRoutine.ownedBy(account)?.takeIf { it.familyId == view.familyId }
        val queued = local?.queue.orEmpty().filter { it.day == view.date.toString() }.map { it.taskId }.toSet()
        val tasks = today.tasks.map { task ->
            val json = task.toChildJson()
            if (task.id in queued && task.status in setOf("pending", "rejected")) json.put("status", "queued")
            if (!usingSaved) task.withdrawal?.let {
                json.put("withdrawal", JSONObject().put("day", it.day).put("submissionId", it.submissionId))
            }
            json
        }
        val extras = view.extras
        val proofRetry = interruptedProof
        val snapshot = JSONObject()
            .put("state", "today")
            .put("authenticated", true)
            .put("scope", familyScope)
            .put("progressEnabled", !usingSaved)
            .put("offline", usingSaved)
            .put("needsRoutine", !usingSaved && view.templateRevisions.isEmpty() && tasks.isEmpty())
            .put("taskSyncNotice", (R.string.spark_proof_send_error.takeIf { proofRetry != null }
                ?: local?.notice?.let(::submissionMessage))?.let(::getString))
            .put("today", JSONObject().put("childName", today.childName).put("avatar", today.avatar)
                .put("starBalance", today.starBalance)
                .put("tasks", JSONArray(tasks)))
            .put("labels", pronto.labels(if (today.avatar == null) today.childName.substringBefore(' ') else today.childName))
            .put("rewards", JSONObject().put("status", extras.rewardsStatus)
                .put("items", JSONArray(extras.rewards.map { it.toJson() })))
        if (usingSaved) local?.routine?.news?.addTo(snapshot)
        if (action == null && proofRetry != null) {
            snapshot.put(proofRetry.resultKey, changeResult(proofRetry, message = R.string.spark_proof_send_error))
        }
        if (action != null && result != null) snapshot.put(action.resultKey, result)
        baseSnapshot = snapshot
        publishSnapshot()
        if (pickerHidesRoutine) {
            pickerHidesRoutine = false
            views.root.visibility = View.VISIBLE
        }
        proofDraft.readIfAllowed()
        if (!usingSaved) {
            watchRewardChanges(view, today.starBalance)
            scheduleRollover()
        }
    }

    private fun watchRewardChanges(view: SparkFirebase.FamilyView, balance: Int) {
        val firebase = cloud ?: return
        val account = uid ?: return
        val request = generation
        val changed = {
            if (isCurrentRead(firebase, account, request)) scheduleObservedRefresh()
        }
        val failed = { error: Throwable ->
            if (isCurrentRead(firebase, account, request)) showReadError(error)
        }
        if (rewardCatalogWatch == null) {
            rewardCatalogWatch = firebase.watchRewardCatalog(view.familyId, view.extras.rewardRevisions, changed, failed)
        }
        if (playerWatch == null) {
            playerWatch = firebase.watchPlayer(view.familyId, view.today?.playerRevision, changed, failed)
        }
        if (starBalanceWatch == null) {
            starBalanceWatch = firebase.watchStarBalance(view.familyId, balance, changed, failed)
        }
        val latest = view.extras.rewards.associateBy { it.id }
        (rewardRequestWatches.keys - latest.keys).forEach { rewardRequestWatches.remove(it)?.remove() }
        latest.values.forEach { reward ->
            rewardRequestWatches.getOrPut(reward.id) {
                firebase.watchRewardRequest(view.familyId, reward, changed, failed)
            }
        }
    }

    private fun scheduleObservedRefresh() {
        if (observedRefresh?.isActive == true) return
        observedRefresh = scope.launch {
            delay(100)
            changeJob?.join()
            refreshVisibleFamily()
        }
    }

    private fun scheduleRollover() {
        dayRollover?.cancel()
        val date = family?.date ?: return
        dayRollover = scope.launch {
            val now = Instant.now()
            if (date == sparkDay(now)) delay(Duration.between(now, sparkNextDay(now)).toMillis().coerceAtLeast(1))
            if (date == sparkDay()) scheduleRollover() else refreshVisibleFamily()
        }
    }

    private fun refreshVisibleFamily() {
        if (!canUseServer()) return
        val firebase = cloud ?: return
        val account = uid ?: return
        val current = family ?: return
        val request = generation
        readJob?.cancel()
        readJob = scope.launch {
            try {
                val updated = withTimeout(15_000) { firebase.readToday(account) }
                if (!isCurrentRead(firebase, account, request)) return@launch
                if (updated?.familyId == current.familyId) acceptFamily(updated, account) else refresh()
            } catch (_: TimeoutCancellationException) {
                if (isCurrentRead(firebase, account, request)) showReadError()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (isCurrentRead(firebase, account, request)) showReadError(error)
            }
        }
    }

    private fun loadProgress(action: SparkAction.LoadProgress) {
        val firebase = cloud ?: return
        val account = uid ?: return
        val current = family ?: return
        val request = generation
        progressRead?.cancel()
        progressRead = scope.launch {
            val result = try {
                check(canUseServer() && isCurrentRead(firebase, account, request))
                withTimeout(15_000) {
                    progress.read(firebase.progressFamily(current.familyId), action, sparkDay())
                }.put("status", "ready")
            } catch (_: TimeoutCancellationException) {
                JSONObject().put("status", "error")
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                JSONObject().put("status", "error")
            }
            if (isCurrentRead(firebase, account, request) && action.scope == familyScope && !usingSaved) {
                progressResult = result.put("requestId", action.requestId)
                publishSnapshot()
            }
        }
    }

    private fun openArticle(id: String) {
        val firebase = cloud ?: return
        val account = uid ?: return
        if (!isCurrentRead(firebase, account, generation) || !canUseServer()) return
        val article = news.articles.firstOrNull { it.id == id } ?: return
        val url = runCatching { URI(article.url) }.getOrNull() ?: return
        if (url.scheme != "https" || url.host.isNullOrEmpty() || url.userInfo != null || url.port !in setOf(-1, 443)) return
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url.toASCIIString())).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, R.string.spark_no_browser, Toast.LENGTH_SHORT).show()
        }
    }

    private fun canAccessDraft(request: SparkAction.PickTaskProof): Boolean {
        if (!foreground || accountBusy || cloud?.uid != uid || review.isOpen || !canUseServer() ||
            request.scope != familyScope || request.day != sparkDay().toString()) return false
        return family?.today?.tasks?.any {
            it.id == request.taskId && it.day == request.day && it.status in setOf("pending", "rejected")
        } == true
    }

    private fun abandonHiddenPicker() {
        if (!pickerHidesRoutine) return
        // Keep the old page hidden if the picker returns to a different access state.
        pickerHidesRoutine = false
        proofDraft.discard()
        views.destroy()
        views = SparkWebView(this, ::handleAction)
        setContentView(views.root)
    }

    private fun submitWithProof(command: SparkAction.CompleteTaskWithProof) {
        val action = command.completion
        val firebase = cloud ?: return
        val account = uid ?: return
        val view = family ?: return
        val request = generation
        if (!isCurrentRead(firebase, account, request) || command.scope != familyScope || proofInFlight != null) return
        val task = view.today?.tasks?.firstOrNull { it.id == action.taskId && it.day == action.day }
        val photo = command.photoId?.let { proofDraft.attachment(command) }
        val problem = when {
            !canUseServer() -> R.string.spark_proof_online_only
            command.photoId != null && photo == null -> R.string.spark_proof_missing_photo
            task == null || task.status !in setOf("pending", "rejected") || action.day != sparkDay().toString() ->
                R.string.spark_change_unavailable
            SparkAction.TaskExpectation(task.name, task.stars) != action.expectation || task.revision != action.revision ->
                R.string.spark_task_changed
            savedRoutine.ownedBy(account)?.queue.orEmpty().any { it.day == action.day && it.taskId == action.taskId } ->
                R.string.spark_change_unavailable
            else -> null
        }
        if (problem != null) {
            showFamily(view, action, changeResult(action, message = problem))
            return
        }
        interruptedProof = null
        proofInFlight = action
        baseSnapshot.remove(action.resultKey)
        proofWork = scope.launch {
            val outcome = try {
                withTimeoutOrNull(15_000) {
                    firebase.completeTask(account, view.familyId, action, SparkTaskProof(command.note, photo))
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if ((error as? FirebaseFirestoreException)?.code == Code.UNAUTHENTICATED) {
                    if (isCurrentRead(firebase, account, request)) showReadError(error)
                    return@launch
                }
                null
            }
            if (!isCurrentRead(firebase, account, request)) return@launch
            proofInFlight = null
            val message = if (outcome == null) R.string.spark_proof_send_error else submissionMessage(outcome)
            if (message == null) proofDraft.discard()
            val current = family ?: return@launch
            val fresh = outcome == SparkSubmission.FRESH
            showFamily(current, action, changeResult(action, ok = message == null, fresh = fresh, message = message))
            if (fresh) views.confirmAction()
            if (message == null) refreshVisibleFamily()
        }
    }

    private fun enqueueTask(action: SparkAction.CompleteTask) {
        val firebase = cloud ?: return
        val account = uid ?: return
        val view = family ?: return
        if (!isCurrentRead(firebase, account, generation)) return
        if (proofInFlight?.let { it.taskId == action.taskId && it.day == action.day } == true) {
            showFamily(view, action, changeResult(action, message = R.string.spark_change_busy))
            return
        }
        if (usingSaved && savedRoutine.ownedBy(account)?.let(::savedView) == null) {
            checkSavedAccess()
            return
        }
        val task = view.today?.tasks?.firstOrNull { it.id == action.taskId && it.day == action.day }
        val expected = task?.let { SparkAction.TaskExpectation(it.name, it.stars) }
        if (task == null || task.status !in setOf("pending", "rejected") || action.day != sparkDay().toString()) {
            showFamily(view, action, changeResult(action, message = R.string.spark_change_unavailable))
            return
        }
        if (expected != action.expectation || task.revision != action.revision) {
            showFamily(view, action, changeResult(action, message = R.string.spark_task_changed))
            return
        }
        val data = savedRoutine.ownedBy(account)?.takeIf { it.familyId == view.familyId }
            ?: SparkOfflineData(account, view.familyId)
        if (data.queue.any { it.requestId == action.requestId || (it.taskId == action.taskId && it.day == action.day) }) {
            showFamily(view, action, changeResult(action, ok = true))
            return
        }
        if (interruptedProof?.let { it.taskId == action.taskId && it.day == action.day } == true) interruptedProof = null
        if (!savedRoutine.save(data.copy(queue = data.queue + action, notice = null))) {
            showFamily(view, action, changeResult(action, message = R.string.spark_save_task_error))
            return
        }
        baseSnapshot.remove(action.resultKey)
        if (usingSaved) {
            showFamily(view, action, changeResult(action, ok = true, fresh = true))
            views.confirmAction()
        } else {
            liveTaskRequest = action
            if (canUseServer()) {
                showFamily(view)
                startTaskSync()
            } else refresh()
        }
    }

    private fun startTaskSync() {
        if (taskSync?.isActive == true || !canUseServer()) return
        val firebase = cloud ?: return
        val account = uid ?: return
        val familyId = family?.familyId ?: return
        val request = generation
        if (savedRoutine.ownedBy(account)?.queue.isNullOrEmpty()) return
        taskSync = scope.launch {
            var failures = 0
            while (isCurrentRead(firebase, account, request) && canUseServer()) {
                val data = savedRoutine.ownedBy(account)?.takeIf { it.familyId == familyId } ?: break
                val action = data.queue.firstOrNull() ?: break
                if (sendQueuedTask(firebase, data, action, request)) failures = 0
                else delay(queueRetryDelayMs(++failures))
            }
        }
    }

    private suspend fun sendQueuedTask(firebase: SparkFirebase, data: SparkOfflineData,
                                       action: SparkAction.CompleteTask, request: Long): Boolean {
        val account = data.account
        val outcome = try {
            withTimeoutOrNull(15_000) { firebase.completeTask(account, data.familyId, action) }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            if (!isCurrentRead(firebase, account, request)) return false
            when ((error as? FirebaseFirestoreException)?.code) {
                Code.UNAUTHENTICATED -> {
                    showReadError(error)
                    return false
                }
                // Recheck membership below before treating a rules denial as an individual failure.
                Code.PERMISSION_DENIED -> SparkSubmission.DENIED
                // A failure that repeats on every attempt would hold every later saved task behind it.
                else -> if (queuedTaskRetryable(error)) null else SparkSubmission.DENIED
            }
        }
        if (!isCurrentRead(firebase, account, request)) return false
        if (outcome == null) {
            val view = family ?: return false
            finishLiveTask(view, action, ok = true, fresh = true)
            return false
        }
        val updated = try {
            withTimeout(15_000) { firebase.readToday(account) }
        } catch (_: TimeoutCancellationException) {
            if (isCurrentRead(firebase, account, request)) showReadError()
            return false
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            if (isCurrentRead(firebase, account, request)) showReadError(error)
            return false
        }
        if (!isCurrentRead(firebase, account, request)) return false
        if (updated == null) {
            denyAccess()
            return false
        }
        if (updated.familyId != data.familyId || updated.today == null) {
            refresh()
            return false
        }
        val latest = savedData(updated, account)
        val message = submissionMessage(outcome)
        if (!savedRoutine.save(latest.copy(queue = latest.queue.filterNot { it.requestId == action.requestId },
                notice = outcome.takeIf { message != null } ?: latest.notice))) {
            finishLiveTask(updated, action, ok = true, fresh = true)
            return false
        }
        finishLiveTask(updated, action, ok = message == null, fresh = outcome == SparkSubmission.FRESH, message = message)
        return true
    }

    private fun finishLiveTask(view: SparkFirebase.FamilyView, action: SparkAction.CompleteTask,
                               ok: Boolean, fresh: Boolean, message: Int? = null) {
        if (liveTaskRequest?.requestId == action.requestId) {
            liveTaskRequest = null
            showFamily(view, action, changeResult(action, ok, fresh, message))
            if (fresh) views.confirmAction()
        } else showFamily(view)
    }

    private fun submissionMessage(outcome: SparkSubmission) = when (outcome) {
        SparkSubmission.FRESH, SparkSubmission.ACKNOWLEDGED -> null
        SparkSubmission.CHANGED -> R.string.spark_task_changed
        SparkSubmission.CLOSED -> R.string.spark_saved_day_closed
        SparkSubmission.UNAVAILABLE -> R.string.spark_change_unavailable
        SparkSubmission.DENIED -> R.string.spark_saved_submit_denied
        SparkSubmission.PROOF_MISMATCH -> R.string.spark_proof_mismatch
    }

    private fun withdrawTask(action: SparkAction.WithdrawTask) {
        val account = uid ?: return
        val view = family ?: return
        if (!canUseServer()) {
            refresh()
            return
        }
        if (view.today?.tasks?.none { it.id == action.taskId && it.withdrawal == action.submission } != false) {
            showFamily(view, action, changeResult(action, message = R.string.spark_withdraw_stale))
            return
        }
        runOnlineChange(view, account, action, R.string.spark_withdraw_error, R.string.spark_withdraw_stale) { firebase ->
            when (firebase.withdrawTask(account, view.familyId, action)) {
                SparkWithdrawal.WITHDRAWN -> changeResult(action, ok = true, fresh = true)
                SparkWithdrawal.ACKNOWLEDGED -> changeResult(action, ok = true)
                SparkWithdrawal.STALE, SparkWithdrawal.DENIED -> changeResult(action, message = R.string.spark_withdraw_stale)
            }
        }
    }

    private fun requestReward(action: SparkAction.RequestReward) {
        val account = uid ?: return
        val view = family ?: return
        val reward = view.extras.rewards.firstOrNull { it.id == action.rewardId }
        if (reward == null) {
            showFamily(view, action, changeResult(action, message = R.string.spark_change_unavailable))
            return
        }
        runOnlineChange(view, account, action, R.string.spark_change_error) { firebase ->
            when (val change = firebase.requestReward(account, view.familyId, action, reward.details)) {
                SparkRewardChange.FRESH -> changeResult(action, ok = true, fresh = true)
                SparkRewardChange.ACKNOWLEDGED -> changeResult(action, ok = true)
                else -> changeResult(action, message = change.rewardError())
            }
        }
    }

    private fun runOnlineChange(view: SparkFirebase.FamilyView, account: String, action: SparkAction.Change,
                                errorMessage: Int, deniedMessage: Int = errorMessage,
                                apply: suspend (SparkFirebase) -> JSONObject) {
        val firebase = cloud ?: return
        val request = generation
        if (!isCurrentRead(firebase, account, request)) return
        if (changeJob?.isActive == true) {
            showFamily(view, action, changeResult(action, message = R.string.spark_change_busy))
            return
        }
        // A news update may publish while a retry with the same request ID is in progress.
        baseSnapshot.remove(action.resultKey)
        changeJob = scope.launch {
            val result = try {
                withTimeout(15_000) { apply(firebase) }
            } catch (_: TimeoutCancellationException) {
                changeResult(action, message = errorMessage)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                val code = (error as? FirebaseFirestoreException)?.code
                if (code == Code.UNAUTHENTICATED) {
                    if (isCurrentRead(firebase, account, request)) showReadError(error)
                    return@launch
                }
                changeResult(action, message = if (code == Code.PERMISSION_DENIED) deniedMessage else errorMessage)
            }
            try {
                val updated = withTimeout(15_000) { firebase.readToday(account) }
                if (!isCurrentRead(firebase, account, request)) return@launch
                if (updated == null || updated.familyId != view.familyId) {
                    refresh()
                } else {
                    acceptFamily(updated, account, action, result)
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
        liveTaskRequest = null
        interruptedProof = null
        proofDraft.discard()
    }

    private fun isCurrentRead(firebase: SparkFirebase, uid: String, request: Long) =
        foreground && !accountBusy && generation == request && firebase.uid == uid

    private fun dismissSignOutDialog() {
        signOutDialog?.dismiss()
        signOutDialog = null
    }

    private fun endRead(keepReviewPrompt: Boolean = false, keepProofPicker: Boolean = false) {
        generation++
        progressRead?.cancel()
        progressRead = null
        progress = SparkProgress()
        progressResult = null
        proofInFlight?.let { interruptedProof = it }
        proofInFlight = null
        proofWork?.cancel()
        proofWork = null
        if (!keepProofPicker) proofDraft.discard()
        taskSync?.cancel()
        taskSync = null
        offlineRetry?.cancel()
        offlineRetry = null
        savedExpiry?.cancel()
        savedExpiry = null
        review.unbind(keepReviewPrompt)
        news.unbind()
        readJob?.cancel()
        readJob = null
        accessWatch?.remove()
        accessWatch = null
        routineWatch?.remove()
        routineWatch = null
        rewardCatalogWatch?.remove()
        rewardCatalogWatch = null
        playerWatch?.remove()
        playerWatch = null
        starBalanceWatch?.remove()
        starBalanceWatch = null
        rewardRequestWatches.values.forEach(ListenerRegistration::remove)
        rewardRequestWatches.clear()
        observedRefresh?.cancel()
        observedRefresh = null
        dayRollover?.cancel()
        dayRollover = null
        changeJob?.cancel()
        changeJob = null
        family = null
    }
}
