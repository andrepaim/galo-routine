package br.com.andrepaim.galoroutine

import android.app.AlertDialog
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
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
    private val darkPanel = color(R.color.club_ink_panel)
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
        minimumHeight = dp(58)
        setPadding(dp(12), dp(5), dp(8), dp(5))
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
        setBackgroundColor(ink)
        setPadding(dp(12), dp(5), dp(12), dp(6))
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
        scroll.setBackgroundColor(if (screen == "celebration") ink else paper)
        page.setPadding(0, 0, 0, dp(24))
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
        if (back == null) {
            toolbar.addView(ImageView(context).apply {
                setImageResource(R.drawable.atletico_badge)
                setPadding(dp(4), dp(4), dp(4), dp(4))
                background = shape(paper, radius = 7)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, LinearLayout.LayoutParams(dp(36), dp(36)).apply { marginStart = dp(8); marginEnd = dp(10) })
        } else {
            toolbar.addView(iconButton(R.drawable.club_back, back.first, back.second), toolbarIconParams())
        }
        toolbar.addView(label(title, 14, paper, bold = true).apply {
            includeFontPadding = false
        }, LinearLayout.LayoutParams(0, -2, 1f))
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
        navigation.addView(destination(R.string.club_today, R.string.club_today, R.drawable.club_checklist, screen == "today", today),
            LinearLayout.LayoutParams(0, -1, 1f))
        navigation.addView(destination(R.string.club_rewards, R.string.club_rewards_title, R.drawable.club_prize, screen == "rewards", rewards),
            LinearLayout.LayoutParams(0, -1, 1f))
        navigation.addView(destination(R.string.club_news, R.string.club_news_title, R.drawable.club_news, screen == "news", news),
            LinearLayout.LayoutParams(0, -1, 1f))
    }

    private fun destination(title: Int, description: Int, icon: Int, active: Boolean, action: () -> Unit): Button =
        button(string(title), action = action).apply {
            isSelected = active
            contentDescription = string(description)
            textSize = 13f
            minHeight = dp(62)
            minimumHeight = dp(62)
            setTextColor(if (active) gold else paper)
            background = ripple(if (active) darkPanel else ink, radius = 12, light = false)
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
        val pending = tasks.filter { it.optString("status") == "pending" }.sumOf { it.optInt("starValue") }
        score(data, pending)

        val content = inset()
        content.addView(sectionHeading(string(R.string.club_tasks)))
        if (data == null) {
            content.addView(note("As tarefas aparecem aqui assim que o aparelho sincronizar."))
            return
        }
        val completed = tasks.count { it.optString("status") == "pending" || it.optString("status") == "approved" }
        val canChangeTasks = canChangeTodayTasks(data)
        if (tasks.isNotEmpty()) {
            content.addView(label(string(R.string.club_task_count, completed, tasks.size), 14, muted))
            content.addView(progressTrack(completed, tasks.size), LinearLayout.LayoutParams(-1, dp(5)).apply {
                topMargin = dp(8)
                bottomMargin = dp(6)
            })
        }
        if (!isCurrentDate(data)) {
            content.addView(note("Mostrando o último dia salvo. Atualize para registrar novas tarefas.", warning))
        } else if (!canChangeTasks) {
            content.addView(note("Você pode registrar tarefas quando um período estiver aberto."))
        }
        if (tasks.isEmpty()) content.addView(note("Nenhuma tarefa para este dia."))
        tasks.forEach { task -> taskRow(content, task, canChangeTasks, onTask) }
    }

    private fun score(data: JSONObject?, pending: Int) {
        val hero = FrameLayout(context).apply {
            background = scoreBackdrop()
            minimumHeight = dp(174)
        }
        page.addView(hero)
        val content = column().apply { setPadding(dp(20), dp(18), dp(20), dp(17)) }
        hero.addView(content, FrameLayout.LayoutParams(-1, -2, Gravity.CENTER_VERTICAL))
        val date = longDate(data?.text("date"))
        if (date.isNotEmpty()) content.addView(eyebrow(date, paper))
        val name = data?.text("childName")?.takeIf(String::isNotBlank)
        content.addView(display(name?.let { string(R.string.club_greeting, it) } ?: string(R.string.club_today), 48, paper).apply {
            id = R.id.screen_title
        })
        if (data != null) {
            val balance = data.optInt("starBalance")
            val score = row().apply {
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, dp(4), 0, 0)
            }
            content.addView(score)
            score.addView(icon(R.drawable.club_star, gold), LinearLayout.LayoutParams(dp(27), dp(27)).apply {
                marginEnd = dp(6)
            })
            score.addView(display(balance.toString(), 40, gold).apply {
                id = R.id.star_balance
                contentDescription = balanceDescription(balance)
                isAccessibilityHeading = false
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
            })
            score.addView(eyebrow(string(R.string.club_star_balance), paper).apply {
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(10) })
            if (pending > 0) content.addView(label(string(R.string.club_pending_stars, pending), 14, paper))
        }
        page.addView(View(context).apply { setBackgroundColor(gold) }, LinearLayout.LayoutParams(-1, dp(3)))
    }

    private fun scoreBackdrop(): Drawable {
        val bitmap = (context.getDrawable(R.drawable.matchday_terrace) as BitmapDrawable).bitmap
        val terrace = object : Drawable() {
            private val crop = Rect()
            private val paint = Paint(Paint.FILTER_BITMAP_FLAG)

            override fun onBoundsChange(bounds: Rect) {
                if (bounds.isEmpty) return
                val scale = maxOf(bounds.width().toFloat() / bitmap.width, bounds.height().toFloat() / bitmap.height)
                val width = (bounds.width() / scale).roundToInt().coerceIn(1, bitmap.width)
                val height = (bounds.height() / scale).roundToInt().coerceIn(1, bitmap.height)
                // Favor the end of the frame where the flag sits.
                val left = ((bitmap.width - width) * 0.72f).roundToInt()
                val top = (bitmap.height - height) / 2
                crop.set(left, top, left + width, top + height)
            }

            override fun draw(canvas: Canvas) {
                if (!bounds.isEmpty) canvas.drawBitmap(bitmap, crop, bounds, paint)
            }

            override fun setAlpha(alpha: Int) {
                paint.alpha = alpha
                invalidateSelf()
            }

            override fun setColorFilter(colorFilter: ColorFilter?) {
                paint.colorFilter = colorFilter
                invalidateSelf()
            }

            @Deprecated("Deprecated in Android")
            override fun getOpacity() = PixelFormat.TRANSLUCENT
        }
        val scrim = GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(ink, 0xE0101110.toInt(), 0x66101110))
        // Background layers fill the measured hero and never contribute to its height.
        return LayerDrawable(arrayOf(terrace, scrim))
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
        val row = row().apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(70)
            setPadding(dp(10), dp(8), dp(9), dp(8))
            val fill = if (done) approvedPale else surface
            background = if (complete) ripple(fill, 11, line = border) else shape(fill, border, 11)
            if (complete) {
                // The named button below exposes the same action to keyboard and screen-reader users.
                setOnClickListener { onTask(task, false) }
                isFocusable = false
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }
        }
        content.addView(row, cardParams())
        val mark = when {
            done -> icon(R.drawable.club_check, approved, 5)
            else -> taskIcon(task.text("icon"), R.drawable.club_checklist)
        }
        mark.background = shape(if (done) surface else paper, radius = 8)
        row.addView(mark, LinearLayout.LayoutParams(dp(37), dp(37)).apply { marginEnd = dp(10) })
        val detail = column()
        row.addView(detail, LinearLayout.LayoutParams(0, -2, 1f))
        detail.addView(label(name, 17, bold = true))
        val times = listOfNotNull(task.text("startTime"), task.text("endTime")).filter(String::isNotBlank)
        if (times.isNotEmpty()) detail.addView(label(times.joinToString(" – "), 13, muted))
        task.text("description")?.takeIf(String::isNotBlank)?.let { detail.addView(label(it, 14, muted)) }
        when {
            done -> detail.addView(label("Aprovada", 13, approved, bold = true))
            pending -> detail.addView(label(
                if (task.optBoolean("queued")) "Aguardando sincronização" else "Aguardando revisão", 13, goldDark, bold = true
            ))
            rejected -> {
                detail.addView(label("Precisa refazer", 13, warning, bold = true))
                task.optJSONObject("completion")?.text("rejectionReason")?.takeIf(String::isNotBlank)?.let {
                    detail.addView(label(it, 14, muted))
                }
            }
        }

        val controls = if (stackActions || rejected) column().also(detail::addView) else column().apply {
            gravity = Gravity.END
            row.addView(this, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(5) })
        }
        controls.addView(starChip(task.optInt("starValue")), LinearLayout.LayoutParams(-2, -2))
        if (complete || (pending && canChange)) {
            val actionText = when {
                rejected -> "Concluir de novo"
                pending -> "Desfazer"
                else -> "Concluir"
            }
            controls.addView(taskButton(actionText, name) { onTask(task, pending) }.apply {
                setTextColor(if (pending) muted else ink)
                setPadding(dp(6), dp(4), dp(6), dp(4))
                if (!pending) {
                    compoundDrawablePadding = dp(2)
                    setCompoundDrawables(iconDrawable(R.drawable.club_check, goldDark, 15), null, null, null)
                }
            }, LinearLayout.LayoutParams(-2, -2))
        }
    }

    fun newsLoading(title: String) {
        val content = inset(24)
        content.addView(display(title, 36))
        content.addView(note("Carregando manchete…"))
    }

    fun newsLink(open: () -> Unit) {
        inset(24, top = 12).addView(button(string(R.string.club_read_news), true, open).apply {
            setCompoundDrawables(null, null, iconDrawable(R.drawable.club_external, ink, 20), null)
            compoundDrawablePadding = dp(8)
        }, LinearLayout.LayoutParams(-1, -2))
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
                background = ripple(if (selected) ink else surface, radius = 9, light = !selected)
                setPadding(dp(3), dp(5), dp(3), dp(5))
            }, LinearLayout.LayoutParams(0, -1, 1f).apply { marginStart = dp(2); marginEnd = dp(2) })
        }
        page.addView(tabs)
        page.addView(View(context).apply { setBackgroundColor(border) }, LinearLayout.LayoutParams(-1, dp(1)))
    }

    fun review(
        title: String, data: JSONObject?, completed: (JSONObject, Boolean) -> Unit,
        redemption: (JSONObject, Boolean) -> Unit
    ) {
        val content = screenContent(title)
        val tasks = data?.rows("completions").orEmpty()
        val requests = data?.rows("redemptions").orEmpty()
        if (data == null) content.addView(note("Carregando revisões…"))
        if (data != null && tasks.isEmpty() && requests.isEmpty()) {
            panel(content, approvedPale).addView(label("Tudo em dia por aqui.", 17, approved, bold = true))
        }
        if (tasks.isNotEmpty()) content.addView(sectionHeading("Tarefas"))
        tasks.forEach { task ->
            val item = panel(content)
            val name = task.optString("taskName")
            item.addView(heading(name, 19))
            item.addView(label("${task.optInt("taskStarValue")} ★ · ${date(task.text("date"))}", 14, muted))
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
    }

    fun manage(
        title: String, tasks: List<JSONObject>?, rewards: List<JSONObject>?, suggestions: List<JSONObject>,
        edit: (JSONObject?, Boolean) -> Unit, remove: (JSONObject, Boolean) -> Unit, addSuggestion: (JSONObject) -> Unit
    ) {
        val content = screenContent(title)
        sectionAction(content, "Tarefas", "Nova tarefa") { edit(null, false) }
        tasks?.forEach { manageRow(content, it, false, edit, remove) }
        sectionAction(content, "Prêmios", "Nova recompensa") { edit(null, true) }
        rewards?.forEach { manageRow(content, it, true, edit, remove) }
        val saved = rewards.orEmpty().filter { it.optBoolean("isActive", true) }.map { it.optString("name") }.toSet()
        val available = suggestions.filter { suggestion ->
            suggestion.optString("name") !in saved &&
                (suggestion.text("expiresAt") ?: "9999-12-31") >= LocalDate.now(familyZone(null)).toString()
        }
        if (available.isNotEmpty()) content.addView(sectionHeading("Sugestões do Galo").apply {
            setPadding(0, dp(18), 0, 0)
        })
        available.forEach { suggestion ->
            val card = panel(content)
            val name = suggestion.getString("name")
            card.addView(heading(name, 18))
            val match = listOfNotNull(suggestion.text("matchDate")?.let(::date), suggestion.text("matchTime"))
            card.addView(label((match + string(R.string.club_item_stars, suggestion.optInt("starCost"))).joinToString(" · "),
                15, goldDark))
            actionGroup(card, taskButton("Adicionar", name, true) { addSuggestion(suggestion) })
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
            card.addView(label("$earned ★ aprovadas · Meta $budget ★", 15, goldDark, bold = true))
            if (active && budget > 0) card.addView(progressTrack(earned, budget), LinearLayout.LayoutParams(-1, dp(5)).apply {
                topMargin = dp(8)
                bottomMargin = dp(8)
            })
            if (period.optInt("starsPending") > 0) {
                card.addView(label(string(R.string.club_pending_stars, period.optInt("starsPending")), 14, muted))
            }
            if (active) {
                actionGroup(card, button("Encerrar período", action = { close(period) }))
            } else when (period.text("outcome")) {
                "reward" -> card.addView(label("Meta alcançada", 15, approved, bold = true))
                "penalty" -> card.addView(label("Abaixo do limite de estrelas", 15, muted))
                else -> Unit
            }
        }
    }

    fun rewards(title: String, data: JSONObject?, redeem: (JSONObject) -> Unit) {
        val content = screenContent(title)
        val balance = data?.optInt("starBalance") ?: 0
        if (data != null) {
            val receipt = row().apply {
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(14), dp(10), dp(14), dp(10))
                background = shape(goldPale, radius = 10)
            }
            content.addView(receipt)
            receipt.addView(icon(R.drawable.club_star, goldDark), LinearLayout.LayoutParams(dp(26), dp(26)))
            receipt.addView(display(balance.toString(), 35).apply {
                isAccessibilityHeading = false
                contentDescription = balanceDescription(balance)
            }, LinearLayout.LayoutParams(-2, -2).apply { marginStart = dp(8); marginEnd = dp(12) })
            receipt.addView(label(string(R.string.club_star_balance), 15, goldDark, bold = true).apply {
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, LinearLayout.LayoutParams(0, -2, 1f))
        }
        val rewards = data?.rows("rewards").orEmpty().filter { it.optBoolean("isActive", true) }
        if (data == null) content.addView(note("Carregando recompensas…"))
        if (data != null && rewards.isEmpty()) content.addView(note("Nenhuma recompensa disponível."))
        if (rewards.isNotEmpty()) content.addView(sectionHeading(string(R.string.club_rewards_section)).apply {
            setPadding(0, dp(18), 0, 0)
        })
        rewards.forEach { reward ->
            val entry = panel(content)
            val name = reward.getString("name")
            val cost = reward.optInt("starCost")
            itemTitle(entry, name, reward.text("description"), reward.text("icon"), R.drawable.club_prize)
            val available = reward.optString("availability") != "limited" || reward.optInt("quantity") > 0
            val costAndAction = row().apply {
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, dp(5), 0, 0)
            }
            entry.addView(costAndAction)
            costAndAction.addView(starChip(cost))
            if (available && cost <= balance) {
                costAndAction.addView(View(context), LinearLayout.LayoutParams(0, 1, 1f))
                costAndAction.addView(taskButton("Pedir", name, true) { redeem(reward) })
            } else {
                costAndAction.addView(label(if (available) "Saldo insuficiente" else "Esgotada", 14, muted),
                    LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(8) })
            }
        }
        val previous = data?.rows("redemptions").orEmpty()
        if (previous.isNotEmpty()) {
            content.addView(sectionHeading("Meus pedidos").apply { setPadding(0, dp(18), 0, 0) })
            previous.forEach { entry ->
                val item = panel(content)
                val status = when (entry.optString("status")) {
                    "fulfilled", "approved" -> "Entregue"
                    "rejected", "cancelled" -> "Recusado"
                    else -> "Aguardando responsável"
                }
                itemTitle(item, entry.optString("rewardName"), status, null, R.drawable.club_prize)
            }
        }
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
        background = ripple(ink, radius = 24, light = false)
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

    private fun taskIcon(emoji: String?, fallback: Int): View {
        if (emoji.isNullOrBlank()) return icon(fallback, muted, 7)
        return label(emoji, 19).apply {
            gravity = Gravity.CENTER
            includeFontPadding = false
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
    }

    private fun starChip(stars: Int) = label(string(R.string.club_item_stars, stars), 14, goldDark, bold = true).apply {
        background = shape(goldPale, radius = 5)
        setPadding(dp(7), dp(2), dp(7), dp(2))
    }

    private fun progressTrack(completed: Int, total: Int) = row().apply {
        val fill = completed.coerceIn(0, total)
        background = shape(if (fill == total) gold else border, radius = 3)
        if (fill in 1 until total) {
            addView(View(context).apply { background = shape(gold, radius = 3) },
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

    private fun itemTitle(parent: LinearLayout, title: String, description: String?, emoji: String?, fallback: Int) {
        val header = row().apply { gravity = Gravity.CENTER_VERTICAL }
        val mark = taskIcon(emoji, fallback).apply { background = shape(paper, radius = 8) }
        header.addView(mark, LinearLayout.LayoutParams(dp(42), dp(42)).apply { marginEnd = dp(12) })
        header.addView(column().apply {
            addView(heading(title, 18))
            if (!description.isNullOrBlank()) addView(label(description, 14, muted))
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
        background = shape(fill, border, 11)
        setPadding(dp(12), dp(11), dp(12), dp(11))
        parent.addView(this, cardParams())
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

    private fun sectionHeading(title: String) = display(title, 25).apply {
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
    private fun dp(value: Int) = (value * context.resources.displayMetrics.density).roundToInt()
    private fun balanceDescription(balance: Int) =
        context.resources.getQuantityString(R.plurals.club_star_balance_accessibility, balance, balance)

    private fun color(id: Int) = context.getColor(id)
    private fun string(id: Int, vararg args: Any) = context.getString(id, *args)
}
