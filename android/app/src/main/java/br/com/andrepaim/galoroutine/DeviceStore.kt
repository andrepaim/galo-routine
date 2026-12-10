package br.com.andrepaim.galoroutine

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal data class DeviceSession(
    val token: String,
    val role: String,
    val familyId: String,
    val origin: String,
    val localId: String = UUID.randomUUID().toString()
)
internal data class CompletionCommand(
    val id: String, val taskId: String, val date: String, val undo: Boolean, val completionId: String? = null,
    val proofNote: String? = null, val hasProofPhoto: Boolean = false
) {
    constructor(value: JSONObject) : this(
        value.getString("id"), value.getString("taskId"), value.getString("date"), value.getBoolean("undo"),
        value.text("completionId"), value.text("proofNote"), value.optBoolean("hasProofPhoto")
    )

    fun json() = jsonObject("id" to id, "taskId" to taskId, "date" to date, "undo" to undo, "completionId" to completionId).apply {
        proofNote?.let { put("proofNote", it) }
        if (hasProofPhoto) put("hasProofPhoto", true)
    }
}

internal class DeviceStore(context: Context) {
    private val preferences = context.getSharedPreferences("galo.family", Context.MODE_PRIVATE)
    private val proofDirectory = File(context.noBackupFilesDir, "task-proof")

    fun session(): DeviceSession? {
        val encrypted = preferences.getString("session", null)
        if (encrypted == null) {
            discardUnusedProofPhotos(emptyList())
            return null
        }
        return try {
            val (iv, body) = encrypted.split('.').map { Base64.decode(it, Base64.NO_WRAP) }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
            val data = JSONObject(cipher.doFinal(body).toString(Charsets.UTF_8))
            val existingId = data.text("localId")
            DeviceSession(
                data.getString("token"), data.getString("role"), data.getString("familyId"), data.getString("origin"),
                existingId ?: UUID.randomUUID().toString()
            ).also { session ->
                if (existingId == null) saveSession(session, resetCache = false)
            }
        } catch (_: Exception) {
            clear()
            null
        }
    }

    fun pair(session: DeviceSession) = saveSession(session, resetCache = true)

    private fun saveSession(session: DeviceSession, resetCache: Boolean) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        val data = jsonObject(
            "token" to session.token, "role" to session.role, "familyId" to session.familyId,
            "origin" to session.origin, "localId" to session.localId
        )
        val encrypted = listOf(cipher.iv, cipher.doFinal(data.toString().toByteArray(Charsets.UTF_8)))
            .joinToString(".") { Base64.encodeToString(it, Base64.NO_WRAP) }
        val edit = preferences.edit()
        if (resetCache) edit.clear()
        verifyWrite(edit.putString("session", encrypted).commit())
        if (resetCache) discardUnusedProofPhotos(emptyList())
    }

    fun clear() {
        verifyWrite(preferences.edit().clear().commit())
        discardUnusedProofPhotos(emptyList())
    }

    fun today(): JSONObject? = preferences.getString("today", null)?.let(::JSONObject)

    fun commands(): List<CompletionCommand> =
        JSONArray(preferences.getString("commands", "[]")).objects().map(::CompletionCommand)

    fun saveToday(value: JSONObject, commands: List<CompletionCommand>) {
        verifyWrite(preferences.edit()
            .putString("today", value.toString())
            .putString("commands", JSONArray(commands.map(CompletionCommand::json)).toString())
            .commit())
        discardUnusedProofPhotos(commands)
    }

    fun saveProofPhoto(id: String, bytes: ByteArray, commands: List<CompletionCommand>) {
        if (bytes.size !in 1..MAX_PROOF_PHOTO) throw ProofError("Escolha uma foto menor.")
        discardUnusedProofPhotos(commands)
        val pendingBytes = proofDirectory.listFiles().orEmpty().sumOf(File::length)
        if (pendingBytes + bytes.size > 12L * 1024 * 1024) {
            throw ProofError("Há fotos aguardando sincronização. Você pode enviar uma nota.")
        }
        if (!proofDirectory.isDirectory && !proofDirectory.mkdirs()) throw ProofError("Não foi possível salvar a foto.")
        val photo = AtomicFile(proofFile(id))
        val stream = photo.startWrite()
        try {
            stream.write(bytes)
        } catch (error: Exception) {
            photo.failWrite(stream)
            throw error
        }
        photo.finishWrite(stream)
        if (photo.baseFile.length() != bytes.size.toLong()) throw ProofError("Não foi possível salvar a foto.")
    }

    fun proofPhoto(id: String): ByteArray = try {
        AtomicFile(proofFile(id)).openRead().use { it.readBounded(MAX_PROOF_PHOTO, "Foto muito grande.") }
            .takeIf { it.isNotEmpty() } ?: throw ProofError("A foto salva não está disponível.")
    } catch (_: IOException) {
        throw ProofError("A foto salva não está disponível.")
    }

    fun discardUnusedProofPhotos(commands: List<CompletionCommand>) {
        val retained = commands.asSequence().filter { it.hasProofPhoto }.map { "${it.id}.jpg" }.toSet()
        proofDirectory.listFiles()?.forEach { file -> if (file.name !in retained) file.delete() }
    }

    private fun proofFile(id: String): File {
        if (runCatching { UUID.fromString(id).toString() }.getOrNull() != id) throw ProofError("A foto salva não está disponível.")
        return File(proofDirectory, "$id.jpg")
    }

    fun shownItems(): Set<String> = preferences.getStringSet("shown-news", emptySet()).orEmpty().toSet()

    fun pendingShownItems(): Set<String> =
        preferences.getStringSet("outbox-shown-news", emptySet()).orEmpty().toSet()

    fun readOrder(): List<String> {
        val order = JSONArray(preferences.getString("read-order", "[]"))
        return (0 until order.length()).map { order.getString(it) }
    }

    fun saveShownItem(id: String, shared: Boolean) {
        val order = readOrder()
        val seen = shownItems()
        if (!shared && id in seen && order.lastOrNull() == id) return
        val edit = preferences.edit().putStringSet("shown-news", seen + id)
            .putString("read-order", JSONArray((order.filterNot { it == id } + id).takeLast(100)).toString())
        if (shared) edit.putStringSet("outbox-shown-news", pendingShownItems() + id)
        verifyWrite(edit.commit())
    }

    fun acknowledgeShownItems(ids: Set<String>) {
        verifyWrite(preferences.edit().putStringSet("outbox-shown-news", pendingShownItems() - ids).commit())
    }

    private fun secretKey(): SecretKey {
        val alias = "galo.device-session"
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val key = keyStore.getKey(alias, null)
        if (key is SecretKey) return key
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(
                alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
            generateKey()
        }
    }

    private fun verifyWrite(written: Boolean) {
        if (!written) throw IOException("Falha ao salvar neste aparelho.")
    }
}

internal fun jsonObject(vararg entries: Pair<String, Any?>) =
    JSONObject().apply { entries.forEach { (key, value) -> put(key, value ?: JSONObject.NULL) } }

internal fun JSONArray?.objects(): List<JSONObject> =
    if (this == null) emptyList() else (0 until length()).mapNotNull(::optJSONObject)

internal fun JSONObject.text(key: String): String? = if (isNull(key)) null else optString(key)

internal fun JSONObject.rows(key: String): List<JSONObject> = optJSONArray(key).objects()
