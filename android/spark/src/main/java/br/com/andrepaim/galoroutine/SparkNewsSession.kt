package br.com.andrepaim.galoroutine

import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.ListenerRegistration
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.time.Instant

internal data class SparkArticle(
    val id: String, val title: String, val summary: String, val source: String,
    val publishedAt: String, val url: String,
) {
    fun toJson(): JSONObject = JSONObject().put("id", id).put("title", title).put("summary", summary)
        .put("source", source).put("publishedAt", publishedAt).put("url", url)
}

internal fun DocumentSnapshot.sparkArticles(): List<SparkArticle> = rows().map { row ->
    val url = URI(row.text("url"))
    require(url.scheme == "https" && !url.host.isNullOrBlank() && url.userInfo == null)
    val date = row.text("publishedAt")
    Instant.parse(date)
    SparkArticle(row.itemId(), row.text("title"), row["summary"] as? String ?: "", row.text("source"), date, url.toString())
}

internal data class SparkSeenArticle(val id: String, val seenAt: Timestamp)

internal class SparkNewsSession(private val scope: CoroutineScope, private val publish: () -> Unit) {
    private data class Account(val firebase: SparkFirebase, val uid: String, val familyId: String)

    private var account: Account? = null
    private var feedWatch: ListenerRegistration? = null
    private var historyWatch: ListenerRegistration? = null
    private var feedTimeout: Job? = null
    private var historyTimeout: Job? = null
    private var markJob: Job? = null
    private var matches = emptyList<Map<String, String>>()
    private var feedStatus = "loading"
    private var historyStatus = "loading"
    private var history = emptyList<SparkSeenArticle>()
    private val pending = mutableSetOf<String>()

    var articles = emptyList<SparkArticle>()
        private set

    fun bind(firebase: SparkFirebase, uid: String, familyId: String) {
        val target = Account(firebase, uid, familyId)
        if (account == target) return
        unbind()
        account = target
        markJob = SupervisorJob(scope.coroutineContext[Job])
        feedWatch = firebase.watchClubFeed { items, schedule ->
            if (!isCurrent(target)) return@watchClubFeed
            feedTimeout?.cancel()
            val changed = items != null && feedStatus == "ready" && articles != items
            articles = items.orEmpty()
            matches = schedule
            feedStatus = if (items == null) "error" else "ready"
            if (changed) watchHistory(target)
            publish()
        }
        feedTimeout = scope.launch {
            delay(REQUEST_TIMEOUT_MS)
            if (isCurrent(target) && feedStatus == "loading") {
                feedStatus = "error"
                publish()
            }
        }
        watchHistory(target)
    }

    fun unbind() {
        account = null
        feedWatch?.remove()
        historyWatch?.remove()
        feedTimeout?.cancel()
        historyTimeout?.cancel()
        markJob?.cancel()
        feedWatch = null
        historyWatch = null
        feedTimeout = null
        historyTimeout = null
        markJob = null
        articles = emptyList()
        matches = emptyList()
        history = emptyList()
        feedStatus = "loading"
        historyStatus = "loading"
        pending.clear()
    }

    fun addTo(snapshot: JSONObject) {
        snapshot.put("matches", JSONArray(matches))
        snapshot.put("news", JSONObject().put("status", feedStatus)
            .put("items", JSONArray(articles.map { it.toJson() })))
        snapshot.put("newsHistory", JSONObject().put("status", historyStatus)
            .put("items", JSONArray(history.map { it.id }))
            .put("seenAt", JSONObject(history.associate { (id, time) -> id to "${time.seconds}:${time.nanoseconds}" })))
    }

    fun savedNews(uid: String, familyId: String, previous: SparkSavedNews): SparkSavedNews {
        val target = account ?: return previous
        if (!isCurrent(target) || target.uid != uid || target.familyId != familyId) return previous
        return SparkSavedNews(articles.takeIf { feedStatus == "ready" } ?: previous.articles,
            history.map { it.id }.takeIf { historyStatus == "ready" } ?: previous.seen)
    }

    fun markSeen(id: String) {
        val target = account ?: return
        val writes = markJob ?: return
        if (!isCurrent(target) || articles.none { it.id == id } || !pending.add(id)) return
        scope.launch(writes) {
            try {
                withTimeout(REQUEST_TIMEOUT_MS) { target.firebase.markArticleSeen(target.uid, target.familyId, id) }
            } catch (_: TimeoutCancellationException) {
                showHistoryError(target)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                showHistoryError(target)
            } finally {
                if (isCurrent(target)) pending.remove(id)
            }
        }
    }

    private fun watchHistory(target: Account) {
        historyWatch?.remove()
        historyTimeout?.cancel()
        historyStatus = "loading"
        historyWatch = target.firebase.watchNewsHistory(target.familyId) { items ->
            if (!isCurrent(target)) return@watchNewsHistory
            historyTimeout?.cancel()
            if (items == null) {
                showHistoryError(target)
            } else {
                history = items
                historyStatus = "ready"
                publish()
            }
        }
        historyTimeout = scope.launch {
            delay(REQUEST_TIMEOUT_MS)
            if (historyStatus == "loading") showHistoryError(target)
        }
    }

    private fun showHistoryError(target: Account) {
        if (isCurrent(target)) {
            historyStatus = "error"
            publish()
        }
    }

    private fun isCurrent(target: Account) = account === target && target.firebase.uid == target.uid

    companion object {
        private const val REQUEST_TIMEOUT_MS = 8_000L
    }
}
