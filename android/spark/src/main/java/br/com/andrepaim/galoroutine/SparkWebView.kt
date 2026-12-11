package br.com.andrepaim.galoroutine

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.WindowInsets
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream
import org.json.JSONObject

internal class SparkWebView(activity: Activity, onAction: (SparkAction) -> Unit) {
    private var page: WebView? = null
    private var reply: JavaScriptReplyProxy? = null
    private var snapshot = JSONObject().put("state", "boot")
    private val accessColor = activity.getColor(R.color.spark_access_background)

    val root = FrameLayout(activity).apply {
        setBackgroundColor(accessColor)
        setOnApplyWindowInsetsListener { view, insets ->
            val safe = insets.getInsets(
                WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime(),
            )
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
            WindowInsets.CONSUMED
        }
    }

    init {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            val webView = createPage(activity, onAction)
            page = webView
            root.addView(webView, FrameLayout.LayoutParams(-1, -1))
            webView.loadUrl(PAGE_URL)
        } else {
            showHostError(R.string.spark_update_webview)
        }
    }

    fun show(value: JSONObject) {
        snapshot = value
        root.setBackgroundColor(if (value.optString("state") == "today") ROUTINE_BAR_COLOR else accessColor)
        publish()
    }

    fun confirmAction() {
        page?.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
    }

    fun back(onUnhandled: () -> Unit) {
        val webView = page
        if (webView == null || reply == null) {
            onUnhandled()
        } else {
            webView.evaluateJavascript("window.dispatchEvent(new Event('galo-official-back', {cancelable:true}))") {
                if (it != "false") onUnhandled()
            }
        }
    }

    fun destroy() {
        reply = null
        page?.let { webView ->
            root.removeView(webView)
            webView.destroy()
        }
        page = null
        snapshot = JSONObject()
    }

    private fun publish() {
        reply?.postMessage(snapshot.toString())
    }

    private fun showHostError(message: Int) {
        root.addView(TextView(root.context).apply {
            gravity = Gravity.CENTER
            textSize = 18f
            setTextColor(Color.WHITE)
            setPadding(32, 16, 32, 16)
            setText(message)
        }, FrameLayout.LayoutParams(-1, -1))
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createPage(activity: Activity, onAction: (SparkAction) -> Unit): WebView {
        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(activity))
            .build()
        return WebView(activity).apply {
            setBackgroundColor(accessColor)
            isSaveEnabled = false
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = false
                allowFileAccess = false
                allowContentAccess = false
                blockNetworkLoads = true
                cacheMode = WebSettings.LOAD_NO_CACHE
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                useWideViewPort = true
            }
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                    val url = request.url
                    val path = url.encodedPath.orEmpty()
                    if (url.scheme == "https" && url.encodedAuthority == DOMAIN && request.method == "GET" &&
                        path.startsWith("/official/") && '%' !in path && path.split('/').none { it == "." || it == ".." } &&
                        (!request.isForMainFrame || url.toString() == PAGE_URL)
                    ) {
                        assets.shouldInterceptRequest(url)?.let { response ->
                            response.responseHeaders = mapOf(
                                "Cache-Control" to "no-store",
                                "Content-Security-Policy" to CSP,
                                "Referrer-Policy" to "no-referrer",
                            )
                            return response
                        }
                    }
                    return WebResourceResponse(
                        "text/plain", "UTF-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(byteArrayOf()),
                    )
                }

                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    destroy()
                    showHostError(R.string.spark_webview_closed)
                    return true
                }
            }
            WebViewCompat.addWebMessageListener(this, "SparkNative", setOf(ORIGIN)) { view, message, origin, main, sender ->
                if (view == page && view.url == PAGE_URL && main && origin.toString() == ORIGIN &&
                    message.type == WebMessageCompat.TYPE_STRING
                ) {
                    when (val action = SparkAction.parse(message.data)) {
                        SparkAction.Ready -> {
                            reply = sender
                            publish()
                        }
                        null -> Unit
                        else -> if (reply != null) onAction(action)
                    }
                }
            }
        }
    }

    companion object {
        private const val DOMAIN = WebViewAssetLoader.DEFAULT_DOMAIN
        private const val ORIGIN = "https://$DOMAIN"
        private const val PAGE_URL = "$ORIGIN/official/index.html"
        private val ROUTINE_BAR_COLOR = Color.rgb(16, 17, 16)
        private const val CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
            "img-src 'self' data:; font-src 'self' data:; connect-src 'none'; base-uri 'none'; " +
            "frame-ancestors 'none'; form-action 'none'"
    }
}
