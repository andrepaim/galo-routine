package br.com.andrepaim.galoroutine

import android.graphics.Bitmap
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.Button
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SparkViewsTest {
    @Test
    fun privateLabelsLeaveTheViewOnAccessLossAndTaskRowsHaveNoActions() {
        val task = SparkTask("Ler um capítulo", 3, true)
        val today = SparkToday("Bia", 9, listOf(task, SparkTask("Arrumar a mochila", 2, false)))
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
            lateinit var views: SparkViews
            scenario.onActivity { activity ->
                views = SparkViews(activity, {}, {}, {}, {})
                activity.window.decorView.rootWindowInsets?.let { insets ->
                    val safe = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                    views.root.setPadding(safe.left, safe.top, safe.right, safe.bottom)
                }
                activity.setContentView(views.root)
                views.show(SparkScreen.Today(today))
                val labels = children(views.root).filterIsInstance<TextView>().toList()
                assertTrue(labels.any { today.childName in it.text })
                assertTrue(labels.any { it.text.toString() == task.name })
                assertEquals(setOf("Sair", "Atualizar"), labels.filterIsInstance<Button>().map { it.text.toString() }.toSet())
                assertFalse(labels.first { it.text.toString() == task.name }.isClickable)
            }
            capture("android-hoje.png")

            for ((screen, screenshot) in listOf(
                SparkScreen.NoAccess to "android-sem-acesso.png",
                SparkScreen.Offline to "android-sem-conexao.png",
                SparkScreen.SignedOut() to "android-entrar.png",
            )) {
                scenario.onActivity {
                    views.show(SparkScreen.Today(today))
                    views.show(screen)
                    val labels = children(views.root).filterIsInstance<TextView>()
                    assertFalse(labels.any { today.childName in it.text || task.name in it.text })
                }
                instrumentation.waitForIdleSync()
                capture(screenshot)
            }
        }
    }

    private fun children(view: View): Sequence<View> = sequence {
        yield(view)
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) yieldAll(children(view.getChildAt(index)))
        }
    }

    private fun capture(filename: String) {
        if (InstrumentationRegistry.getArguments().getString("sparkScreenshots") != "true") return
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.waitForIdleSync()
        val bitmap = checkNotNull(instrumentation.uiAutomation.takeScreenshot())
        val directory = checkNotNull(instrumentation.targetContext.getExternalFilesDir(null))
        File(directory, filename).outputStream().use { output -> bitmap.compress(Bitmap.CompressFormat.PNG, 100, output) }
        bitmap.recycle()
    }
}
