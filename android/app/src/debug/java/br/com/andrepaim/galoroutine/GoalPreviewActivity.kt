package br.com.andrepaim.galoroutine

import android.app.Activity
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import androidx.core.view.WindowCompat
import kotlin.math.roundToInt

/** Local-only motion proof. Pass frame_ms to stop at one deterministic frame. */
class GoalPreviewActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val frame = intent.getLongExtra("frame_ms", -1L).takeIf { it >= 0 }
        val playback = if (frame == null) GoalPlayback() else null
        val stage = GoalScene(this, playback, fixedFrame = frame)
        val height = (194 * resources.displayMetrics.density).roundToInt()
        val night = getColor(R.color.club_night_ink)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
        val canvas = FrameLayout(this).apply {
            setBackgroundColor(night)
            layoutDirection = View.LAYOUT_DIRECTION_LTR
            addView(stage, FrameLayout.LayoutParams(-1, height, Gravity.CENTER))
        }
        setContentView(canvas)
    }
}
