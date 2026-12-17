package br.com.andrepaim.rotinadecraque

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
import android.view.WindowInsets
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream

class CraqueActivity : ComponentActivity() {
    private lateinit var root: FrameLayout
    private var page: WebView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) {
            setRecentsScreenshotEnabled(false)
        } else {
            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
        WindowCompat.setDecorFitsSystemWindows(window, false)
        root = FrameLayout(this).apply {
            setBackgroundColor(getColor(R.color.midnight))
            setOnApplyWindowInsetsListener { view, insets ->
                val safe = insets.getInsets(
                    WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime(),
                )
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
                WindowInsets.CONSUMED
            }
        }
        setContentView(root)
        page = createPage().also {
            root.addView(it, FrameLayout.LayoutParams(-1, -1))
            it.loadUrl(CraqueAssets.entry)
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val view = page ?: return finish()
                view.evaluateJavascript("window.dispatchEvent(new Event('craque-back', {cancelable:true}))") {
                    if (it != "false" && !isFinishing && !isDestroyed) finish()
                }
            }
        })
    }

    override fun onPause() {
        page?.evaluateJavascript("window.dispatchEvent(new Event('craque-lock'))", null)
        super.onPause()
    }

    override fun onDestroy() {
        disposePage()
        super.onDestroy()
    }

    private fun disposePage() {
        page?.let {
            root.removeView(it)
            it.destroy()
        }
        page = null
    }

    private fun showWebViewError() {
        disposePage()
        root.addView(TextView(this).apply {
            gravity = Gravity.CENTER
            textSize = 18f
            setTextColor(Color.WHITE)
            setPadding(32, 16, 32, 16)
            setText(R.string.webview_error)
        }, FrameLayout.LayoutParams(-1, -1))
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createPage(): WebView {
        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        return WebView(this).apply {
            setBackgroundColor(getColor(R.color.midnight))
            isSaveEnabled = false
            importantForAutofill = IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                blockNetworkLoads = true
                cacheMode = WebSettings.LOAD_NO_CACHE
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                useWideViewPort = true
            }
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

                override fun onPageFinished(view: WebView, url: String) {
                    // A stale Android 11 WebView can paint the form but cannot create the parent's PIN.
                    view.evaluateJavascript("!!(window.crypto && crypto.subtle && crypto.randomUUID)") {
                        if (view === page && it != "true") showWebViewError()
                    }
                }

                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                    TeamSchedule.source(request.method, request.url.toString(), request.isForMainFrame)?.let { source ->
                        val data = try {
                            TeamSchedule.download(source)
                        } catch (_: Exception) {
                            return WebResourceResponse(
                                "text/plain", "UTF-8", 503, "Unavailable", CraqueAssets.headers, ByteArrayInputStream(byteArrayOf()),
                            )
                        }
                        return WebResourceResponse(
                            "application/json", "UTF-8", 200, "OK", CraqueAssets.headers + ("X-Content-Type-Options" to "nosniff"),
                            ByteArrayInputStream(data),
                        )
                    }
                    if (CraqueAssets.allowed(request.method, request.url.toString(), request.isForMainFrame)) {
                        assets.shouldInterceptRequest(request.url)?.let { response ->
                            response.responseHeaders = CraqueAssets.headers
                            return response
                        }
                    }
                    return WebResourceResponse(
                        "text/plain", "UTF-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(byteArrayOf()),
                    )
                }

                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    if (view === page) showWebViewError()
                    return true
                }
            }
        }
    }
}
