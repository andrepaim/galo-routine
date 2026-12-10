package br.com.andrepaim.galoroutine

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.drawable.Drawable
import kotlin.math.roundToInt

/** Positions the cover illustration without letting bitmap dimensions size the contents. */
internal class RoosterCover(private val bitmap: Bitmap, private val artworkHeight: Int) : Drawable() {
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

/** Cut-outs and rails are decoration. The ticket contents still lay out as standard Android views. */
internal class ProgrammeTicket(
    private val fill: Int,
    private val line: Int,
    private val density: Float,
    private val perforated: Boolean = false,
    private val rail: Int? = null,
    private val serratedBottom: Boolean = false
) : Drawable() {
    private val silhouette = Path()
    private val cuts = Path()
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val perforation = DashPathEffect(floatArrayOf(2 * density, 3 * density), 0f)
    private var midX = 0f
    private var alpha = 255

    override fun onBoundsChange(bounds: Rect) {
        if (bounds.isEmpty) return
        val halfPoint = density / 2
        val area = RectF(bounds).apply { inset(halfPoint, halfPoint) }
        val radius = if (serratedBottom) 0f else 6 * density
        silhouette.reset()
        silhouette.addRoundRect(area, radius, radius, Path.Direction.CW)
        cuts.reset()
        midX = area.centerX()
        if (perforated) {
            cuts.addCircle(midX, area.top, 5 * density, Path.Direction.CW)
            cuts.addCircle(midX, area.bottom, 5 * density, Path.Direction.CW)
        }
        if (serratedBottom) {
            val step = 8 * density
            var x = area.left
            while (x < area.right) {
                cuts.moveTo(x, area.bottom + density)
                cuts.lineTo(x + step / 2, area.bottom - 3 * density)
                cuts.lineTo(x + step, area.bottom + density)
                cuts.close()
                x += step
            }
        }
        silhouette.op(cuts, Path.Op.DIFFERENCE)
    }

    override fun draw(canvas: Canvas) {
        paint.style = Paint.Style.FILL
        setPaintColor(fill)
        canvas.drawPath(silhouette, paint)
        if (rail != null) {
            val save = canvas.save()
            canvas.clipPath(silhouette)
            val left = bounds.left.toFloat()
            val top = bounds.top.toFloat()
            val bottom = bounds.bottom.toFloat()
            setPaintColor(rail)
            canvas.drawRect(left + density, top, left + 4 * density, bottom, paint)
            canvas.drawRect(left + 6 * density, top, left + 7 * density, bottom, paint)
            canvas.restoreToCount(save)
        }
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = density
        setPaintColor(line)
        canvas.drawPath(silhouette, paint)
        if (perforated) {
            val inset = 9 * density
            paint.pathEffect = perforation
            canvas.drawLine(midX, bounds.top + inset, midX, bounds.bottom - inset, paint)
            paint.pathEffect = null
        }
    }

    private fun setPaintColor(color: Int) {
        paint.color = color
        paint.alpha = Color.alpha(color) * alpha / 255
    }

    override fun setAlpha(alpha: Int) {
        this.alpha = alpha
        invalidateSelf()
    }

    override fun setColorFilter(colorFilter: ColorFilter?) {
        paint.colorFilter = colorFilter
        invalidateSelf()
    }

    @Deprecated("Deprecated in Android")
    override fun getOpacity() = PixelFormat.TRANSLUCENT
}
