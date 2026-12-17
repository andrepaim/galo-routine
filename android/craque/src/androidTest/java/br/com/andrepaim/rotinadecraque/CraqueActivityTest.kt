package br.com.andrepaim.rotinadecraque

import android.Manifest
import android.content.pm.PackageManager
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.WebView
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CraqueActivityTest {
    @Test
    fun standaloneBundleRunsOfflineAndRetainsLocalData() {
        ActivityScenario.launch(CraqueActivity::class.java).use { scenario ->
            scenario.awaitPage()
            scenario.onActivity { activity ->
                assertEquals("br.com.andrepaim.rotinadecraque", activity.packageName)
                assertEquals(PackageManager.PERMISSION_DENIED, activity.checkSelfPermission(Manifest.permission.INTERNET))
                val page = activity.webView()
                assertEquals(CraqueAssets.entry, page.url)
                assertTrue(page.settings.blockNetworkLoads)
                assertFalse(page.settings.allowContentAccess)
                assertFalse(page.settings.allowFileAccess)
            }
            assertEquals("true", scenario.js("window.isSecureContext && !!window.crypto.subtle"))
            scenario.js("localStorage.setItem('host-probe', 'persisted')")
            scenario.recreate()
            scenario.awaitPage()
            assertEquals("\"persisted\"", scenario.js("localStorage.getItem('host-probe')"))
            scenario.js("localStorage.removeItem('host-probe')")
        }
    }

    @Test
    fun parentSessionGetsLockAndCancelableBackEvents() {
        ActivityScenario.launch(CraqueActivity::class.java).use { scenario ->
            scenario.awaitPage()
            scenario.js("""
                window.addEventListener('craque-lock', () => window.lockReceived = true);
                window.addEventListener('craque-back', event => {
                    event.preventDefault();
                    window.backReceived = event.defaultPrevented;
                });
            """)
            scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
            assertEquals("true", scenario.js("window.backReceived"))
            scenario.moveToState(Lifecycle.State.CREATED)
            scenario.moveToState(Lifecycle.State.RESUMED)
            assertEquals("true", scenario.js("window.lockReceived"))
        }
    }

    private fun CraqueActivity.webView(): WebView {
        val content = findViewById<ViewGroup>(android.R.id.content)
        return (content.getChildAt(0) as ViewGroup).getChildAt(0) as WebView
    }

    private fun ActivityScenario<CraqueActivity>.js(code: String): String {
        val result = CompletableFuture<String>()
        onActivity { it.webView().evaluateJavascript(code) { value -> result.complete(value) } }
        return result.get(120, TimeUnit.SECONDS)
    }

    private fun ActivityScenario<CraqueActivity>.awaitPage() {
        val deadline = SystemClock.elapsedRealtime() + 150_000
        do {
            if (js("document.title === 'Rotina de Craque' && !!document.querySelector('#root button')") == "true") return
            SystemClock.sleep(100)
        } while (SystemClock.elapsedRealtime() < deadline)
        error("The packaged UI did not render. Page text: ${js("document.body.innerText")}")
    }
}
