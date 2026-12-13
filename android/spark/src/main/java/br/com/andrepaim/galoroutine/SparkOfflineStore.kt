package br.com.andrepaim.galoroutine

import android.content.Context
import android.os.SystemClock
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal data class SparkOfflineLease(val boot: Int, val verifiedAt: Long, val deadline: Long) {
    fun remaining(boot: Int, elapsed: Long): Long =
        if (boot >= 0 && this.boot == boot && elapsed >= verifiedAt) (deadline - elapsed).coerceAtLeast(0) else 0

    companion object {
        fun new(boot: Int, elapsed: Long, now: Instant) = SparkOfflineLease(
            boot, elapsed, elapsed + minOf(Duration.ofHours(12), Duration.between(now, sparkNextDay(now))).toMillis(),
        )
    }
}

internal data class SparkSavedRoutine(
    val date: LocalDate, val today: SparkToday, val news: SparkSavedNews, val lease: SparkOfflineLease,
    val signedInAt: Long,
) {
    fun family(familyId: String) = SparkFirebase.FamilyView(familyId, today, date = date)
}

internal data class SparkSavedNews(val articles: List<SparkArticle> = emptyList(), val seen: List<String> = emptyList()) {
    fun addTo(snapshot: JSONObject) {
        snapshot.put("news", JSONObject().put("status", "ready").put("items", JSONArray(articles.map(SparkArticle::toJson))))
        snapshot.put("newsHistory", JSONObject().put("status", "ready").put("items", JSONArray(seen)))
    }
}

internal data class SparkOfflineData(
    val account: String, val familyId: String, val routine: SparkSavedRoutine? = null,
    val queue: List<SparkAction.CompleteTask> = emptyList(), val notice: SparkSubmission? = null,
)

// One encrypted envelope per Firebase project. The snapshot and outbox are replaced together.
internal class SparkOfflineStore(context: Context, project: String) {
    private val resolver = context.contentResolver
    private val alias = "spark-offline-v1-$project"
    private val file = AtomicFile(File(context.noBackupFilesDir, alias))
    private var data = load()

    fun ownedBy(account: String) = data?.takeIf { it.account == account }

    fun clearOtherAccount(account: String) {
        if (data?.account != account) clear()
    }

    fun clear() {
        file.delete()
        data = null
    }

    fun save(next: SparkOfflineData): Boolean = try {
        val cipher = Cipher.getInstance(CIPHER).apply { init(Cipher.ENCRYPT_MODE, key(create = true)) }
        val encrypted = cipher.doFinal(next.toJson().toString().toByteArray(Charsets.UTF_8))
        val output = file.startWrite()
        try {
            output.write(cipher.iv)
            output.write(encrypted)
            output.fd.sync()
            file.finishWrite(output)
        } catch (error: Exception) {
            file.failWrite(output)
            throw error
        }
        data = next
        true
    } catch (_: Exception) {
        false
    }

    fun lease(now: Instant) = SparkOfflineLease.new(boot(), SystemClock.elapsedRealtime(), now)

    fun remaining(routine: SparkSavedRoutine): Long = if (routine.date == sparkDay()) {
        routine.lease.remaining(boot(), SystemClock.elapsedRealtime())
    } else 0

    private fun boot() = Settings.Global.getInt(resolver, Settings.Global.BOOT_COUNT, -1)

    private fun load(): SparkOfflineData? = try {
        val bytes = file.readFully()
        val cipher = Cipher.getInstance(CIPHER).apply {
            init(Cipher.DECRYPT_MODE, key(create = false), GCMParameterSpec(128, bytes, 0, IV_LENGTH))
        }
        val plain = cipher.doFinal(bytes, IV_LENGTH, bytes.size - IV_LENGTH)
        JSONObject(plain.toString(Charsets.UTF_8)).offlineData()
    } catch (_: Exception) {
        null
    }

    private fun key(create: Boolean): SecretKey {
        val keys = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keys.getKey(alias, null) as? SecretKey)?.let { return it }
        check(create)
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build())
        }.generateKey()
    }

    private companion object {
        const val CIPHER = "AES/GCM/NoPadding"
        const val IV_LENGTH = 12
    }
}

internal fun SparkTask.toChildJson() = JSONObject().put("id", id).put("name", name).put("starValue", stars)
    .put("status", status).put("day", day).put("emoji", emoji).put("startTime", startTime).put("revision", revision)

/** Envelope format. Readers accept older versions and parse each part on its own, so one unreadable part keeps the rest. */
internal const val SPARK_OFFLINE_VERSION = 1

internal fun SparkOfflineData.toJson() = JSONObject().put("v", SPARK_OFFLINE_VERSION)
    .put("account", account).put("familyId", familyId)
    .put("routine", routine?.toJson()).put("notice", notice?.name)
    .put("queue", JSONArray(queue.map { action ->
        val expected = checkNotNull(action.expectation)
        JSONObject().put("taskId", action.taskId).put("day", action.day).put("requestId", action.requestId)
            .put("expectedName", expected.name).put("expectedStars", expected.stars).put("revision", action.revision)
    }))

private fun SparkSavedRoutine.toJson() = JSONObject().put("date", date.toString()).put("childName", today.childName)
    .put("avatar", today.avatar)
    .put("starBalance", today.starBalance).put("tasks", JSONArray(today.tasks.map(SparkTask::toChildJson)))
    .put("news", JSONArray(news.articles.map(SparkArticle::toJson))).put("seen", JSONArray(news.seen))
    .put("boot", lease.boot).put("verifiedAt", lease.verifiedAt).put("deadline", lease.deadline)
    .put("signedInAt", signedInAt)

internal fun JSONObject.offlineData() = SparkOfflineData(
    account = getString("account"), familyId = getString("familyId"),
    // A snapshot that no longer parses is refetched on the next connection. Never let it take the queue with it.
    routine = optJSONObject("routine")?.let { saved -> runCatching { saved.savedRoutine() }.getOrNull() },
    // Each saved task is the child's only record of a completion: keep every row that still parses.
    queue = optJSONArray("queue")?.let { rows ->
        List(rows.length()) { index -> runCatching { rows.getJSONObject(index).queuedTask() }.getOrNull() }.filterNotNull()
    }.orEmpty(),
    notice = optionalText("notice")?.let { name -> SparkSubmission.entries.firstOrNull { it.name == name } },
)

private fun JSONObject.queuedTask(): SparkAction.CompleteTask {
    val expected = SparkAction.TaskExpectation(getString("expectedName"), getInt("expectedStars"))
    return SparkAction.CompleteTask(getString("taskId"), getString("day"), getString("requestId"),
        expected, opt("revision").scheduleInteger())
}

private fun JSONObject.savedRoutine(): SparkSavedRoutine {
    val saved = this
    val tasks = saved.getJSONArray("tasks").objects { row ->
        val status = row.getString("status")
        SparkTask(row.getString("name"), row.getInt("starValue"), status == "done", row.getString("id"), status,
            row.optionalText("day"), row.optionalText("emoji"), row.optionalText("startTime"),
            row.opt("revision").scheduleInteger())
    }
    val news = saved.getJSONArray("news").objects { row ->
        SparkArticle(row.getString("id"), row.getString("title"), row.getString("summary"), row.getString("source"),
            row.getString("publishedAt"), row.getString("url"))
    }
    val seen = saved.getJSONArray("seen")
    return SparkSavedRoutine(LocalDate.parse(saved.getString("date")),
        SparkToday(saved.getString("childName"), saved.getInt("starBalance"), tasks, saved.optionalText("avatar")),
        SparkSavedNews(news, List(seen.length()) { seen.getString(it) }),
        SparkOfflineLease(saved.getInt("boot"), saved.getLong("verifiedAt"), saved.getLong("deadline")),
        saved.getLong("signedInAt"))
}


private fun JSONObject.optionalText(key: String) = opt(key) as? String

private fun <T> JSONArray.objects(convert: (JSONObject) -> T) = List(length()) { convert(getJSONObject(it)) }
