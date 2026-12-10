package br.com.andrepaim.galoroutine

import org.json.JSONObject

internal data class SavedChildScreen(
    val screen: String,
    val headline: JSONObject?,
    val task: JSONObject?,
    val celebrationDeadline: Long,
    val offline: Boolean
) {
    companion object {
        private val safeScreens = setOf("rewards", "news", "celebration")
        private val headlineFields = mapOf(
            "id" to 300, "title" to 500, "source" to 150, "url" to 2048, "kind" to 24,
            "summary" to 6000, "body" to 6000, "publishedAt" to 64, "date" to 64,
            "time" to 32, "competition" to 150
        )

        fun encode(
            screen: String, session: DeviceSession?, headline: JSONObject?, task: JSONObject?,
            celebrationDeadline: Long, offline: Boolean
        ): String? {
            if (session == null || screen !in safeScreens) return null
            val showsStory = screen == "news" || screen == "celebration"
            val selected = headline?.takeIf { showsStory }?.let { article ->
                JSONObject().apply {
                    if (article.optBoolean("revisited")) put("revisited", true)
                    for ((field, limit) in headlineFields) {
                        article.text(field)?.let { put(field, it.take(limit)) }
                    }
                }
            }
            val completed = task?.takeIf { showsStory }?.let {
                jsonObject(
                    "name" to it.optString("name").take(500), "starValue" to it.optInt("starValue"),
                    "sentToday" to it.optInt("sentToday"), "totalToday" to it.optInt("totalToday"),
                    "replay" to it.optBoolean("replay"), "proofRecorded" to it.optBoolean("proofRecorded")
                )
            }
            return jsonObject(
                "screen" to screen, "localId" to session.localId, "familyId" to session.familyId,
                "headline" to selected, "task" to completed, "deadline" to celebrationDeadline,
                "offline" to offline
            ).toString()
        }

        fun restore(encoded: String?, session: DeviceSession?): SavedChildScreen? {
            if (encoded == null || session == null) return null
            val saved = runCatching { JSONObject(encoded) }.getOrNull() ?: return null
            val screen = saved.optString("screen")
            if (screen !in safeScreens || saved.text("localId") != session.localId ||
                saved.text("familyId") != session.familyId
            ) return null
            return SavedChildScreen(
                screen, saved.optJSONObject("headline"), saved.optJSONObject("task"),
                saved.optLong("deadline"), saved.optBoolean("offline")
            )
        }
    }
}
