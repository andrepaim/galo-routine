package br.com.andrepaim.galoroutine

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import org.json.JSONObject

internal class SparkPronto(context: Context) {
    private val view = context.assets.open("view.json").bufferedReader().use { JSONObject(it.readText()) }
    private val colors = view.getJSONObject("colors")
    private val typography = view.getJSONObject("typography")
    private val today = view.getJSONObject("today")

    val title: String = view.getString("title")
    val todayTitle: String = today.getString("title")
    val headlineFace: Typeface = Typeface.create(
        Typeface.create(typography.getString("family"), Typeface.NORMAL), typography.getInt("weight"), false,
    )
    val headlineSize: Int = typography.getInt("masthead")
    val balanceSize: Int = typography.getInt("balance")
    val sectionSize: Int = typography.getInt("section")

    val blocks: List<Block> = today.getJSONArray("blocks").let { blocks ->
        List(blocks.length()) { index ->
            val block = blocks.getJSONObject(index)
            Block(Kind.valueOf(block.getString("kind").uppercase()), block.getString("label"))
        }
    }

    fun color(name: String): Int = Color.parseColor(colors.getString(name))

    enum class Kind { MASTHEAD, BALANCE, TASKS }
    data class Block(val kind: Kind, val label: String)
}
