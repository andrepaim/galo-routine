package br.com.andrepaim.galoroutine

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

internal data class TodayResult(val data: JSONObject?, val offline: Boolean, val message: String? = null)

internal class RoutineRepository(private val store: DeviceStore) {
    fun session() = store.session()

    fun pair(origin: String, code: String): DeviceSession {
        val response = GaloApi(origin).objectAt("/devices/pair", method = "POST", body = jsonObject("code" to code))
        return DeviceSession(response.getString("token"), response.getString("role"), response.getString("familyId"), origin)
            .also(store::pair)
    }

    fun clear() = store.clear()

    fun recoverToday(): TodayResult = TodayResult(
        store.today()?.let { overlayCommands(it, store.commands()) }, offline = true
    )

    fun refreshToday(session: DeviceSession): TodayResult {
        val api = GaloApi(session.origin)
        var snapshot = store.today()
        var commands = store.commands()
        var commandMessage: String? = null

        while (commands.isNotEmpty()) {
            val command = commands.first()
            try {
                val action = if (command.undo) "undo" else "complete"
                val result = api.objectAt(
                    "/tasks/${segment(command.taskId)}/$action", session.token, method = "POST",
                    body = jsonObject("commandId" to command.id, "date" to command.date)
                )
                val completion = result.optJSONObject("completion")
                if (snapshot != null && snapshot.optString("date") == command.date) {
                    snapshot = updateTask(snapshot, command.taskId, completion)
                }
            } catch (error: ApiError) {
                if (error.status == 401) throw error
                if (error.status == 429 || error.status >= 500) return recoverToday()
                commandMessage = when (error.code) {
                    "STALE_DATE", "PERIOD_CLOSED" -> "Uma tarefa salva ficou fora do período aberto. Confira as tarefas de hoje."
                    else -> "Uma tarefa salva não pôde ser sincronizada. Confira o status na lista."
                }
            } catch (_: java.io.IOException) {
                return recoverToday()
            }
            commands = commands.drop(1)
            if (snapshot != null) store.saveToday(snapshot, commands)
        }

        return try {
            syncSeenItems(session)
            val fresh = api.objectAt("/today", session.token)
            store.saveToday(fresh, commands)
            TodayResult(fresh, offline = false, commandMessage)
        } catch (error: ApiError) {
            if (error.status == 401) throw error
            TodayResult(snapshot, offline = true, commandMessage)
        } catch (_: java.io.IOException) {
            TodayResult(snapshot, offline = true, commandMessage)
        }
    }

    fun queueCompletion(taskId: String, undo: Boolean): TodayResult? {
        val snapshot = store.today() ?: return null
        if (!isCurrentDate(snapshot)) return null
        val commands = store.commands()
        val projected = overlayCommands(snapshot, commands)
        val task = projected.rows("tasks").firstOrNull { it.optString("id") == taskId } ?: return null
        val status = task.optString("status")
        if ((undo && status != "pending") || (!undo && status !in setOf("available", "rejected"))) return null
        val command = CompletionCommand(UUID.randomUUID().toString(), taskId, snapshot.getString("date"), undo)
        val pending = commands + command
        store.saveToday(snapshot, pending)
        return TodayResult(overlayCommands(snapshot, pending), offline = true)
    }

    fun headline(data: JSONObject?): JSONObject? {
        val feed = data?.rows("feed").orEmpty()
        val shown = store.shownItems()
        return feed.asSequence().filter { !it.optString("title").isBlank() && it.optString("id") !in shown }
            .sortedBy { it.optString("kind") == "match" }.firstOrNull()
    }

    fun markSeen(item: JSONObject, session: DeviceSession) {
        val id = item.text("id") ?: return
        if (item.optString("kind") == "match" || id in store.shownItems()) return
        store.saveShownItem(id)
        syncSeenItems(session)
    }

    private fun syncSeenItems(session: DeviceSession) {
        val ids = store.pendingShownItems()
        if (ids.isEmpty()) return
        try {
            GaloApi(session.origin).objectAt(
                "/galo/news-state", session.token, method = "POST", body = jsonObject("shownIds" to JSONArray(ids))
            )
            store.acknowledgeShownItems(ids)
        } catch (error: ApiError) {
            if (error.status == 401) throw error
        } catch (_: java.io.IOException) {
            // Acknowledgements stay in the outbox for the next refresh.
        }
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
