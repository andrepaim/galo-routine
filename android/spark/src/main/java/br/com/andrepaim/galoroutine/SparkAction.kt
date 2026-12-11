package br.com.andrepaim.galoroutine

import org.json.JSONArray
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
    data object OpenRoutineManager : SparkAction
    data object CloseRoutineManager : SparkAction
    data object LoadRoutineManager : SparkAction

    sealed interface EditRoutine : SparkAction {
        val taskId: String?
        val revision: Int
        val requestId: String
    }

    data class SaveRoutineTask(
        override val taskId: String?,
        override val revision: Int,
        val details: SparkTaskDetails,
        val weekdays: List<Int>,
        override val requestId: String,
    ) : EditRoutine

    data class ArchiveRoutineTask(
        override val taskId: String,
        override val revision: Int,
        override val requestId: String,
    ) : EditRoutine

    sealed interface Change : SparkAction {
        val requestId: String
        val resultKey: String
    }

    data class CompleteTask(
        val taskId: String, val day: String, override val requestId: String, val expectation: TaskExpectation? = null,
    ) : Change {
        override val resultKey = "completion"
    }

    data class TaskExpectation(val name: String, val stars: Int)

    data class RequestReward(val rewardId: String, override val requestId: String) : Change {
        override val resultKey = "redemption"
    }

    companion object {
        private val idPattern = Regex("[A-Za-z0-9_-]{1,80}")
        private val dayPattern = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")
        private val requestPattern = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

        fun parse(data: String?): SparkAction? {
            if (data == null || data.length > 2_048) return null
            val envelope = try {
                JSONObject(data)
            } catch (_: JSONException) {
                return null
            }
            val type = envelope.opt("type") as? String ?: return null
            if (type !in setOf("saveRoutineTask", "completeTask") && data.length > 512) return null
            return when (type) {
                "ready" -> Ready.onlyWithType(envelope)
                "login" -> Login.onlyWithType(envelope)
                "retry" -> Retry.onlyWithType(envelope)
                "signOut" -> SignOut.onlyWithType(envelope)
                "switchAccount" -> SwitchAccount.onlyWithType(envelope)
                "openTaskReview" -> OpenTaskReview.onlyWithType(envelope)
                "closeTaskReview" -> CloseTaskReview.onlyWithType(envelope)
                "openRoutineManager" -> OpenRoutineManager.onlyWithType(envelope)
                "closeRoutineManager" -> CloseRoutineManager.onlyWithType(envelope)
                "loadRoutineManager" -> LoadRoutineManager.onlyWithType(envelope)
                "saveRoutineTask" -> envelope.parseSaveRoutineTask()
                "archiveRoutineTask" -> {
                    if (envelope.length() != 4) return null
                    ArchiveRoutineTask(
                        envelope.id("taskId") ?: return null,
                        envelope.revision() ?: return null,
                        envelope.uuid("requestId") ?: return null,
                    )
                }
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
                    if (envelope.length() != 4 && envelope.length() != 6) return null
                    val day = (envelope.opt("day") as? String)?.takeIf(dayPattern::matches) ?: return null
                    val expected = if (envelope.length() == 6) {
                        val name = envelope.opt("expectedName") as? String ?: return null
                        if (name.codePointCount(0, name.length) !in 1..120) return null
                        val stars = envelope.opt("expectedStars").scheduleInteger()?.takeIf { it in 0..1_000 } ?: return null
                        TaskExpectation(name, stars)
                    } else null
                    CompleteTask(envelope.id("taskId") ?: return null, day, envelope.uuid("requestId") ?: return null, expected)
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

        private fun JSONObject.revision() = opt("revision").scheduleInteger()?.takeIf { it >= 0 }

        private fun JSONObject.parseSaveRoutineTask(): SaveRoutineTask? {
            if (length() != (if (has("taskId")) 9 else 8)) return null
            val taskId = if (isNull("taskId")) null else id("taskId") ?: return null
            val revision = revision() ?: return null
            if (taskId == null && revision != 0) return null
            val requestId = uuid("requestId") ?: return null
            val days = opt("weekdays") as? JSONArray ?: return null
            if (days.length() !in 1..7) return null
            val weekdays = sparkWeekdays(List(days.length()) { days.opt(it) }) ?: return null
            val details = try {
                SparkTaskDetails.fromRoutineFields(mapOf(
                    "name" to (opt("name") as? String)?.trim(),
                    "emoji" to (opt("emoji") as? String)?.trim(),
                    "startTime" to opt("startTime"),
                    "starValue" to opt("starValue"),
                ))
            } catch (_: IllegalArgumentException) {
                return null
            }
            return SaveRoutineTask(taskId, revision, details, weekdays, requestId)
        }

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
