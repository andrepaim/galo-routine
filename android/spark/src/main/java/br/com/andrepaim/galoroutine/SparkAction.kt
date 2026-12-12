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
    data object ConfigurePin : SparkAction
    data object OpenTaskReview : SparkAction
    data object CloseTaskReview : SparkAction
    data class LoadTaskReview(val day: LocalDate) : SparkAction
    data class LoadTaskProof(val day: LocalDate, val taskId: String, val submissionId: String, val requestId: String) : SparkAction
    data object ClearReviewProof : SparkAction
    data class PickTaskProof(val taskId: String, val day: String, val scope: String, val requestId: String) : SparkAction
    data class ClearTaskProof(val taskId: String, val day: String, val scope: String, val requestId: String) : SparkAction
    data class ReviewTask(
        val day: LocalDate,
        val taskId: String,
        val submissionId: String,
        val approve: Boolean,
        val requestId: String,
    ) : SparkAction
    data class OpenArticle(val articleId: String) : SparkAction
    data class LoadProgress(val scope: String, val requestId: String, val page: Int) : SparkAction
    data class MarkArticleSeen(val articleId: String, val scope: String) : SparkAction
    sealed interface FamilyAction : SparkAction
    data object LoadFamily : FamilyAction
    data class RemoveMember(val uid: String) : FamilyAction
    data class SavePlayer(val name: String, val nickname: String, val avatar: String, val revision: Int) : FamilyAction
    data class Invite(val email: String, val parent: Boolean, val cancel: Boolean, val requestId: String) : SparkAction
    data class AnswerInvite(val id: String, val accept: Boolean) : SparkAction
    data object OpenRoutineManager : SparkAction
    data object CloseRoutineManager : SparkAction
    data object LoadRoutineManager : SparkAction
    data object OpenRewardManager : SparkAction
    data object CloseRewardManager : SparkAction
    data object LoadRewardManager : SparkAction

    sealed interface ManageReward : SparkAction {
        val rewardId: String?
        val requestId: String
    }

    sealed interface EditReward : ManageReward {
        val revision: Int
    }

    data class SaveReward(
        override val rewardId: String?,
        override val revision: Int,
        val details: SparkRewardDetails,
        override val requestId: String,
        val stock: Int? = null,
        val updatesStock: Boolean = false,
        val matchDay: LocalDate? = null,
    ) : EditReward

    data class ArchiveReward(
        override val rewardId: String,
        override val revision: Int,
        override val requestId: String,
    ) : EditReward

    data class ReviewReward(
        override val rewardId: String,
        val rewardRequestId: String,
        val decision: SparkRewardDecision,
        override val requestId: String,
    ) : ManageReward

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
        val matchDay: LocalDate?,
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
        val revision: Int? = null,
    ) : Change {
        override val resultKey = "completion"
    }

    data class TaskExpectation(val name: String, val stars: Int)

    class CompleteTaskWithProof(
        val completion: CompleteTask, val scope: String, val note: String?, val photoId: String?,
    ) : SparkAction
    data class WithdrawTask(
        val taskId: String, val submission: SparkPendingSubmission, override val requestId: String,
    ) : Change {
        override val resultKey = "withdrawal"
    }

    data class RequestReward(val rewardId: String, override val requestId: String) : Change {
        override val resultKey = "redemption"
    }

    companion object {
        private val idPattern = Regex("[A-Za-z0-9_-]{1,80}")
        private val dayPattern = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")
        private val requestPattern = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

        fun parse(data: String?): SparkAction? {
            if (data == null || data.length > 4_096) return null
            val envelope = try {
                JSONObject(data)
            } catch (_: JSONException) {
                return null
            }
            val type = envelope.opt("type") as? String ?: return null
            if (type !in setOf("saveRoutineTask", "completeTask", "saveReward") && data.length > 512) return null
            if (type !in setOf("saveReward", "completeTask") && data.length > 2_048) return null
            return when (type) {
                "ready" -> Ready.onlyWithType(envelope)
                "login" -> Login.onlyWithType(envelope)
                "retry" -> Retry.onlyWithType(envelope)
                "signOut" -> SignOut.onlyWithType(envelope)
                "switchAccount" -> SwitchAccount.onlyWithType(envelope)
                "openTaskReview" -> OpenTaskReview.onlyWithType(envelope)
                "configurePin" -> ConfigurePin.onlyWithType(envelope)
                "closeTaskReview" -> CloseTaskReview.onlyWithType(envelope)
                "loadFamily" -> LoadFamily.onlyWithType(envelope)
                "removeMember" -> {
                    val uid = envelope.opt("uid") as? String ?: return null
                    if (envelope.length() != 2 || !uid.matches(Regex("[a-zA-Z0-9_-]{1,128}"))) return null
                    RemoveMember(uid)
                }
                "savePlayer" -> {
                    if (envelope.length() != 5) return null
                    val name = (envelope.opt("name") as? String)?.trim() ?: return null
                    val nickname = (envelope.opt("nickname") as? String)?.trim() ?: return null
                    val avatar = envelope.opt("avatar") as? String ?: return null
                    val rev = envelope.revision() ?: return null
                    if (name.isBlank() || name.codePointCount(0, name.length) > 80 ||
                        nickname.codePointCount(0, nickname.length) > 24 || (name + nickname).any(Char::isISOControl) ||
                        avatar !in setOf("⚽", "🐓", "⭐", "🏆", "🦅", "🥅") || rev >= 1_000_000) return null
                    SavePlayer(name, nickname, avatar, rev)
                }
                "invite" -> {
                    val email = (envelope.opt("email") as? String)?.trim()?.lowercase() ?: return null
                    if (email.length > 254 || !email.matches(Regex("[^@/ ]+@[^@/ ]+[.][^@/ ]+"))) return null
                    Invite(email, envelope.opt("parent") as? Boolean ?: return null,
                        envelope.opt("cancel") as? Boolean ?: return null, envelope.uuid("requestId") ?: return null)
                }
                "answerInvite" -> AnswerInvite(envelope.uuid("id") ?: return null,
                    envelope.opt("accept") as? Boolean ?: return null)
                "openRoutineManager" -> OpenRoutineManager.onlyWithType(envelope)
                "closeRoutineManager" -> CloseRoutineManager.onlyWithType(envelope)
                "loadRoutineManager" -> LoadRoutineManager.onlyWithType(envelope)
                "openRewardManager" -> OpenRewardManager.onlyWithType(envelope)
                "closeRewardManager" -> CloseRewardManager.onlyWithType(envelope)
                "loadRewardManager" -> LoadRewardManager.onlyWithType(envelope)
                "saveReward" -> envelope.parseSaveReward()
                "archiveReward" -> {
                    if (envelope.length() != 4) return null
                    ArchiveReward(
                        envelope.id("rewardId") ?: return null,
                        envelope.revision() ?: return null,
                        envelope.uuid("requestId") ?: return null,
                    )
                }
                "reviewReward" -> {
                    if (envelope.length() != 5) return null
                    ReviewReward(
                        envelope.id("rewardId") ?: return null,
                        envelope.uuid("rewardRequestId") ?: return null,
                        SparkRewardDecision.entries.firstOrNull { it.action == envelope.opt("decision") } ?: return null,
                        envelope.uuid("requestId") ?: return null,
                    )
                }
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
                "pickTaskProof", "clearTaskProof" -> {
                    if (envelope.length() != 5) return null
                    val taskId = envelope.id("taskId") ?: return null
                    val day = envelope.reviewDay()?.toString() ?: return null
                    val scope = envelope.uuid("scope") ?: return null
                    val requestId = envelope.uuid("requestId") ?: return null
                    if (type == "pickTaskProof") PickTaskProof(taskId, day, scope, requestId)
                    else ClearTaskProof(taskId, day, scope, requestId)
                }
                "loadTaskProof" -> {
                    if (envelope.length() != 5) return null
                    LoadTaskProof(
                        envelope.reviewDay() ?: return null,
                        envelope.id("taskId") ?: return null,
                        envelope.uuid("submissionId") ?: return null,
                        envelope.uuid("requestId") ?: return null,
                    )
                }
                "clearReviewProof" -> ClearReviewProof.onlyWithType(envelope)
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
                "loadProgress" -> {
                    val page = envelope.opt("page") as? Int ?: return null
                    if (envelope.length() != 4 || page < 0 || page == Int.MAX_VALUE) return null
                    LoadProgress(envelope.uuid("scope") ?: return null, envelope.uuid("requestId") ?: return null, page)
                }
                "markArticleSeen" -> {
                    if (envelope.length() != 3) return null
                    MarkArticleSeen(envelope.id("articleId") ?: return null, envelope.uuid("scope") ?: return null)
                }
                "completeTask" -> envelope.parseCompleteTask()
                "requestReward" -> {
                    if (envelope.length() != 3) return null
                    RequestReward(envelope.id("rewardId") ?: return null, envelope.uuid("requestId") ?: return null)
                }
                "withdrawTask" -> {
                    if (envelope.length() != 5) return null
                    val day = envelope.reviewDay()?.toString() ?: return null
                    val submission = SparkPendingSubmission(day, envelope.uuid("submissionId") ?: return null)
                    WithdrawTask(envelope.id("taskId") ?: return null, submission, envelope.uuid("requestId") ?: return null)
                }
                else -> null
            }
        }

        private fun JSONObject.id(key: String) = (opt(key) as? String)?.takeIf(idPattern::matches)

        private fun JSONObject.uuid(key: String) = (opt(key) as? String)?.takeIf(requestPattern::matches)

        private fun JSONObject.revision(key: String = "revision") = opt(key).scheduleInteger()?.takeIf { it >= 0 }

        private fun JSONObject.parseCompleteTask(): SparkAction? {
            val proofFields = listOf("proofNote", "proofPhotoId", "scope").count(::has)
            val expectedSize = length() - proofFields - if (has("expectedRevision")) 1 else 0
            if (expectedSize != 4 && expectedSize != 6) return null
            val day = reviewDay()?.toString() ?: return null
            val expected = if (expectedSize == 6) {
                val name = opt("expectedName") as? String ?: return null
                if (name.codePointCount(0, name.length) !in 1..120) return null
                val stars = opt("expectedStars").scheduleInteger()?.takeIf { it in 0..1_000 } ?: return null
                TaskExpectation(name, stars)
            } else null
            val revision = if (has("expectedRevision")) {
                revision("expectedRevision")?.takeIf { it > 0 } ?: return null
            } else null
            val command = CompleteTask(id("taskId") ?: return null, day, uuid("requestId") ?: return null, expected, revision)
            if (proofFields == 0) return command
            val scope = uuid("scope") ?: return null
            val note = if (has("proofNote")) (opt("proofNote") as? String)?.trim()?.takeIf(::validSparkProofNote) ?: return null else null
            val photoId = if (has("proofPhotoId")) uuid("proofPhotoId") ?: return null else null
            if (note == null && photoId == null) return null
            return CompleteTaskWithProof(command, scope, note, photoId)
        }

        private fun JSONObject.parseSaveReward(): SaveReward? {
            val updatesStock = has("stock")
            val matchDay = if (has("matchDay")) parseMatchDay(opt("matchDay")) ?: return null else null
            if (length() - (if (matchDay == null) 0 else 1) != (if (updatesStock) 9 else 8) || !has("rewardId")) return null
            val rewardId = if (isNull("rewardId")) null else id("rewardId") ?: return null
            val revision = revision() ?: return null
            if (rewardId == null && revision != 0) return null
            val requestId = uuid("requestId") ?: return null
            val stock = if (isNull("stock")) null else
                opt("stock").scheduleInteger()?.takeIf { it in 0..SPARK_REWARD_STOCK_LIMIT } ?: return null
            val details = try {
                SparkRewardDetails.fromFields(mapOf(
                    "name" to (opt("name") as? String)?.trim(),
                    "emoji" to (opt("emoji") as? String)?.trim(),
                    "description" to (opt("description") as? String)?.trim(),
                    "starCost" to opt("starCost"),
                ))
            } catch (_: IllegalArgumentException) {
                return null
            }
            return SaveReward(rewardId, revision, details, requestId, stock, updatesStock, matchDay)
        }

        private fun JSONObject.parseSaveRoutineTask(): SaveRoutineTask? {
            val matchDay = if (has("matchDay")) parseMatchDay(opt("matchDay")) ?: return null else null
            if (length() - (if (matchDay == null) 0 else 1) != (if (has("taskId")) 9 else 8)) return null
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
            if (matchDay != null && weekdays != listOf(matchDay.dayOfWeek.value)) return null
            return SaveRoutineTask(taskId, revision, details, weekdays, matchDay, requestId)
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
