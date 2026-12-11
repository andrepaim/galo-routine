package br.com.andrepaim.galoroutine

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.graphics.drawable.DrawableCompat
import java.util.Locale
import kotlin.math.roundToInt

internal sealed interface SparkScreen {
    data class SignedOut(val message: Int? = null, val canSignIn: Boolean = true) : SparkScreen
    data object SigningIn : SparkScreen
    data object Checking : SparkScreen
    data object NoAccess : SparkScreen
    data object Offline : SparkScreen
    data object ReadError : SparkScreen
    data object NoRoutine : SparkScreen
    data object Unconfigured : SparkScreen
    data class Today(val data: SparkToday) : SparkScreen
}

internal class SparkViews(
    private val context: Context,
    private val signIn: () -> Unit,
    private val refresh: () -> Unit,
    private val signOut: () -> Unit,
    private val switchAccount: () -> Unit,
) {
    private val pronto = SparkPronto(context)
    private val paper = pronto.color("text")
    private val ink = pronto.color("background")
    private val panel = pronto.color("surface")
    private val muted = pronto.color("muted")
    private val paperMuted = color(R.color.club_paper_muted)
    private val inkRule = pronto.color("border")
    private val gold = pronto.color("gold")
    private val goldPale = color(R.color.club_gold_pale)
    private val goldDark = color(R.color.club_gold_dark)
    private val approved = color(R.color.club_ink_approved)
    private val approvedText = color(R.color.club_ink_approved_text)
    private val headlineFace = pronto.headlineFace
    private val boldFace = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    private val portuguese = Locale.forLanguageTag("pt-BR")
    private val stripeTexture = (context.getDrawable(R.drawable.matchday_stripes) as BitmapDrawable).bitmap
    private val toolbar = row()
    private val page = column()
    private val scroll = ScrollView(context).apply {
        isFillViewport = true
        isSaveEnabled = false
        addView(page)
    }
    val root = column().apply {
        setBackgroundColor(ink)
        addView(toolbar, params())
        addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
    }

    fun show(screen: SparkScreen) {
        val signedIn = screen is SparkScreen.Today || screen == SparkScreen.Checking ||
            screen == SparkScreen.NoAccess || screen == SparkScreen.Offline ||
            screen == SparkScreen.ReadError || screen == SparkScreen.NoRoutine
        val dark = screen is SparkScreen.Today
        buildToolbar(signedIn)
        scroll.scrollTo(0, 0)
        page.removeAllViews()
        scroll.setBackgroundColor(if (dark) ink else paper)
        page.setPadding(0, 0, 0, dp(24))
        when (screen) {
            is SparkScreen.SignedOut -> login(screen)
            SparkScreen.SigningIn -> status(R.string.spark_signing_in, R.string.spark_sign_in_prompt, busy = true)
            SparkScreen.Checking -> status(R.string.spark_check_access, R.string.spark_check_access_details, busy = true)
            SparkScreen.NoAccess -> status(
                R.string.spark_no_access, R.string.spark_no_access_details, R.string.spark_switch_account, switchAccount,
            )
            SparkScreen.Offline -> status(R.string.spark_offline, R.string.spark_offline_details, R.string.spark_retry, refresh)
            SparkScreen.ReadError -> status(R.string.spark_read_error, R.string.spark_read_error_details, R.string.spark_retry, refresh)
            SparkScreen.NoRoutine -> status(R.string.spark_no_routine, R.string.spark_no_routine_details, R.string.spark_refresh, refresh)
            SparkScreen.Unconfigured -> status(R.string.spark_unconfigured, R.string.spark_unconfigured_details)
            is SparkScreen.Today -> today(screen.data)
        }
    }

    private fun buildToolbar(signedIn: Boolean) {
        toolbar.removeAllViews()
        toolbar.gravity = Gravity.CENTER_VERTICAL
        toolbar.minimumHeight = dp(60)
        toolbar.setBackgroundColor(Color.BLACK)
        toolbar.setPadding(dp(16), dp(5), dp(12), dp(5))
        toolbar.addView(icon(R.drawable.atletico_badge).apply {
            background = shape(goldPale, radius = 5)
            setPadding(dp(5), dp(5), dp(5), dp(5))
        }, LinearLayout.LayoutParams(dp(36), dp(36)).apply { marginEnd = dp(10) })
        toolbar.addView(column().apply {
            if (signedIn) addView(label(pronto.title, 14, paper, boldFace))
            addView(eyebrow(string(R.string.spark_staging), gold).apply { textSize = if (signedIn) 10f else 12f })
        }, LinearLayout.LayoutParams(0, -2, 1f))
        if (signedIn) toolbar.addView(action(R.string.spark_sign_out, signOut, panel, paper, inkRule))
    }

    private fun login(screen: SparkScreen.SignedOut) {
        masthead(pronto.title)
        val fields = body()
        fields.addView(label(string(R.string.spark_sign_in_prompt), 17, paperMuted))
        screen.message?.let { message ->
            fields.addView(label(string(message), 15, color(R.color.club_warning)).apply {
                accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            }, params(top = 14))
        }
        fields.addView(action(R.string.spark_sign_in, signIn, Color.WHITE, 0xFF1F1F1F.toInt(), 0xFF747775.toInt()).apply {
            isEnabled = screen.canSignIn
            setPaddingRelative(dp(12), dp(8), dp(12), dp(8))
            typeface = context.resources.getFont(R.font.google_sans)
            fontFeatureSettings = "kern"
            val google = context.getDrawable(R.drawable.spark_google_g)?.apply { setBounds(0, 0, dp(18), dp(18)) }
            compoundDrawablePadding = dp(10)
            setCompoundDrawablesRelative(google, null, null, null)
        }, params(top = 22, width = -2))
    }

    private fun status(title: Int, message: Int, buttonTitle: Int? = null, onAction: (() -> Unit)? = null, busy: Boolean = false) {
        masthead(string(title))
        val content = body()
        content.addView(label(string(message), 17, paperMuted).apply {
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        })
        if (busy) content.addView(ProgressBar(context).apply {
            indeterminateTintList = ColorStateList.valueOf(goldDark)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, LinearLayout.LayoutParams(dp(28), dp(28)).apply { topMargin = dp(18) })
        if (buttonTitle != null && onAction != null) {
            content.addView(action(buttonTitle, onAction, ink, paper, ink), params(top = 18, width = -2))
        }
    }

    private fun today(data: SparkToday) {
        for (block in pronto.blocks) {
            when (block.kind) {
                SparkPronto.Kind.MASTHEAD -> masthead(block.label.format(portuguese, data.childName), pronto.todayTitle)
                SparkPronto.Kind.BALANCE -> balance(block.label, data.starBalance)
                SparkPronto.Kind.TASKS -> taskList(block.label, data.tasks)
            }
        }
    }

    private fun balance(title: String, count: Int) {
        val score = column().apply {
            setBackgroundColor(panel)
            setPadding(dp(20), dp(14), dp(20), dp(15))
        }
        page.addView(score, params())
        score.addView(eyebrow(title, gold))
        score.addView(row().apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(icon(R.drawable.club_star, gold), LinearLayout.LayoutParams(dp(24), dp(24)).apply { marginEnd = dp(8) })
            addView(label(count.toString(), pronto.balanceSize, paper, headlineFace).apply {
                contentDescription = stars(count)
            })
        }, params(top = 2))
    }

    private fun taskList(title: String, tasks: List<SparkTask>) {
        val content = body()
        val heading = label(title, pronto.sectionSize, paper, headlineFace).apply { isAccessibilityHeading = true }
        content.addView(heading)
        if (tasks.isEmpty()) {
            content.addView(label(string(R.string.spark_no_tasks), 16, muted), params(top = 8))
        } else {
            val done = tasks.count { it.done }
            content.addView(label(string(R.string.spark_progress_description, done, tasks.size), 14, muted), params(top = 3))
            tasks.forEach { content.addView(taskRow(it), params(top = 8)) }
        }
        content.addView(action(R.string.spark_refresh, refresh, panel, paper, inkRule), params(top = 16, width = -2))
    }

    private fun taskRow(task: SparkTask) = row().apply {
        gravity = Gravity.CENTER_VERTICAL
        background = shape(if (task.done) approved else panel, inkRule, 5)
        minimumHeight = dp(69)
        setPadding(dp(12), dp(9), dp(12), dp(10))
        addView(icon(
            if (task.done) R.drawable.club_check else R.drawable.club_open,
            if (task.done) approvedText else muted,
        ), LinearLayout.LayoutParams(dp(22), dp(22)).apply { marginEnd = dp(10) })
        addView(column().apply {
            addView(label(task.name, 17, paper, boldFace))
            val status = string(if (task.done) R.string.spark_done else R.string.spark_pending)
            addView(label("$status · ${stars(task.stars)}", 14, if (task.done) approvedText else muted), params(top = 3))
        }, LinearLayout.LayoutParams(0, -2, 1f))
    }

    private fun masthead(title: String, tag: String? = null) {
        val titleView = label(title, pronto.headlineSize, paper, headlineFace).apply {
            isAccessibilityHeading = true
            setShadowLayer(dp(2).toFloat(), 0f, 0f, Color.BLACK)
        }
        val expand = titleView.paint.measureText(title) > dp(context.resources.configuration.screenWidthDp * 0.57f)
        page.addView(row().apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(156)
            setPadding(dp(20), dp(16), dp(18), dp(20))
            background = MatchdayCover(stripeTexture, dp(168), expand)
            addView(column().apply {
                tag?.let { addView(eyebrow(it, gold), params(bottom = 5)) }
                addView(titleView)
            }, LinearLayout.LayoutParams(0, -2, 3f))
            if (!expand) addView(View(context), LinearLayout.LayoutParams(0, 0, 2f))
        }, params())
    }

    private fun body() = column().also { content ->
        content.setPadding(dp(20), dp(22), dp(20), 0)
        page.addView(content, params())
    }

    private fun row() = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL }
    private fun column() = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    private fun params(top: Int = 0, bottom: Int = 0, width: Int = -1) = LinearLayout.LayoutParams(width, -2).apply {
        topMargin = dp(top)
        bottomMargin = dp(bottom)
    }

    private fun icon(asset: Int, tint: Int? = null) = ImageView(context).apply {
        setImageDrawable(context.getDrawable(asset)?.mutate()?.also { drawable -> tint?.let { DrawableCompat.setTint(drawable, it) } })
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    private fun eyebrow(value: String, color: Int) = label(value.uppercase(portuguese), 12, color, boldFace).apply {
        letterSpacing = 0.1f
    }

    private fun label(value: String, size: Int, color: Int, face: Typeface = Typeface.DEFAULT) = TextView(context).apply {
        text = value
        textSize = size.toFloat()
        typeface = face
        setTextColor(color)
        includeFontPadding = false
    }

    private fun action(title: Int, onClick: () -> Unit, fill: Int, text: Int, stroke: Int) = Button(context).apply {
        this.text = string(title)
        textSize = 14f
        typeface = boldFace
        isAllCaps = false
        minimumHeight = dp(48)
        minHeight = dp(48)
        minimumWidth = dp(48)
        minWidth = dp(48)
        setTextColor(text)
        setPadding(dp(13), dp(6), dp(13), dp(6))
        backgroundTintList = null
        background = RippleDrawable(ColorStateList.valueOf(0x30424242), shape(fill, stroke, 7), null)
        setOnClickListener { onClick() }
    }

    private fun shape(fill: Int, stroke: Int? = null, radius: Int = 0) = GradientDrawable().apply {
        setColor(fill)
        cornerRadius = dp(radius).toFloat()
        stroke?.let { setStroke(dp(1), it) }
    }

    private fun stars(count: Int) = context.resources.getQuantityString(R.plurals.spark_star_count, count, count)
    private fun string(id: Int, vararg values: Any) = context.getString(id, *values)
    private fun color(id: Int) = context.getColor(id)
    private fun dp(value: Int) = dp(value.toFloat())
    private fun dp(value: Float) = (value * context.resources.displayMetrics.density).roundToInt()
}
