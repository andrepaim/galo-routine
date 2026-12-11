package br.com.andrepaim.galoroutine

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.Shader
import android.graphics.drawable.Drawable
import kotlin.math.roundToInt

/** Crops the decorative shirt fabric without letting the bitmap size the copy. */
internal class MatchdayCover(
    private val bitmap: Bitmap,
    private val artworkHeight: Int,
    private val fullWidthCopy: Boolean
) : Drawable() {
    private val source = Rect()
    private val destination = Rect()
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG).apply { color = Color.BLACK }
    private val scrim = Paint()

    override fun onBoundsChange(bounds: Rect) {
        if (bounds.isEmpty) return
        val height = minOf(bounds.height(), artworkHeight)
        val scale = height.toFloat() / bitmap.height
        val width = minOf(bounds.width(), (bitmap.width * scale).roundToInt())
        val sourceWidth = (width / scale).roundToInt().coerceIn(1, bitmap.width)
        source.set(bitmap.width - sourceWidth, 0, bitmap.width, bitmap.height)
        destination.set(bounds.right - width, bounds.top, bounds.right, bounds.top + height)
        // Right-anchored cropping can bring the white stripes under the date on narrow screens.
        scrim.shader = LinearGradient(
            bounds.left.toFloat(), 0f, bounds.right.toFloat(), 0f,
            intArrayOf(Color.TRANSPARENT, 0xC8000000.toInt(), 0xC8000000.toInt(),
                if (fullWidthCopy) 0xC8000000.toInt() else Color.TRANSPARENT),
            floatArrayOf(0.12f, 0.22f, 0.62f, 0.79f),
            Shader.TileMode.CLAMP
        )
    }

    override fun draw(canvas: Canvas) {
        if (bounds.isEmpty) return
        canvas.drawRect(bounds, paint)
        canvas.drawBitmap(bitmap, source, destination, paint)
        canvas.drawRect(destination, scrim)
    }

    override fun setAlpha(alpha: Int) {
        paint.alpha = alpha
        scrim.alpha = alpha
        invalidateSelf()
    }

    override fun setColorFilter(colorFilter: ColorFilter?) {
        paint.colorFilter = colorFilter
        invalidateSelf()
    }

    @Deprecated("Deprecated in Android")
    override fun getOpacity() = PixelFormat.OPAQUE
}
