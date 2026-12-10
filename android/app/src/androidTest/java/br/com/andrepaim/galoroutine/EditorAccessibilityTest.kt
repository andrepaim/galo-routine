package br.com.andrepaim.galoroutine

import android.app.AlertDialog
import android.view.View
import android.view.ViewGroup
import android.widget.CheckBox
import android.widget.EditText
import android.widget.RadioButton
import android.widget.Spinner
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class EditorAccessibilityTest {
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
                assertFalse(dialog.labels().any { it.text.toString() == "Exige comprovação" })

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
                assertFalse(values.has("requiresProof"))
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
                views.begin("pin", "Área da família", includeTitle = true)
                views.pin({ entered = it }) {}
                val field = views.root.findViewById<EditText>(R.id.parent_pin)
                field.setText("01234567")
                views.root.findViewById<View>(R.id.unlock_parent).performClick()
                assertEquals("01234567", entered)
                field.setText("012345678")
                assertEquals("01234567", field.text.toString())
            }
        }
    }

    private fun routineViews(activity: MainActivity): RoutineViews =
        activity.assets.open("galo.json").bufferedReader().use { RoutineViews(activity, ProntoProgram(it.readText())) }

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
