package br.com.andrepaim.galoroutine

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.os.SystemClock
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.text.InputFilter
import android.text.InputType
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.KeyGenerator
import javax.crypto.Mac
import javax.crypto.SecretKey

internal data class PinAttempts(val attempts: Int, val boot: Int, val time: Long) {
    fun remaining(now: Long, currentBoot: Int): Long {
        if (attempts < 5) return 0
        // After reboot use uptime as a conservative bound on elapsed time.
        val elapsed = if (boot == currentBoot && currentBoot >= 0) now - time else now
        return (300_000 - elapsed.coerceAtLeast(0)).coerceAtLeast(0)
    }

    fun failed(now: Long, currentBoot: Int) =
        PinAttempts(if (attempts >= 5) 1 else attempts + 1, currentBoot, now)
}

// Device-local UI gate. Firebase membership and reviewer authorization still apply to every write.
// No PIN, verifier, or attempt counter goes through the WebView.
internal class SparkParentPin(private val activity: Activity) {
    private val prefs = activity.getSharedPreferences("parent-lock", Context.MODE_PRIVATE)
    private var dialog: AlertDialog? = null
    val visible get() = dialog != null

    fun key(uid: String, family: String) = Base64.encodeToString(
        MessageDigest.getInstance("SHA-256").digest("$uid\u0000$family".toByteArray()), Base64.NO_WRAP)

    fun enabled(key: String) = prefs.contains(key)

    private fun verifier(key: String, digits: ByteArray): ByteArray {
        val alias = "galo.parent.v1"
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val secret = store.getKey(alias, null) as? SecretKey ?: run {
            check(!enabled(key))
            KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_HMAC_SHA256, "AndroidKeyStore").apply {
                init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN).build())
            }.generateKey()
        }
        return Mac.getInstance("HmacSHA256").run {
            init(secret)
            update(key.toByteArray())
            doFinal(digits)
        }
    }

    fun dismiss() {
        dialog?.dismiss()
        dialog = null
    }

    fun prompt(key: String, setup: Boolean, valid: () -> Boolean, done: (Boolean) -> Unit) {
        if (visible) return
        val density = activity.resources.displayMetrics.density
        val pad = (24 * density).toInt()
        val container = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad / 2, pad, 0)
        }
        val hint = TextView(activity).apply {
            textSize = 15f
            setTextColor(0xffeeeeee.toInt())
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            setText(if (setup) R.string.pin_setup else R.string.pin_prompt)
        }
        val input = EditText(activity).apply {
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
            imeOptions = EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
            isSaveEnabled = false
            gravity = Gravity.CENTER
            textSize = 26f
            letterSpacing = .28f
            setTextColor(0xffffcf43.toInt())
            filters = arrayOf(InputFilter.LengthFilter(6))
            contentDescription = activity.getString(R.string.pin_title)
        }
        container.addView(hint)
        container.addView(input)
        var first: ByteArray? = null
        val box = AlertDialog.Builder(activity, android.R.style.Theme_Material_Dialog_Alert)
            .setTitle(R.string.pin_title).setView(container)
            .setNegativeButton(android.R.string.cancel) { _, _ -> done(false) }
            .setPositiveButton(R.string.pin_continue, null)
            .setOnCancelListener { done(false) }
            .setOnDismissListener {
                input.text.clear()
                first?.fill(0)
                if (dialog === it) dialog = null
            }.create()
        dialog = box
        box.window?.apply {
            addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE)
        }
        input.requestFocus()
        box.show()
        val confirm = box.getButton(AlertDialog.BUTTON_POSITIVE)
        confirm.setOnClickListener {
            if (!valid()) {
                box.dismiss()
                done(false)
                return@setOnClickListener
            }
            if (input.length() != 6 || input.text.any { it !in '0'..'9' }) {
                hint.setText(R.string.pin_length)
                return@setOnClickListener
            }
            val digits = ByteArray(6) { input.text[it].code.toByte() }
            input.text.clear()
            try {
                val now = SystemClock.elapsedRealtime()
                val boot = Settings.Global.getInt(activity.contentResolver, Settings.Global.BOOT_COUNT, -1)
                val attempts = PinAttempts(prefs.getInt("$key.n", 0), prefs.getInt("$key.boot", -1),
                    prefs.getLong("$key.time", 0))
                if (!setup && attempts.remaining(now, boot) > 0) {
                    hint.text = activity.getString(R.string.pin_wait, (attempts.remaining(now, boot) + 59_999) / 60_000)
                    return@setOnClickListener
                }
                val actual = verifier(key, digits)
                val editor = prefs.edit()
                if (setup) {
                    if (first == null) {
                        first = actual
                        hint.setText(R.string.pin_confirm)
                        return@setOnClickListener
                    }
                    if (!MessageDigest.isEqual(first, actual)) {
                        first?.fill(0)
                        first = null
                        hint.setText(R.string.pin_mismatch)
                        return@setOnClickListener
                    }
                    editor.putString(key, Base64.encodeToString(actual, Base64.NO_WRAP))
                } else {
                    val saved = Base64.decode(checkNotNull(prefs.getString(key, null)), Base64.NO_WRAP)
                    if (!MessageDigest.isEqual(saved, actual)) {
                        val next = attempts.failed(now, boot)
                        check(editor.putInt("$key.n", next.attempts).putInt("$key.boot", boot)
                            .putLong("$key.time", now).commit())
                        hint.text = if (next.attempts == 5) activity.getString(R.string.pin_wait, 5L)
                            else activity.getString(R.string.pin_wrong, 5 - next.attempts)
                        return@setOnClickListener
                    }
                }
                check(editor.remove("$key.n").remove("$key.time").remove("$key.boot").commit())
            } catch (_: Exception) {
                hint.setText(R.string.pin_error)
                return@setOnClickListener
            } finally {
                digits.fill(0)
            }
            box.dismiss()
            done(true)
        }
        input.setOnEditorActionListener { _, action, _ ->
            action == EditorInfo.IME_ACTION_DONE && confirm.performClick()
        }
    }
}
