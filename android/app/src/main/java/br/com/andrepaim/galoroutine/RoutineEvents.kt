package br.com.andrepaim.galoroutine

import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import org.json.JSONObject
import java.util.concurrent.TimeUnit

internal sealed interface RoutineEvent {
    data object Connected : RoutineEvent
    data object Invalidated : RoutineEvent
    data object Unauthorized : RoutineEvent
}

internal class RoutineEvents {
    private val http = OkHttpClient.Builder()
        .followRedirects(false)
        .followSslRedirects(false)
        .connectTimeout(4, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .build()
    private val streams = EventSources.createFactory(http)

    fun listen(session: DeviceSession): Flow<RoutineEvent> = callbackFlow {
        val request = Request.Builder()
            .url("${session.origin}/api/v1/events")
            .header("Authorization", "Bearer ${session.token}")
            .build()
        val stream = streams.newEventSource(request, object : EventSourceListener() {
            override fun onOpen(eventSource: EventSource, response: Response) {
                trySend(RoutineEvent.Connected)
            }

            override fun onEvent(eventSource: EventSource, id: String?, type: String?, data: String) {
                if (runCatching { JSONObject(data).optString("type") }.getOrNull() == "invalidate") {
                    trySend(RoutineEvent.Invalidated)
                }
            }

            override fun onClosed(eventSource: EventSource) {
                close()
            }

            override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                if (response?.code == 401) trySend(RoutineEvent.Unauthorized)
                close()
            }
        })
        awaitClose { stream.cancel() }
    }

    fun close() {
        http.dispatcher.cancelAll()
        http.connectionPool.evictAll()
    }
}
