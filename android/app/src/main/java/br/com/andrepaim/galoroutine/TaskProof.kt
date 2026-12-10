package br.com.andrepaim.galoroutine

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.nio.ByteBuffer
import kotlin.math.roundToInt

internal const val MAX_PROOF_NOTE = 500
internal const val MAX_PROOF_PHOTO = 768 * 1024
private const val MAX_SOURCE_PHOTO = 20 * 1024 * 1024
private const val PROOF_EDGE = 1280
internal const val PROOF_SERVER_UPDATE = "Atualize o servidor da família para enviar comprovantes."

internal sealed interface TaskProof {
    data class Note(val text: String) : TaskProof
    data class Photo(val bytes: ByteArray) : TaskProof
}

internal fun org.json.JSONObject?.supportsCompletionProof(): Boolean =
    this?.optJSONObject("capabilities")?.optBoolean("completionProof") == true

internal class ProofError(message: String) : IOException(message)

internal fun decodeSelectedProof(resolver: ContentResolver, uri: Uri): TaskProof.Photo {
    val source = try {
        resolver.openInputStream(uri)?.use {
            it.readBounded(MAX_SOURCE_PHOTO, "Escolha uma foto de até 20 MB.")
        } ?: throw ProofError("Não foi possível abrir a foto.")
    } catch (error: ProofError) {
        throw error
    } catch (_: Exception) {
        throw ProofError("Não foi possível abrir a foto.")
    }

    val bitmap = try {
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(source))) { decoder, info, _ ->
            val width = info.size.width
            val height = info.size.height
            if (width.toLong() * height > 60_000_000L) throw ProofError("Escolha uma foto menor.")
            val scale = minOf(1f, PROOF_EDGE.toFloat() / maxOf(width, height))
            decoder.setTargetSize(
                (width * scale).roundToInt().coerceAtLeast(1), (height * scale).roundToInt().coerceAtLeast(1)
            )
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        }
    } catch (_: Exception) {
        throw ProofError("Não foi possível abrir a foto. Escolha outra imagem.")
    }

    try {
        for (quality in listOf(84, 67)) {
            val output = ByteArrayOutputStream()
            if (bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output) && output.size() in 1..MAX_PROOF_PHOTO) {
                return TaskProof.Photo(output.toByteArray())
            }
        }
    } finally {
        bitmap.recycle()
    }
    throw ProofError("A foto ficou muito grande. Escolha outra imagem.")
}

internal fun previewProofPhoto(bytes: ByteArray): Bitmap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth !in 1..PROOF_EDGE || bounds.outHeight !in 1..PROOF_EDGE) {
        throw ProofError("Não foi possível abrir a foto do comprovante.")
    }
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        ?: throw ProofError("Não foi possível abrir a foto do comprovante.")
}

internal fun InputStream.readBounded(limit: Int, tooLarge: String): ByteArray {
    val output = ByteArrayOutputStream()
    val buffer = ByteArray(8 * 1024)
    while (true) {
        val count = read(buffer)
        if (count < 0) break
        if (output.size() + count > limit) throw ProofError(tooLarge)
        output.write(buffer, 0, count)
    }
    return output.toByteArray()
}
