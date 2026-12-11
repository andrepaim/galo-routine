package br.com.andrepaim.galoroutine.original

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.WindowInsets
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream

class OriginalActivity : ComponentActivity() {
    private lateinit var page: WebView
    private var selectedPhoto: ValueCallback<Array<Uri>>? = null
    private val picker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val image = uri?.takeIf { it.scheme == "content" && contentResolver.getType(it)?.startsWith("image/") == true }
        selectedPhoto?.onReceiveValue(image?.let { arrayOf(it) })
        selectedPhoto = null
    }
    private val goBackInPage = object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
            page.evaluateJavascript(
                "window.dispatchEvent(new Event('galo-original-back', {cancelable:true}))"
            ) { unhandled ->
                if (!isFinishing && !isDestroyed && unhandled != "false") {
                    if (page.canGoBack()) page.goBack() else finish()
                }
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        window.setDecorFitsSystemWindows(false)
        val container = FrameLayout(this).apply {
            setBackgroundColor(0xff111111.toInt())
            setOnApplyWindowInsetsListener { view, insets ->
                val safe = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
                insets
            }
        }
        page = WebView(this).apply {
            setBackgroundColor(0xff111111.toInt())
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                useWideViewPort = true
            }
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse =
                    assets.shouldInterceptRequest(request.url) ?: WebResourceResponse(
                        "text/plain", "UTF-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(byteArrayOf())
                    )

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val uri = request.url
                    if (uri.scheme == "https" && uri.authority == WebViewAssetLoader.DEFAULT_DOMAIN &&
                        uri.path?.startsWith("/original/") == true) return false
                    if (request.isForMainFrame && uri.scheme == "https" && !uri.host.isNullOrBlank() &&
                        uri.host != WebViewAssetLoader.DEFAULT_DOMAIN) {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
                        } catch (_: ActivityNotFoundException) {
                            Toast.makeText(this@OriginalActivity, R.string.no_browser, Toast.LENGTH_SHORT).show()
                        }
                    }
                    return true
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                    selectedPhoto?.onReceiveValue(null)
                    selectedPhoto = callback
                    picker.launch(arrayOf("image/*"))
                    return true
                }
            }
        }
        container.addView(page)
        setContentView(container)
        onBackPressedDispatcher.addCallback(this, goBackInPage)
        if (savedInstanceState == null || page.restoreState(savedInstanceState) == null) {
            page.loadUrl("https://${WebViewAssetLoader.DEFAULT_DOMAIN}/original/index.html")
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        page.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    override fun onDestroy() {
        selectedPhoto?.onReceiveValue(null)
        selectedPhoto = null
        (page.parent as? android.view.ViewGroup)?.removeView(page)
        page.destroy()
        super.onDestroy()
    }
}
