package br.com.andrepaim.galoroutine

import android.app.AlertDialog
import android.content.Context
import android.graphics.Bitmap
import android.text.InputFilter
import android.text.InputType
import android.view.View
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import kotlin.math.roundToInt

internal class ProofDialogs(private val context: Context) {
    fun entry(taskName: String, pickPhoto: () -> Unit, submit: (TaskProof.Note) -> Unit): AlertDialog {
        val fields = fields()
        fields.addView(TextView(context).apply {
            text = taskName
            textSize = 18f
            isAccessibilityHeading = true
        })
        fields.addView(TextView(context).apply {
            text = "Envie uma nota ou escolha uma foto."
            textSize = 16f
            setPadding(0, dp(5), 0, dp(12))
        })
        fields.addView(TextView(context).apply {
            text = "Nota sobre a tarefa"
            labelFor = R.id.task_proof_note
        })
        val note = EditText(context).apply {
            id = R.id.task_proof_note
            isSaveEnabled = false
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            minLines = 3
            filters = arrayOf(InputFilter.LengthFilter(MAX_PROOF_NOTE))
        }
        fields.addView(note)
        val dialog = AlertDialog.Builder(context).setTitle("Comprovante")
            .setView(scroll(fields)).setNegativeButton("Cancelar", null)
            .setNeutralButton("Escolher foto") { _, _ -> pickPhoto() }
            .setPositiveButton("Enviar nota", null).create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val text = note.text.toString().trim()
                if (text.isBlank()) {
                    note.error = "Escreva uma nota para enviar."
                } else {
                    dialog.dismiss()
                    submit(TaskProof.Note(text))
                }
            }
        }
        dialog.show()
        return dialog
    }

    fun photo(taskName: String, bitmap: Bitmap, submit: (() -> Unit)? = null): AlertDialog {
        val fields = fields()
        fields.addView(TextView(context).apply {
            text = taskName
            textSize = 16f
            setPadding(0, 0, 0, dp(8))
        })
        fields.addView(ImageView(context).apply {
            contentDescription = "Comprovante de $taskName"
            scaleType = ImageView.ScaleType.FIT_CENTER
            adjustViewBounds = true
            maxHeight = dp(360)
            setImageBitmap(bitmap)
        }, LinearLayout.LayoutParams(-1, -2))
        val dialog = AlertDialog.Builder(context).setTitle(if (submit == null) "Foto do comprovante" else "Enviar foto?")
            .setView(scroll(fields))
        if (submit == null) {
            dialog.setPositiveButton("Fechar", null)
        } else {
            dialog.setNegativeButton("Cancelar", null)
            dialog.setPositiveButton("Enviar foto") { _, _ -> submit() }
        }
        return dialog.show()
    }

    private fun fields() = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(22), dp(5), dp(22), dp(12))
    }

    private fun scroll(fields: View) = ScrollView(context).apply { addView(fields) }

    private fun dp(value: Int) = (value * context.resources.displayMetrics.density).roundToInt()
}
