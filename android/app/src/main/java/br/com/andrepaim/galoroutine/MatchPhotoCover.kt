package br.com.andrepaim.galoroutine

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.Drawable
import kotlin.math.roundToInt

/** Positions the matchday photograph without letting bitmap dimensions size the contents. */
internal class MatchPhotoCover(private val bitmap: Bitmap, private val artworkHeight: Int) : Drawable() {
    private val source = Rect()
    private val destination = Rect()
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG).apply { color = Color.BLACK }

    override fun onBoundsChange(bounds: Rect) {
        if (bounds.isEmpty) return
        val height = minOf(bounds.height(), artworkHeight)
        val scale = height.toFloat() / bitmap.height
        val width = minOf(bounds.width(), (bitmap.width * scale).roundToInt())
        val sourceWidth = (width / scale).roundToInt().coerceIn(1, bitmap.width)
        source.set(bitmap.width - sourceWidth, 0, bitmap.width, bitmap.height)
        destination.set(bounds.right - width, bounds.top, bounds.right, bounds.top + height)
    }

    override fun draw(canvas: Canvas) {
        if (bounds.isEmpty) return
        canvas.drawRect(bounds, paint)
        canvas.drawBitmap(bitmap, source, destination, paint)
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
    override fun getOpacity() = PixelFormat.OPAQUE
}
