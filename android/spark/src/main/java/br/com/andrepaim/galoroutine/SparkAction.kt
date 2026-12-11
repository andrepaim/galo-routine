package br.com.andrepaim.galoroutine

import org.json.JSONException
import org.json.JSONObject
import java.time.LocalDate
import java.time.format.DateTimeParseException

internal sealed interface SparkAction {
    data object Ready : SparkAction
    data object Login : SparkAction
    data object Retry : SparkAction
    data object SignOut : SparkAction
    data object SwitchAccount : SparkAction
    data object OpenTaskReview : SparkAction
    data object CloseTaskReview : SparkAction
    data class LoadTaskReview(val day: LocalDate) : SparkAction
    data class ReviewTask(
        val day: LocalDate,
        val taskId: String,
        val submissionId: String,
        val approve: Boolean,
        val requestId: String,
    ) : SparkAction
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
                "openTaskReview" -> OpenTaskReview.onlyWithType(envelope)
                "closeTaskReview" -> CloseTaskReview.onlyWithType(envelope)
                "loadTaskReview" -> {
                    if (envelope.length() != 2) return null
                    LoadTaskReview(envelope.reviewDay() ?: return null)
                }
                "reviewTask" -> {
                    if (envelope.length() != 6) return null
                    ReviewTask(
                        envelope.reviewDay() ?: return null,
                        envelope.id("taskId") ?: return null,
                        envelope.uuid("submissionId") ?: return null,
                        envelope.opt("approve") as? Boolean ?: return null,
                        envelope.uuid("requestId") ?: return null,
                    )
                }
                "openArticle" -> {
                    if (envelope.length() != 2) return null
                    OpenArticle(envelope.id("articleId") ?: return null)
                }
                "completeTask" -> {
                    if (envelope.length() != 4) return null
                    val day = (envelope.opt("day") as? String)?.takeIf(dayPattern::matches) ?: return null
                    CompleteTask(envelope.id("taskId") ?: return null, day, envelope.uuid("requestId") ?: return null)
                }
                "requestReward" -> {
                    if (envelope.length() != 3) return null
                    RequestReward(envelope.id("rewardId") ?: return null, envelope.uuid("requestId") ?: return null)
                }
                else -> null
            }
        }

        private fun JSONObject.id(key: String) = (opt(key) as? String)?.takeIf(idPattern::matches)

        private fun JSONObject.uuid(key: String) = (opt(key) as? String)?.takeIf(requestPattern::matches)

        private fun JSONObject.reviewDay(): LocalDate? {
            val day = (opt("day") as? String)?.takeIf(dayPattern::matches) ?: return null
            return try {
                LocalDate.parse(day)
            } catch (_: DateTimeParseException) {
                null
            }
        }

        private fun SparkAction.onlyWithType(envelope: JSONObject) = takeIf { envelope.length() == 1 }
    }
}
