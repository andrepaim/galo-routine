package br.com.andrepaim.galoroutine

import android.app.AlertDialog
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.AdapterView
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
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

internal class RoutineViews(private val context: MainActivity, private val program: ProntoProgram) {
    private val background = Color.parseColor(program.color("background"))
    private val surface = Color.parseColor(program.color("surface"))
    private val gold = Color.parseColor(program.color("gold"))
    private val textColor = Color.parseColor(program.color("text"))
    private val muted = Color.parseColor(program.color("muted"))
    private val border = Color.parseColor(program.color("border"))
    private val warning = Color.parseColor("#FFB5A4")
    private val portuguese = Locale.forLanguageTag("pt-BR")

    private val page = column()
    private val scroll = ScrollView(context).apply {
        isFillViewport = true
        clipToPadding = false
        addView(page)
    }
    private val indicator = ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal).apply {
        isIndeterminate = true
        indeterminateTintList = ColorStateList.valueOf(gold)
        visibility = View.GONE
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    val root = FrameLayout(context).apply {
        setBackgroundColor(this@RoutineViews.background)
        addView(scroll, FrameLayout.LayoutParams(-1, -1))
        addView(indicator, FrameLayout.LayoutParams(-1, dp(3), Gravity.TOP))
    }

    private var message: TextView? = null
    private var screen = ""
    private var rememberedScroll = 0

    fun begin(current: String, title: String, includeTitle: Boolean) {
        rememberedScroll = if (current == screen) scroll.scrollY else 0
        screen = current
        page.removeAllViews()
        page.setPadding(dp(20), dp(18), dp(20), dp(28))
        if (includeTitle) {
            val brand = row().apply { gravity = Gravity.CENTER_VERTICAL }
            val badge = ImageView(context).apply {
                setImageResource(R.drawable.atletico_badge)
                scaleType = ImageView.ScaleType.CENTER_INSIDE
                setPadding(dp(5), dp(5), dp(5), dp(5))
                this.background = shape(this@RoutineViews.textColor, this@RoutineViews.textColor, 8)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }
            brand.addView(badge, LinearLayout.LayoutParams(dp(37), dp(37)).apply { marginEnd = dp(9) })
            brand.addView(label("Rotina do Atleticano", 14, muted, bold = true))
            page.addView(brand)
            page.addView(heading(title, 36).apply {
                id = R.id.screen_title
                setPadding(0, dp(12), 0, dp(14))
            })
        }
        message = label("", 15, warning).apply {
            setPadding(0, 0, 0, dp(12))
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            visibility = View.GONE
            page.addView(this)
        }
    }

    fun loading(title: String) {
        page.removeAllViews()
        page.addView(label(title, 18).apply { setPadding(dp(22), dp(28), dp(22), dp(22)) })
    }

    fun finish() {
        scroll.post { scroll.scrollTo(0, rememberedScroll) }
    }

    fun progress(visible: Boolean) {
        indicator.visibility = if (visible) View.VISIBLE else View.GONE
    }

    fun message(text: String?, offline: Boolean) {
        val content = text ?: if (offline) "Sem conexão · mostrando o que está salvo" else ""
        message?.apply {
            this.text = content
            setTextColor(if (text == null) muted else warning)
            visibility = if (content.isBlank()) View.GONE else View.VISIBLE
        }
    }

    fun pair(origin: String, onPair: (String, String) -> Unit, openSetup: (String) -> Unit) {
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
        }.apply { id = R.id.pair_device })
    }

    private fun addInputWithLabel(fields: LinearLayout, title: String, field: View) {
        if (field.id == View.NO_ID) field.id = View.generateViewId()
        fields.addView(label(title, 14, muted, bold = true).apply {
            labelFor = field.id
            setPadding(0, dp(14), 0, 0)
        })
        fields.addView(field)
    }

    fun pairAnother(open: () -> Unit, back: () -> Unit) {
        page.addView(label("Abra o site da família para gerar um código temporário.", 16, muted))
        page.addView(button("Abrir site da família", true, open))
        page.addView(button("Voltar para hoje", action = back))
    }

    fun pin(unlock: (String) -> Unit, back: () -> Unit) {
        page.addView(label("Digite o PIN da família para revisar atividades e recompensas.", 16, muted))
        val pin = input("PIN da família", "", InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD)
            .apply {
                id = R.id.parent_pin
                importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
                isSaveEnabled = false
                filters = arrayOf(InputFilter.LengthFilter(ParentPin.MAX_LENGTH))
            }
        page.addView(pin)
        page.addView(button("Desbloquear", true) { unlock(pin.text.toString()) }.apply { id = R.id.unlock_parent })
        page.addView(button("Voltar para hoje", action = back))
    }

    fun today(
        data: JSONObject?, parent: Boolean, onTask: (JSONObject, Boolean) -> Unit,
        onParent: () -> Unit, onRewards: () -> Unit, onNews: () -> Unit, onRefresh: () -> Unit, onForget: () -> Unit
    ) {
        if (data != null) {
            val balance = data.optInt("starBalance")
            val tasks = data.rows("tasks")
            val pending = tasks.filter { it.optString("status") == "pending" }.sumOf { it.optInt("starValue") }
            val completed = tasks.count { it.optString("status") in setOf("pending", "approved") }
            val current = isCurrentDate(data)
            val canChangeTasks = canChangeTodayTasks(data)

            val score = panel(page)
            score.addView(label(data.text("childName") ?: "Minha torcida", 16, textColor, bold = true))
            score.addView(label(date(data.text("date")), 14, muted))
            score.addView(label("$balance ★", 43, gold, bold = true).apply {
                id = R.id.star_balance
                contentDescription = "$balance estrelas disponíveis"
            })
            score.addView(label("Estrelas disponíveis", 14, muted))
            if (pending > 0) score.addView(label("$pending ★ aguardando revisão", 15, muted).apply { setPadding(0, dp(5), 0, 0) })

            page.addView(heading("Minhas tarefas", 23).apply { setPadding(0, dp(15), 0, dp(3)) })
            if (!current) page.addView(label("Mostrando o último dia salvo. Atualize para registrar novas tarefas.", 15, warning))
            else if (!canChangeTasks) page.addView(label("Você pode registrar tarefas quando um período estiver aberto.", 15, muted))
            if (tasks.isEmpty()) page.addView(label("Nenhuma tarefa para este dia.", 16, muted))
            if (tasks.isNotEmpty()) page.addView(label("$completed de ${tasks.size} concluídas", 14, muted))
            tasks.forEach { task ->
                val item = panel(page)
                val name = task.getString("name")
                val icon = task.text("icon")?.takeIf(String::isNotBlank)
                item.addView(heading(listOfNotNull(icon, name).joinToString(" "), 19))
                val times = listOfNotNull(task.text("startTime"), task.text("endTime")).filter(String::isNotBlank)
                val details = listOf(times.joinToString(" – "), "${task.optInt("starValue")} ★").filter(String::isNotBlank)
                item.addView(label(details.joinToString(" · "), 14, gold))
                task.text("description")?.takeIf(String::isNotBlank)?.let { item.addView(label(it, 15, muted)) }
                when (task.optString("status")) {
                    "available" -> if (canChangeTasks) item.addView(taskButton("Concluir", name, true) { onTask(task, false) })
                    "pending" -> {
                        item.addView(label(if (task.optBoolean("queued")) "Aguardando sincronização" else "Aguardando revisão", 15, muted))
                        if (canChangeTasks) item.addView(taskButton("Desfazer", name) { onTask(task, true) })
                    }
                    "approved" -> item.addView(label("Aprovada", 15, gold, bold = true))
                    "rejected" -> {
                        item.addView(label("Precisa refazer", 15, warning, bold = true))
                        task.optJSONObject("completion")?.text("rejectionReason")?.takeIf(String::isNotBlank)?.let {
                            item.addView(label(it, 15, muted))
                        }
                        if (canChangeTasks) item.addView(taskButton("Concluir de novo", name, true) { onTask(task, false) })
                    }
                }
            }
        } else {
            page.addView(label("As tarefas aparecem aqui assim que o aparelho sincronizar.", 16, muted))
        }
        page.addView(button("Recompensas", action = onRewards))
        page.addView(button("Notícias do Galo", action = onNews))
        if (parent) page.addView(button("Área dos responsáveis", action = onParent).apply { id = R.id.open_parent })
        page.addView(button("Atualizar", action = onRefresh))
        page.addView(button("Desvincular este aparelho", action = onForget))
    }

    fun newsLoading() {
        page.addView(heading("Notícias do Galo", 30))
        page.addView(label("Carregando manchete…", 16, muted))
    }

    fun newsLink(open: () -> Unit) {
        page.addView(button("Ler notícia completa", action = open))
    }

    fun showProntoCard(card: View) {
        page.addView(card, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }

    fun review(
        data: JSONObject?, completed: (JSONObject, Boolean) -> Unit, redemption: (JSONObject, Boolean) -> Unit,
        refresh: () -> Unit, navigate: (String) -> Unit
    ) {
        val tasks = data?.rows("completions").orEmpty()
        val requests = data?.rows("redemptions").orEmpty()
        if (data == null) page.addView(label("Carregando revisões…", 16, muted))
        if (data != null && tasks.isEmpty() && requests.isEmpty()) page.addView(label("Tudo em dia por aqui.", 17, muted))
        if (tasks.isNotEmpty()) page.addView(heading("Tarefas", 22))
        tasks.forEach { task ->
            val item = panel(page)
            val name = task.optString("taskName")
            item.addView(heading(name, 19))
            item.addView(label("${task.optInt("taskStarValue")} ★ · ${date(task.text("date"))}", 14, muted))
            item.addView(taskButton("Aprovar", name, true) { completed(task, true) })
            item.addView(taskButton("Recusar", name) { completed(task, false) })
        }
        if (requests.isNotEmpty()) page.addView(heading("Recompensas", 22))
        requests.forEach { request ->
            val item = panel(page)
            val name = request.optString("rewardName")
            item.addView(heading(name, 19))
            item.addView(label("${request.optInt("starCost", request.optInt("rewardStarCost"))} ★", 14, muted))
            item.addView(taskButton("Entregar", name, true) { redemption(request, true) })
            item.addView(taskButton("Recusar", name) { redemption(request, false) })
        }
        page.addView(button("Gerenciar rotina", action = { navigate("manage") }))
        page.addView(button("Períodos", action = { navigate("periods") }))
        page.addView(button("Parear outro aparelho", action = { navigate("pair") }))
        page.addView(button("Atualizar", action = refresh))
        page.addView(button("Voltar para hoje", action = { navigate("lock") }))
    }

    fun manage(
        tasks: List<JSONObject>?, rewards: List<JSONObject>?, suggestions: List<JSONObject>,
        edit: (JSONObject?, Boolean) -> Unit, remove: (JSONObject, Boolean) -> Unit,
        addSuggestion: (JSONObject) -> Unit, refresh: () -> Unit, navigate: (String) -> Unit
    ) {
        page.addView(heading("Tarefas", 22))
        page.addView(button("Nova tarefa", true) { edit(null, false) })
        tasks?.forEach { manageRow(it, false, edit, remove) }
        page.addView(heading("Recompensas", 22).apply { setPadding(0, dp(16), 0, 0) })
        page.addView(button("Nova recompensa", true) { edit(null, true) })
        rewards?.forEach { manageRow(it, true, edit, remove) }
        val saved = rewards.orEmpty().filter { it.optBoolean("isActive", true) }.map { it.optString("name") }.toSet()
        val available = suggestions.filter { suggestion ->
            suggestion.optString("name") !in saved &&
                (suggestion.text("expiresAt") ?: "9999-12-31") >= LocalDate.now(familyZone(null)).toString()
        }
        if (available.isNotEmpty()) page.addView(heading("Sugestões do Galo", 22).apply { setPadding(0, dp(16), 0, 0) })
        available.forEach { suggestion ->
            val card = panel(page)
            val name = suggestion.getString("name")
            card.addView(heading(name, 18))
            val match = listOfNotNull(suggestion.text("matchDate")?.let(::date), suggestion.text("matchTime"))
            card.addView(label((match + "${suggestion.optInt("starCost")} ★").joinToString(" · "), 15, gold))
            card.addView(taskButton("Adicionar", name, true) { addSuggestion(suggestion) })
        }
        page.addView(button("Períodos", action = { navigate("periods") }))
        page.addView(button("Revisões", action = { navigate("review") }))
        page.addView(button("Atualizar", action = refresh))
        page.addView(button("Voltar para hoje", action = { navigate("lock") }))
    }

    private fun manageRow(
        item: JSONObject, reward: Boolean, edit: (JSONObject?, Boolean) -> Unit, remove: (JSONObject, Boolean) -> Unit
    ) {
        val panel = panel(page)
        val name = item.optString("name")
        panel.addView(heading(name, 18))
        val stars = item.optInt(if (reward) "starCost" else "starValue")
        panel.addView(label("$stars ★ · ${if (item.optBoolean("isActive", true)) "Ativa" else "Inativa"}", 15, muted))
        panel.addView(taskButton("Editar", name) { edit(item, reward) })
        if (!reward || item.optBoolean("isActive", true)) panel.addView(taskButton("Remover", name) { remove(item, reward) })
    }

    fun periods(
        items: List<JSONObject>?, settings: JSONObject?, zone: ZoneId, close: (JSONObject) -> Unit,
        edit: () -> Unit, start: () -> Unit, refresh: () -> Unit, navigate: (String) -> Unit
    ) {
        if (settings != null) page.addView(button("Configurar períodos", true, edit))
        if (items == null) page.addView(label("Carregando períodos…", 16, muted))
        if (items?.isEmpty() == true) page.addView(label("Nenhum período registrado.", 16, muted))
        if (items != null && settings?.optBoolean("autoRollPeriods", true) == false) {
            val today = LocalDate.now(zone)
            when (val next = nextManualPeriodStart(items, today, zone)) {
                null -> Unit
                today -> page.addView(button("Iniciar período", action = start))
                else -> {
                    val formatted = next.format(DateTimeFormatter.ofPattern("d 'de' MMMM 'de' uuuu", portuguese))
                    page.addView(label("Você pode iniciar o próximo período em $formatted.", 15, muted))
                }
            }
        }
        items?.forEach { period ->
            val panel = panel(page)
            val active = period.optString("status") == "active"
            panel.addView(heading(if (active) "Em andamento" else "Encerrado", 20))
            val dateStart = date(periodStart(period, zone)?.toString())
            val dateEnd = date(periodEnd(period, zone)?.toString())
            panel.addView(label("$dateStart – $dateEnd", 15, muted))
            panel.addView(label("${period.optInt("starsEarned")} ★ aprovadas · Meta ${period.optInt("starBudget")} ★", 15, gold))
            if (period.optInt("starsPending") > 0) {
                panel.addView(label("${period.optInt("starsPending")} ★ aguardando revisão", 14, muted))
            }
            if (active) panel.addView(button("Encerrar período", action = { close(period) }))
            else when (period.text("outcome")) {
                "reward" -> panel.addView(label("Meta alcançada", 15, gold))
                "penalty" -> panel.addView(label("Abaixo do limite de estrelas", 15, muted))
                else -> Unit
            }
        }
        page.addView(button("Gerenciar rotina", action = { navigate("manage") }))
        page.addView(button("Revisões", action = { navigate("review") }))
        page.addView(button("Atualizar", action = refresh))
        page.addView(button("Voltar para hoje", action = { navigate("lock") }))
    }

    fun rewards(data: JSONObject?, redeem: (JSONObject) -> Unit, refresh: () -> Unit, back: () -> Unit) {
        val balance = data?.optInt("starBalance") ?: 0
        if (data != null) page.addView(label("$balance ★ disponíveis", 19, gold, bold = true))
        val rewards = data?.rows("rewards").orEmpty().filter { it.optBoolean("isActive", true) }
        if (data == null) page.addView(label("Carregando recompensas…", 16, muted))
        if (data != null && rewards.isEmpty()) page.addView(label("Nenhuma recompensa disponível.", 16, muted))
        rewards.forEach { reward ->
            val entry = panel(page)
            val name = reward.getString("name")
            val cost = reward.optInt("starCost")
            entry.addView(heading(name, 20))
            reward.text("description")?.takeIf(String::isNotBlank)?.let { entry.addView(label(it, 15, muted)) }
            entry.addView(label("$cost ★", 16, gold, bold = true))
            val available = reward.optString("availability") != "limited" || reward.optInt("quantity") > 0
            if (available && cost <= balance) entry.addView(taskButton("Pedir", name, true) { redeem(reward) })
            else entry.addView(label(if (available) "Saldo insuficiente" else "Esgotada", 14, muted))
        }
        val previous = data?.rows("redemptions").orEmpty()
        if (previous.isNotEmpty()) {
            page.addView(heading("Meus pedidos", 21).apply { setPadding(0, dp(16), 0, 0) })
            previous.forEach { entry ->
                val item = panel(page)
                item.addView(heading(entry.optString("rewardName"), 17))
                val status = when (entry.optString("status")) {
                    "fulfilled", "approved" -> "Entregue"
                    "rejected", "cancelled" -> "Recusado"
                    else -> "Aguardando responsável"
                }
                item.addView(label(status, 15, muted))
            }
        }
        page.addView(button("Atualizar", action = refresh))
        page.addView(button("Voltar para hoje", action = back))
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
            val button = android.widget.RadioButton(context).apply { id = View.generateViewId(); text = title }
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
        minHeight = dp(48)
        minimumHeight = dp(48)
        isSingleLine = false
        setPadding(dp(14), dp(10), dp(14), dp(10))
        setTextColor(if (primary) this@RoutineViews.background else this@RoutineViews.textColor)
        this.background = RippleDrawable(ColorStateList.valueOf(if (primary) 0x28000000 else 0x30FFFFFF),
            shape(if (primary) gold else this@RoutineViews.background, if (primary) gold else border, 12), null)
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(8) }
        setOnClickListener { action() }
    }

    private fun taskButton(title: String, item: String, primary: Boolean = false, action: () -> Unit) =
        button(title, primary, action).apply { contentDescription = "$title: $item" }

    private fun panel(parent: LinearLayout) = column().apply {
        background = shape(surface, border, 15)
        setPadding(dp(15), dp(14), dp(15), dp(14))
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(9) }
        parent.addView(this)
    }

    private fun input(hint: String, value: String, type: Int) = EditText(context).apply {
        this.hint = hint
        setText(value)
        textSize = 16f
        setTextColor(this@RoutineViews.textColor)
        setHintTextColor(muted)
        inputType = type
        isSingleLine = true
        minHeight = dp(52)
    }

    private fun heading(text: String, size: Int) = label(text, size, textColor, bold = true).apply {
        if (android.os.Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true
        else accessibilityDelegate = object : View.AccessibilityDelegate() {
            override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
                super.onInitializeAccessibilityNodeInfo(host, info)
                info.className = "android.widget.TextView"
            }
        }
    }

    private fun label(title: String, size: Int, color: Int = textColor, bold: Boolean = false) = TextView(context).apply {
        text = title
        textSize = size.toFloat()
        typeface = Typeface.create(if (bold) "sans-serif-medium" else "sans-serif", Typeface.NORMAL)
        setTextColor(color)
    }

    private fun date(value: String?): String = value?.let {
        runCatching {
            LocalDate.parse(it.take(10)).format(DateTimeFormatter.ofPattern("d 'de' MMM", portuguese))
        }.getOrDefault(it)
    }.orEmpty()

    private fun shape(fill: Int, line: Int, radius: Int) = GradientDrawable().apply {
        setColor(fill)
        setStroke(dp(1), line)
        cornerRadius = dp(radius).toFloat()
    }

    private fun row() = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL }
    private fun column() = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    private fun dp(value: Int) = (value * context.resources.displayMetrics.density).roundToInt()
}
