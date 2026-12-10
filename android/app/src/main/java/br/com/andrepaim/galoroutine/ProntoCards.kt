package br.com.andrepaim.galoroutine

import android.net.Uri
import android.view.View
import com.pronto.omnishell.android.OmnishellDiv2ViewHost
import com.pronto.omnishell.divkit.OmnishellDivKitHost
import org.json.JSONObject

internal class ProntoCards(private val activity: MainActivity) {
    private val projected = activity.assets.open("cards.json").bufferedReader().use { JSONObject(it.readText()) }
    private val host = OmnishellDivKitHost()
    private val divKit = OmnishellDiv2ViewHost(host)
    private val view by lazy { divKit.mountView(activity) }

    fun present(screen: String, values: Map<String, String>, navigate: (String) -> Unit): View {
        val card = JSONObject(projected.getJSONObject(screen).toString())
        bindCardText(card, values)
        val payload = card.toString()
        check(host.render(payload) { action ->
            val uri = Uri.parse(action)
            if (uri.scheme == "pronto" && uri.host == "event" && uri.path == "/NAVIGATE") {
                uri.getQueryParameter("screen")?.let(navigate)
            }
        })
        return view.also { divKit.applyCard(payload) }
    }

    fun destroy() = divKit.destroy()
}

internal fun bindCardText(root: JSONObject, values: Map<String, String>) {
    val text = root.text("text")
    if (text != null && text.startsWith('{') && text.endsWith('}')) {
        val key = text.substring(1, text.length - 1)
        values[key]?.let { value ->
            root.put("text", value.replace("@{", "@\u200B{"))
            if (value.isBlank() && key in setOf("summary", "byline")) root.put("visibility", "gone")
        }
    }
    root.keys().forEach { key ->
        root.optJSONObject(key)?.let { bindCardText(it, values) }
        root.optJSONArray(key)?.objects()?.forEach { bindCardText(it, values) }
    }
}
