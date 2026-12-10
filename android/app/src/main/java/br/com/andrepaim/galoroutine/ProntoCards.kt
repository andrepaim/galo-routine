package br.com.andrepaim.galoroutine

import android.graphics.Typeface
import android.net.Uri
import android.view.View
import com.pronto.omnishell.android.OmnishellDiv2ViewHost
import com.pronto.omnishell.divkit.OmnishellDivKitHost
import com.yandex.div.core.font.DivTypefaceProvider
import org.json.JSONObject

internal class ProntoCards(private val activity: MainActivity) {
    private val projected = activity.assets.open("cards.json").bufferedReader().use { JSONObject(it.readText()) }
    private val host = OmnishellDivKitHost()
    private val divKit = OmnishellDiv2ViewHost(host)
    private val view by lazy {
        divKit.mountView(activity, mapOf(
            "serif" to SystemTypeface("serif"),
            "sans-serif-condensed" to SystemTypeface("sans-serif-condensed")
        ))
    }

    fun present(
        screen: String, values: Map<String, String>, invisibleIds: Set<String> = emptySet(), navigate: (String) -> Unit
    ): View {
        val card = JSONObject(projected.getJSONObject(screen).toString())
        bindCardText(card, values, invisibleIds)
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

private class SystemTypeface(family: String) : DivTypefaceProvider {
    private val base = Typeface.create(family, Typeface.NORMAL)
    override fun getRegular(): Typeface = base
    override fun getMedium(): Typeface = Typeface.create(base, 500, false)
    override fun getLight(): Typeface = Typeface.create(base, 300, false)
    override fun getBold(): Typeface = Typeface.create(base, Typeface.BOLD)
}

internal fun bindCardText(root: JSONObject, values: Map<String, String>, invisibleIds: Set<String> = emptySet()) {
    if (root.text("id") in invisibleIds) root.put("visibility", "invisible")
    val text = root.text("text")
    if (text != null && text.startsWith('{') && text.endsWith('}')) {
        val key = text.substring(1, text.length - 1)
        values[key]?.let { value ->
            root.put("text", value.replace("@{", "@\u200B{"))
            if (value.isBlank() && key in setOf("summary", "byline", "winProgress")) root.put("visibility", "gone")
        }
    }
    root.keys().forEach { key ->
        root.optJSONObject(key)?.let { bindCardText(it, values, invisibleIds) }
        root.optJSONArray(key)?.objects()?.forEach { bindCardText(it, values, invisibleIds) }
    }
}
