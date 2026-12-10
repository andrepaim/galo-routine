package br.com.andrepaim.galoroutine

import android.app.AlertDialog
import android.graphics.Rect
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.RadioButton
import android.widget.Spinner
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.time.LocalDate
import kotlin.math.roundToInt

@RunWith(AndroidJUnit4::class)
class EditorAccessibilityTest {
    @Test
    fun familyErrorClearsOnceTheTimeZoneIsValid() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            var saved: JSONObject? = null
            lateinit var dialog: AlertDialog
            scenario.onActivity { activity ->
                val profile = jsonObject("parentName" to "Paulo", "childName" to "Bia", "timeZone" to "America/Sao_Paulo")
                dialog = familySettingsDialog(activity, profile) { values, result ->
                    saved = values
                    result(null)
                }
            }
            InstrumentationRegistry.getInstrumentation().waitForIdleSync()
            scenario.onActivity {
                val zone = dialog.field<EditText>("Fuso horário")
                val save = dialog.getButton(AlertDialog.BUTTON_POSITIVE)

                zone.setText("Invalid/Nowhere")
                save.performClick()
                val message = dialog.control<TextView>("Digite um fuso horário IANA válido.")
                assertTrue(message.isShown)
                assertNull(saved)

                zone.setText("Invalid/Somewhere")
                assertTrue(message.isShown)
                zone.setText("America/Manaus")
                assertFalse(message.isShown)
                assertNull(saved)

                save.performClick()
                assertEquals("America/Manaus", saved?.getString("timeZone"))
                assertFalse(dialog.isShowing)
            }
        }
    }

    @Test
    fun requiredProofNoteStaysOpenUntilTextIsEntered() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            var proof: TaskProof.Note? = null
            lateinit var dialog: AlertDialog
            scenario.onActivity { activity ->
                dialog = ProofDialogs(activity).entry("Ler", pickPhoto = {}) { proof = it }
            }
            InstrumentationRegistry.getInstrumentation().waitForIdleSync()
            scenario.onActivity { activity ->
                val note = dialog.findViewById<EditText>(R.id.task_proof_note)
                val send = dialog.getButton(AlertDialog.BUTTON_POSITIVE)

                send.performClick()
                assertTrue(dialog.isShowing)
                assertNull(proof)
                assertEquals("Escreva uma nota para enviar.", note.error)

                note.setText("  Separei os livros.  ")
                send.performClick()
                assertFalse(dialog.isShowing)
                assertEquals(TaskProof.Note("Separei os livros."), proof)

                var pickingPhoto = false
                val photoDialog = ProofDialogs(activity).entry("Ler", pickPhoto = { pickingPhoto = true }) {}
                val choosePhoto = photoDialog.findViewById<Button>(R.id.choose_proof_photo)
                assertEquals("Escolher foto", choosePhoto.text.toString())
                choosePhoto.performClick()
                assertTrue(pickingPhoto)
                assertFalse(photoDialog.isShowing)
            }
        }
    }

    @Test
    fun taskLabelsPersistAndWeekdayControlsFollowRecurrence() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            lateinit var dialog: AlertDialog
            var submitted: JSONObject? = null
            scenario.onActivity { activity ->
                val item = jsonObject("name" to "Ler", "starValue" to 4, "requiresProof" to true)
                dialog = routineViews(activity).itemDialog(item, reward = false) { submitted = it }

                assertEquals("Ler", dialog.field<EditText>("Nome").text.toString())
                assertEquals("4", dialog.field<EditText>("Estrelas").text.toString())
                assertFalse(dialog.control<CheckBox>("Domingo").isShown)
                val proof = dialog.control<CheckBox>("Requer comprovante (foto/nota)")
                assertTrue(proof.isChecked)
                proof.performClick()
                assertFalse(proof.isChecked)

                dialog.control<RadioButton>("Dias da semana").performClick()
                assertTrue(dialog.control<CheckBox>("Domingo").isShown)
                dialog.control<CheckBox>("Segunda").performClick()
                dialog.control<RadioButton>("Todos os dias").performClick()
                assertFalse(dialog.control<CheckBox>("Segunda").isShown)
                dialog.control<RadioButton>("Dias da semana").performClick()
                assertTrue(dialog.control<CheckBox>("Segunda").isChecked)
            }
            InstrumentationRegistry.getInstrumentation().waitForIdleSync()
            scenario.onActivity {
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick()
                val values = checkNotNull(submitted)
                assertEquals(1, values.getJSONObject("recurrence").getJSONArray("days").getInt(0))
                assertTrue(values.has("requiresProof"))
                assertFalse(values.getBoolean("requiresProof"))
            }
        }
    }

    @Test
    fun quantityLabelAndValueAppearTogether() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val item = jsonObject("name" to "Filme", "starCost" to 5, "availability" to "limited", "quantity" to 2)
                val dialog = routineViews(activity).itemDialog(item, reward = true) {}
                val toggle = dialog.control<CheckBox>("Quantidade limitada")
                val quantity = dialog.field<EditText>("Quantidade")

                assertEquals("5", dialog.field<EditText>("Estrelas").text.toString())
                assertEquals("2", quantity.text.toString())
                assertTrue(dialog.control<TextView>("Quantidade").isShown)
                toggle.performClick()
                assertFalse(dialog.control<TextView>("Quantidade").isShown)
                assertFalse(quantity.isShown)
                toggle.performClick()
                assertTrue(quantity.isShown)
                assertEquals("2", quantity.text.toString())
                dialog.dismiss()
            }
        }
    }

    @Test
    fun customDaysFollowDurationAndThresholdsKeepTheirLabels() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            lateinit var dialog: AlertDialog
            scenario.onActivity { activity ->
                dialog = routineViews(activity).periodSettings(jsonObject(
                    "periodType" to "weekly", "customPeriodDays" to 10, "rewardThresholdPercent" to 85
                )) {}
                assertEquals("85", dialog.field<EditText>("Meta para recompensa (%)").text.toString())
                assertFalse(dialog.control<TextView>("Dias no período personalizado").isShown)
                val duration = dialog.field<Spinner>("Duração")
                val custom = (0 until duration.count).first { duration.getItemAtPosition(it) == "Personalizado" }
                duration.setSelection(custom)
            }
            InstrumentationRegistry.getInstrumentation().waitForIdleSync()
            scenario.onActivity {
                assertTrue(dialog.control<TextView>("Dias no período personalizado").isShown)
                assertEquals("10", dialog.field<EditText>("Dias no período personalizado").text.toString())
                dialog.dismiss()
            }
        }
    }

    @Test
    fun parentPinInputPassesThroughAllEightDigits() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val views = routineViews(activity)
                var entered = ""
                views.begin("pin")
                views.pin("Área da família") { entered = it }
                val field = views.root.findViewById<EditText>(R.id.parent_pin)
                field.setText("01234567")
                views.root.findViewById<View>(R.id.unlock_parent).performClick()
                assertEquals("01234567", entered)
                field.setText("012345678")
                assertEquals("01234567", field.text.toString())
            }
        }
    }

    @Test
    fun todayShowsTasksInTheFirstPortraitViewport() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                assumeTrue(activity.resources.configuration.fontScale == 1f)
                val day = LocalDate.now(familyZone(null)).toString()
                val tasks = listOf("Organizar a mochila", "Arrumar o quarto", "Praticar leitura").map { name ->
                    jsonObject("name" to name, "status" to "available", "starValue" to 2,
                        "description" to "Tarefa de hoje", "startTime" to "07:00", "endTime" to "19:00")
                }
                val today = jsonObject(
                    "childName" to "Bia", "date" to day, "starBalance" to 12,
                    "period" to jsonObject("status" to "active", "startDay" to day, "endDay" to day),
                    "tasks" to JSONArray(tasks)
                )
                val views = routineViews(activity)
                views.begin("today")
                views.toolbar()
                views.mainNavigation({}, {}, {})
                views.today(today) { _, _ -> }

                val frame = views.root
                val density = activity.resources.displayMetrics.density
                fun pixels(dp: Int) = (dp * density).roundToInt()
                fun exact(dp: Int) = View.MeasureSpec.makeMeasureSpec(pixels(dp), View.MeasureSpec.EXACTLY)
                frame.setPadding(0, pixels(24), 0, pixels(24))
                frame.measure(exact(360), exact(760))
                frame.layout(0, 0, pixels(360), pixels(760))

                fun bounds(description: String): Rect {
                    val view = frame.descendants().first { it.contentDescription == description }
                    return Rect().apply {
                        view.getDrawingRect(this)
                        frame.offsetDescendantRectToMyCoords(view, this)
                    }
                }
                val footer = bounds("Hoje")
                tasks.take(2).forEach { task ->
                    val name = task.getString("name")
                    val action = bounds("Concluir: $name")
                    assertTrue("$name is above bottom navigation at the initial scroll position", action.bottom <= footer.top)
                }
            }
        }
    }

    private fun routineViews(activity: MainActivity) = RoutineViews(activity)

    private inline fun <reified T : View> AlertDialog.field(name: String): T =
        checkNotNull(findViewById<T>(control<TextView>(name).labelFor))

    private inline fun <reified T : TextView> AlertDialog.control(name: String): T =
        labels().filterIsInstance<T>().first { it.text.toString() == name }

    private fun AlertDialog.labels(): Sequence<TextView> =
        checkNotNull(window).decorView.descendants().filterIsInstance<TextView>()

    private fun View.descendants(): Sequence<View> = sequence {
        yield(this@descendants)
        if (this@descendants is ViewGroup) {
            for (index in 0 until childCount) yieldAll(getChildAt(index).descendants())
        }
    }
}
