package br.com.andrepaim.galoroutine

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.BitmapDrawable
import android.os.SystemClock
import android.view.View
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin
import kotlin.math.sqrt

internal object GoalTiming {
    const val STRIKE_MS = 300L
    const val IMPACT_MS = 1_030L
    const val SETTLED_MS = 2_200L
}

/** A clock for one durable completion. Rebinding consumes the same shot instead of starting another. */
internal class GoalPlayback {
    private var startedAt: Long? = null
    private var stopped = false
    private var impactPassed = false

    fun frameTime(): Long = if (stopped || !ValueAnimator.areAnimatorsEnabled()) {
        GoalTiming.SETTLED_MS
    } else {
        val now = SystemClock.elapsedRealtime()
        val start = startedAt ?: now.also { startedAt = it }
        (now - start).coerceIn(0L, GoalTiming.SETTLED_MS)
    }

    fun beforeImpact(): Boolean = !stopped && ValueAnimator.areAnimatorsEnabled() &&
        (startedAt?.let { SystemClock.elapsedRealtime() - it < GoalTiming.IMPACT_MS } ?: true)

    fun takeImpact(elapsed: Long): Boolean {
        if (stopped || impactPassed || elapsed < GoalTiming.IMPACT_MS) return false
        impactPassed = true
        return true
    }

    fun stop() {
        stopped = true
    }
}

internal class GoalScene(
    context: Context,
    private val playback: GoalPlayback?,
    private val fixedFrame: Long? = null,
    private val onImpact: ((timely: Boolean) -> Unit)? = null
) : View(context) {
    private val renderer = GoalFrameRenderer(
        context.getColor(R.color.club_night_ink),
        (context.getDrawable(R.drawable.night_goal_stadium) as BitmapDrawable).bitmap,
        (context.getDrawable(R.drawable.night_match_ball) as BitmapDrawable).bitmap
    )

    init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val elapsed = fixedFrame ?: playback?.frameTime() ?: GoalTiming.SETTLED_MS
        renderer.drawFrame(canvas, width, height, elapsed)
        if (fixedFrame == null && playback?.takeImpact(elapsed) == true && onImpact != null) {
            post {
                if (isAttachedToWindow && isShown) {
                    // Reveal the result even if the UI missed the impact window.
                    val timely = playback.frameTime() < GoalTiming.IMPACT_MS + 170
                    onImpact(timely)
                }
            }
        }
        if (fixedFrame == null && elapsed < GoalTiming.SETTLED_MS && isAttachedToWindow && isShown) {
            postInvalidateOnAnimation()
        }
    }
}

private data class Spot(val x: Float, val y: Float) {
    fun towards(to: Spot, t: Float) = Spot(mix(x, to.x, t), mix(y, to.y, t))
}

private data class Ball(val point: Spot, val radius: Float, val rotation: Float)
private data class Net(val upperLeft: Spot, val upperRight: Spot, val lowerLeft: Spot, val lowerRight: Spot)

private fun mix(start: Float, end: Float, time: Float) = start + (end - start) * time
private fun unit(value: Float) = value.coerceIn(0f, 1f)
private fun smooth(t: Float): Float = t * t * (3f - 2f * t)
private fun window(elapsed: Long, start: Long, end: Long) = unit((elapsed - start).toFloat() / (end - start))

/** Composites a photographic pitch and football. Each frame is determined by the shot clock. */
internal class GoalFrameRenderer(
    private val night: Int,
    private val stadium: Bitmap,
    private val football: Bitmap
) {
    private val imagePaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val shade = Paint(Paint.ANTI_ALIAS_FLAG)
    private val stage = RectF(0f, 0f, WIDTH, HEIGHT)
    private val sprite = RectF()
    private val turfShadow = RectF()
    private val launch = Spot(56f, 147f)
    private val corner = Spot(327f, 53f)
    private val resting = Spot(331f, 107f)
    // Interior of the plate's front mouth. The white posts stay outside the mesh ripple.
    private val net = Net(Spot(211f, 50f), Spot(344f, 37f), Spot(211f, 111f), Spot(344f, 113f))
    private val mesh = FloatArray((MESH_COLUMNS + 1) * (MESH_ROWS + 1) * 2)
    private var fadeHeight = 0
    private var bottomFade: Shader? = null
    private var topFade: Shader? = null

    fun drawFrame(canvas: Canvas, width: Int, height: Int, frameMs: Long) {
        canvas.drawColor(night)
        if (width <= 0 || height <= 0) return
        val elapsed = frameMs.coerceIn(0L, GoalTiming.SETTLED_MS)
        val portrait = width.toFloat() / height < 2.45f
        val scaleToFill = maxOf(width / WIDTH, height / HEIGHT)
        val scaleToFit = minOf(width / WIDTH, height / HEIGHT)
        val flight = smooth(window(elapsed, GoalTiming.STRIKE_MS, GoalTiming.IMPACT_MS))
        val settle = smooth(window(elapsed, GoalTiming.IMPACT_MS + 70, GoalTiming.SETTLED_MS))
        val hit = window(elapsed, GoalTiming.IMPACT_MS - 38, GoalTiming.IMPACT_MS + 84)
        val punch = sin(hit * PI.toFloat()) * 0.035f
        val scale = (if (portrait) scaleToFill else scaleToFit) * (1f + flight * (0.104f - settle * 0.058f) + punch)
        val tracking = smooth(window(elapsed, GoalTiming.STRIKE_MS + 25, GoalTiming.IMPACT_MS - 25))
        val extraWidth = WIDTH * scale - width
        val offsetX = if (extraWidth > 0f) -extraWidth * mix(0.05f, 0.91f, tracking) else -extraWidth / 2f
        val extraHeight = HEIGHT * scale - height
        val offsetY = if (extraHeight > 0f) -extraHeight * mix(0.73f, 0.31f, tracking) else -extraHeight / 2f

        val shot = canvas.save()
        canvas.translate(offsetX, offsetY)
        canvas.scale(scale, scale)
        canvas.clipRect(stage)
        drawStadium(canvas, elapsed)
        val ball = ballAt(elapsed)
        drawShadow(canvas, ball, elapsed)
        drawMotionBlur(canvas, elapsed)
        drawBall(canvas, ball, 255)
        canvas.restoreToCount(shot)

        if (height != fadeHeight) {
            fadeHeight = height
            bottomFade = LinearGradient(0f, height * 0.85f, 0f, height.toFloat(),
                intArrayOf(night and 0x00FFFFFF, night), null, Shader.TileMode.CLAMP)
            topFade = LinearGradient(0f, 0f, 0f, height * 0.045f,
                intArrayOf(night, night and 0x00FFFFFF), null, Shader.TileMode.CLAMP)
        }
        shade.color = Color.WHITE
        shade.shader = topFade
        canvas.drawRect(0f, 0f, width.toFloat(), height * 0.045f, shade)
        shade.shader = bottomFade
        canvas.drawRect(0f, height * 0.85f, width.toFloat(), height.toFloat(), shade)
        shade.shader = null
    }

    private fun drawStadium(canvas: Canvas, elapsed: Long) {
        imagePaint.alpha = 255
        val afterImpact = (elapsed - GoalTiming.IMPACT_MS).toFloat() / 1000f
        if (afterImpact !in 0f..0.65f) {
            canvas.drawBitmap(stadium, null, stage, imagePaint)
            return
        }

        // The posts and stands are part of the plate. Move only its net, pinned to
        // the frame, with the disturbance travelling back from the impact point.
        var index = 0
        for (row in 0..MESH_ROWS) {
            val y = HEIGHT * row / MESH_ROWS
            val left = net.upperLeft.towards(net.lowerLeft, unit((y - net.upperLeft.y) /
                (net.lowerLeft.y - net.upperLeft.y)))
            val right = net.upperRight.towards(net.lowerRight, unit((y - net.upperRight.y) /
                (net.lowerRight.y - net.upperRight.y)))
            for (column in 0..MESH_COLUMNS) {
                val x = WIDTH * column / MESH_COLUMNS
                val u = (x - left.x) / (right.x - left.x)
                val top = mix(net.upperLeft.y, net.upperRight.y, unit(u))
                val bottom = mix(net.lowerLeft.y, net.lowerRight.y, unit(u))
                val v = (y - top) / (bottom - top)
                val stretch = if (u > 0f && u < 1f && v > 0f && v < 1f) {
                    netStretch(x, y, u, v, afterImpact)
                } else {
                    0f
                }
                mesh[index++] = x + stretch
                mesh[index++] = y - stretch * 0.5f
            }
        }
        canvas.drawBitmapMesh(stadium, MESH_COLUMNS, MESH_ROWS, mesh, 0, null, 0, imagePaint)
    }

    private fun netStretch(x: Float, y: Float, u: Float, v: Float, seconds: Float): Float {
        val dx = x - corner.x
        val dy = y - corner.y
        val spread = sqrt(dx * dx + dy * dy)
        val localTime = seconds - spread * 0.00135f
        if (localTime < 0f) return 0f
        val pinned = sin(u * PI.toFloat()) * sin(v * PI.toFloat())
        val locality = exp(-(dx * dx / 1680f + dy * dy / 740f))
        return sin(localTime * 34f) * exp(-seconds * 6.3f) * pinned * locality * 32f
    }

    private fun ballAt(elapsed: Long): Ball {
        if (elapsed < GoalTiming.STRIKE_MS) {
            val t = smooth(window(elapsed, 0, GoalTiming.STRIKE_MS))
            return Ball(Spot(launch.x - 3.3f * t, launch.y + 1.1f * t), 17.3f, -10f * t)
        }
        if (elapsed <= GoalTiming.IMPACT_MS) {
            val t = window(elapsed, GoalTiming.STRIKE_MS, GoalTiming.IMPACT_MS)
            val from = Spot(launch.x - 3.3f, launch.y + 1.1f)
            val first = Spot(139f, 67f)
            val second = Spot(248f, 22f)
            val a = from.towards(first, t)
            val b = first.towards(second, t)
            val c = second.towards(corner, t)
            return Ball(a.towards(b, t).towards(b.towards(c, t), t), mix(17.3f, 4.8f, t), 380f * t)
        }
        val t = window(elapsed, GoalTiming.IMPACT_MS, GoalTiming.IMPACT_MS + 650)
        val ball = corner.towards(resting, smooth(t))
        val absorption = sin(t * PI.toFloat()) * (1f - t) * 19f
        return Ball(Spot(ball.x + absorption, ball.y - absorption * 0.31f), 4.8f, 380f + t * 36f)
    }

    private fun drawShadow(canvas: Canvas, ball: Ball, elapsed: Long) {
        val t = window(elapsed, GoalTiming.STRIKE_MS, GoalTiming.IMPACT_MS)
        val landing = window(elapsed, GoalTiming.IMPACT_MS + 60, GoalTiming.IMPACT_MS + 630)
        val groundY = mix(164f, resting.y + 4f, t)
        val width = mix(14f, 4.8f, t) + sin(t * PI.toFloat()) * 2f
        val alpha = mix(111f, 45f, t) + landing * 43f
        turfShadow.set(ball.point.x - width, groundY - width * 0.24f,
            ball.point.x + width, groundY + width * 0.24f)
        shade.color = (alpha.toInt() shl 24) or 0x00010406
        canvas.drawOval(turfShadow, shade)
    }

    private fun drawMotionBlur(canvas: Canvas, elapsed: Long) {
        if (elapsed !in GoalTiming.STRIKE_MS + 50..GoalTiming.IMPACT_MS - 25) return
        // A short shutter smear, following samples of the same spinning football.
        drawBall(canvas, ballAt(elapsed - 23), 36)
        drawBall(canvas, ballAt(elapsed - 11), 78)
    }

    private fun drawBall(canvas: Canvas, ball: Ball, alpha: Int) {
        val save = canvas.save()
        canvas.translate(ball.point.x, ball.point.y)
        canvas.rotate(ball.rotation)
        sprite.set(-ball.radius, -ball.radius, ball.radius, ball.radius)
        imagePaint.alpha = alpha
        canvas.drawBitmap(football, null, sprite, imagePaint)
        canvas.restoreToCount(save)
    }

    private companion object {
        const val WIDTH = 400f
        const val HEIGHT = 194f
        const val MESH_COLUMNS = 64
        const val MESH_ROWS = 32
    }
}
