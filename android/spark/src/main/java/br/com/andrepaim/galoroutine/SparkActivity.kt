package br.com.andrepaim.galoroutine

import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Bundle
import android.view.WindowInsets
import android.view.WindowManager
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

class SparkActivity : AppCompatActivity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val connectivity by lazy { getSystemService(ConnectivityManager::class.java) }
    private val credentialManager by lazy { CredentialManager.create(applicationContext) }
    private lateinit var views: SparkViews
    private var cloud: SparkFirebase? = null
    private var foreground = false
    private var online = false
    private var accountBusy = false
    private var signInMessage: Int? = null
    private var uid: String? = null
    private var generation = 0L
    private var readJob: Job? = null
    private var accessWatch: ListenerRegistration? = null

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
        views = SparkViews(this, ::signIn, ::refresh, { signOut() }, { signOut(switchAccount = true) })
        views.root.setOnApplyWindowInsetsListener { view, insets ->
            val safe = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
            insets
        }
        setContentView(views.root)
        cloud = SparkFirebase.create(applicationContext)
        if (cloud == null) views.show(SparkScreen.Unconfigured)
    }

    override fun onStart() {
        super.onStart()
        val firebase = cloud ?: return
        foreground = true
        online = hasInternet()
        connectivity.registerDefaultNetworkCallback(networkCallback)
        reconcileSession(force = true)
        firebase.auth.addAuthStateListener(authListener)
    }

    override fun onStop() {
        if (foreground) {
            foreground = false
            connectivity.unregisterNetworkCallback(networkCallback)
            cloud?.auth?.removeAuthStateListener(authListener)
            endRead()
            if (uid != null) views.show(SparkScreen.Checking)
        }
        super.onStop()
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun signIn() {
        val firebase = cloud ?: return
        if (accountBusy || firebase.uid != null) return
        signInMessage = null
        if (!hasInternet()) {
            views.show(SparkScreen.SignedOut(R.string.spark_sign_in_offline))
            return
        }
        accountBusy = true
        views.show(SparkScreen.SigningIn)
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
        views.show(SparkScreen.SignedOut(message, canSignIn = false))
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

    private fun reconcileSession(force: Boolean = false) {
        val firebase = cloud ?: return
        if (!foreground || accountBusy) return
        val current = firebase.uid
        if (!force && current == uid) return
        endRead()
        uid = current
        when {
            current == null -> {
                if (online && signInMessage == R.string.spark_sign_in_offline) signInMessage = null
                views.show(SparkScreen.SignedOut(signInMessage ?: R.string.spark_sign_in_offline.takeUnless { online }))
            }
            !online -> views.show(SparkScreen.Offline)
            else -> readToday(firebase, current)
        }
    }

    private fun readToday(firebase: SparkFirebase, uid: String) {
        views.show(SparkScreen.Checking)
        val request = generation
        readJob = scope.launch {
            try {
                val view = withTimeout(15_000) { firebase.readToday(uid) }
                if (!isCurrentRead(firebase, uid, request)) return@launch
                if (view == null) {
                    views.show(SparkScreen.NoAccess)
                } else {
                    views.show(view.today?.let { SparkScreen.Today(it) } ?: SparkScreen.NoRoutine)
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
            !hasInternet() -> views.show(SparkScreen.Offline)
            code == Code.PERMISSION_DENIED -> views.show(SparkScreen.NoAccess)
            else -> views.show(SparkScreen.ReadError)
        }
    }

    private fun isCurrentRead(firebase: SparkFirebase, uid: String, request: Long) =
        foreground && !accountBusy && generation == request && firebase.uid == uid

    private fun endRead() {
        generation++
        readJob?.cancel()
        readJob = null
        accessWatch?.remove()
        accessWatch = null
    }
}
