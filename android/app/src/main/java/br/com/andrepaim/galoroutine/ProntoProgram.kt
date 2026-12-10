package br.com.andrepaim.galoroutine

import org.json.JSONObject

internal class ProntoProgram(source: String) {
    private val program = JSONObject(source)
    private val transitions = program.getJSONObject("transitions")
    private val screens = program.getJSONObject("screens")
    private val colors = program.getJSONObject("colors")

    val initial: String = program.getString("initial")
    val celebrationDelayMs: Long = program.getLong("celebrationDelayMs")
    val newsFallback: JSONObject get() = program.getJSONObject("newsFallback")

    init {
        require(initial in screens.keys().asSequence().toSet())
        require(celebrationDelayMs in 200L..10_000L)
        transitions.keys().forEach { from ->
            require(screens.has(from))
            val edges = transitions.getJSONObject(from)
            edges.keys().forEach { event -> require(screens.has(edges.getString(event))) }
        }
    }

    fun next(current: String, event: String): String? = transitions.getJSONObject(current).text(event)
    fun title(screen: String): String = screens.getJSONObject(screen).getString("title")
    fun color(name: String): String = colors.getString(name)
}
