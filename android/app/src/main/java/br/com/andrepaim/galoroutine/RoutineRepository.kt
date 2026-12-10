package br.com.andrepaim.galoroutine

import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

internal data class TodayResult(val data: JSONObject?, val offline: Boolean, val message: String? = null)

internal fun List<JSONObject>.sentTaskCount(): Int =
    count { it.optString("status") == "pending" || it.optString("status") == "approved" }

internal class RoutineRepository(private val store: DeviceStore) {
    fun session() = store.session()

    fun pair(origin: String, code: String): DeviceSession {
        val response = GaloApi(origin).objectAt("/devices/pair", method = "POST", body = jsonObject("code" to code))
        return DeviceSession(response.getString("token"), response.getString("role"), response.getString("familyId"), origin)
            .also(store::pair)
    }

    fun clear(session: DeviceSession?, revoke: Boolean) {
        store.clear()
        if (revoke && session != null) runCatching {
            GaloApi(session.origin).objectAt("/devices/session", session.token, method = "DELETE")
        }
    }

    fun recoverToday(): TodayResult {
        val commands = store.commands()
        store.discardUnusedProofPhotos(commands)
        return TodayResult(store.today()?.let { overlayCommands(it, commands) }, offline = true)
    }

    fun refreshToday(session: DeviceSession): TodayResult {
        val api = GaloApi(session.origin)
        var snapshot = store.today()
        var commands = store.commands()
        var commandMessage: String? = null
        var proofUnavailable = false
        val deferred = mutableListOf<CompletionCommand>()
        val blockedOccurrences = mutableSetOf<Pair<String, String>>()

        fun message() = if (proofUnavailable) PROOF_SERVER_UPDATE else commandMessage
        fun recover() = recoverToday().copy(message = message())

        while (commands.isNotEmpty()) {
            val command = commands.first()
            var next = commands.drop(1)
            val withProof = command.proofNote != null || command.hasProofPhoto
            val occurrence = command.taskId to command.date
            if ((withProof && proofUnavailable) || occurrence in blockedOccurrences) {
                blockedOccurrences += occurrence
                deferred += command
                commands = next
                continue
            }
            try {
                val taskPath = segment(command.taskId)
                val path = when {
                    command.undo -> "/tasks/$taskPath/undo"
                    withProof -> "/completion-proof/tasks/$taskPath"
                    else -> "/tasks/$taskPath/complete"
                }
                val result = api.objectAt(
                    path, session.token, method = "POST",
                    body = jsonObject("commandId" to command.id, "date" to command.date).apply {
                        command.completionId?.let { put("completionId", it) }
                        command.proofNote?.let {
                            put("proof", jsonObject("kind" to "note", "note" to it))
                        }
                        if (command.hasProofPhoto) {
                            val jpeg = Base64.encodeToString(store.proofPhoto(command.id), Base64.NO_WRAP)
                            put("proof", jsonObject("kind" to "photo", "jpeg" to jpeg))
                        }
                    }
                )
                val completion = result.optJSONObject("completion")
                completion?.text("id")?.let { next = assignCompletionToUndo(next, command, it) }
                if (snapshot != null && snapshot.optString("date") == command.date) {
                    snapshot = updateTask(snapshot, command.taskId, completion)
                }
            } catch (error: ApiError) {
                if (error.status == 401) throw error
                if (withProof && error.status == 404 && error.code.isBlank()) {
                    proofUnavailable = true
                    blockedOccurrences += occurrence
                    deferred += command
                    commands = next
                    continue
                }
                if (error.status == 429 || error.status >= 500) return recover()
                commandMessage = when (error.code) {
                    "STALE_DATE", "PERIOD_CLOSED" -> "Uma tarefa salva ficou fora do período aberto. Confira as tarefas de hoje."
                    "PROOF_REQUIRED", "INVALID_PROOF", "INVALID_PROOF_NOTE", "INVALID_PROOF_PHOTO", "PROOF_PHOTO_TOO_LARGE" ->
                        "Envie um novo comprovante para sincronizar a tarefa."
                    else -> "Uma tarefa salva não pôde ser sincronizada. Confira o status na lista."
                }
                next = discardUndoForFailedCompletion(next, command)
            } catch (_: ProofError) {
                commandMessage = "A foto salva não está disponível. Envie um novo comprovante."
                next = discardUndoForFailedCompletion(next, command)
            } catch (_: java.io.IOException) {
                return recover()
            }
            commands = next
            if (snapshot != null) store.saveToday(snapshot, deferred + commands)
        }

        return try {
            syncSeenItems(session)
            val fresh = api.objectAt("/today", session.token)
            store.saveToday(fresh, deferred)
            TodayResult(overlayCommands(fresh, deferred), offline = false, message())
        } catch (error: ApiError) {
            if (error.status == 401) throw error
            recover()
        } catch (_: java.io.IOException) {
            recover()
        }
    }

    fun queueCompletion(taskId: String, undo: Boolean, proof: TaskProof? = null): TodayResult? {
        val snapshot = store.today() ?: return null
        if (!canChangeTodayTasks(snapshot)) return null
        val commands = store.commands()
        val projected = overlayCommands(snapshot, commands)
        val task = projected.rows("tasks").firstOrNull { it.optString("id") == taskId } ?: return null
        val status = task.optString("status")
        if ((undo && status != "pending") || (!undo && status !in setOf("available", "rejected"))) return null
        if (!undo && (task.optBoolean("requiresProof") || proof != null)) {
            if (!snapshot.supportsCompletionProof()) throw ProofError(PROOF_SERVER_UPDATE)
            if (proof == null) throw ProofError("Esta tarefa precisa de uma foto ou nota como comprovante.")
        }
        val completionId = task.text("completionId").takeIf { undo && !task.optBoolean("queued") }
        val command = CompletionCommand(
            UUID.randomUUID().toString(), taskId, snapshot.getString("date"), undo, completionId,
            proofNote = (proof as? TaskProof.Note)?.text, hasProofPhoto = proof is TaskProof.Photo
        )
        val pending = commands + command
        if (proof is TaskProof.Photo) store.saveProofPhoto(command.id, proof.bytes, commands)
        store.saveToday(snapshot, pending)
        return TodayResult(overlayCommands(snapshot, pending), offline = true)
    }

    fun headline(data: JSONObject?) = chooseHeadline(data, store.shownItems(), store.readOrder())

    fun markSeen(item: JSONObject, session: DeviceSession) {
        val id = item.text("id")?.takeIf(String::isNotBlank) ?: return
        val firstRead = id !in store.shownItems()
        val shared = firstRead && !item.optBoolean("revisited") && item.optString("kind") != "match" && id.length <= 300
        store.saveShownItem(id, shared)
        if (shared) syncSeenItems(session)
    }

    private fun syncSeenItems(session: DeviceSession) {
        val batches = store.pendingShownItems().chunked(250)
        try {
            for (batch in batches) {
                GaloApi(session.origin).objectAt(
                    "/galo/news-state", session.token, method = "POST", body = jsonObject("shownIds" to JSONArray(batch))
                )
                store.acknowledgeShownItems(batch.toSet())
            }
        } catch (error: ApiError) {
            if (error.status == 401) throw error
        } catch (_: java.io.IOException) {
            // Acknowledgements stay in the outbox for the next refresh.
        }
    }
}

internal fun chooseHeadline(data: JSONObject?, seen: Set<String>, order: List<String>): JSONObject? {
    val feed = data?.rows("feed").orEmpty().filter { !it.text("title").isNullOrBlank() }
    val day = LocalDate.now(familyZone(data)).toString()
    val upcoming = feed.filter { it.optString("kind") == "match" && it.optString("date") >= day }
    val news = feed.filter { it.optString("kind") != "match" }
    val fresh = (news + upcoming).firstOrNull { it.optString("id") !in seen }
    if (fresh != null) return fresh
    val saved = data?.rows("previousNews").orEmpty().filter { !it.text("title").isNullOrBlank() }
    val candidates = (news + saved).ifEmpty { upcoming }
    val ranks = order.withIndex().associate { it.value to it.index }
    return candidates.minByOrNull { ranks[it.optString("id")] ?: -1 }?.let {
        JSONObject(it.toString()).put("revisited", true)
    }
}

internal fun isCurrentDate(snapshot: JSONObject): Boolean {
    return snapshot.optString("date") == LocalDate.now(familyZone(snapshot)).toString()
}

internal fun familyZone(snapshot: JSONObject?): ZoneId =
    runCatching { ZoneId.of(snapshot?.getString("timeZone")) }.getOrDefault(ZoneId.of("America/Sao_Paulo"))

internal fun overlayCommands(snapshot: JSONObject, commands: List<CompletionCommand>): JSONObject {
    val date = snapshot.optString("date")
    val pending = commands.filter { it.date == date }.associateBy(CompletionCommand::taskId)
    if (pending.isEmpty()) return snapshot
    val tasks = snapshot.rows("tasks").map { task ->
        val command = pending[task.optString("id")] ?: return@map task
        JSONObject(task.toString()).put("status", if (command.undo) "available" else "pending")
            .put("queued", true)
    }
    return JSONObject(snapshot.toString()).put("tasks", JSONArray(tasks))
}

private fun updateTask(snapshot: JSONObject, taskId: String, completion: JSONObject?): JSONObject {
    val tasks = snapshot.rows("tasks").map { task ->
        if (task.optString("id") != taskId) return@map task
        JSONObject(task.toString()).put("status", completion?.optString("status", "pending") ?: "available")
            .put("completionId", completion?.optString("id") ?: JSONObject.NULL)
    }
    return JSONObject(snapshot.toString()).put("tasks", JSONArray(tasks))
}

internal fun assignCompletionToUndo(
    queued: List<CompletionCommand>, complete: CompletionCommand, completionId: String
): List<CompletionCommand> {
    val next = queued.indexOfFirst { it.date == complete.date && it.taskId == complete.taskId }
    if (next == -1 || !queued[next].undo || queued[next].completionId != null) return queued
    return queued.toMutableList().apply { this[next] = this[next].copy(completionId = completionId) }
}

private fun discardUndoForFailedCompletion(queued: List<CompletionCommand>, failed: CompletionCommand): List<CompletionCommand> {
    if (failed.undo) return queued
    val dependent = queued.indexOfFirst { it.date == failed.date && it.taskId == failed.taskId }
    if (dependent == -1 || !queued[dependent].undo || queued[dependent].completionId != null) return queued
    return queued.toMutableList().apply { removeAt(dependent) }
}
