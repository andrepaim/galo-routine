package br.com.andrepaim.galoroutine

import android.app.AlertDialog
import android.content.Context
import android.graphics.Typeface
import android.text.InputType
import android.view.View
import android.widget.ArrayAdapter
import android.widget.AutoCompleteTextView
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.widget.doAfterTextChanged
import org.json.JSONObject
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import kotlin.math.roundToInt

internal fun familySettingsDialog(
    context: Context,
    family: JSONObject,
    save: (JSONObject, (String?) -> Unit) -> Unit
): AlertDialog {
    val fields = dialogContent(context)
    val parent = EditText(context)
    val child = EditText(context)
    val zones = ZoneId.getAvailableZoneIds().sorted()
    val zone = AutoCompleteTextView(context).apply {
        threshold = 1
        hint = context.getString(R.string.club_family_time_zone_hint)
        setAdapter(ArrayAdapter(context, android.R.layout.simple_dropdown_item_1line, zones))
    }
    fields.addField(parent, R.string.club_family_parent_name, family.optString("parentName"))
    fields.addField(child, R.string.club_family_child_name, family.optString("childName"))
    fields.addField(zone, R.string.club_family_time_zone, family.optString("timeZone"), InputType.TYPE_TEXT_VARIATION_URI)

    val error = TextView(context).apply {
        setTextColor(context.getColor(R.color.club_warning))
        accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        visibility = View.GONE
    }
    fields.addView(error)
    val inputs = listOf(parent, child, zone)
    fun isValid(input: EditText): Boolean {
        val value = input.text.toString().trim()
        return if (input === zone) value == "UTC" || value in zones else value.length in 1..100
    }
    inputs.forEach { input ->
        input.doAfterTextChanged {
            if (error.tag === input && isValid(input)) {
                error.visibility = View.GONE
                error.tag = null
            }
        }
    }
    val scroll = ScrollView(context).apply { addView(fields) }
    return AlertDialog.Builder(context)
        .setTitle(R.string.club_edit_family)
        .setView(scroll)
        .setNegativeButton(R.string.club_family_cancel, null)
        .setPositiveButton(R.string.club_family_save, null)
        .create().apply {
            setOnShowListener {
                val positive = getButton(AlertDialog.BUTTON_POSITIVE)
                val negative = getButton(AlertDialog.BUTTON_NEGATIVE)
                positive.setOnClickListener {
                    val invalidField = inputs.firstOrNull { !isValid(it) }
                    if (invalidField != null) {
                        error.tag = invalidField
                        error.setText(if (invalidField == zone) {
                            R.string.club_family_time_zone_error
                        } else R.string.club_family_name_error)
                        error.visibility = View.VISIBLE
                        invalidField.requestFocus()
                        scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
                        return@setOnClickListener
                    }
                    error.visibility = View.GONE
                    error.tag = null
                    positive.isEnabled = false
                    negative.isEnabled = false
                    setCancelable(false)
                    val parentName = parent.text.toString().trim()
                    val childName = child.text.toString().trim()
                    val timeZone = zone.text.toString().trim()
                    save(jsonObject("parentName" to parentName, "childName" to childName, "timeZone" to timeZone)) { message ->
                        if (message == null) {
                            dismiss()
                        } else if (isShowing) {
                            error.text = message
                            error.visibility = View.VISIBLE
                            positive.isEnabled = true
                            negative.isEnabled = true
                            setCancelable(true)
                            scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
                        }
                    }
                }
            }
            show()
        }
}

internal fun starLedgerDialog(context: Context, ledger: JSONObject, zone: ZoneId): AlertDialog {
    val content = dialogContent(context)
    val locale = Locale.forLanguageTag("pt-BR")
    val numbers = NumberFormat.getIntegerInstance(locale)
    val dates = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT).withLocale(locale).withZone(zone)
    content.addView(TextView(context).apply {
        text = context.getString(R.string.club_ledger_balance, numbers.format(ledger.optLong("starBalance")))
        textSize = 21f
        typeface = Typeface.DEFAULT_BOLD
    })
    val entries = ledger.rows("entries")
    if (entries.isEmpty()) {
        content.addView(TextView(context).apply {
            setText(R.string.club_ledger_empty)
            textSize = 15f
            setPadding(0, context.dp(15), 0, 0)
        })
    }
    entries.forEach { entry ->
        val title = when (entry.optString("kind")) {
            "opening_balance" -> R.string.club_ledger_opening
            "task_approved" -> R.string.club_ledger_task_credit
            "reward_reserved" -> R.string.club_ledger_reward_reserve
            "reward_fulfilled" -> R.string.club_ledger_reward_deliver
            "reward_refunded" -> R.string.club_ledger_reward_refund
            "quiz_bonus" -> R.string.club_ledger_quiz_bonus
            else -> R.string.club_ledger_movement
        }
        val amount = entry.optLong("amount")
        val movement = numbers.format(amount).let { if (amount > 0) "+$it" else it }
        val date = runCatching { dates.format(Instant.parse(entry.getString("createdAt"))) }
            .getOrElse { context.getString(R.string.club_ledger_date_unknown) }
        val after = context.getString(R.string.club_ledger_balance_after, numbers.format(entry.optLong("balanceAfter")))
        content.addView(TextView(context).apply {
            text = context.getString(R.string.club_ledger_entry, context.getString(title), movement)
            textSize = 17f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, context.dp(15), 0, context.dp(3))
        })
        content.addView(TextView(context).apply {
            text = "$date\n$after"
            textSize = 14f
            setTextColor(context.getColor(R.color.club_paper_muted))
        })
    }
    return AlertDialog.Builder(context)
        .setTitle(R.string.club_ledger_title)
        .setView(ScrollView(context).apply { addView(content) })
        .setPositiveButton(R.string.club_ledger_close, null)
        .show()
}

private fun dialogContent(context: Context) = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    setPadding(context.dp(22), context.dp(10), context.dp(22), context.dp(16))
}

private fun LinearLayout.addField(field: EditText, label: Int, value: String, flags: Int = InputType.TYPE_TEXT_FLAG_CAP_WORDS) {
    field.apply {
        id = View.generateViewId()
        inputType = InputType.TYPE_CLASS_TEXT or flags
        setSingleLine(true)
        minHeight = context.dp(48)
        importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
        setText(value)
    }
    addView(TextView(context).apply {
        setText(label)
        textSize = 15f
        labelFor = field.id
        setPadding(0, context.dp(8), 0, 0)
    })
    addView(field, LinearLayout.LayoutParams(-1, -2))
}

private fun Context.dp(value: Int): Int = (value * resources.displayMetrics.density).roundToInt()
