package br.com.andrepaim.rotinadecraque

import java.net.URL
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

/** Only these local subresources can trigger a download. No WebView headers or URLs are forwarded. */
internal object TeamSchedule {
    private val sources = listOf("atletico", "cruzeiro", "flamengo", "corinthians", "palmeiras").associate { team ->
        val slug = if (team == "atletico") "atletico-mg" else team
        "https://appassets.androidplatform.net/craque/schedules/$team.json" to
            "https://ge.globo.com/futebol/times/$slug/agenda-de-jogos-do-$slug/"
    }

    fun source(method: String, url: String, mainFrame: Boolean): String? =
        if (method == "GET" && !mainFrame) sources[url] else null

    // The calendar embeds a JSON object. Never load the page, its scripts, or its images in WebView.
    fun extract(html: String): String {
        val marker = "scheduleTeam:"
        val row = html.lineSequence().map { it.trimStart() }.first { it.startsWith(marker) }
        val agenda = JSONObject(row.substringAfter(marker).trim().removeSuffix(",")).getJSONObject("teamAgenda")
        return agenda.getJSONArray("future").toString()
    }

    // Called on WebView's request worker, never the UI thread.
    fun download(source: String): ByteArray {
        require(source in sources.values)
        val request = URL(source).openConnection() as HttpsURLConnection
        return try {
            request.instanceFollowRedirects = false
            request.useCaches = false
            request.connectTimeout = 6_000
            request.readTimeout = 8_000
            request.setRequestProperty("User-Agent", "RotinaDeCraque/0.1 (Android)")
            check(request.responseCode == 200)
            val page = StringBuilder()
            request.inputStream.bufferedReader(Charsets.UTF_8).use { input ->
                val buffer = CharArray(8192)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    check(page.length + count <= 3_000_000)
                    page.append(buffer, 0, count)
                }
            }
            extract(page.toString()).toByteArray()
        } finally {
            request.disconnect()
        }
    }
}
