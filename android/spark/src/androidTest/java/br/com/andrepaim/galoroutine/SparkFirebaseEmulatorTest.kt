package br.com.andrepaim.galoroutine

import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SparkFirebaseEmulatorTest {
    @Test
    fun familyUsesRoutineAndLosesAccessAfterRevocation() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        assumeTrue(context.getString(R.string.spark_firebase_project_id) == PROJECT_ID)
        val cloud = checkNotNull(SparkFirebase.create(context))
        val auth = cloud.auth
        auth.useEmulator(HOST, AUTH_PORT)
        val firestore = FirebaseFirestore.getInstance(FirebaseApp.getInstance("galo-spark"))
        firestore.useEmulator(HOST, FIRESTORE_PORT)

        val first = DemoAccount("Vitor", "Fazer uma leitura", "30 min de videogame")
        val second = DemoAccount("Rafael Alves", "Guardar os lápis", "Passeio de bicicleta")
        try {
            auth.signOut()
            val ownerUid = signIn(auth, first)
            val secondUid = signIn(auth, second)
            auth.signOut()
            publish(first, ownerUid)
            publish(second, secondUid)
            publishHeadline()

            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                page.awaitText("Entrar com Google")
                assertEquals("\"https://appassets.androidplatform.net\"", page.evaluate("location.origin"))
                page.capture("android-login.png")
                assertEquals(ownerUid, signIn(auth, first))
                val firstLabels = page.awaitText(first.task)
                assertTrue("Oi, Vitor!" in firstLabels)
                assertAbsent(firstLabels, second)
                assertPermissionDenied(firestore, second.todayPath)
                page.capture("android-today.png")

                page.click("Prêmios", "nav a")
                page.awaitText(first.reward)
                page.capture("android-rewards.png")
                page.click("Resgatar")
                page.awaitText("Pedido!")
                val reward = await(firestore.document("${first.familyPath}/rewardRequests/videogame").get(Source.SERVER))
                assertEquals("pending", reward.getString("status"))
                assertEquals(ownerUid, reward.getString("requestedBy"))

                page.click("Notícias", "nav a")
                page.awaitText(HEADLINE)
                page.capture("android-news.png")
                page.back()
                page.awaitText(first.task)

                page.click(first.task)
                page.awaitText("Completar tarefa?")
                page.capture("android-confirm.png")
                page.back()
                assertEquals("true", page.evaluate("document.querySelector('[aria-modal=true]') === null"))
                page.click(first.task)
                page.awaitText("Completar tarefa?")
                page.click("Fiz sim!")
                page.awaitText("Arrasou!")
                page.capture("android-stars.png")
                page.awaitText(HEADLINE)
                page.capture("android-headline.png")
                val submitted = await(firestore.document("${first.dayPath}/completions/task").get(Source.SERVER))
                assertEquals("pending", submitted.getString("status"))
                assertEquals(ownerUid, submitted.getString("submittedBy"))
                assertEquals(20L, await(firestore.document(first.todayPath).get(Source.SERVER)).getLong("starBalance"))

                publishMembership(ownerUid, first.familyId, active = false)
                val revokedLabels = page.awaitText("Conta sem acesso")
                assertTrue("Usar outra conta" in revokedLabels)
                assertAbsent(revokedLabels, first, second)
                assertFalse(HEADLINE in revokedLabels)
                assertEquals("true", page.evaluate("document.querySelector('nav, [aria-modal=true]') === null"))
                assertPermissionDenied(firestore, first.todayPath)

                auth.signOut()
                assertAbsent(page.awaitText("Entrar com Google"), first, second)

                assertEquals(secondUid, signIn(auth, second))
                val secondLabels = page.awaitText(second.task)
                assertTrue("Oi, Rafael!" in secondLabels)
                assertAbsent(secondLabels, first)
                assertPermissionDenied(firestore, first.todayPath)

                page.click("Sair", "#logout")
                assertAbsent(page.awaitText("Entrar com Google"), first, second)
                assertNull(auth.currentUser)
            }
        } finally {
            auth.signOut()
        }
    }

    private fun signIn(auth: FirebaseAuth, account: DemoAccount): String {
        val result = await(auth.signInWithCredential(GoogleAuthProvider.getCredential(account.token, null)))
        val user = checkNotNull(result.user)
        assertEquals(true, user.isEmailVerified)
        assertEquals("google.com", await(user.getIdToken(false)).signInProvider)
        return user.uid
    }

    private fun publish(account: DemoAccount, uid: String) {
        val tasks = listOf(
            DemoTask("cafe", "Tomar café da manhã", "☕", "08:00", 1, true),
            DemoTask("dentes-manha", "Escovar os dentes", "🪥", "09:00", 1, true),
            DemoTask("brincar", "Hora de brincar", "🏃", "10:00", 4),
            DemoTask("cachorro", "Andar com o cachorro", "🐕", "10:15", 2),
            DemoTask("almoco", "Hora do almoço", "🍽️", "12:30", 1, true),
            DemoTask("banho", "Hora do banho", "🚿", "19:00", 1),
            DemoTask("task", account.task, "📖", "19:30", 2),
            DemoTask("jantar", "Hora do jantar", "🍽️", "20:00", 1),
        )
        writeFixture(account.todayPath, JSONObject().put("childName", string(account.child))
            .put("starBalance", integer(20)).put("tasks", rows(tasks.map { task ->
                JSONObject().put("id", string(task.id)).put("name", string(task.name)).put("starValue", integer(task.stars))
                    .put("status", string(if (task.done) "done" else "pending"))
            })))
        writeFixture("${account.familyPath}/views/taskDetails", JSONObject().put("items", rows(tasks.map { task ->
            JSONObject().put("id", string(task.id)).put("emoji", string(task.emoji)).put("startTime", string(task.startTime))
        })))
        val rewards = listOf(DemoReward("videogame", account.reward, "🎮", 10), DemoReward("filme", "Filme à noite", "🎬", 15),
            DemoReward("sorvete", "Sorvete", "🍦", 8))
        writeFixture("${account.familyPath}/views/rewards", JSONObject().put("items", rows(
            rewards.map { reward ->
                JSONObject().put("id", string(reward.id)).put("name", string(reward.name)).put("emoji", string(reward.emoji))
                    .put("starCost", integer(reward.cost))
            },
        )))
        for (reward in rewards) {
            writeFixture("${account.familyPath}/rewardOffers/${reward.id}", JSONObject().put("starCost", integer(reward.cost)))
        }
        val now = Instant.now()
        writeFixture(account.dayPath, JSONObject().put("opensAt", field("timestampValue", now.minusSeconds(3600).toString()))
            .put("closesAt", field("timestampValue", now.plusSeconds(3600).toString())))
        for (task in tasks) {
            writeFixture("${account.dayPath}/tasks/${task.id}", JSONObject()
                .put("name", string(task.name)).put("starValue", integer(task.stars)))
        }
        publishMembership(uid, account.familyId, active = true)
    }

    private fun publishHeadline() {
        val article = JSONObject().put("id", string("copa-do-brasil-sub-20-2026")).put("title", string(HEADLINE))
            .put("source", string("Clube Atlético Mineiro"))
            .put("publishedAt", string("2026-12-05T02:27:00Z"))
            .put("summary", string("O Atlético empatou no fim e derrotou o Palmeiras por 5 a 3 nos pênaltis. O Galo terminou o torneio invicto."))
            .put("url", string("https://atletico.com.br/e-bicampeao-galo-conquista-a-copa-do-brasil-sub-20/"))
        writeFixture("clubFeed/current", JSONObject().put("items", rows(listOf(article))))
    }

    private fun rows(data: List<JSONObject>): JSONObject {
        val values = data.map { field("mapValue", field("fields", it)) }
        return field("arrayValue", field("values", JSONArray(values)))
    }

    private fun string(text: String) = field("stringValue", text)

    private fun integer(number: Int) = field("integerValue", number.toString())

    private fun publishMembership(uid: String, family: String, active: Boolean) {
        writeFixture("memberships/$uid", JSONObject()
            .put("familyId", field("stringValue", family))
            .put("active", field("booleanValue", active)))
    }

    private fun writeFixture(path: String, fields: JSONObject) {
        val endpoint = "http://$HOST:$FIRESTORE_PORT/v1/projects/$PROJECT_ID/databases/(default)/documents/$path"
        val request = URL(endpoint).openConnection() as HttpURLConnection
        try {
            request.requestMethod = "PATCH"
            request.connectTimeout = 5_000
            request.readTimeout = 15_000
            // This emulator-only owner credential seeds documents outside the client access rules.
            request.setRequestProperty("Authorization", "Bearer owner")
            request.setRequestProperty("Content-Type", "application/json")
            request.doOutput = true
            request.outputStream.use { it.write(field("fields", fields).toString().toByteArray()) }
            assertEquals("Firestore fixture write for $path", 200, request.responseCode)
        } finally {
            request.disconnect()
        }
    }

    private fun field(type: String, value: Any) = JSONObject().put(type, value)

    private fun assertPermissionDenied(firestore: FirebaseFirestore, path: String) {
        val result = assertThrows(ExecutionException::class.java) {
            await(firestore.document(path).get(Source.SERVER))
        }
        assertEquals(FirebaseFirestoreException.Code.PERMISSION_DENIED, (result.cause as? FirebaseFirestoreException)?.code)
    }

    private fun assertAbsent(labels: String, vararg accounts: DemoAccount) {
        for (account in accounts) {
            assertFalse("Account data remained on screen", account.child.substringBefore(' ') in labels ||
                account.task in labels || account.reward in labels)
        }
    }

    private fun <T> await(task: Task<T>): T = Tasks.await(task, 15, TimeUnit.SECONDS)

    private data class DemoTask(val id: String, val name: String, val emoji: String, val startTime: String,
        val stars: Int, val done: Boolean = false)

    private data class DemoReward(val id: String, val name: String, val emoji: String, val cost: Int)

    private class DemoAccount(val child: String, val task: String, val reward: String) {
        private val subject = UUID.randomUUID().toString()
        val familyId = "android-$subject"
        val familyPath = "families/$familyId"
        val todayPath = "$familyPath/views/today"
        val dayPath = "$familyPath/taskDays/${LocalDate.now(ZoneId.of("America/Sao_Paulo"))}"
        val token = JSONObject().put("sub", subject).put("email", "$subject@example.test")
            .put("email_verified", true).toString()
    }

    private companion object {
        const val PROJECT_ID = "demo-galo-spark"
        const val HOST = "127.0.0.1"
        const val AUTH_PORT = 9099
        const val FIRESTORE_PORT = 8085
        const val HEADLINE = "É BICAMPEÃO! Galo conquista a Copa do Brasil Sub-20"
    }
}
