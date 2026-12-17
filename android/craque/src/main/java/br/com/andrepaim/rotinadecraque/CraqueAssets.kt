package br.com.andrepaim.rotinadecraque

/** The document and executable assets must always come from the APK. */
internal object CraqueAssets {
    private const val base = "https://appassets.androidplatform.net/craque/"
    const val entry = "${base}index.html"
    private val asset = Regex("[A-Za-z0-9_-]+(?:\\.[A-Za-z0-9_-]+)*\\.(?:css|js|svg|png|woff2)")

    fun allowed(method: String, url: String, mainFrame: Boolean): Boolean {
        if (method != "GET") return false
        if (mainFrame) return url == entry
        val path = "${base}assets/"
        return url.startsWith(path) && asset.matches(url.substring(path.length))
    }

    val headers = mapOf(
        "Cache-Control" to "no-store",
        "Referrer-Policy" to "no-referrer",
        "Content-Security-Policy" to (
            "default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
                "img-src 'self' data:; font-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
            ),
    )
}
