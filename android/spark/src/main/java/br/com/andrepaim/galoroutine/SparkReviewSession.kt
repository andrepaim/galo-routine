package br.com.andrepaim.galoroutine

import android.app.Activity
import android.app.KeyguardManager
import android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import android.hardware.biometrics.BiometricPrompt
import android.os.CancellationSignal
import android.os.SystemClock
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.FirebaseFirestoreException.Code
import com.google.firebase.firestore.ListenerRegistration
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

internal class SparkReviewSession(
    private val activity: Activity,
    private val scope: CoroutineScope,
    private val publish: () -> Unit,
    private val onFamilyChanged: () -> Unit,
) {
    private data class Account(val firebase: SparkFirebase, val uid: String, val familyId: String)

    private class UnlockRequest(val account: Account) {
        val signal = CancellationSignal()
        var authenticatedAt: Long? = null
    }

    private class Unlock(val expiresAt: Long) {
        @Volatile var revoked = false

        fun isValid() = !revoked && SystemClock.elapsedRealtime() < expiresAt
    }

    private val keyguard by lazy { activity.getSystemService(KeyguardManager::class.java) }
    private val pin = SparkParentPin(activity)
    private var resumed = false
    private var account: Account? = null
    private var isOwner = false
    private var inviteWork: Job? = null
    private var familyWork: Job? = null
    private var familyPanel: JSONObject? = null
    private var hasGrant = false
    private var grantWatch: ListenerRegistration? = null
    private var request: UnlockRequest? = null
    private var unlock: Unlock? = null
    private var expiry: Job? = null
    private var work: Job? = null
    private var proofWork: Job? = null
    private var writingRequest: String? = null
    private var day: LocalDate? = null
    private var items = emptyList<SparkTaskReviewItem>()
    private var manager: JSONObject? = null
    private var managerItems = emptyList<SparkRoutineTask>()
    private var managerWork: Job? = null
    private var managerWriting: String? = null
    private var rewardManager: JSONObject? = null
    private var rewardData = SparkRewardManagerData()
    private var rewardWork: Job? = null
    private var rewardWriting: String? = null

    var snapshot: JSONObject? = null
        private set

    val isOpen: Boolean get() = request != null || unlock != null

    fun bind(firebase: SparkFirebase, uid: String, familyId: String) {
        val target = Account(firebase, uid, familyId)
        if (account == target) return
        unbind(keepPrompt = request?.account == target)
        account = target
        grantWatch = firebase.watchReviewer(uid, familyId) { active ->
            if (account === target) setAccess(active && firebase.uid == uid)
        }
    }

    fun unbind(keepPrompt: Boolean = false) {
        account = null
        grantWatch?.remove()
        grantWatch = null
        hasGrant = false
        reset(keepPrompt)
        snapshot = null
    }

    fun resume() {
        resumed = true
        finishUnlock()
    }

    fun pause() {
        resumed = false
        if (unlock != null || pin.visible) lock()
    }

    fun configurePin() {
        val target = account ?: return
        val permit = currentUnlock(target) ?: return
        if (snapshot?.optString("status") != "ready" || writingRequest != null || pin.visible) return
        pin.prompt(pin.key(target.uid, target.familyId), true, { currentUnlock(target) === permit }) { saved ->
            if (saved && currentUnlock(target) === permit) {
                snapshot?.put("parentPin", true)
                publish()
            }
        }
    }

    fun open() {
        val target = account ?: return
        if (!resumed || !hasGrant || isOpen || target.firebase.uid != target.uid) return
        if (!keyguard.isDeviceSecure) {
            show("locked", message = R.string.spark_review_no_device_credential)
            return
        }
        val pending = UnlockRequest(target)
        request = pending
        show("unlocking")
        val key = pin.key(target.uid, target.familyId)
        if (pin.enabled(key)) {
            pin.prompt(key, false, { resumed && request === pending && hasGrant && target.firebase.uid == target.uid }) { ok ->
                if (request === pending) {
                    if (ok) {
                        pending.authenticatedAt = SystemClock.elapsedRealtime()
                        finishUnlock()
                    } else lock()
                }
            }
            return
        }
        try {
            val prompt = BiometricPrompt.Builder(activity)
                .setTitle(activity.getString(R.string.spark_review_unlock_title))
                .setDescription(activity.getString(R.string.spark_review_unlock_description))
                .setAllowedAuthenticators(DEVICE_CREDENTIAL)
                .build()
            prompt.authenticate(pending.signal, activity.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    if (request !== pending) return
                    if (result.authenticationType != BiometricPrompt.AUTHENTICATION_RESULT_TYPE_DEVICE_CREDENTIAL) {
                        lock(R.string.spark_review_unlock_error)
                        return
                    }
                    pending.authenticatedAt = SystemClock.elapsedRealtime()
                    finishUnlock()
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    if (request !== pending) return
                    val message = when (errorCode) {
                        BiometricPrompt.BIOMETRIC_ERROR_NO_DEVICE_CREDENTIAL -> R.string.spark_review_no_device_credential
                        BiometricPrompt.BIOMETRIC_ERROR_CANCELED, BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED -> null
                        else -> R.string.spark_review_unlock_error
                    }
                    lock(message)
                }
            })
        } catch (_: RuntimeException) {
            lock(R.string.spark_review_unlock_error)
        }
    }

    fun lock(message: Int? = null) {
        reset(keepPrompt = false)
        show("locked", message = message)
    }

    fun load(date: LocalDate) {
        val target = account ?: return
        val permit = currentUnlock(target) ?: return
        if (manager != null || rewardManager != null || writingRequest != null || date > sparkDay()) return
        discardProof()
        work?.cancel()
        day = date
        items = emptyList()
        show("loading")
        work = scope.launch { read(target, permit, date) }
    }

    fun loadProof(action: SparkAction.LoadTaskProof) {
        val target = account ?: return
        val permit = currentUnlock(target) ?: return
        if (manager != null || rewardManager != null || writingRequest != null || snapshot?.optString("status") != "ready") return
        discardProof()
        val row = items.firstOrNull { it.id == action.taskId && it.submissionId == action.submissionId }
        if (action.day != day || row?.hasProof != true) {
            showProof(action.requestId, "empty")
            return
        }
        showProof(action.requestId, "loading")
        proofWork = scope.launch {
            try {
                val (proof, preview) = withTimeout(SERVER_TIMEOUT) {
                    val proof = target.firebase.readTaskProof(target.uid, target.familyId, action)
                    proof to withContext(Dispatchers.Default) { proof?.preview() }
                }
                if (isReadingProof(target, permit, action.requestId)) {
                    showProof(action.requestId, if (proof == null) "empty" else "ready", proof?.note, preview)
                }
            } catch (_: TimeoutCancellationException) {
                if (isReadingProof(target, permit, action.requestId)) showProof(action.requestId, "error")
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (!isReadingProof(target, permit, action.requestId)) return@launch
                if ((error as? FirebaseFirestoreException)?.code == Code.UNAUTHENTICATED) setAccess(false)
                else showProof(action.requestId, "error")
            }
        }
    }

    fun clearProof() {
        if (discardProof()) publish()
    }

    private fun discardProof(): Boolean {
        proofWork?.cancel()
        proofWork = null
        return snapshot?.remove("proof") != null
    }

    private fun isReadingProof(target: Account, permit: Unlock, requestId: String) =
        currentUnlock(target) === permit && snapshot?.optJSONObject("proof")?.optString("requestId") == requestId

    private fun showProof(requestId: String, state: String, note: String? = null, preview: String? = null) {
        snapshot?.put("proof", JSONObject().put("requestId", requestId).put("status", state)
            .put("note", note).put("preview", preview)
            .put("message", if (state == "error") activity.getString(R.string.spark_proof_read_error) else null))
        publish()
    }

    fun decide(action: SparkAction.ReviewTask) {
        val target = account ?: return
        val permit = currentUnlock(target) ?: return
        val date = day ?: return
        if (manager != null || rewardManager != null || writingRequest == action.requestId) return
        if (work?.isActive == true || date != action.day ||
            items.none { it.id == action.taskId && it.submissionId == action.submissionId }) {
            snapshot?.put("result", result(action, R.string.spark_review_stale))
            publish()
            return
        }
        discardProof()
        writingRequest = action.requestId
        show("ready")
        work = scope.launch {
            val outcome = try {
                val reviewed = withTimeout(SERVER_TIMEOUT) {
                    target.firebase.reviewTask(target.uid, target.familyId, action, permit::isValid)
                }
                if (currentUnlock(target) !== permit) return@launch
                if (reviewed) {
                    onFamilyChanged()
                    result(action, null)
                } else result(action, R.string.spark_review_stale)
            } catch (_: TimeoutCancellationException) {
                result(action, R.string.spark_review_write_error)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (currentUnlock(target) !== permit) return@launch
                if (accessLost(error)) {
                    setAccess(false)
                    return@launch
                }
                result(action, R.string.spark_review_write_error)
            }
            read(target, permit, date, outcome)
        }
    }

    fun manageFamily(action: SparkAction.FamilyAction) {
        val target = account ?: return
        val permit = currentUnlock(target) ?: return
        if (!isOwner || familyWork?.isActive == true || snapshot?.optString("status") != "ready") return
        if (action != SparkAction.LoadFamily && familyPanel?.optString("state") != "ready") return
        if (action is SparkAction.RemoveMember) {
            val members = familyPanel?.optJSONArray("members") ?: return
            if (action.uid == target.uid || (0 until members.length()).none {
                    members.getJSONObject(it).getString("uid") == action.uid
                }) return
        }
        val prior = familyPanel
        val pending = prior ?: JSONObject()
        pending.remove("result")
        setFamilyPanel(pending.put("state", "loading"))
        familyWork = scope.launch {
            val panel = try {
                if (action != SparkAction.LoadFamily) {
                    withTimeout(SERVER_TIMEOUT) {
                        target.firebase.invitations.change(target.familyId, target.uid, action, permit::isValid)
                    }
                    if (currentUnlock(target) !== permit) return@launch
                    if (action is SparkAction.SavePlayer) onFamilyChanged()
                }
                withTimeout(SERVER_TIMEOUT) {
                    target.firebase.invitations.family(target.familyId, target.uid)
                }.put("state", "ready").put("result", when (action) {
                    is SparkAction.SavePlayer -> "saved"
                    is SparkAction.RemoveMember -> "removed"
                    SparkAction.LoadFamily -> null
                })
            } catch (_: TimeoutCancellationException) {
                JSONObject().put("state", "error")
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                JSONObject().put("state", "error")
            }
            if (currentUnlock(target) === permit) setFamilyPanel(panel)
        }
    }

    private fun setFamilyPanel(panel: JSONObject) {
        familyPanel = panel
        snapshot?.put("family", panel)
        publish()
    }

    fun invite(action: SparkAction.Invite) {
        val target = account ?: return
        val permit = currentUnlock(target) ?: return
        if (!isOwner || inviteWork?.isActive == true) return
        inviteWork = scope.launch {
            val ok = try {
                withTimeout(SERVER_TIMEOUT) {
                    target.firebase.invitations.send(target.familyId, target.uid, action, permit::isValid)
                }
                true
            } catch (_: TimeoutCancellationException) {
                false
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                false
            }
            if (currentUnlock(target) === permit) {
                snapshot?.put("inviteResult", JSONObject().put("requestId", action.requestId).put("ok", ok))
                publish()
            }
        }
    }

    fun openManager() {
        if (manager == null && rewardManager == null && writingRequest == null) loadManager()
    }

    fun closeManager() {
        if (manager == null || managerWriting != null) return
        resetManager()
        publishManager()
    }

    fun reloadManager() {
        if (manager != null && managerWriting == null) loadManager()
    }

    private fun loadManager() {
        val target = account ?: return
        val permit = currentUnlock(target) ?: return
        discardProof()
        managerWork?.cancel()
        managerItems = emptyList()
        showManager("loading")
        managerWork = scope.launch { readManager(target, permit) }
    }

    fun editRoutine(action: SparkAction.EditRoutine) {
        val target = account ?: return
        val permit = currentUnlock(target) ?: return
        if (manager?.optString("state") != "ready" || managerWork?.isActive == true) return
        val current = managerItems.firstOrNull { it.id == action.taskId }
        if (action.taskId != null && (current?.revision != action.revision || current.archived)) {
            showManager("ready", result = routineResult(action, R.string.spark_routine_stale))
            return
        }
        managerWriting = action.requestId
        showManager("ready")
        managerWork = scope.launch {
            val outcome = try {
                val saved = withTimeout(SERVER_TIMEOUT) {
                    target.firebase.editRoutineTask(target.uid, target.familyId, action, current, permit::isValid)
                }
                if (currentUnlock(target) !== permit) return@launch
                if (saved) onFamilyChanged()
                routineResult(action, if (saved) null else R.string.spark_routine_stale)
            } catch (_: TimeoutCancellationException) {
                routineResult(action, R.string.spark_routine_write_error)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (currentUnlock(target) !== permit) return@launch
                if (accessLost(error)) {
                    setAccess(false)
                    return@launch
                }
                routineResult(action, R.string.spark_routine_write_error)
            }
            readManager(target, permit, outcome)
        }
    }

    private suspend fun readManager(target: Account, permit: Unlock, result: JSONObject? = null) {
        try {
            val tasks = withTimeout(SERVER_TIMEOUT) { target.firebase.readRoutineManager(target.uid, target.familyId) }
            if (currentUnlock(target) !== permit) return
            managerItems = tasks
            managerWriting = null
            showManager("ready", result = result)
        } catch (_: TimeoutCancellationException) {
            if (currentUnlock(target) === permit) managerReadFailed(result)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            if (currentUnlock(target) !== permit) return
            if (accessLost(error)) setAccess(false) else managerReadFailed(result)
        }
    }

    private fun managerReadFailed(result: JSONObject?) {
        managerItems = emptyList()
        managerWriting = null
        showManager("error", R.string.spark_routine_read_error, result)
    }

    private fun showManager(state: String, message: Int? = null, result: JSONObject? = null) {
        manager = JSONObject().put("state", state)
            .put("items", JSONArray(managerItems.map(SparkRoutineTask::toJson)))
            .put("busy", managerWriting != null).put("message", message?.let(activity::getString))
            .put("result", result)
        publishManager()
    }

    private fun publishManager() {
        snapshot?.put("manager", manager)
        publish()
    }

    private fun resetManager() {
        managerWork?.cancel()
        managerWork = null
        managerWriting = null
        managerItems = emptyList()
        manager = null
    }

    private fun routineResult(action: SparkAction.EditRoutine, message: Int?) = JSONObject()
        .put("requestId", action.requestId)
        .put("ok", message == null)
        .put("message", activity.getString(message ?: if (action is SparkAction.SaveRoutineTask) {
            R.string.spark_routine_saved
        } else R.string.spark_routine_archived))

    fun openRewardManager() {
        if (rewardManager == null && manager == null && writingRequest == null) loadRewardManager()
    }

    fun closeRewardManager() {
        if (rewardManager == null || rewardWriting != null) return
        resetRewardManager()
        snapshot?.remove("rewardManager")
        publish()
    }

    fun reloadRewardManager() {
        if (rewardManager != null && rewardWriting == null) loadRewardManager()
    }

    private fun loadRewardManager() {
        val target = account ?: return
        val permit = currentUnlock(target) ?: return
        discardProof()
        rewardWork?.cancel()
        rewardData = SparkRewardManagerData()
        showRewardManager("loading")
        rewardWork = scope.launch { readRewardManager(target, permit) }
    }

    fun manageReward(action: SparkAction.ManageReward) {
        val target = account ?: return
        val permit = currentUnlock(target) ?: return
        if (rewardManager?.optString("state") != "ready" || rewardWork?.isActive == true) return
        val current = rewardData.catalog.firstOrNull { it.id == action.rewardId }
        if (action is SparkAction.EditReward && action.rewardId != null &&
            (current?.revision != action.revision || current.archived)) {
            showRewardManager("ready", result = rewardResult(action, R.string.spark_reward_stale))
            return
        }
        rewardWriting = action.requestId
        showRewardManager("ready")
        rewardWork = scope.launch {
            val message = try {
                val updated = withTimeout(SERVER_TIMEOUT) {
                    when (action) {
                        is SparkAction.EditReward -> target.firebase.editReward(
                            target.uid, target.familyId, action, current, permit::isValid,
                        )
                        is SparkAction.ReviewReward -> target.firebase.reviewReward(
                            target.uid, target.familyId, action, permit::isValid,
                        )
                    }
                }
                if (currentUnlock(target) !== permit) return@launch
                when (updated) {
                    SparkRewardChange.FRESH, SparkRewardChange.ACKNOWLEDGED -> {
                        onFamilyChanged()
                        null
                    }
                    else -> updated.rewardError()
                }
            } catch (_: TimeoutCancellationException) {
                R.string.spark_reward_write_error
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (currentUnlock(target) !== permit) return@launch
                if (accessLost(error)) {
                    setAccess(false)
                    return@launch
                }
                R.string.spark_reward_write_error
            }
            if (currentUnlock(target) === permit) readRewardManager(target, permit, rewardResult(action, message))
        }
    }

    private suspend fun readRewardManager(target: Account, permit: Unlock, result: JSONObject? = null) {
        try {
            val data = withTimeout(SERVER_TIMEOUT) { target.firebase.readRewardManager(target.uid, target.familyId) }
            if (currentUnlock(target) !== permit) return
            rewardData = data
            rewardWriting = null
            showRewardManager("ready", result = result)
        } catch (_: TimeoutCancellationException) {
            if (currentUnlock(target) === permit) rewardReadFailed(result)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            if (currentUnlock(target) !== permit) return
            if (accessLost(error)) setAccess(false) else rewardReadFailed(result)
        }
    }

    private fun rewardReadFailed(result: JSONObject?) {
        rewardData = SparkRewardManagerData()
        rewardWriting = null
        showRewardManager("error", R.string.spark_reward_read_error, result)
    }

    private fun showRewardManager(state: String, message: Int? = null, result: JSONObject? = null) {
        rewardManager = JSONObject().put("state", state)
            .put("items", JSONArray(rewardData.catalog.map(SparkRewardOffer::toJson)))
            .put("requests", JSONArray(rewardData.requests.map(SparkRequestedReward::toJson)))
            .put("busy", rewardWriting != null)
            .put("message", message?.let(activity::getString))
            .put("result", result)
        snapshot?.put("rewardManager", rewardManager)
        publish()
    }

    private fun resetRewardManager() {
        rewardWork?.cancel()
        rewardWork = null
        rewardWriting = null
        rewardData = SparkRewardManagerData()
        rewardManager = null
    }

    private fun rewardResult(action: SparkAction.ManageReward, message: Int?): JSONObject {
        val confirmation = when (action) {
            is SparkAction.SaveReward -> R.string.spark_reward_saved
            is SparkAction.ArchiveReward -> R.string.spark_reward_archived
            is SparkAction.ReviewReward -> when (action.decision) {
                SparkRewardDecision.APPROVE -> R.string.spark_reward_approved
                SparkRewardDecision.DECLINE -> R.string.spark_reward_declined
                SparkRewardDecision.DELIVER -> R.string.spark_reward_delivered
                SparkRewardDecision.REFUND -> R.string.spark_reward_refunded
            }
        }
        return JSONObject().put("requestId", action.requestId).put("ok", message == null)
            .put("message", activity.getString(message ?: confirmation))
    }

    private fun setAccess(active: Boolean) {
        if (active) {
            if (hasGrant) return
            hasGrant = true
            show(if (request == null) "locked" else "unlocking")
            finishUnlock()
        } else if (hasGrant || request != null) {
            hasGrant = false
            lock()
        }
    }

    private fun finishUnlock() {
        val pending = request ?: return
        val authenticatedAt = pending.authenticatedAt ?: return
        if (!resumed || !hasGrant || account != pending.account) return
        val expiresAt = authenticatedAt + UNLOCK_DURATION
        if (pending.account.firebase.uid != pending.account.uid || !keyguard.isDeviceSecure ||
            expiresAt <= SystemClock.elapsedRealtime()) {
            lock(R.string.spark_review_unlock_error)
            return
        }
        request = null
        val permit = Unlock(expiresAt)
        unlock = permit
        expiry = scope.launch {
            delay((expiresAt - SystemClock.elapsedRealtime()).coerceAtLeast(0L))
            if (unlock === permit) lock(R.string.spark_review_expired)
        }
        load(sparkDay())
    }

    private fun currentUnlock(target: Account): Unlock? {
        val permit = unlock ?: return null
        if (!resumed || !hasGrant || account != target || target.firebase.uid != target.uid || !keyguard.isDeviceSecure) {
            lock()
            return null
        }
        if (!permit.isValid()) {
            lock(R.string.spark_review_expired)
            return null
        }
        return permit
    }

    private suspend fun read(target: Account, permit: Unlock, date: LocalDate, result: JSONObject? = null) {
        try {
            val queue = withTimeout(SERVER_TIMEOUT) { target.firebase.readTaskReview(target.uid, target.familyId, date) }
            if (currentUnlock(target) !== permit) return
            if (!isOwner) {
                isOwner = withTimeoutOrNull(SERVER_TIMEOUT) {
                    target.firebase.invitations.isOwner(target.familyId, target.uid)
                } == true
                if (currentUnlock(target) !== permit) return
            }
            items = queue
            writingRequest = null
            show("ready", result = result)
        } catch (_: TimeoutCancellationException) {
            if (currentUnlock(target) === permit) readFailed(result)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            if (currentUnlock(target) !== permit) return
            if (accessLost(error)) setAccess(false) else readFailed(result)
        }
    }

    private fun readFailed(result: JSONObject?) {
        writingRequest = null
        items = emptyList()
        show("error", message = R.string.spark_review_read_error, result = result)
    }

    private fun reset(keepPrompt: Boolean) {
        pin.dismiss()
        isOwner = false
        familyWork?.cancel()
        familyWork = null
        familyPanel = null
        inviteWork?.cancel()
        inviteWork = null
        unlock?.revoked = true
        unlock = null
        expiry?.cancel()
        expiry = null
        work?.cancel()
        work = null
        discardProof()
        writingRequest = null
        day = null
        items = emptyList()
        resetManager()
        resetRewardManager()
        if (!keepPrompt) {
            val pending = request
            request = null
            pending?.signal?.cancel()
        }
    }

    private fun show(status: String, message: Int? = null, result: JSONObject? = null) {
        snapshot = if (!hasGrant) null else JSONObject().put("status", status)
            .put("day", day?.toString())
            .put("items", if (status == "ready") JSONArray(items.map(SparkTaskReviewItem::toJson)) else null)
            .put("canInvite", isOwner && unlock != null)
            .put("parentPin", account?.takeIf { unlock != null }?.let { pin.enabled(pin.key(it.uid, it.familyId)) })
            .put("family", familyPanel)
            .put("canManageRoutine", unlock != null)
            .put("manager", manager)
            .put("canManageRewards", unlock != null)
            .put("rewardManager", rewardManager)
            .put("busy", writingRequest != null)
            .put("message", message?.let(activity::getString))
            .put("result", result)
        publish()
    }

    private fun result(action: SparkAction.ReviewTask, message: Int?) = JSONObject()
        .put("requestId", action.requestId)
        .put("ok", message == null)
        .put("message", activity.getString(message ?: if (action.approve) R.string.spark_review_approved else R.string.spark_review_rejected))

    private fun accessLost(error: Exception): Boolean =
        (error as? FirebaseFirestoreException)?.code in setOf(Code.PERMISSION_DENIED, Code.UNAUTHENTICATED)

    companion object {
        private const val UNLOCK_DURATION = 15 * 60 * 1_000L
        private const val SERVER_TIMEOUT = 15_000L
    }
}
