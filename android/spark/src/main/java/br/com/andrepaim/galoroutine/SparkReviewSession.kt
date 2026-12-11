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
import kotlinx.coroutines.Job
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId

internal class SparkReviewSession(
    private val activity: Activity,
    private val scope: CoroutineScope,
    private val publish: () -> Unit,
    private val onReviewed: () -> Unit,
    private val taskEmoji: (String) -> String?,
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
    private var resumed = false
    private var account: Account? = null
    private var hasGrant = false
    private var grantWatch: ListenerRegistration? = null
    private var request: UnlockRequest? = null
    private var unlock: Unlock? = null
    private var expiry: Job? = null
    private var work: Job? = null
    private var writingRequest: String? = null
    private var day: LocalDate? = null
    private var items = emptyList<SparkTaskReviewItem>()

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
        if (unlock != null) lock()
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
        if (writingRequest != null || date > LocalDate.now(SAO_PAULO)) return
        work?.cancel()
        day = date
        items = emptyList()
        show("loading")
        work = scope.launch { read(target, permit, date) }
    }

    fun decide(action: SparkAction.ReviewTask) {
        val target = account ?: return
        val permit = currentUnlock(target) ?: return
        val date = day ?: return
        if (writingRequest == action.requestId) return
        if (work?.isActive == true || date != action.day ||
            items.none { it.id == action.taskId && it.submissionId == action.submissionId }) {
            snapshot?.put("result", result(action, R.string.spark_review_stale))
            publish()
            return
        }
        writingRequest = action.requestId
        show("ready")
        work = scope.launch {
            val outcome = try {
                val reviewed = withTimeout(SERVER_TIMEOUT) {
                    target.firebase.reviewTask(target.uid, target.familyId, action, permit::isValid)
                }
                if (currentUnlock(target) !== permit) return@launch
                if (reviewed) {
                    onReviewed()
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
        load(LocalDate.now(SAO_PAULO))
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
        unlock?.revoked = true
        unlock = null
        expiry?.cancel()
        expiry = null
        work?.cancel()
        work = null
        writingRequest = null
        day = null
        items = emptyList()
        if (!keepPrompt) {
            val pending = request
            request = null
            pending?.signal?.cancel()
        }
    }

    private fun show(status: String, message: Int? = null, result: JSONObject? = null) {
        snapshot = if (!hasGrant) null else JSONObject().put("status", status)
            .put("day", day?.toString())
            .put("items", if (status == "ready") JSONArray(items.map { it.toJson(taskEmoji(it.id)) }) else null)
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
        private val SAO_PAULO = ZoneId.of("America/Sao_Paulo")
    }
}
