package br.com.andrepaim.galoroutine

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.util.Base64
import com.google.firebase.firestore.Blob
import com.google.firebase.firestore.DocumentReference
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.util.UUID
import kotlin.math.roundToInt

private const val MAX_PROOF_NOTE = 500
private const val MAX_PROOF_PHOTO = 200 * 1024
private const val MAX_SOURCE_PHOTO = 20 * 1024 * 1024
private const val PROOF_EDGE = 960

internal fun validSparkProofNote(note: String) = note.isNotBlank() &&
    note.codePointCount(0, note.length) <= MAX_PROOF_NOTE &&
    note.none { it.isISOControl() && it !in "\n\r\t" }

internal class SparkTaskProof(val note: String?, private val photo: Blob?) {
    fun fields() = buildMap {
        note?.let { put("note", it) }
        photo?.let { put("photo", it) }
    }

    fun preview(): String? {
        val bytes = photo?.toBytes() ?: return null
        require(bytes.size in 5..MAX_PROOF_PHOTO &&
            bytes[0] == 0xff.toByte() && bytes[1] == 0xd8.toByte() && bytes[2] == 0xff.toByte() &&
            bytes[bytes.lastIndex - 1] == 0xff.toByte() && bytes.last() == 0xd9.toByte())
        val jpeg = normalizePhoto(bytes, sourceIsProof = true)
        return "data:image/jpeg;base64," + Base64.encodeToString(jpeg, Base64.NO_WRAP)
    }
}

internal fun DocumentReference.proofDocument() = collection("private").document("proof")

private fun loadPhoto(resolver: ContentResolver, uri: Uri): Blob {
    check(uri.scheme == ContentResolver.SCHEME_CONTENT)
    val bytes = resolver.openInputStream(uri)?.use { input ->
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(8 * 1024)
        while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            if (output.size() + count > MAX_SOURCE_PHOTO) throw IOException()
            output.write(buffer, 0, count)
        }
        output.toByteArray()
    } ?: throw IOException()
    return Blob.fromBytes(normalizePhoto(bytes))
}

private fun normalizePhoto(bytes: ByteArray, sourceIsProof: Boolean = false): ByteArray {
    val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(bytes))) { decoder, info, _ ->
        val (width, height) = info.size.let { it.width to it.height }
        val maxEdge = maxOf(width, height)
        require(width > 0 && height > 0 && width.toLong() * height <= 60_000_000)
        require(!sourceIsProof || (maxEdge <= PROOF_EDGE && info.mimeType == "image/jpeg"))
        val scale = minOf(1f, PROOF_EDGE.toFloat() / maxEdge)
        decoder.setTargetSize((width * scale).roundToInt().coerceAtLeast(1), (height * scale).roundToInt().coerceAtLeast(1))
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
    }
    try {
        for (quality in listOf(85, 72, 56, 40)) {
            val output = ByteArrayOutputStream()
            // Encoding only pixels in a new JPEG leaves out the source metadata.
            if (bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output) && output.size() in 5..MAX_PROOF_PHOTO) {
                return output.toByteArray()
            }
        }
    } finally {
        bitmap.recycle()
    }
    throw IOException()
}

internal class SparkTaskProofDraft(
    private val resolver: ContentResolver,
    private val scope: CoroutineScope,
    private val isAllowed: (SparkAction.PickTaskProof) -> Boolean,
    private val publish: () -> Unit,
) {
    private var work: Job? = null
    private var pickerFinished = false
    private var uri: Uri? = null
    private var status = "picking"
    private var photoId: String? = null
    private var photo: Blob? = null
    var target: SparkAction.PickTaskProof? = null
        private set

    val pickerOpen get() = target != null && !pickerFinished

    fun begin(request: SparkAction.PickTaskProof): Boolean {
        if (pickerOpen || !isAllowed(request)) return false
        discard()
        target = request
        status = "picking"
        publish()
        return true
    }

    fun receive(uri: Uri?) {
        if (target == null || pickerFinished) return
        pickerFinished = true
        this.uri = uri
        readIfAllowed()
    }

    fun pickerFailed() {
        val request = target ?: return
        if (!isAllowed(request)) return
        pickerFinished = true
        status = "error"
        publish()
    }

    fun readIfAllowed() {
        val request = target ?: return
        if (!pickerFinished || status != "picking" || work?.isActive == true || !isAllowed(request)) return
        val source = uri
        uri = null
        if (source == null) {
            discard()
            publish()
            return
        }
        work = scope.launch {
            val image = try {
                withContext(Dispatchers.IO) { loadPhoto(resolver, source) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                null
            }
            if (target !== request || !isAllowed(request)) return@launch
            status = if (image == null) "error" else "ready"
            photo = image
            photoId = image?.let { UUID.randomUUID().toString() }
            publish()
        }
    }

    fun attachment(action: SparkAction.CompleteTaskWithProof): Blob? {
        val request = target ?: return null
        if (!isAllowed(request) || request.taskId != action.completion.taskId || request.day != action.completion.day ||
            request.scope != action.scope || action.photoId != photoId) return null
        return photo
    }

    fun snapshot(error: String): JSONObject? {
        val request = target ?: return null
        if (!isAllowed(request)) return null
        return JSONObject().put("taskId", request.taskId).put("day", request.day)
            .put("requestId", request.requestId).put("status", status).put("photoId", photoId)
            .put("message", error.takeIf { status == "error" })
    }

    fun discard() {
        work?.cancel()
        work = null
        target = null
        pickerFinished = false
        uri = null
        photoId = null
        photo = null
    }
}
