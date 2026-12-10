package br.com.andrepaim.galoroutine

import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import android.graphics.Bitmap
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.json.JSONArray
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class ProofPersistenceTest {
    @Test
    fun familySwitchAndUnpairRemovePrivateProofIncludingInterruptedCleanup() {
        withPrivateStorage { context, storage ->
            val store = DeviceStore(context)
            val first = DeviceSession("first-token", "child", "first-family", "https://family.example")
            val second = DeviceSession("second-token", "child", "second-family", first.origin)
            val photo = CompletionCommand(
                UUID.randomUUID().toString(), "task", "2026-01-01", false, hasProofPhoto = true
            )
            val note = CompletionCommand(
                UUID.randomUUID().toString(), "other-task", photo.date, false, proofNote = "Nota privada."
            )
            val file = File(storage, "task-proof/${photo.id}.jpg")
            val bytes = byteArrayOf(1, 2, 3)
            fun saveProofs() {
                store.saveProofPhoto(photo.id, bytes, emptyList())
                store.saveToday(jsonObject("date" to photo.date), listOf(photo, note))
                assertTrue(file.isFile)
            }

            store.pair(first)
            saveProofs()
            store.pair(second)
            assertEquals(second, store.session())
            assertNull(store.today())
            assertTrue(store.commands().isEmpty())
            assertFalse(file.exists())

            saveProofs()
            store.clear()
            assertNull(store.session())
            assertTrue(store.commands().isEmpty())
            assertFalse(file.exists())

            store.pair(first)
            saveProofs()
            val prefs = context.getSharedPreferences("galo.family", Context.MODE_PRIVATE)
            assertTrue(prefs.edit().clear().commit())
            assertTrue(file.isFile)
            assertNull(DeviceStore(context).session())
            assertFalse(file.exists())
        }
    }

    @Test
    fun decodedPhotoAndProofCommandsSurviveReopeningTheStoreUntilAcknowledged() {
        withPrivateStorage { context, storage ->
            val source = File(storage, "picked.png")
            val bitmap = Bitmap.createBitmap(1600, 800, Bitmap.Config.ARGB_8888)
            source.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            bitmap.recycle()
            val proof = decodeSelectedProof(context.contentResolver, Uri.fromFile(source))
            val preview = previewProofPhoto(proof.bytes)
            assertEquals(1280, preview.width)
            assertEquals(640, preview.height)
            preview.recycle()

            val photoCommand = CompletionCommand(
                UUID.randomUUID().toString(), "photo-task", "2026-01-01", false, hasProofPhoto = true
            )
            val noteCommand = CompletionCommand(
                UUID.randomUUID().toString(), "note-task", "2026-01-01", false, proofNote = "Separei os livros."
            )
            val commands = listOf(photoCommand, noteCommand)
            val today = jsonObject("date" to "2026-01-01", "capabilities" to jsonObject("completionProof" to true))
            val store = DeviceStore(context)
            store.saveProofPhoto(photoCommand.id, proof.bytes, emptyList())
            store.saveToday(today, commands)
            assertTrue(source.delete())

            val reopened = DeviceStore(context)
            assertEquals(commands, reopened.commands())
            assertTrue(reopened.today().supportsCompletionProof())
            assertArrayEquals(proof.bytes, reopened.proofPhoto(photoCommand.id))
            reopened.saveToday(today, listOf(noteCommand))

            assertFalse(File(storage, "task-proof/${photoCommand.id}.jpg").exists())
            assertEquals(listOf(noteCommand), DeviceStore(context).commands())
        }
    }

    @Test
    fun olderServerLeavesProofAndItsUndoQueuedWhileAnOrdinaryTaskSyncs() {
        withPrivateStorage { context, _ ->
            val date = "2026-01-01"
            val note = CompletionCommand("note-id", "note-task", date, false, proofNote = "Separei os livros.")
            val undo = CompletionCommand("undo-id", "note-task", date, true)
            val ordinary = CompletionCommand("ordinary-id", "ordinary-task", date, false)
            val oldSnapshot = jsonObject(
                "date" to date, "tasks" to JSONArray(listOf(
                    jsonObject("id" to note.taskId, "status" to "available", "requiresProof" to true),
                    jsonObject("id" to ordinary.taskId, "status" to "pending")
                ))
            )
            val cached = jsonObject("date" to date, "capabilities" to jsonObject("completionProof" to true))
            val store = DeviceStore(context)
            store.saveToday(cached, listOf(note, undo, ordinary))

            val responses = listOf(
                404 to "{}",
                200 to """{"completion":{"id":"completion-id","status":"pending"}}""",
                200 to oldSnapshot.toString()
            )
            val worker = Executors.newSingleThreadExecutor()
            try {
                ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { server ->
                    server.soTimeout = 6_000
                    val requests = worker.submit<List<String>> {
                        responses.map { (status, body) ->
                            server.accept().use { socket ->
                                socket.soTimeout = 5_000
                                val reader = socket.getInputStream().bufferedReader()
                                val request = reader.readLine()
                                var length = 0
                                while (true) {
                                    val header = reader.readLine()
                                    if (header.isNullOrEmpty()) break
                                    if (header.startsWith("Content-Length:", ignoreCase = true)) {
                                        length = header.substringAfter(':').trim().toInt()
                                    }
                                }
                                repeat(length) { reader.read() }
                                val response = body.toByteArray()
                                socket.getOutputStream().apply {
                                    write(("HTTP/1.1 $status Response\r\nContent-Type: application/json\r\n" +
                                        "Connection: close\r\nContent-Length: ${response.size}\r\n\r\n").toByteArray())
                                    write(response)
                                    flush()
                                }
                                request.substringBeforeLast(' ')
                            }
                        }
                    }
                    val session = DeviceSession("fixture", "child", "fixture", "http://127.0.0.1:${server.localPort}")
                    val result = RoutineRepository(store).refreshToday(session)

                    assertEquals(listOf(
                        "POST /api/v1/completion-proof/tasks/note-task",
                        "POST /api/v1/tasks/ordinary-task/complete",
                        "GET /api/v1/today"
                    ), requests.get(6, TimeUnit.SECONDS))
                    assertEquals(listOf(note, undo), store.commands())
                    assertEquals(PROOF_SERVER_UPDATE, result.message)
                    assertFalse(result.offline)
                    assertFalse(result.data.supportsCompletionProof())
                }
            } finally {
                worker.shutdownNow()
            }
        }
    }

    private fun withPrivateStorage(block: (Context, File) -> Unit) {
        val app = ApplicationProvider.getApplicationContext<Context>()
        val storage = File(app.cacheDir, UUID.randomUUID().toString()).apply { mkdirs() }
        val prefsName = "proof-test-${storage.name}"
        val context = object : ContextWrapper(app) {
            override fun getSharedPreferences(name: String, mode: Int): SharedPreferences =
                app.getSharedPreferences(prefsName, mode)
            override fun getNoBackupFilesDir(): File = storage
        }
        try {
            block(context, storage)
        } finally {
            app.deleteSharedPreferences(prefsName)
            storage.deleteRecursively()
        }
    }
}
