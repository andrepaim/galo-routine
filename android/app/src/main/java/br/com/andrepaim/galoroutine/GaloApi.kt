package br.com.andrepaim.galoroutine

import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URI
import java.util.Locale

internal class ApiError(val status: Int, val code: String, message: String) : IOException(message)

internal class GaloApi(private val origin: String) {
    fun objectAt(
        path: String, token: String? = null, parentToken: String? = null,
        method: String = "GET", body: JSONObject? = null
    ): JSONObject = request(path, token, parentToken, method, body) as? JSONObject
        ?: throw IOException("Resposta inesperada do servidor.")

    fun optionalAt(path: String, token: String): JSONObject? {
        val data = request(path, token, null, "GET", null)
        if (data === JSONObject.NULL) return null
        return data as? JSONObject ?: throw IOException("Resposta inesperada do servidor.")
    }

    fun arrayAt(path: String, token: String, parentToken: String): List<JSONObject> =
        (request(path, token, parentToken, "GET", null) as? JSONArray
            ?: throw IOException("Resposta inesperada do servidor.")).objects()

    fun proofPhoto(completionId: String, token: String, parentToken: String): ByteArray = response(
        "/completions/${segment(completionId)}/proof", token, parentToken, "GET", null, "image/jpeg"
    ) { connection ->
        if (connection.contentType?.substringBefore(';') != "image/jpeg") {
            throw ProofError("O servidor não retornou uma foto do comprovante.")
        }
        connection.inputStream.use {
            it.readBounded(MAX_PROOF_PHOTO, "A foto do comprovante é grande demais para abrir.")
        }
    }

    private fun request(
        path: String, token: String?, parentToken: String?, method: String, body: JSONObject?
    ): Any = response(path, token, parentToken, method, body, "application/json") { connection ->
        val payload = connection.inputStream.bufferedReader().use { it.readText() }
        if (payload.isBlank()) JSONObject() else JSONTokener(payload).nextValue()
    }

    private fun <T> response(
        path: String, token: String?, parentToken: String?, method: String, body: JSONObject?,
        accept: String, read: (HttpURLConnection) -> T
    ): T {
        if (origin.isBlank()) throw IOException("Servidor da família ainda não configurado neste aplicativo.")
        val connection = URL("$origin/api/v1$path").openConnection() as HttpURLConnection
        return try {
            connection.requestMethod = method
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 4_000
            connection.readTimeout = 5_000
            connection.setRequestProperty("Accept", accept)
            if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
            if (parentToken != null) connection.setRequestProperty("X-Parent-Token", parentToken)
            if (body != null) {
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                connection.doOutput = true
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            val status = connection.responseCode
            if (status !in 200..299) {
                val error = connection.errorStream?.use {
                    runCatching { JSONObject(it.bufferedReader().readText()) }.getOrNull()
                }
                throw ApiError(status, error?.optString("code").orEmpty(), errorMessage(status))
            }
            read(connection)
        } finally {
            connection.disconnect()
        }
    }

    private fun errorMessage(status: Int) = when (status) {
        400 -> "Verifique os dados e tente de novo."
        401 -> "Acesso vencido ou código incorreto."
        403 -> "Este aparelho não tem acesso a essa ação."
        404 -> "Este item não está mais disponível."
        409 -> "Este item já mudou. Atualize e tente de novo."
        429 -> "Muitas tentativas. Aguarde e tente de novo."
        else -> "Não foi possível falar com o servidor."
    }
}

internal fun segment(id: String): String = Uri.encode(id)

internal fun apiOrigin(value: String, allowEmulatorHost: Boolean = false): String? {
    val uri = runCatching { URI(value.trim().trimEnd('/')) }.getOrNull() ?: return null
    val host = uri.host?.lowercase(Locale.ROOT) ?: return null
    val scheme = uri.scheme?.lowercase(Locale.ROOT)
    val loopback = host == "localhost" || host == "127.0.0.1" || (allowEmulatorHost && host == "10.0.2.2")
    if (scheme != "https" && !(scheme == "http" && loopback)) return null
    if (uri.userInfo != null || uri.query != null || uri.fragment != null || uri.path.isNotEmpty()) return null
    if (uri.port != -1 && uri.port !in 1..65535) return null
    val port = if (uri.port == -1) "" else ":${uri.port}"
    return "$scheme://$host$port"
}
