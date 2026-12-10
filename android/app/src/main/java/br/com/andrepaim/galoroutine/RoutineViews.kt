package br.com.andrepaim.galoroutine

import android.app.AlertDialog
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.LayerDrawable
import android.graphics.drawable.RippleDrawable
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.AdapterView
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt

internal class RoutineViews(private val context: MainActivity) {
    private val ink = color(R.color.club_ink)
    private val night = color(R.color.club_night_ink)
    private val darkPanel = color(R.color.club_ink_panel)
    private val inkRule = color(R.color.club_ink_rule)
    private val inkPending = color(R.color.club_ink_pending)
    private val inkApproved = color(R.color.club_ink_approved)
    private val inkApprovedText = color(R.color.club_ink_approved_text)
    private val inkWarning = color(R.color.club_ink_warning)
    private val darkMuted = color(R.color.club_ink_muted)
    private val paper = color(R.color.club_paper)
    private val surface = color(R.color.club_paper_panel)
    private val border = color(R.color.club_paper_rule)
    private val muted = color(R.color.club_paper_muted)
    private val gold = color(R.color.club_gold)
    private val goldPale = color(R.color.club_gold_pale)
    private val goldDark = color(R.color.club_gold_dark)
    private val approved = color(R.color.club_approved)
    private val approvedPale = color(R.color.club_approved_pale)
    private val warning = color(R.color.club_warning)
    private val warningPale = color(R.color.club_warning_pale)
    private val portuguese = Locale.forLanguageTag("pt-BR")
    private val stackActions get() = context.resources.configuration.run {
        fontScale > 1.3f || screenWidthDp < 340
    }

    private val toolbar = row().apply {
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(52)
        setPadding(dp(12), dp(2), dp(8), dp(2))
        setBackgroundColor(ink)
        visibility = View.GONE
    }
    private val page = column()
    private val scroll = ScrollView(context).apply {
        isFillViewport = true
        clipToPadding = false
        addView(page)
    }
    private val navigation = row().apply {
        background = LayerDrawable(arrayOf(ColorDrawable(inkRule), ColorDrawable(ink))).apply {
            setLayerInsetTop(1, dp(1))
        }
        setPadding(dp(10), dp(4), dp(10), dp(5))
        visibility = View.GONE
    }
    private val indicator = ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal).apply {
        isIndeterminate = true
        indeterminateTintList = ColorStateList.valueOf(gold)
        visibility = View.GONE
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    val root = FrameLayout(context).apply {
        setBackgroundColor(ink)
        addView(column().apply {
            addView(toolbar, LinearLayout.LayoutParams(-1, -2))
            addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
            addView(navigation, LinearLayout.LayoutParams(-1, -2))
        }, FrameLayout.LayoutParams(-1, -1))
        addView(indicator, FrameLayout.LayoutParams(-1, dp(3), Gravity.TOP))
    }

    private var message: TextView? = null
    private var screen = ""
    private var rememberedScroll = 0

    fun begin(current: String) {
        rememberedScroll = if (current == screen) scroll.scrollY else 0
        screen = current
        toolbar.removeAllViews()
        toolbar.visibility = View.GONE
        navigation.removeAllViews()
        navigation.visibility = View.GONE
        page.removeAllViews()
        page.gravity = Gravity.TOP
        val underFloodlights = screen == "celebration" || screen == "news"
        root.setBackgroundColor(if (underFloodlights) night else ink)
        scroll.setBackgroundColor(when {
            underFloodlights -> night
            screen == "today" || screen == "rewards" -> ink
            else -> paper
        })
        page.setPadding(0, 0, 0, dp(if (screen == "celebration") 12 else 24))
        message = label("", 15, warning).apply {
            setPadding(dp(20), dp(12), dp(20), dp(12))
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            visibility = View.GONE
            page.addView(this)
        }
    }

    fun toolbar(
        title: String = string(R.string.club_brand),
        back: Pair<Int, () -> Unit>? = null,
        parent: (() -> Unit)? = null,
        options: List<Pair<Int, () -> Unit>> = emptyList()
    ) {
        toolbar.visibility = View.VISIBLE
        val child = screen == "today" || screen == "rewards"
        toolbar.setBackgroundColor(if (screen == "today") Color.BLACK else ink)
        if (back == null) {
            toolbar.addView(ImageView(context).apply {
                setImageResource(R.drawable.atletico_badge)
                setPadding(dp(4), dp(4), dp(4), dp(4))
                background = shape(if (child) goldPale else paper, radius = 5)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, LinearLayout.LayoutParams(dp(32), dp(32)).apply { marginStart = dp(8); marginEnd = dp(9) })
        } else {
            toolbar.addView(iconButton(R.drawable.club_back, back.first, back.second), toolbarIconParams())
        }
        val wordmark = if (child) eyebrow(string(R.string.club_brand_wordmark), paper) else label(title, 14, paper, bold = true)
        toolbar.addView(wordmark.apply { includeFontPadding = false }, LinearLayout.LayoutParams(0, -2, 1f))
        if (parent != null) {
            toolbar.addView(iconButton(R.drawable.club_family, R.string.club_open_parent, parent).apply {
                id = R.id.open_parent
            }, toolbarIconParams())
        }
        if (options.isNotEmpty()) {
            val overflow = iconButton(R.drawable.club_more, R.string.club_more) {}
            overflow.id = R.id.screen_options
            overflow.setOnClickListener { anchor ->
                PopupMenu(context, anchor).apply {
                    options.forEachIndexed { index, option -> menu.add(0, index, index, option.first) }
                    setOnMenuItemClickListener { item ->
                        options[item.itemId].second()
                        true
                    }
                    show()
                }
            }
            toolbar.addView(overflow, toolbarIconParams())
        }
    }

    fun mainNavigation(today: () -> Unit, rewards: () -> Unit, news: () -> Unit) {
        navigation.visibility = View.VISIBLE
        val destinations = listOf(
            destination(R.string.club_today, R.string.club_today, R.drawable.club_checklist, screen == "today", today),
            destination(R.string.club_rewards, R.string.club_rewards_title, R.drawable.club_prize, screen == "rewards", rewards),
            destination(R.string.club_news, R.string.club_news_title, R.drawable.club_news, screen == "news", news)
        )
        val availableWidth = dp(context.resources.configuration.screenWidthDp) - navigation.paddingLeft - navigation.paddingRight
        val equalWidth = availableWidth / destinations.size
        val labelWidths = destinations.map { button ->
            val label = button.paint.measureText(button.text.toString())
            (kotlin.math.ceil(label).toInt() + button.paddingLeft + button.paddingRight).coerceAtLeast(dp(48))
        }
        val stacked = labelWidths.sum() > availableWidth
        navigation.orientation = if (stacked) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
        val equal = labelWidths.all { it <= equalWidth }
        destinations.forEachIndexed { index, button ->
            val params = when {
                stacked -> LinearLayout.LayoutParams(-1, -2)
                equal -> LinearLayout.LayoutParams(0, -1, 1f)
                else -> LinearLayout.LayoutParams(labelWidths[index], -1, 1f)
            }
            navigation.addView(button, params)
        }
    }

    private fun destination(title: Int, description: Int, icon: Int, active: Boolean, action: () -> Unit): Button =
        button(string(title), action = action).apply {
            isSelected = active
            contentDescription = string(description)
            textSize = 13f
            minHeight = dp(62)
            minimumHeight = dp(62)
            setTextColor(if (active) gold else paper)
            background = ripple(if (active) darkPanel else ink, radius = 6, light = false)
            if (active) {
                foreground = shape(gold, radius = 1).apply { setSize(dp(26), dp(2)) }
                foregroundGravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            }
            setPadding(dp(5), dp(9), dp(5), dp(7))
            compoundDrawablePadding = dp(4)
            setCompoundDrawables(null, iconDrawable(icon, if (active) gold else darkMuted, 21), null, null)
        }

    fun loading(title: String) {
        begin("")
        page.addView(label(title, 18).apply { setPadding(dp(22), dp(28), dp(22), dp(22)) })
    }

    fun finish() {
        val position = rememberedScroll
        scroll.post { scroll.scrollTo(0, position) }
    }

    fun progress(visible: Boolean) {
        indicator.visibility = if (visible) View.VISIBLE else View.GONE
    }

    fun message(text: String?, offline: Boolean) {
        val content = text ?: if (offline) "Sem conexão · mostrando o que está salvo" else ""
        message?.apply {
            this.text = content
            setTextColor(if (text == null) goldDark else warning)
            setBackgroundColor(if (text == null) goldPale else warningPale)
            visibility = if (content.isBlank()) View.GONE else View.VISIBLE
        }
    }

    fun pair(title: String, origin: String, onPair: (String, String) -> Unit, openSetup: (String) -> Unit) {
        val page = screenContent(title)
        page.addView(label("Use o endereço da família e o código de um responsável.", 16, muted))
        val server = input("Endereço do servidor", origin, InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI)
        val code = input("Código de pareamento", "", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS).apply {
            filters = arrayOf(InputFilter.LengthFilter(24))
            id = R.id.pair_code
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
            isSaveEnabled = false
        }
        addInputWithLabel(page, "Endereço do servidor", server)
        page.addView(button("Obter código no site da família") { openSetup(server.text.toString()) })
        addInputWithLabel(page, "Código de pareamento", code)
        page.addView(button("Vincular aparelho", true) {
            onPair(server.text.toString(), code.text.toString().trim())
        }.apply { id = R.id.pair_device }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) })
    }

    private fun addInputWithLabel(fields: LinearLayout, title: String, field: View) {
        if (field.id == View.NO_ID) field.id = View.generateViewId()
        fields.addView(label(title, 14, muted, bold = true).apply {
            labelFor = field.id
            setPadding(0, dp(14), 0, 0)
        })
        fields.addView(field)
    }

    fun pairAnother(title: String, open: () -> Unit) {
        val page = screenContent(title)
        page.addView(label("Abra o site da família para gerar um código temporário.", 16, muted))
        page.addView(button("Abrir site da família", true, open))
    }

    fun pin(title: String, unlock: (String) -> Unit) {
        val page = screenContent(title)
        page.addView(label("Digite o PIN da família para revisar atividades e recompensas.", 16, muted))
        val pin = input("PIN da família", "", InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD)
            .apply {
                id = R.id.parent_pin
                importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
                isSaveEnabled = false
                filters = arrayOf(InputFilter.LengthFilter(ParentPin.MAX_LENGTH))
            }
        addInputWithLabel(page, "PIN da família", pin)
        page.addView(button("Desbloquear", true) { unlock(pin.text.toString()) }.apply { id = R.id.unlock_parent },
            LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) })
    }

    fun today(data: JSONObject?, onTask: (JSONObject, Boolean) -> Unit) {
        val tasks = data?.rows("tasks").orEmpty()
        cover(data)
        if (data != null) {
            val pending = tasks.filter { it.optString("status") == "pending" }.sumOf { it.optInt("starValue") }
            val completed = tasks.sentTaskCount()
            scoreboard(data.optInt("starBalance"), pending, completed, tasks.size)
        }

        val content = inset(16, top = 15)
        content.addView(sectionHeading(string(R.string.club_tasks), paper))
        if (data == null) {
            content.addView(note("As tarefas aparecem aqui assim que o aparelho sincronizar.", darkMuted))
            return
        }
        val canChangeTasks = canChangeTodayTasks(data)
        if (!isCurrentDate(data)) {
            content.addView(note("Mostrando o último dia salvo. Atualize para registrar novas tarefas.", inkWarning))
        } else if (!canChangeTasks) {
            content.addView(note("Você pode registrar tarefas quando um período estiver aberto.", darkMuted))
        }
        if (tasks.isEmpty()) content.addView(note("Nenhuma tarefa para este dia.", darkMuted))
        tasks.forEach { task -> taskRow(content, task, canChangeTasks, onTask) }
    }

    private fun cover(data: JSONObject?) {
        val name = data?.text("childName")?.takeIf(String::isNotBlank)
        val greeting = display(name?.let { string(R.string.club_greeting, it) } ?: string(R.string.club_today), 54, paper).apply {
            id = R.id.screen_title
            setShadowLayer(dp(2).toFloat(), 0f, 0f, Color.BLACK)
        }
        val width = dp(context.resources.configuration.screenWidthDp) - dp(32)
        val expandCopy = greeting.paint.measureText(greeting.text.toString()) > width * 0.6f ||
            context.resources.configuration.fontScale > 1.3f && context.resources.configuration.screenWidthDp < 360
        val hero = row().apply {
            val bitmap = (context.getDrawable(R.drawable.matchday_stripes) as BitmapDrawable).bitmap
            background = MatchdayCover(bitmap, dp(168), expandCopy)
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(168)
            setPadding(dp(20), dp(13), dp(12), dp(18))
        }
        page.addView(hero)
        val copy = column()
        hero.addView(copy, LinearLayout.LayoutParams(0, -2, 3f))
        if (!expandCopy) hero.addView(View(context), LinearLayout.LayoutParams(0, 0, 2f))
        val date = longDate(data?.text("date"))
        if (date.isNotEmpty()) copy.addView(eyebrow(date, gold).apply { setPadding(0, 0, 0, dp(6)) })
        copy.addView(greeting)
    }

    private fun scoreboard(balance: Int, pending: Int, completed: Int, total: Int) {
        val vertical = stackActions && total > 0
        val score = (if (vertical) column() else row()).apply {
            setBackgroundColor(darkPanel)
            setPadding(dp(7), dp(2), dp(7), dp(3))
        }
        page.addView(score, LinearLayout.LayoutParams(-1, -2))

        val stars = column().apply { setPadding(dp(13), dp(10), dp(10), dp(11)) }
        score.addView(stars, scoreColumn(vertical, total > 0))
        stars.addView(eyebrow(string(R.string.club_star_balance), gold).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        })
        stars.addView(balanceValue(balance, 38).apply { setPadding(0, dp(2), 0, 0) })
        if (pending > 0) stars.addView(label(string(R.string.club_pending_stars, pending), 12, gold, bold = true))

        if (total > 0) {
            score.addView(View(context).apply {
                setBackgroundColor(inkRule)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, if (vertical) LinearLayout.LayoutParams(-1, dp(1)) else LinearLayout.LayoutParams(dp(1), -1))
            val progress = column().apply { setPadding(dp(13), dp(10), dp(13), dp(13)) }
            score.addView(progress, scoreColumn(vertical, true))
            progress.addView(eyebrow(string(R.string.club_task_progress), gold).apply {
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            })
            progress.addView(display(string(R.string.club_task_fraction, completed, total), 38, paper).apply {
                includeFontPadding = false
                isAccessibilityHeading = false
                contentDescription = string(R.string.club_task_count, completed, total)
                setPadding(0, dp(2), 0, 0)
            })
            progress.addView(progressTrack(completed, total, inkApprovedText, inkRule), LinearLayout.LayoutParams(-1, dp(4)).apply {
                topMargin = dp(5)
            })
        }
    }

    private fun scoreColumn(vertical: Boolean, hasProgress: Boolean) = if (vertical || !hasProgress) {
        LinearLayout.LayoutParams(-1, -2)
    } else {
        LinearLayout.LayoutParams(0, -2, 1f)
    }

    private fun balanceValue(balance: Int, size: Int) = row().apply {
        gravity = Gravity.CENTER_VERTICAL
        addView(icon(R.drawable.club_star, gold), LinearLayout.LayoutParams(dp(23), dp(23)).apply {
            marginEnd = dp(5)
        })
        addView(display(balance.toString(), size, paper).apply {
            id = R.id.star_balance
            contentDescription = balanceDescription(balance)
            isAccessibilityHeading = false
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
        })
    }

    private fun taskRow(
        content: LinearLayout, task: JSONObject, canChange: Boolean, onTask: (JSONObject, Boolean) -> Unit
    ) {
        val status = task.optString("status")
        val name = task.getString("name")
        val done = status == "approved"
        val pending = status == "pending"
        val rejected = status == "rejected"
        val complete = canChange && (status == "available" || rejected)
        val taskRow = row().apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(69)
            setPadding(dp(13), dp(7), dp(8), dp(7))
            val fill = when {
                done -> inkApproved
                pending -> inkPending
                else -> darkPanel
            }
            val panel = ruledPanel(fill, inkRule)
            background = if (complete) RippleDrawable(ColorStateList.valueOf(0x2AFFFFFF), panel, null) else panel
            if (complete) {
                // The named button exposes the same action to keyboard and screen-reader users.
                setOnClickListener { onTask(task, false) }
                isFocusable = false
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }
        }
        content.addView(taskRow, cardParams())
        val mark = when {
            done -> icon(R.drawable.club_check, inkApprovedText, 3)
            pending -> icon(R.drawable.club_clock, gold, 3)
            else -> icon(R.drawable.club_open, if (rejected) inkWarning else darkMuted, 3)
        }
        val markSize = dp(27)
        taskRow.addView(mark, LinearLayout.LayoutParams(markSize, markSize).apply { marginEnd = dp(9) })
        val detail = column()
        taskRow.addView(detail, LinearLayout.LayoutParams(0, -2, 1f))
        detail.addView(label(name, 17, paper, bold = true))
        val times = listOfNotNull(task.text("startTime"), task.text("endTime")).filter(String::isNotBlank)
        val stars = starChip(task.optInt("starValue"), onInk = true)
        if (times.isNotEmpty()) {
            val metadata = if (stackActions) column() else row().apply { gravity = Gravity.CENTER_VERTICAL }
            metadata.addView(label(times.joinToString(" – "), 13, darkMuted))
            metadata.addView(stars, LinearLayout.LayoutParams(-2, -2).apply {
                if (stackActions) topMargin = dp(2) else marginStart = dp(7)
            })
            detail.addView(metadata)
        } else {
            detail.addView(stars, LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(2) })
        }
        task.text("description")?.takeIf(String::isNotBlank)?.let { detail.addView(label(it, 13, darkMuted)) }
        when {
            done -> detail.addView(label("Aprovada", 13, inkApprovedText, bold = true))
            pending -> detail.addView(label(
                if (task.optBoolean("queued")) "Aguardando sincronização" else "Aguardando revisão", 13, gold, bold = true
            ))
            rejected -> {
                detail.addView(label("Precisa refazer", 13, inkWarning, bold = true))
                task.optJSONObject("completion")?.text("rejectionReason")?.takeIf(String::isNotBlank)?.let {
                    detail.addView(label(it, 14, darkMuted))
                }
            }
        }

        if (complete || (pending && canChange)) {
            val actionText = when {
                rejected -> "Concluir de novo"
                pending -> "Desfazer"
                else -> "Concluir"
            }
            val action = taskButton(actionText, name) { onTask(task, pending) }.apply {
                setTextColor(if (pending) paper else ink)
                textSize = 14f
                val fill = if (pending) Color.TRANSPARENT else gold
                val line = if (pending) inkRule else null
                background = InsetDrawable(ripple(fill, radius = 18, light = pending, line = line), 0, dp(6), 0, dp(6))
                setPadding(dp(10), dp(3), dp(10), dp(3))
            }
            val below = stackActions || rejected
            val controls = if (below) detail else taskRow
            controls.addView(action, LinearLayout.LayoutParams(-2, -2).apply {
                if (!below) marginStart = dp(6)
            })
        }
    }

    fun newsLoading(title: String) {
        val content = inset(24)
        content.addView(display(title, 36, paper))
        content.addView(note("Carregando manchete…", darkMuted))
    }

    fun newsLink(open: () -> Unit) {
        inset(22, top = 8).addView(button(string(R.string.club_read_news), true, open).apply {
            setCompoundDrawables(null, null, iconDrawable(R.drawable.club_external, ink, 20), null)
            compoundDrawablePadding = dp(8)
        }, LinearLayout.LayoutParams(-1, -2))
    }

    fun replayGoal(replay: () -> Unit) {
        val bar = row().apply { gravity = Gravity.CENTER }
        page.addView(bar, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) })
        bar.addView(button(string(R.string.club_replay_goal), action = replay).apply {
            setTextColor(paper)
            background = ripple(night, radius = 20, light = false)
            setCompoundDrawables(iconDrawable(R.drawable.club_replay, gold, 18), null, null, null)
            compoundDrawablePadding = dp(8)
        })
    }

    fun showGoal(playback: GoalPlayback?, onImpact: (Boolean) -> Unit) {
        val height = context.resources.configuration.run {
            when {
                screenHeightDp < 460 -> 140
                fontScale > 1.3f -> 184
                screenHeightDp < 720 -> 240
                else -> 286
            }
        }
        page.addView(GoalScene(context, playback, onImpact = onImpact), LinearLayout.LayoutParams(-1, dp(height)))
    }

    fun showProntoCard(card: View) {
        page.addView(card, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }

    fun familyNavigation(navigate: (String) -> Unit) {
        val tabs = row().apply {
            setPadding(dp(14), dp(9), dp(14), dp(9))
            setBackgroundColor(surface)
        }
        val destinations = listOf("review" to R.string.club_reviews, "manage" to R.string.club_manage,
            "periods" to R.string.club_periods)
        destinations.forEach { (route, title) ->
            val selected = screen == route
            tabs.addView(button(string(title)) { if (!selected) navigate(route) }.apply {
                isSelected = selected
                if (route == "manage") contentDescription = string(R.string.club_manage_description)
                textSize = 14f
                setTextColor(if (selected) paper else ink)
                background = ripple(if (selected) ink else surface, radius = 6, light = !selected)
                if (selected) {
                    foreground = shape(gold, radius = 1).apply { setSize(dp(22), dp(2)) }
                    foregroundGravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
                }
                setPadding(dp(3), dp(5), dp(3), dp(5))
            }, LinearLayout.LayoutParams(0, -1, 1f).apply { marginStart = dp(2); marginEnd = dp(2) })
        }
        page.addView(tabs)
        page.addView(View(context).apply { setBackgroundColor(border) }, LinearLayout.LayoutParams(-1, dp(1)))
    }

    fun review(
        title: String, data: JSONObject?, manage: () -> Unit, completed: (JSONObject, Boolean) -> Unit,
        redemption: (JSONObject, Boolean) -> Unit, viewProofPhoto: (JSONObject) -> Unit
    ) {
        val content = screenContent(title)
        val tasks = data?.rows("completions").orEmpty()
        val requests = data?.rows("redemptions").orEmpty()
        val day = data?.optJSONObject("dayOverview")
        val tasksToday = day?.rows("tasks").orEmpty()
        if (day != null) {
            val approvedCount = tasksToday.count { it.optString("status") == "approved" }
            content.addView(sectionHeading("Hoje · ${day.optString("childName")}"))
            panel(content).apply {
                addView(heading("${day.optInt("starBalance")} ★ disponíveis", 20))
                addView(label("$approvedCount de ${tasksToday.size} aprovadas hoje", 15, muted))
                if (tasksToday.isEmpty()) {
                    addView(note("Nenhuma tarefa programada para hoje."))
                    actionGroup(this, button("Gerenciar tarefas", action = manage))
                }
            }
        }
        if (data == null) content.addView(note("Carregando revisões…"))
        if (data != null && tasks.isEmpty() && requests.isEmpty()) {
            panel(content, approvedPale).addView(label("Tudo em dia por aqui.", 17, approved, bold = true))
        }
        if (tasks.isNotEmpty()) content.addView(sectionHeading("Aguardando aprovação"))
        tasks.forEach { task ->
            val item = panel(content)
            val name = task.optString("taskName")
            item.addView(heading(name, 19))
            item.addView(label("${task.optInt("taskStarValue")} ★ · ${date(task.text("date"))}", 14, muted))
            task.text("proofNote")?.takeIf(String::isNotBlank)?.let { note ->
                item.addView(label("Nota do comprovante", 14, ink, bold = true).apply { setPadding(0, dp(8), 0, 0) })
                item.addView(label(note, 15, muted))
            }
            if (task.optBoolean("hasProofPhoto")) {
                item.addView(taskButton("Ver foto do comprovante", name) { viewProofPhoto(task) },
                    LinearLayout.LayoutParams(-2, -2))
            }
            actionGroup(item, taskButton("Aprovar", name, true) { completed(task, true) },
                taskButton("Recusar", name) { completed(task, false) })
        }
        if (requests.isNotEmpty()) content.addView(sectionHeading("Pedidos de prêmios"))
        requests.forEach { request ->
            val item = panel(content)
            val name = request.optString("rewardName")
            item.addView(heading(name, 19))
            item.addView(label(string(R.string.club_item_stars,
                request.optInt("starCost", request.optInt("rewardStarCost"))), 14, muted))
            actionGroup(item, taskButton("Entregar", name, true) { redemption(request, true) },
                taskButton("Recusar", name) { redemption(request, false) })
        }
        if (tasksToday.isNotEmpty()) content.addView(sectionHeading("Tarefas de hoje"))
        tasksToday.forEach { task ->
            val status = when (task.optString("status")) {
                "approved" -> "Aprovada"
                "pending" -> "Aguardando revisão"
                "rejected" -> "Precisa refazer"
                else -> "Disponível"
            }
            val item = panel(content)
            item.addView(heading(task.getString("name"), 17))
            item.addView(label("$status · ${task.optInt("starValue")} ★", 14, muted))
        }
    }

    fun manage(
        title: String, tasks: List<JSONObject>?, rewards: List<JSONObject>?, suggestions: List<JSONObject>, zone: ZoneId,
        edit: (JSONObject?, Boolean) -> Unit, remove: (JSONObject, Boolean) -> Unit, addSuggestion: (JSONObject) -> Unit, createDefaults: () -> Unit
    ) {
        val content = screenContent(title)
        sectionAction(content, "Tarefas", "Nova tarefa") { edit(null, false) }
        tasks?.forEach { manageRow(content, it, false, edit, remove) }
        sectionAction(content, "Prêmios", "Nova recompensa") { edit(null, true) }
        rewards?.forEach { manageRow(content, it, true, edit, remove) }
        val activeRewards = rewards.orEmpty().filter { it.optBoolean("isActive", true) }
        if (rewards != null && activeRewards.isEmpty()) {
            content.addView(button("Criar prêmios padrão", action = createDefaults))
        }
        val saved = activeRewards.map { it.optString("name") }.toSet()
        val today = LocalDate.now(zone).toString()
        val available = suggestions.filter { suggestion ->
            (suggestion.text("expiresAt") ?: "9999-12-31").take(10) >= today
        }
        if (available.isNotEmpty()) content.addView(sectionHeading("Sugestões do Galo").apply {
            setPadding(0, dp(18), 0, 0)
        })
        available.forEach { suggestion ->
            val card = panel(content)
            val name = suggestion.getString("name")
            card.addView(heading(name, 18))
            val match = listOfNotNull(suggestion.text("competition"), suggestion.text("matchDate")?.let(::date), suggestion.text("matchTime"))
            card.addView(label((match + string(R.string.club_item_stars, suggestion.optInt("starCost"))).joinToString(" · "),
                15, goldDark))
            if (name in saved) card.addView(label("Adicionado ao catálogo", 14, approved, bold = true))
            else actionGroup(card, taskButton("Adicionar", name, true) { addSuggestion(suggestion) })
        }
        if (tasks != null && rewards != null) {
            val activeTasks = tasks.filter { it.optBoolean("isActive", true) }
            content.addView(sectionHeading("Resumo da rotina"))
            panel(content).apply {
                addView(heading("${activeTasks.size} tarefas ativas · ${activeRewards.size} prêmios ativos", 17))
                addView(label("${activeTasks.sumOf { it.optInt("starValue") }} ★ nas tarefas ativas", 15, muted))
            }
        }
    }

    private fun manageRow(
        content: LinearLayout, item: JSONObject, reward: Boolean,
        edit: (JSONObject?, Boolean) -> Unit, remove: (JSONObject, Boolean) -> Unit
    ) {
        val card = panel(content)
        val name = item.optString("name")
        val active = item.optBoolean("isActive", true)
        val stars = item.optInt(if (reward) "starCost" else "starValue")
        val details = if (active) string(R.string.club_item_stars, stars) else "$stars ★ · Inativa"
        itemTitle(card, name, details, item.text("icon"), if (reward) R.drawable.club_prize else R.drawable.club_checklist)
        val editButton = taskButton("Editar", name) { edit(item, reward) }.apply {
            setTextColor(goldDark)
        }
        if (!reward || active) {
            val removeButton = taskButton("Remover", name) { remove(item, reward) }.apply {
                setTextColor(warning)
            }
            actionGroup(card, editButton, removeButton)
        } else {
            actionGroup(card, editButton)
        }
    }

    fun periods(
        title: String, items: List<JSONObject>?, settings: JSONObject?, zone: ZoneId, close: (JSONObject) -> Unit,
        edit: () -> Unit, start: () -> Unit
    ) {
        val content = screenContent(title)
        if (settings != null) content.addView(button("Configurar períodos", action = edit), LinearLayout.LayoutParams(-2, -2))
        if (items == null) content.addView(note("Carregando períodos…"))
        if (items?.isEmpty() == true) content.addView(note("Nenhum período registrado."))
        if (items != null && settings?.optBoolean("autoRollPeriods", true) == false) {
            val today = LocalDate.now(zone)
            when (val next = nextManualPeriodStart(items, today, zone)) {
                null -> Unit
                today -> content.addView(button("Iniciar período", true, start), LinearLayout.LayoutParams(-2, -2))
                else -> {
                    val formatted = next.format(DateTimeFormatter.ofPattern("d 'de' MMMM 'de' uuuu", portuguese))
                    content.addView(note("Você pode iniciar o próximo período em $formatted."))
                }
            }
        }
        items?.forEach { period ->
            val active = period.optString("status") == "active"
            val card = panel(content, if (active) goldPale else surface)
            card.addView(heading(if (active) "Em andamento" else "Encerrado", 20))
            val dateStart = date(periodStart(period, zone)?.toString())
            val dateEnd = date(periodEnd(period, zone)?.toString())
            card.addView(label("$dateStart – $dateEnd", 15, muted))
            val earned = period.optInt("starsEarned")
            val budget = period.optInt("starBudget")
            card.addView(label("$earned de $budget ★ possíveis no período", 15, goldDark, bold = true))
            if (budget > 0 && period.has("rewardTarget")) {
                card.addView(label("Meta para recompensa: ${period.optInt("rewardTarget")} ★", 15, muted))
            }
            if (active && budget > 0) card.addView(progressTrack(earned, budget), LinearLayout.LayoutParams(-1, dp(5)).apply {
                topMargin = dp(8)
                bottomMargin = dp(8)
            })
            if (period.optInt("starsPending") > 0) {
                card.addView(label(string(R.string.club_pending_stars, period.optInt("starsPending")), 14, muted))
            }
            if (active) {
                actionGroup(card, button("Encerrar período", action = { close(period) }))
            } else {
                val outcome = period.text("outcome")
                val title = when (outcome) {
                    "reward" -> "Meta alcançada"
                    "penalty" -> "Abaixo do limite de estrelas"
                    else -> "Período encerrado"
                }
                card.addView(label(title, 15, if (outcome == "reward") approved else muted, bold = true))
                val thresholds = period.optJSONObject("thresholds")
                val message = when (outcome) {
                    "reward" -> thresholds?.text("rewardDescription")
                    "penalty" -> thresholds?.text("penaltyDescription")
                    else -> null
                }
                if (!message.isNullOrBlank()) card.addView(label(message, 15, ink))
            }
        }
    }

    fun rewards(title: String, data: JSONObject?, redeem: (JSONObject) -> Unit, openLedger: () -> Unit) {
        val content = inset(16, top = 16)
        content.addView(display(title, 47, paper).apply {
            id = R.id.screen_title
            setPadding(0, 0, 0, dp(11))
        })
        val balance = data?.optInt("starBalance") ?: 0
        if (data != null) {
            val receipt = row().apply {
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(13), dp(7), dp(13), dp(7))
                background = ruledPanel(darkPanel, inkRule)
            }
            content.addView(receipt)
            receipt.addView(balanceValue(balance, 38), LinearLayout.LayoutParams(-2, -2).apply {
                marginStart = dp(5)
                marginEnd = dp(11)
            })
            receipt.addView(eyebrow(string(R.string.club_star_balance), gold).apply {
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, LinearLayout.LayoutParams(0, -2, 1f))
        }
        content.addView(button(string(R.string.club_ledger_title), action = openLedger).apply {
            setTextColor(gold)
        }, LinearLayout.LayoutParams(-2, -2))
        val rewards = data?.rows("rewards").orEmpty().filter { it.optBoolean("isActive", true) }
        if (data == null) content.addView(note("Carregando recompensas…", darkMuted))
        if (data != null && rewards.isEmpty()) content.addView(note("Nenhuma recompensa disponível.", darkMuted))
        if (rewards.isNotEmpty()) content.addView(sectionHeading(string(R.string.club_rewards_section), paper).apply {
            setPadding(0, dp(16), 0, 0)
        })
        val previous = data?.rows("redemptions").orEmpty()
        val waiting = previous.filter { it.optString("status") == "pending" }.map { it.optString("rewardId") }.toSet()
        rewards.forEach { reward -> rewardRow(content, reward, balance, reward.optString("id") in waiting, redeem) }
        if (previous.isNotEmpty()) {
            content.addView(sectionHeading("Meus pedidos", paper).apply { setPadding(0, dp(16), 0, 0) })
            previous.forEach { entry ->
                val status = when (entry.optString("status")) {
                    "fulfilled", "approved" -> "Entregue" to inkApprovedText
                    "rejected", "cancelled" -> "Recusado" to inkWarning
                    else -> "Aguardando responsável" to gold
                }
                val item = catalogueRow(content)
                itemTitle(item, entry.optString("rewardName"), null, null, R.drawable.club_prize, onInk = true)
                item.addView(label(status.first, 14, status.second).apply { setPadding(0, dp(5), 0, 0) })
            }
        }
    }

    private fun rewardRow(parent: LinearLayout, reward: JSONObject, balance: Int, pending: Boolean, redeem: (JSONObject) -> Unit) {
        val below = stackActions
        val name = reward.getString("name")
        val cost = reward.optInt("starCost")
        val available = reward.optString("availability") != "limited" || reward.optInt("quantity") > 0
        val card = (if (below) column() else row().apply { gravity = Gravity.CENTER_VERTICAL }).apply {
            background = ruledPanel(darkPanel, inkRule)
        }
        parent.addView(card, cardParams())

        val detail = column().apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(14), dp(10), dp(10), dp(10))
        }
        card.addView(detail, if (below) LinearLayout.LayoutParams(-1, -2) else LinearLayout.LayoutParams(0, -2, 1f))
        itemTitle(detail, name, reward.text("description"), null, R.drawable.club_prize, onInk = true)

        val price = (if (below) row() else column()).apply {
            gravity = if (below) Gravity.CENTER_VERTICAL else Gravity.CENTER
            setPadding(dp(11), dp(8), dp(11), dp(8))
        }
        card.addView(View(context).apply {
            setBackgroundColor(inkRule)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, if (below) LinearLayout.LayoutParams(-1, dp(1)) else LinearLayout.LayoutParams(dp(1), -1))
        card.addView(price, LinearLayout.LayoutParams(if (below) -1 else dp(100), -2))
        price.addView(display(string(R.string.club_item_stars, cost), 28, gold).apply {
            isAccessibilityHeading = false
        }, LinearLayout.LayoutParams(-2, -2).apply { if (below) marginEnd = dp(9) })

        if (available && cost <= balance && !pending) {
            val action = if (reward.optBoolean("requiresApproval", true)) "Pedir" else "Resgatar"
            price.addView(taskButton(action, name) { redeem(reward) }.apply {
                setTextColor(gold)
                background = InsetDrawable(ripple(Color.TRANSPARENT, radius = 5, line = gold), 0, dp(6), 0, dp(6))
                setPadding(dp(9), dp(3), dp(9), dp(3))
            })
        } else {
            price.addView(label(if (pending) "Pedido enviado" else if (available) "Saldo insuficiente" else "Esgotada", 13, darkMuted, bold = true).apply {
                gravity = if (below) Gravity.START else Gravity.CENTER
                setPadding(0, dp(4), 0, 0)
            }, if (below) LinearLayout.LayoutParams(0, -2, 1f) else LinearLayout.LayoutParams(-1, -2))
        }
    }

    private fun catalogueRow(parent: LinearLayout) = column().apply {
        background = ruledPanel(darkPanel, inkRule)
        setPadding(dp(14), dp(9), dp(10), dp(9))
        parent.addView(this, cardParams())
    }

    fun confirm(title: String, body: String, action: String, onAccept: () -> Unit): AlertDialog =
        AlertDialog.Builder(context).setTitle(title).setMessage(body).setNegativeButton("Cancelar", null)
            .setPositiveButton(action) { _, _ -> onAccept() }.show()

    fun reasonDialog(title: String, onAccept: (String?) -> Unit): AlertDialog {
        val panel = dialogFields()
        val reason = dialogInput(panel, "Motivo (opcional)", "", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES)
        return AlertDialog.Builder(context).setTitle(title).setView(panel).setNegativeButton("Cancelar", null)
            .setPositiveButton("Recusar") { _, _ -> onAccept(reason.text.toString().trim().ifBlank { null }) }.show()
    }

    fun itemDialog(item: JSONObject?, reward: Boolean, save: (JSONObject) -> Unit): AlertDialog {
        val fields = dialogFields()
        val name = dialogInput(fields, "Nome", item?.text("name"))
        val description = dialogInput(fields, "Descrição", item?.text("description"))
        val icon = dialogInput(fields, "Ícone (emoji)", item?.text("icon"))
        val starsKey = if (reward) "starCost" else "starValue"
        val stars = dialogInput(fields, "Estrelas", item?.optInt(starsKey, 1)?.toString() ?: "1", InputType.TYPE_CLASS_NUMBER)
        val active = check(fields, "Ativa", item?.optBoolean("isActive", true) != false)
        val additional = if (reward) rewardEditor(fields, item) else taskEditor(fields, item)
        val scroll = ScrollView(context).apply { addView(fields) }
        val dialog = AlertDialog.Builder(context)
            .setTitle(if (reward) "Recompensa" else "Tarefa").setView(scroll)
            .setNegativeButton("Cancelar", null).setPositiveButton("Salvar", null).create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val title = name.text.toString().trim()
                val starCount = stars.text.toString().toIntOrNull()
                if (title.isBlank()) {
                    name.error = "Digite um nome."
                    return@setOnClickListener
                }
                if (starCount == null || starCount < 1) {
                    stars.error = "Digite uma quantidade positiva."
                    return@setOnClickListener
                }
                val values = additional() ?: return@setOnClickListener
                values.put("name", title).put("description", description.text.toString().trim())
                    .put("icon", icon.text.toString().trim()).put(starsKey, starCount)
                    .put("isActive", active.isChecked)
                dialog.dismiss()
                save(values)
            }
        }
        dialog.show()
        return dialog
    }

    fun periodSettings(settings: JSONObject, save: (JSONObject) -> Unit): AlertDialog {
        val fields = dialogFields()
        val kinds = listOf("weekly" to "Semanal", "biweekly" to "Quinzenal",
            "monthly" to "Mensal", "custom" to "Personalizado")
        val days = listOf("Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado")
        val currentKind = kinds.indexOfFirst { it.first == settings.optString("periodType") }.coerceAtLeast(0)
        val selection = option(fields, "Duração", kinds.map { it.second }, currentKind)
        val firstDay = option(fields, "Dia de início semanal", days, settings.optInt("periodStartDay").coerceIn(0, 6))
        val customFields = column().also(fields::addView)
        val customDays = dialogInput(customFields, "Dias no período personalizado",
            settings.optInt("customPeriodDays", 14).toString(), InputType.TYPE_CLASS_NUMBER)
        fun showCustomDays(position: Int) {
            customFields.visibility = if (kinds.getOrNull(position)?.first == "custom") View.VISIBLE else View.GONE
        }
        showCustomDays(currentKind)
        selection.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) {
                showCustomDays(position)
            }

            override fun onNothingSelected(parent: AdapterView<*>?) = showCustomDays(-1)
        }
        val reward = dialogInput(fields, "Meta para recompensa (%)",
            settings.optInt("rewardThresholdPercent", 80).toString(), InputType.TYPE_CLASS_NUMBER)
        val penalty = dialogInput(fields, "Limite inferior (%)",
            settings.optInt("penaltyThresholdPercent", 50).toString(), InputType.TYPE_CLASS_NUMBER)
        val rewardText = dialogInput(fields, "Mensagem ao alcançar a meta", settings.text("rewardDescription"))
        val penaltyText = dialogInput(fields, "Mensagem abaixo do limite", settings.text("penaltyDescription"))
        val next = check(fields, "Abrir novo período automaticamente", settings.optBoolean("autoRollPeriods", true))
        val dialog = AlertDialog.Builder(context).setTitle("Configurar períodos")
            .setView(ScrollView(context).apply { addView(fields) })
            .setNegativeButton("Cancelar", null).setPositiveButton("Salvar", null).create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val type = kinds[selection.selectedItemPosition].first
                val duration = customDays.text.toString().toIntOrNull()
                val rewardValue = reward.text.toString().toIntOrNull()
                val penaltyValue = penalty.text.toString().toIntOrNull()
                if (type == "custom" && (duration == null || duration !in 1..365)) {
                    customDays.error = "Use entre 1 e 365 dias."
                    return@setOnClickListener
                }
                if (rewardValue == null || rewardValue !in 0..100) {
                    reward.error = "Use um percentual de 0 a 100."
                    return@setOnClickListener
                }
                if (penaltyValue == null || penaltyValue !in 0..rewardValue) {
                    penalty.error = "Use um valor entre 0 e a meta para recompensa."
                    return@setOnClickListener
                }
                val values = jsonObject(
                    "periodType" to type, "periodStartDay" to firstDay.selectedItemPosition,
                    "customPeriodDays" to (duration?.takeIf { it in 1..365 } ?: 14),
                    "rewardThresholdPercent" to rewardValue, "penaltyThresholdPercent" to penaltyValue,
                    "rewardDescription" to rewardText.text.toString().trim(),
                    "penaltyDescription" to penaltyText.text.toString().trim(), "autoRollPeriods" to next.isChecked
                )
                dialog.dismiss()
                save(values)
            }
        }
        dialog.show()
        return dialog
    }

    private fun option(fields: LinearLayout, title: String, labels: List<String>, selected: Int): android.widget.Spinner {
        val spinner = android.widget.Spinner(context).apply {
            id = View.generateViewId()
            minimumHeight = dp(48)
            adapter = android.widget.ArrayAdapter(context, android.R.layout.simple_spinner_dropdown_item, labels)
            setSelection(selected)
        }
        addInputWithLabel(fields, title, spinner)
        return spinner
    }

    private fun rewardEditor(fields: LinearLayout, item: JSONObject?): () -> JSONObject? {
        val limited = check(fields, "Quantidade limitada", item?.optString("availability") == "limited")
        val quantityFields = column().also(fields::addView)
        val quantity = dialogInput(quantityFields, "Quantidade", item?.text("quantity"), InputType.TYPE_CLASS_NUMBER)
        quantityFields.visibility = if (limited.isChecked) View.VISIBLE else View.GONE
        limited.setOnCheckedChangeListener { _, checked ->
            quantityFields.visibility = if (checked) View.VISIBLE else View.GONE
        }
        val approval = check(fields, "Exige aprovação", item?.optBoolean("requiresApproval", true) != false)
        return read@{
            val count = quantity.text.toString().toIntOrNull()
            if (limited.isChecked && (count == null || count < 0)) {
                quantity.error = "Digite a quantidade disponível."
                return@read null
            }
            jsonObject("availability" to if (limited.isChecked) "limited" else "unlimited",
                "quantity" to count?.takeIf { limited.isChecked }, "requiresApproval" to approval.isChecked)
        }
    }

    private fun taskEditor(fields: LinearLayout, item: JSONObject?): () -> JSONObject? {
        val start = dialogInput(fields, "Horário inicial (HH:mm)", item?.text("startTime"))
        val end = dialogInput(fields, "Horário final (HH:mm)", item?.text("endTime"))
        val category = dialogInput(fields, "Categoria", item?.text("category"))
        val proof = check(fields, "Requer comprovante (foto/nota)", item?.optBoolean("requiresProof") == true)
        val recurrence = item?.optJSONObject("recurrence")
        val type = recurrence?.optString("type") ?: "daily"
        val repeat = android.widget.RadioGroup(context)
        val types = listOf("daily" to "Todos os dias", "specific_days" to "Dias da semana", "once" to "Uma vez")
        val recurrenceButtons = types.associate { (key, title) ->
            val button = android.widget.RadioButton(context).apply {
                id = View.generateViewId()
                text = title
                minHeight = dp(48)
            }
            repeat.addView(button)
            key to button.id
        }
        repeat.check(recurrenceButtons[type] ?: recurrenceButtons.getValue("daily"))
        addInputWithLabel(fields, "Repetição", repeat)
        val weekdayFields = column().also(fields::addView)
        val specificDays = recurrenceButtons.getValue("specific_days")
        weekdayFields.visibility = if (repeat.checkedRadioButtonId == specificDays) View.VISIBLE else View.GONE
        repeat.setOnCheckedChangeListener { _, id ->
            weekdayFields.visibility = if (id == specificDays) View.VISIBLE else View.GONE
        }
        val configured = recurrence?.optJSONArray("days")
        val days = listOf("Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado").mapIndexed { index, day ->
            check(weekdayFields, day, configured != null && (0 until configured.length()).any { configured.optInt(it) == index })
        }
        return read@{
            val times = listOf(start, end)
            for (input in times) {
                val time = input.text.toString().trim()
                if (time.isNotBlank() && !Regex("(?:[01]\\d|2[0-3]):[0-5]\\d").matches(time)) {
                    input.error = "Use HH:mm."
                    return@read null
                }
            }
            val repeating = recurrenceButtons.entries.first { it.value == repeat.checkedRadioButtonId }.key
            val selected = days.indices.filter { days[it].isChecked }
            if (repeating == "specific_days" && selected.isEmpty()) {
                days.first().error = "Escolha pelo menos um dia."
                return@read null
            }
            val newRecurrence = jsonObject("type" to repeating)
            if (repeating == "specific_days") newRecurrence.put("days", JSONArray(selected))
            jsonObject(
                "startTime" to start.text.toString().trim().ifBlank { null },
                "endTime" to end.text.toString().trim().ifBlank { null },
                "recurrence" to newRecurrence,
                "requiresProof" to proof.isChecked,
                "category" to category.text.toString().trim().ifBlank { null }
            )
        }
    }

    private fun dialogFields() = column().apply { setPadding(dp(21), 0, dp(21), dp(14)) }

    private fun dialogInput(fields: LinearLayout, title: String, value: String?, flags: Int = InputType.TYPE_CLASS_TEXT): EditText =
        input("", value.orEmpty(), flags).also { field -> addInputWithLabel(fields, title, field) }

    private fun check(fields: LinearLayout, label: String, checked: Boolean): CheckBox = CheckBox(context).apply {
        text = label
        isChecked = checked
        minHeight = dp(48)
        fields.addView(this)
    }

    private fun button(title: String, primary: Boolean = false, action: () -> Unit): Button = Button(context).apply {
        text = title
        setAllCaps(false)
        textSize = 15f
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        minWidth = 0
        minimumWidth = 0
        minHeight = dp(48)
        minimumHeight = dp(48)
        isSingleLine = false
        stateListAnimator = null
        setPadding(dp(13), dp(6), dp(13), dp(6))
        setTextColor(ink)
        background = ripple(if (primary) gold else Color.TRANSPARENT, radius = 8)
        setOnClickListener { action() }
    }

    private fun taskButton(title: String, item: String, primary: Boolean = false, action: () -> Unit) =
        button(title, primary, action).apply { contentDescription = string(R.string.club_action_for_item, title, item) }

    private fun toolbarIconParams() = LinearLayout.LayoutParams(dp(48), dp(48))

    private fun iconButton(resource: Int, description: Int, action: () -> Unit) = ImageButton(context).apply {
        setImageDrawable(iconDrawable(resource, paper, 24))
        scaleType = ImageView.ScaleType.CENTER
        contentDescription = string(description)
        background = ripple(Color.TRANSPARENT, radius = 24, light = false)
        setOnClickListener { action() }
    }

    private fun icon(resource: Int, tint: Int, padding: Int = 0) = ImageView(context).apply {
        setImageResource(resource)
        imageTintList = ColorStateList.valueOf(tint)
        scaleType = ImageView.ScaleType.CENTER_INSIDE
        setPadding(dp(padding), dp(padding), dp(padding), dp(padding))
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    private fun iconDrawable(resource: Int, tint: Int, size: Int): Drawable =
        checkNotNull(context.getDrawable(resource)).mutate().apply {
            setTint(tint)
            setBounds(0, 0, dp(size), dp(size))
        }

    private fun taskIcon(emoji: String?, fallback: Int, tint: Int = muted): View {
        if (emoji.isNullOrBlank()) return icon(fallback, tint, 7)
        return label(emoji, 19).apply {
            gravity = Gravity.CENTER
            includeFontPadding = false
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
    }

    private fun starChip(stars: Int, onInk: Boolean = false) =
        label(string(R.string.club_item_stars, stars), 13, if (onInk) gold else goldDark, bold = true).apply {
        background = if (onInk) shape(ink, inkRule, 4) else shape(goldPale, radius = 4)
        setPadding(dp(7), dp(2), dp(7), dp(2))
    }

    private fun progressTrack(completed: Int, total: Int, accent: Int = gold, track: Int = border) = row().apply {
        val fill = completed.coerceIn(0, total)
        background = shape(if (fill == total) accent else track, radius = 3)
        if (fill in 1 until total) {
            addView(View(context).apply { background = shape(accent, radius = 3) },
                LinearLayout.LayoutParams(0, -1, fill.toFloat()))
            addView(View(context), LinearLayout.LayoutParams(0, -1, (total - fill).toFloat()))
        }
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    }

    private fun sectionAction(parent: LinearLayout, title: String, actionTitle: String, action: () -> Unit) {
        val header = if (stackActions) column() else row().apply { gravity = Gravity.CENTER_VERTICAL }
        header.setPadding(0, dp(10), 0, 0)
        parent.addView(header)
        header.addView(sectionHeading(title), if (stackActions) LinearLayout.LayoutParams(-1, -2) else
            LinearLayout.LayoutParams(0, -2, 1f))
        header.addView(button(actionTitle, action = action).apply {
            background = ripple(goldPale, radius = 8)
        }, LinearLayout.LayoutParams(-2, -2))
    }

    private fun actionGroup(parent: LinearLayout, vararg actions: Button) {
        val group = if (stackActions) column() else row().apply { gravity = Gravity.END or Gravity.CENTER_VERTICAL }
        parent.addView(group, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) })
        actions.forEach { button ->
            group.addView(button, LinearLayout.LayoutParams(if (stackActions) -1 else -2, -2).apply {
                if (!stackActions) marginStart = dp(6)
            })
        }
    }

    private fun itemTitle(
        parent: LinearLayout, title: String, description: String?, emoji: String?, fallback: Int, onInk: Boolean = false
    ) {
        val header = row().apply { gravity = Gravity.CENTER_VERTICAL }
        val mark = taskIcon(emoji, fallback, if (onInk) gold else muted).apply {
            background = shape(if (onInk) ink else paper, radius = 6)
        }
        header.addView(mark, LinearLayout.LayoutParams(dp(42), dp(42)).apply { marginEnd = dp(11) })
        header.addView(column().apply {
            addView(heading(title, 18).apply { if (onInk) setTextColor(paper) })
            if (!description.isNullOrBlank()) addView(label(description, 14, if (onInk) darkMuted else muted))
        }, LinearLayout.LayoutParams(0, -2, 1f))
        parent.addView(header)
    }

    private fun screenContent(title: String) = inset().apply {
        addView(display(title, 40).apply {
            id = R.id.screen_title
            setPadding(0, 0, 0, dp(12))
        })
    }

    private fun inset(horizontal: Int = 20, top: Int = 16) = column().apply {
        setPadding(dp(horizontal), dp(top), dp(horizontal), 0)
        page.addView(this)
    }

    private fun panel(parent: LinearLayout, fill: Int = surface) = column().apply {
        background = shape(fill, border, 6)
        setPadding(dp(14), dp(11), dp(12), dp(11))
        parent.addView(this, cardParams())
    }

    private fun ruledPanel(fill: Int, rule: Int) =
        LayerDrawable(arrayOf(ColorDrawable(rule), ColorDrawable(fill))).apply {
            setLayerInsetBottom(1, dp(1))
        }

    private fun cardParams() = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(7) }

    private fun input(hint: String, value: String, type: Int) = EditText(context).apply {
        this.hint = hint
        setText(value)
        textSize = 16f
        setTextColor(ink)
        setHintTextColor(muted)
        inputType = type
        isSingleLine = true
        minHeight = dp(52)
    }

    private fun heading(text: String, size: Int) = label(text, size, bold = true).apply {
        isAccessibilityHeading = true
    }

    private fun display(text: String, size: Int, color: Int = ink) = heading(text, size).apply {
        includeFontPadding = false
        setTextColor(color)
        typeface = Typeface.create(Typeface.create("sans-serif-condensed", Typeface.NORMAL), 900, false)
    }

    private fun sectionHeading(title: String, color: Int = ink) = display(title, 27, color).apply {
        setPadding(0, 0, 0, dp(4))
    }

    private fun eyebrow(title: String, color: Int) = label(title.uppercase(portuguese), 12, color, bold = true).apply {
        letterSpacing = 0.07f
    }

    private fun note(title: String, color: Int = muted) = label(title, 15, color).apply {
        setPadding(0, dp(4), 0, dp(4))
    }

    private fun label(title: String, size: Int, color: Int = ink, bold: Boolean = false) = TextView(context).apply {
        text = title
        textSize = size.toFloat()
        typeface = Typeface.create(if (bold) "sans-serif-medium" else "sans-serif", Typeface.NORMAL)
        setTextColor(color)
    }

    private fun date(value: String?): String = formattedDate(value, "d 'de' MMM")
    private fun longDate(value: String?): String = formattedDate(value, "EEEE, d 'de' MMMM")

    private fun formattedDate(value: String?, pattern: String): String = value?.let {
        runCatching {
            LocalDate.parse(it.take(10)).format(DateTimeFormatter.ofPattern(pattern, portuguese))
        }.getOrDefault(it)
    }.orEmpty()

    private fun shape(fill: Int, line: Int? = null, radius: Int) = GradientDrawable().apply {
        setColor(fill)
        if (line != null) setStroke(dp(1), line)
        cornerRadius = dp(radius).toFloat()
    }

    private fun ripple(fill: Int, radius: Int, light: Boolean = true, line: Int? = null) =
        RippleDrawable(ColorStateList.valueOf(if (light) 0x20000000 else 0x30FFFFFF),
            shape(fill, line, radius), shape(Color.WHITE, radius = radius))

    private fun row() = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL }
    private fun column() = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    private fun density() = context.resources.displayMetrics.density
    private fun dp(value: Int) = (value * density()).roundToInt()
    private fun balanceDescription(balance: Int) =
        context.resources.getQuantityString(R.plurals.club_star_balance_accessibility, balance, balance)

    private fun color(id: Int) = context.getColor(id)
    private fun string(id: Int, vararg args: Any) = context.getString(id, *args)
}
