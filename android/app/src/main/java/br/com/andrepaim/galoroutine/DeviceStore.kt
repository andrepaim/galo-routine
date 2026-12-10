package br.com.andrepaim.galoroutine

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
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
    val id: String, val taskId: String, val date: String, val undo: Boolean, val completionId: String? = null
) {
    constructor(value: JSONObject) : this(
        value.getString("id"), value.getString("taskId"), value.getString("date"), value.getBoolean("undo"),
        value.text("completionId")
    )

    fun json() = jsonObject("id" to id, "taskId" to taskId, "date" to date, "undo" to undo, "completionId" to completionId)
}

internal class DeviceStore(context: Context) {
    private val preferences = context.getSharedPreferences("galo.family", Context.MODE_PRIVATE)

    fun session(): DeviceSession? {
        val encrypted = preferences.getString("session", null) ?: return null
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
    }

    fun clear() = verifyWrite(preferences.edit().clear().commit())

    fun today(): JSONObject? = preferences.getString("today", null)?.let(::JSONObject)

    fun commands(): List<CompletionCommand> =
        JSONArray(preferences.getString("commands", "[]")).objects().map(::CompletionCommand)

    fun saveToday(value: JSONObject, commands: List<CompletionCommand>) {
        verifyWrite(preferences.edit()
            .putString("today", value.toString())
            .putString("commands", JSONArray(commands.map(CompletionCommand::json)).toString())
            .commit())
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
