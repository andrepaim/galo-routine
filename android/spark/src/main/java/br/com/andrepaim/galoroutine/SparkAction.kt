package br.com.andrepaim.galoroutine

import org.json.JSONException
import org.json.JSONObject

internal sealed interface SparkAction {
    data object Ready : SparkAction
    data object Login : SparkAction
    data object Retry : SparkAction
    data object SignOut : SparkAction
    data object SwitchAccount : SparkAction
    data class OpenArticle(val articleId: String) : SparkAction

    sealed interface Change : SparkAction {
        val requestId: String
        val resultKey: String
    }

    data class CompleteTask(val taskId: String, val day: String, override val requestId: String) : Change {
        override val resultKey = "completion"
    }

    data class RequestReward(val rewardId: String, override val requestId: String) : Change {
        override val resultKey = "redemption"
    }

    companion object {
        private val idPattern = Regex("[A-Za-z0-9_-]{1,80}")
        private val dayPattern = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")
        private val requestPattern = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

        fun parse(data: String?): SparkAction? {
            if (data == null || data.length > 512) return null
            val envelope = try {
                JSONObject(data)
            } catch (_: JSONException) {
                return null
            }
            val type = envelope.opt("type") as? String ?: return null
            return when (type) {
                "ready" -> Ready.onlyWithType(envelope)
                "login" -> Login.onlyWithType(envelope)
                "retry" -> Retry.onlyWithType(envelope)
                "signOut" -> SignOut.onlyWithType(envelope)
                "switchAccount" -> SwitchAccount.onlyWithType(envelope)
                "openArticle" -> {
                    if (envelope.length() != 2) return null
                    OpenArticle(envelope.id("articleId") ?: return null)
                }
                "completeTask" -> {
                    if (envelope.length() != 4) return null
                    val day = (envelope.opt("day") as? String)?.takeIf(dayPattern::matches) ?: return null
                    CompleteTask(envelope.id("taskId") ?: return null, day, envelope.requestId() ?: return null)
                }
                "requestReward" -> {
                    if (envelope.length() != 3) return null
                    RequestReward(envelope.id("rewardId") ?: return null, envelope.requestId() ?: return null)
                }
                else -> null
            }
        }

        private fun JSONObject.id(key: String) = (opt(key) as? String)?.takeIf(idPattern::matches)

        private fun JSONObject.requestId() = (opt("requestId") as? String)?.takeIf(requestPattern::matches)

        private fun SparkAction.onlyWithType(envelope: JSONObject) = takeIf { envelope.length() == 1 }
    }
}
