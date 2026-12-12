package br.com.andrepaim.galoroutine

import android.graphics.Bitmap
import android.os.SystemClock
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue

internal class SparkPage(private val scenario: ActivityScenario<SparkActivity>) {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    fun awaitWindowFocus() {
        val deadline = SystemClock.elapsedRealtime() + 15_000
        do {
            var focused = false
            scenario.onActivity { focused = it.hasWindowFocus() }
            if (focused) {
                instrumentation.waitForIdleSync()
                return
            }
            SystemClock.sleep(80)
        } while (SystemClock.elapsedRealtime() < deadline)
        throw AssertionError("Android did not return input focus to the app")
    }

    fun awaitText(expected: String): String {
        val deadline = SystemClock.elapsedRealtime() + 20_000
        var labels: String
        do {
            val serialized = evaluate("document.body?.innerText || ''")
            labels = JSONArray("[$serialized]").getString(0)
            if (expected in labels) return labels
            SystemClock.sleep(50)
        } while (SystemClock.elapsedRealtime() < deadline)
        throw AssertionError("Expected '$expected', saw $labels")
    }

    /** Waits until one of [expected] is on screen and returns it. */
    fun awaitAnyText(vararg expected: String): String {
        val deadline = SystemClock.elapsedRealtime() + 20_000
        var labels: String
        do {
            val serialized = evaluate("document.body?.innerText || ''")
            labels = JSONArray("[$serialized]").getString(0)
            expected.firstOrNull { it in labels }?.let { return it }
            SystemClock.sleep(50)
        } while (SystemClock.elapsedRealtime() < deadline)
        throw AssertionError("Expected one of ${expected.toList()}, saw $labels")
    }

    fun awaitNoText(unexpected: String) {
        val condition = "(document.body?.innerText || '').includes(${JSONObject.quote(unexpected)})"
        awaitCondition(condition, false, "text '$unexpected'")
    }

    fun awaitSelector(selector: String, present: Boolean = true) {
        val condition = "document.querySelector(${JSONObject.quote(selector)}) !== null"
        awaitCondition(condition, present, "selector '$selector'")
    }

    fun awaitElementText(selector: String, expected: String) {
        val condition = "document.querySelector(${JSONObject.quote(selector)})?.innerText.trim() === ${JSONObject.quote(expected)}"
        awaitCondition(condition, true, "text '$expected' in '$selector'")
    }

    fun awaitEnabledButton(text: String) {
        val condition = """[...document.querySelectorAll('button:enabled')].some(
            node => node.innerText.trim() === ${JSONObject.quote(text)} && !node.closest('[inert]'))"""
        awaitCondition(condition, true, "enabled button '$text'")
    }

    private fun awaitCondition(condition: String, expected: Boolean, description: String) {
        val deadline = SystemClock.elapsedRealtime() + 20_000
        do {
            if (evaluate(condition) == expected.toString()) return
            SystemClock.sleep(50)
        } while (SystemClock.elapsedRealtime() < deadline)
        throw AssertionError("Expected $description to be ${if (expected) "present" else "absent"}")
    }

    fun fill(id: String, value: String) {
        val changed = evaluate("""
            (() => {
                const input = document.getElementById(${JSONObject.quote(id)});
                if (!input || input.disabled) return false;
                // React tracks programmatic value changes. Use the browser's setter to model typing.
                const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
                Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, ${JSONObject.quote(value)});
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                return true;
            })()
        """.trimIndent())
        assertEquals("Input $id is available", "true", changed)
    }

    fun click(text: String, selector: String = "button", times: Int = 1) {
        val quotedText = JSONObject.quote(text)
        val quotedSelector = JSONObject.quote(selector)
        val clicked = evaluate("""
            (() => {
                const match = [...document.querySelectorAll($quotedSelector)]
                    .find(node => !node.disabled && !node.closest('[inert]') && node.innerText.trim().includes($quotedText));
                if (!match) return false;
                for (let i = 0; i < $times; i++) match.click();
                return true;
            })()
        """.trimIndent())
        assertEquals("Could not click '$text'", "true", clicked)
    }

    fun back() = instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)

    fun capture(filename: String) {
        if (InstrumentationRegistry.getArguments().getString("sparkScreenshots") != "true") return
        val visualState = CountDownLatch(1)
        scenario.onActivity { activity ->
            val webView = checkNotNull(findWebView(activity.window.decorView))
            webView.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
                override fun onComplete(requestId: Long) {
                    webView.invalidate()
                    visualState.countDown()
                }
            })
        }
        assertTrue("WebView did not draw '$filename'", visualState.await(4, TimeUnit.SECONDS))
        instrumentation.waitForIdleSync()
        SystemClock.sleep(420)
        val bitmap = checkNotNull(instrumentation.uiAutomation.takeScreenshot())
        val directory = checkNotNull(instrumentation.targetContext.getExternalFilesDir(null))
        File(directory, filename).outputStream().use { output -> bitmap.compress(Bitmap.CompressFormat.PNG, 100, output) }
        bitmap.recycle()
    }

    fun evaluate(script: String): String {
        val callback = CountDownLatch(1)
        var answer = "null"
        scenario.onActivity { activity ->
            val webView = findWebView(activity.window.decorView)
            checkNotNull(webView).evaluateJavascript(script) {
                answer = it
                callback.countDown()
            }
        }
        assertTrue("WebView did not evaluate the test script", callback.await(4, TimeUnit.SECONDS))
        return answer
    }

    private fun findWebView(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) findWebView(view.getChildAt(index))?.let { return it }
        }
        return null
    }
}
