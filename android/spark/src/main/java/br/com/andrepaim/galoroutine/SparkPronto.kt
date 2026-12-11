package br.com.andrepaim.galoroutine

import android.content.Context
import org.json.JSONObject

internal class SparkPronto(context: Context) {
    private val view = context.assets.open("view.json").bufferedReader().use { JSONObject(it.readText()) }
    private val today = view.getJSONObject("today")

    private val labels = today.getJSONArray("blocks").let { blocks ->
        List(blocks.length()) { index ->
            val block = blocks.getJSONObject(index)
            block.getString("kind") to block.getString("label")
        }.toMap()
    }

    fun labels(childName: String): JSONObject = JSONObject()
        .put("appTitle", view.getString("title"))
        .put("todayTitle", today.getString("title"))
        .put("todayHeadline", labels.getValue("masthead").format(childName.substringBefore(' ')))
        .put("todayBalance", labels.getValue("balance"))
        .put("todayTasks", labels.getValue("tasks"))
}
