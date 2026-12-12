package br.com.andrepaim.galoroutine

import android.app.KeyguardManager
import android.graphics.Bitmap
import android.graphics.Color
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.view.inspector.WindowInspector
import android.widget.EditText
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.Blob
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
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
    fun parentPinUsesNativeConfirmationAndIsolatesAccounts() {
        emulator()
        fun findField(view: View): EditText? {
            if (view is EditText) return view
            if (view is ViewGroup) for (index in 0 until view.childCount) {
                findField(view.getChildAt(index))?.let { return it }
            }
            return null
        }
        ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
            lateinit var pin: SparkParentPin
            lateinit var key: String
            var accepted = false
            fun enter(digits: String) = scenario.onActivity {
                val field = WindowInspector.getGlobalWindowViews().firstNotNullOf(::findField)
                field.setText(digits)
                field.rootView.findViewById<View>(android.R.id.button1).performClick()
            }
            scenario.onActivity {
                pin = SparkParentPin(it)
                key = pin.key(UUID.randomUUID().toString(), "synthetic")
                pin.prompt(key, true, { true }) { accepted = it }
            }
            enter("735826")
            enter("735827")
            assertFalse(accepted)
            assertFalse(pin.enabled(key))
            enter("735826")
            enter("735826")
            assertTrue(accepted)
            assertTrue(pin.enabled(key))
            assertFalse(pin.enabled(pin.key("another", "synthetic")))
            InstrumentationRegistry.getInstrumentation().waitForIdleSync()
            accepted = false
            scenario.onActivity { pin.prompt(key, false, { true }) { accepted = it } }
            enter("111111")
            assertFalse(accepted)
            enter("735826")
            assertTrue(accepted)
        }
    }

    @Test
    fun childWithdrawsOwnPendingSubmissionAndCanSendAgain() {
        val (auth, firestore) = emulator()
        val child = DemoAccount("Bruno", "Recolher o material", "Bola")
        val parent = DemoAccount("Responsável", "Outra tarefa", "Outro prêmio")
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val cloud = checkNotNull(SparkFirebase.create(context))
        try {
            auth.signOut()
            val parentUid = signIn(auth, parent)
            val childUid = signIn(auth, child)
            publish(child, childUid, listOf(DemoTask("task", child.task, "📚", "18:00", 2)))
            publishMembership(parentUid, child.familyId, active = true)
            publishReviewer(child.familyPath, parentUid, active = true)
            publishHeadline()
            val completion = firestore.document("${child.dayPath}/completions/task")
            val today = firestore.document(child.todayPath)
            val ledger = firestore.document("${child.familyPath}/taskLedger/${child.today}_task")
            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                fun sendTask(): String {
                    page.awaitText(child.task)
                    page.click(child.task)
                    page.awaitText("Completar tarefa?")
                    page.click("Fiz sim!")
                    awaitCelebration(page)
                    page.awaitText(HEADLINE)
                    page.click("Fechar")
                    page.awaitText("Retirar envio")
                    return checkNotNull(await(completion.get(Source.SERVER)).getString("submissionId"))
                }

                val originalId = sendTask()
                val receipt = firestore.document("${child.dayPath}/tasks/task/submissions/$originalId")
                val originalReceipt = checkNotNull(await(receipt.get(Source.SERVER)).data)
                page.click(child.task)
                page.awaitText("Retirar envio?")
                page.click("Manter envio")
                assertEquals(originalId, await(completion.get(Source.SERVER)).getString("submissionId"))
                page.click(child.task)
                page.awaitText("Retirar envio?")
                page.click("Retirar envio", "[role=dialog] button")
                page.awaitText("Envio retirado.")
                assertFalse(await(completion.get(Source.SERVER)).exists())
                assertFalse(await(ledger.get(Source.SERVER)).exists())
                assertEquals(20L, await(today.get(Source.SERVER)).getLong("starBalance"))
                assertEquals(originalReceipt, await(receipt.get(Source.SERVER)).data)

                val stale = SparkAction.WithdrawTask("task", SparkPendingSubmission(child.today.toString(), originalId),
                    UUID.randomUUID().toString())
                assertEquals(SparkWithdrawal.ACKNOWLEDGED, runBlocking { cloud.withdrawTask(childUid, child.familyId, stale) })
                val replacement = sendTask()
                assertFalse(originalId == replacement)
                assertEquals(SparkWithdrawal.STALE, runBlocking { cloud.withdrawTask(childUid, child.familyId, stale) })
                assertEquals(replacement, await(completion.get(Source.SERVER)).getString("submissionId"))

                assertEquals(parentUid, signIn(auth, parent))
                page.awaitNoText("Retirar envio")
                page.awaitText("Aguardando aprovação")
                val current = stale.copy(submission = stale.submission.copy(submissionId = replacement))
                assertEquals(SparkWithdrawal.DENIED, runBlocking { cloud.withdrawTask(parentUid, child.familyId, current) })
                val approval = SparkAction.ReviewTask(child.today, "task", replacement, true, UUID.randomUUID().toString())
                assertTrue(runBlocking { cloud.reviewTask(parentUid, child.familyId, approval) { true } })
                assertTrue(runBlocking { cloud.reviewTask(parentUid, child.familyId, approval) { true } })
                assertEquals(childUid, signIn(auth, child))
                page.awaitText("Concluída")
                assertEquals(SparkWithdrawal.STALE, runBlocking { cloud.withdrawTask(childUid, child.familyId, current) })
                assertEquals(replacement, await(ledger.get(Source.SERVER)).getString("submissionId"))
                assertEquals(22L, await(today.get(Source.SERVER)).getLong("starBalance"))

                val stars = "button[aria-label='Saldo de estrelas: 22']"
                page.awaitSelector(stars)
                page.click("22", stars)
                page.awaitText("Tudo aprovado!")
                page.awaitText("1 dia")
                page.capture("progresso-spark13.png")
                page.click("Extrato")
                page.awaitText("Tarefa aprovada")
                page.awaitElementText("[aria-label='Movimentações'] li p:first-child", child.task)
                page.awaitText("+2")
                page.capture("extrato-spark13.png")
                page.back()
                page.awaitSelector("[aria-label='Meu progresso'][role='dialog']", present = false)
            }
        } finally {
            auth.signOut()
        }
    }

    @Test
    fun savedTasksSurviveRecreationAndSyncOnceWithTheirOriginalReceipt() {
        val (auth, firestore) = emulator()
        val child = DemoAccount("Marcela", "Organizar os cadernos", "Ingressos para o jogo")
        val archived = DemoTask("arquivar", "Guardar a camisa do Galo", "👕", "19:00", 5)
        val reading = DemoTask("task", child.task, "📚", "18:00", 2)
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        try {
            auth.signOut()
            val childUid = signIn(auth, child)
            publish(child, childUid, listOf(reading, archived))
            publishReviewer(child.familyPath, childUid, active = true)
            publishTemplate(child, archived, revision = 1, archived = false)
            publishHeadline()

            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                page.awaitText(child.task)
                checkHeadlineLoaded(page)
                await(firestore.disableNetwork())
                page.awaitText("Sem conexão · mostrando o que está salvo")
                openAccount(page)
                assertFalse(REVIEW_ENTRY in page.awaitText("Atualizar"))
                page.back()
                page.awaitSelector(ACCOUNT_SHEET, present = false)
                page.awaitSelector("button[data-state=pending]:enabled")
                page.click(child.task)
                page.awaitText("Completar tarefa?")
                page.click("Fiz sim!")
                page.awaitText("Tarefa salva · aguardando sincronização")
                page.awaitText(HEADLINE)
                page.awaitNoText("Ler artigo completo")
                page.click("Fechar")
                page.awaitText("Aguardando sincronização")
                page.click(archived.name)
                page.awaitText("Completar tarefa?")
                page.click("Fiz sim!")

                scenario.recreate()
                page.awaitText("Sem conexão · mostrando o que está salvo")
                page.awaitText("Aguardando sincronização")
                assertEquals("2", page.evaluate("document.querySelectorAll('button[data-state=queued]:disabled').length"))
                val restored = checkNotNull(SparkOfflineStore(context, PROJECT_ID).ownedBy(childUid))
                assertEquals(listOf(reading.id, archived.id), restored.queue.map { it.taskId })
                val originalId = restored.queue.first().requestId
                assertEquals(404, fixtureStatus("${child.dayPath}/completions/${reading.id}"))
                assertEquals(404, fixtureStatus("${child.dayPath}/completions/${archived.id}"))
                publishTemplate(child, archived, revision = 2, archived = true)

                await(firestore.enableNetwork())
                page.awaitText("Aguardando aprovação")
                page.awaitText("Esta tarefa mudou. Confira os dados e tente novamente.")
                page.awaitNoText(archived.name)
                val completion = firestore.document("${child.dayPath}/completions/${reading.id}")
                val submitted = await(completion.get(Source.SERVER))
                assertEquals(originalId, submitted.getString("submissionId"))
                assertEquals("pending", submitted.getString("status"))
                assertEquals(404, fixtureStatus("${child.dayPath}/completions/${archived.id}"))
                val receipt = firestore.document("${child.dayPath}/tasks/${reading.id}/submissions/$originalId")
                assertEquals(childUid, await(receipt.get(Source.SERVER)).getString("submittedBy"))
                assertEquals(20L, await(firestore.document(child.todayPath).get(Source.SERVER)).getLong("starBalance"))

                // Replaying the operation whose response was lost identifies the prior write.
                val cloud = checkNotNull(SparkFirebase.create(context))
                val replayed = runBlocking { cloud.completeTask(childUid, child.familyId, restored.queue.first()) }
                assertEquals(SparkSubmission.ACKNOWLEDGED, replayed)
                assertEquals(submitted.data, await(completion.get(Source.SERVER)).data)
                val approval = SparkAction.ReviewTask(child.today, reading.id, originalId, true, UUID.randomUUID().toString())
                assertTrue(runBlocking { cloud.reviewTask(childUid, child.familyId, approval) { true } })
                assertTrue(runBlocking { cloud.reviewTask(childUid, child.familyId, approval) { true } })
                assertEquals(22L, await(firestore.document(child.todayPath).get(Source.SERVER)).getLong("starBalance"))
            }
        } finally {
            await(firestore.enableNetwork())
            auth.signOut()
        }
    }

    @Test
    fun pendingSignOutRequiresDiscardAndRevocationClearsTheSavedFamily() {
        val (auth, firestore) = emulator()
        val child = DemoAccount("Mariana", "Guardar os livros", "Camisa do Galo")
        val other = DemoAccount("Gabriel", "Arrumar a mesa", "Assistir ao jogo")
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        try {
            auth.signOut()
            val otherUid = signIn(auth, other)
            publish(other, otherUid)
            val childUid = signIn(auth, child)
            publish(child, childUid)
            publishHeadline()
            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                page.awaitText(child.task)
                checkHeadlineLoaded(page)
                await(firestore.disableNetwork())
                page.awaitText("Sem conexão · mostrando o que está salvo")
                page.click(child.task)
                page.awaitText("Completar tarefa?")
                page.click("Fiz sim!")
                page.awaitText(HEADLINE)
                page.click("Fechar")
                signOut(page)
                clickSystemButton("Cancelar")
                page.awaitText("Aguardando sincronização")
                signOut(page)
                clickSystemButton("Descartar e sair")
                assertAbsent(page.awaitText("Entrar com Google"), child, other)
                assertNull(auth.currentUser)
                assertNull(SparkOfflineStore(context, PROJECT_ID).ownedBy(childUid))

                assertEquals(otherUid, signIn(auth, other))
                assertAbsent(page.awaitText("Sem conexão"), child, other)
                await(firestore.enableNetwork())
                page.awaitText(other.task)
                checkHeadlineLoaded(page)
                await(firestore.disableNetwork())
                page.awaitText("Sem conexão · mostrando o que está salvo")
                page.click(other.task)
                page.awaitText("Completar tarefa?")
                page.click("Fiz sim!")
                page.awaitText(HEADLINE)
                page.click("Fechar")
                publishMembership(otherUid, other.familyId, active = false)
                await(firestore.enableNetwork())
                assertAbsent(page.awaitText("Conta sem acesso"), child, other)
                assertNull(SparkOfflineStore(context, PROJECT_ID).ownedBy(otherUid))
                assertEquals(404, fixtureStatus("${other.dayPath}/completions/task"))
            }
        } finally {
            await(firestore.enableNetwork())
            auth.signOut()
        }
    }

    @Test
    fun ownerInvitesChildWhoJoinsOnceWithoutParentAccess() {
        val (auth, db) = emulator()
        val first = DemoAccount("Vitor", "Ler um livro", "Bicicleta")
        val second = DemoAccount("Convidado", "Outro livro", "Passeio")
        try {
            auth.signOut()
            val owner = signIn(auth, first)
            publish(first, owner)
            publishReviewer(first.familyPath, owner, true)
            writeFixture(first.familyPath, JSONObject().put("kind", string("spark-demo-v1")).put("ownerUid", string(owner)))
            val service = SparkInvitations(auth, db)
            val action = SparkAction.Invite(second.email, false, false, UUID.randomUUID().toString())
            kotlinx.coroutines.runBlocking {
                assertTrue(service.isOwner(first.familyId, owner))
                service.send(first.familyId, owner, action) { true }
                service.send(first.familyId, owner, action.copy(cancel = true)) { true }
                service.send(first.familyId, owner, action.copy(requestId = UUID.randomUUID().toString())) { true }
            }
            auth.signOut()
            val child = ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                page.awaitText("Entrar com Google")
                val child = signIn(auth, second)
                page.awaitText("Aceitar convite")
                page.awaitText(first.email)
                page.click("Aceitar convite")
                page.awaitText(first.task)
                assertEquals(first.familyId, await(db.document("memberships/$child").get(Source.SERVER)).getString("familyId"))
                assertTrue(!await(db.document("familyInvites/${second.email}").get(Source.SERVER)).exists())
                assertTrue(!await(db.document("${first.familyPath}/reviewers/$child").get(Source.SERVER)).exists())
                child
            }
            assertEquals(owner, signIn(auth, first))
            runBlocking {
                val roster = service.family(first.familyId, owner).getJSONArray("members")
                assertEquals(2, roster.length())
                assertEquals(second.email.lowercase(), roster.getJSONObject(1).getString("email"))
                val player = SparkAction.SavePlayer("Vitor", "Vitinho", "⚽", 0)
                service.change(first.familyId, owner, player) { true }
                val profile = service.family(first.familyId, owner).getJSONObject("player")
                assertEquals("Vitinho", profile.getString("nickname"))
                service.change(first.familyId, owner, SparkAction.RemoveMember(child)) { true }
                assertEquals(1, service.family(first.familyId, owner).getJSONArray("members").length())
            }
            assertEquals(child, signIn(auth, second))
            assertEquals(false, await(db.document("memberships/$child").get(Source.SERVER)).getBoolean("active"))
        } finally {
            auth.signOut()
        }
    }

    @Test
    fun familyUsesRoutineAndLosesAccessAfterRevocation() {
        val (auth, firestore) = emulator()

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
                page.capture("entrar-spark6.png")
                assertEquals(ownerUid, signIn(auth, first))
                val firstLabels = page.awaitText(first.task)
                assertTrue("Oi, Vitor!" in firstLabels)
                assertAbsent(firstLabels, second)
                assertPermissionDenied(firestore, second.todayPath)
                page.capture("hoje-spark6.png")

                page.click("Prêmios", "nav a")
                page.awaitText(first.reward)
                page.capture("premios-spark6.png")
                page.click("Resgatar")
                page.awaitText("Pedido!")
                val reward = await(firestore.document("${first.familyPath}/rewardRequests/videogame").get(Source.SERVER))
                assertEquals("pending", reward.getString("status"))
                assertEquals(ownerUid, reward.getString("requestedBy"))

                page.click("Notícias", "nav a")
                page.awaitText(HEADLINE)
                page.capture("noticias-spark6.png")
                page.back()
                page.awaitText(first.task)

                page.click(first.task)
                page.awaitText("Completar tarefa?")
                page.capture("confirmar-spark6.png")
                page.back()
                page.awaitSelector("[aria-modal=true]", present = false)
                page.click(first.task)
                page.awaitText("Completar tarefa?")
                page.click("Fiz sim!")
                awaitCelebration(page)
                page.capture("estrelas-spark6.png")
                page.awaitText(HEADLINE)
                page.capture("manchete-spark6.png")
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

                signOut(page)
                assertAbsent(page.awaitText("Entrar com Google"), first, second)
                assertNull(auth.currentUser)
            }
        } finally {
            auth.signOut()
        }
    }

    @Test
    fun remembersHeadlinesAfterRelaunchAndKeepsFamilyHistoriesSeparate() {
        val (auth, firestore) = emulator()
        val first = DemoAccount("Vitor", "Fazer uma leitura", "30 min de videogame")
        val second = DemoAccount("Rafael Alves", "Guardar os lápis", "Passeio de bicicleta")
        val newest = DemoHeadline("sub-20", HEADLINE, 1_800)
        val next = DemoHeadline("treino", "Galo se prepara para o próximo jogo", 3_600)
        val older = DemoHeadline("ingressos", "Atlético abre venda de ingressos", 7_200)
        val added = DemoHeadline("coletiva", "Atlético divulga entrevista coletiva", 900)
        val headline = "article [data-news-headline]"
        val sheetHeadline = "[aria-label='Notícias do Galo'][aria-modal=true] [data-news-headline]"
        try {
            auth.signOut()
            publish(first, signIn(auth, first))
            publish(second, signIn(auth, second))
            signIn(auth, first)
            publishHeadlines(newest, next, older)

            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                page.awaitText(first.task)
                page.click("Notícias", "nav a")
                page.awaitElementText(headline, newest.title)
                awaitSeen(firestore, first, newest.id)
            }

            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                page.awaitText(first.task)
                page.click(first.task)
                page.awaitText("Completar tarefa?")
                page.click("Fiz sim!")
                awaitCelebration(page)
                page.awaitElementText(sheetHeadline, next.title)
                awaitSeen(firestore, first, next.id)
                page.back()
                page.awaitSelector("[aria-modal=true]", present = false)

                page.click("Notícias", "nav a")
                page.awaitElementText(headline, older.title)
                awaitSeen(firestore, first, older.id)
                publishHeadlines(added, newest, next, older)
                page.awaitText(added.title)
                page.awaitElementText(headline, older.title)
                page.click("Hoje", "nav a")
                page.click("Notícias", "nav a")
                page.awaitElementText(headline, added.title)
                awaitSeen(firestore, first, added.id)

                signOut(page)
                page.awaitText("Entrar com Google")
                signIn(auth, second)
                page.awaitText(second.task)
                assertPermissionDenied(firestore, "${first.familyPath}/newsHistory/${added.id}")
                page.click("Notícias", "nav a")
                page.awaitElementText(headline, added.title)
                awaitSeen(firestore, second, added.id)
            }
        } finally {
            auth.signOut()
        }
    }

    @Test
    fun reviewerUnlocksAndDecidesChildSubmissions() {
        val (auth, firestore) = emulator()
        val child = DemoAccount("Vitor", "Fazer uma leitura", "30 min de videogame")
        val reviewer = DemoAccount("Responsável", "Outra tarefa", "Outro prêmio")
        val todayTasks = listOf(
            DemoTask("ler", child.task, "📚", "17:00", 2),
            DemoTask("mochila", "Arrumar a mochila", "🎒", "18:30", 3),
            DemoTask("cachorro", "Andar com o cachorro", "🐕", "19:00", 4),
        )
        val olderTask = DemoTask("uniforme", "Guardar o uniforme", "👕", "18:00", 5)
        val olderDay = child.today.minusDays(1)
        val olderPath = child.dayPath(olderDay)
        val list = firestore.collection("${child.dayPath}/completions")
        val pending = list.whereEqualTo("status", "pending")
        val todayApproval = list.document(todayTasks.first().id)
        val olderRejection = firestore.document("$olderPath/completions/${olderTask.id}")
        val balance = firestore.document(child.todayPath)
        val ledger = firestore.document("${child.familyPath}/taskLedger/${child.today}_${todayTasks.first().id}")
        val olderLedger = firestore.document("${child.familyPath}/taskLedger/${olderDay}_${olderTask.id}")
        try {
            auth.signOut()
            val childUid = signIn(auth, child)
            val reviewerUid = signIn(auth, reviewer)
            assertFalse("The child and reviewer must have distinct Firebase UIDs", childUid == reviewerUid)
            publish(child, childUid, todayTasks)
            publishPastSubmission(olderPath, olderTask, childUid)
            publishMembership(reviewerUid, child.familyId, active = true)
            publishReviewer(child.familyPath, reviewerUid, active = true)
            auth.signOut()

            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                page.awaitText("Entrar com Google")
                assertEquals(childUid, signIn(auth, child))
                page.awaitText(child.task)
                openAccount(page)
                assertFalse(REVIEW_ENTRY in page.awaitText("Atualizar"))
                page.back()
                page.awaitSelector("[aria-modal=true]", present = false)
                assertPermissionDenied(pending.get(Source.SERVER))

                for (task in todayTasks) {
                    page.click(task.name)
                    page.awaitText("Completar tarefa?")
                    page.click("Fiz sim!")
                    awaitCelebration(page)
                    page.awaitSelector("[aria-label='Notícias do Galo'][aria-modal=true]")
                    page.back()
                    page.awaitSelector("[aria-modal=true]", present = false)
                    val submitted = await(list.document(task.id).get(Source.SERVER))
                    assertEquals("pending", submitted.getString("status"))
                    assertEquals(childUid, submitted.getString("submittedBy"))
                }
                assertEquals(20L, await(balance.get(Source.SERVER)).getLong("starBalance"))

                signOut(page)
                page.awaitText("Entrar com Google")
                assertEquals(reviewerUid, signIn(auth, reviewer))
                assertLocked(page)
                page.capture("conta-spark6.png")
                val instrumentation = InstrumentationRegistry.getInstrumentation()
                val secure = instrumentation.targetContext.getSystemService(KeyguardManager::class.java).isDeviceSecure
                val pin = InstrumentationRegistry.getArguments().getString("sparkDevicePin")
                if (!secure) {
                    check(pin == null) { "Set the screen-lock PIN on the disposable Android emulator first." }
                    page.click(REVIEW_ENTRY)
                    page.awaitText("Configure um PIN, padrão ou senha no Android")
                    assertLocked(page)
                    assertEquals("pending", await(todayApproval.get(Source.SERVER)).getString("status"))
                    return@use
                }
                require(pin != null && pin.matches(Regex("[0-9]{4,12}"))) {
                    "Pass the disposable Android emulator's test PIN as the sparkDevicePin argument."
                }

                page.click(REVIEW_ENTRY)
                awaitCredentialPrompt()
                cancelCredentialPrompt()
                // Opening the account sheet while the prompt is still closing loses
                // the click when the host rebinds its authenticated session.
                page.awaitWindowFocus()
                page.awaitSelector(ACCOUNT_SHEET, present = false)
                assertLocked(page)
                unlock(page, pin)
                page.awaitSelector(decisionButton("Aprovar", child.task))
                page.awaitSelector(decisionButton("Recusar", todayTasks.last().name))
                assertEquals(3, await(pending.get(Source.SERVER)).size())
                todayTasks.forEach { page.awaitText(it.emoji) }
                page.capture("aprovacoes-spark6.png")

                page.click("", decisionButton("Aprovar", child.task), times = 2)
                page.awaitText("Tarefa aprovada.")
                page.awaitSelector(decisionButton("Aprovar", child.task), present = false)
                val approved = await(todayApproval.get(Source.SERVER))
                assertEquals("approved", approved.getString("status"))
                assertEquals(reviewerUid, approved.getString("reviewedBy"))
                val credit = await(ledger.get(Source.SERVER))
                assertEquals(approved.getString("submissionId"), credit.getString("submissionId"))
                assertEquals(reviewerUid, credit.getString("reviewedBy"))
                assertEquals(2L, credit.getLong("stars"))
                assertEquals(22L, await(balance.get(Source.SERVER)).getLong("starBalance"))

                page.awaitEnabledButton("Ontem")
                page.click("Ontem")
                page.awaitSelector(decisionButton("Recusar", olderTask.name))
                page.click("", decisionButton("Recusar", olderTask.name))
                page.awaitText("Tarefa recusada.")
                page.awaitSelector(decisionButton("Recusar", olderTask.name), present = false)
                val rejected = await(olderRejection.get(Source.SERVER))
                assertEquals("rejected", rejected.getString("status"))
                assertEquals(reviewerUid, rejected.getString("reviewedBy"))
                assertFalse(await(olderLedger.get(Source.SERVER)).exists())
                assertEquals(22L, await(balance.get(Source.SERVER)).getLong("starBalance"))

                page.click("Voltar para o filho")
                assertLocked(page)
                page.awaitSelector("[aria-label='Saldo de estrelas: 22']")
                unlock(page, pin)
                page.awaitSelector(decisionButton("Aprovar", todayTasks.last().name))
                page.awaitSelector(decisionButton("Aprovar", child.task), present = false)
                assertEquals(credit.data, await(ledger.get(Source.SERVER)).data)
                assertEquals(22L, await(balance.get(Source.SERVER)).getLong("starBalance"))

                scenario.moveToState(Lifecycle.State.CREATED)
                scenario.moveToState(Lifecycle.State.RESUMED)
                assertLocked(page)
                unlock(page, pin)
                page.awaitSelector(decisionButton("Aprovar", todayTasks.last().name))
                publishReviewer(child.familyPath, reviewerUid, active = false)
                page.awaitText("Oi, Vitor!")
                page.awaitSelector(decisionButton("Aprovar", todayTasks.last().name), present = false)
                openAccount(page)
                page.awaitNoText(REVIEW_ENTRY)
                assertPermissionDenied(pending.get(Source.SERVER))
                assertEquals(22L, await(balance.get(Source.SERVER)).getLong("starBalance"))
            }
        } finally {
            auth.signOut()
        }
    }

    @Test
    fun submitsGeneratedPrivateProofAndOnlyReviewerCanReadIt() {
        val (auth, db) = emulator()
        val child = DemoAccount("Vitor", "Arrumar a mochila", "Videogame")
        val parent = DemoAccount("Responsável", "Outra tarefa", "Outro prêmio")
        val cloud = checkNotNull(SparkFirebase.create(InstrumentationRegistry.getInstrumentation().targetContext))
        val submission = UUID.randomUUID().toString()
        val command = SparkAction.CompleteTask("task", child.today.toString(), submission, SparkAction.TaskExpectation(child.task, 2))
        val note = "Comprovante sintético para o teste."
        val proof = SparkTaskProof(note, generatedProofPhoto())
        val path = "${child.dayPath}/tasks/task/submissions/$submission/private/proof"
        try {
            auth.signOut()
            val childUid = signIn(auth, child)
            val reviewerUid = signIn(auth, parent)
            publish(child, childUid)
            publishMembership(reviewerUid, child.familyId, active = true)
            publishReviewer(child.familyPath, reviewerUid, active = true)
            signIn(auth, child)
            assertEquals(SparkSubmission.FRESH, runBlocking {
                cloud.completeTask(childUid, child.familyId, command, proof)
            })
            assertEquals(SparkSubmission.ACKNOWLEDGED, runBlocking {
                cloud.completeTask(childUid, child.familyId, command, proof)
            })
            val completion = await(db.document("${child.dayPath}/completions/task").get(Source.SERVER))
            assertEquals(true, completion.getBoolean("hasProof"))
            assertNull(completion.get("note"))
            assertNull(completion.get("photo"))
            assertPermissionDenied(db, path)

            signIn(auth, parent)
            val request = SparkAction.LoadTaskProof(child.today, "task", submission, UUID.randomUUID().toString())
            val stored = checkNotNull(runBlocking { cloud.readTaskProof(reviewerUid, child.familyId, request) })
            assertEquals(note, stored.note)
            assertTrue(stored.preview()?.startsWith("data:image/jpeg;base64,") == true)
            publishReviewer(child.familyPath, reviewerUid, active = false)
            assertPermissionDenied(db, path)
        } finally {
            auth.signOut()
        }
    }

    @Test
    fun opensPrivateNotesAndPhotosOnlyInAnUnlockedReview() {
        val pin = InstrumentationRegistry.getArguments().getString("sparkDevicePin")
        assumeTrue("Use a disposable emulator with a screen-lock credential", pin != null)
        val (auth, db) = emulator()
        val child = DemoAccount("Vitor", "Arrumar a mochila", "Videogame")
        val parent = DemoAccount("Responsável", "Outra tarefa", "Outro prêmio")
        val noteTask = DemoTask("note", child.task, "🎒", "17:00", 2)
        val photoTask = DemoTask("photo", "Guardar os lápis", "✏️", "18:00", 3)
        val privateNote = "Separei os cadernos e guardei a mochila."
        val photoId = UUID.randomUUID().toString()
        val photoPreview = "img[alt='Foto anexada à tarefa'][src^='data:image/jpeg;base64,']"
        try {
            auth.signOut()
            val childUid = signIn(auth, child)
            val parentUid = signIn(auth, parent)
            publish(child, childUid, listOf(noteTask, photoTask))
            publishMembership(parentUid, child.familyId, active = true)
            publishReviewer(child.familyPath, parentUid, active = true)
            signIn(auth, child)

            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                page.awaitText(child.task)
                page.click(noteTask.name)
                page.awaitText("Completar tarefa?")
                page.click("Adicionar comprovante")
                page.awaitSelector("#completion-note")
                page.fill("completion-note", privateNote)
                page.awaitElementText("#completion-note-limit", "${privateNote.length}/500")
                // Record the transient celebration in the renderer, even when the
                // emulator pauses instrumentation until after the headline opens.
                page.evaluate("""
                    (() => {
                        const observer = new MutationObserver(() => {
                            if (document.querySelector('button[aria-label="Continuar"]') &&
                                    document.body.innerText.includes('Esperando o OK de um responsável')) {
                                document.body.dataset.proofCelebrated = 'true';
                                observer.disconnect();
                            }
                        });
                        observer.observe(document.body, { subtree: true, childList: true });
                    })()
                """.trimIndent())
                page.click("Fiz sim!")
                page.awaitSelector("body[data-proof-celebrated=true]")
                page.awaitNoText(privateNote)
                val noteCompletion = await(db.document("${child.dayPath}/completions/${noteTask.id}").get(Source.SERVER))
                val noteId = checkNotNull(noteCompletion.getString("submissionId"))
                assertEquals(true, noteCompletion.getBoolean("hasProof"))
                assertNull(noteCompletion.get("note"))
                val notePath = "${child.dayPath}/tasks/${noteTask.id}/submissions/$noteId/private/proof"
                assertPermissionDenied(db, notePath)
                page.awaitSelector("[aria-label='Notícias do Galo'][aria-modal=true]")
                page.back()

                val cloud = checkNotNull(SparkFirebase.create(InstrumentationRegistry.getInstrumentation().targetContext))
                val command = SparkAction.CompleteTask(photoTask.id, child.today.toString(), photoId,
                    SparkAction.TaskExpectation(photoTask.name, photoTask.stars))
                val proof = SparkTaskProof(null, generatedProofPhoto())
                assertEquals(SparkSubmission.FRESH, runBlocking {
                    cloud.completeTask(childUid, child.familyId, command, proof)
                })
                assertPermissionDenied(db, "${child.dayPath}/tasks/${photoTask.id}/submissions/$photoId/private/proof")

                signOut(page)
                page.awaitText("Entrar com Google")
                signIn(auth, parent)
                page.awaitText(child.task)
                unlock(page, checkNotNull(pin))
                val noteButton = decisionButton("Ver comprovante de", noteTask.name)
                val photoButton = decisionButton("Ver comprovante de", photoTask.name)
                page.awaitSelector(noteButton)
                page.awaitNoText(privateNote)
                page.awaitSelector(photoPreview, present = false)
                page.click("", noteButton)
                page.awaitText("Comprovante da tarefa")
                page.awaitText(privateNote)
                page.click("Fechar")
                page.awaitNoText(privateNote)
                page.click("", photoButton)
                page.awaitSelector(photoPreview)
                scenario.moveToState(Lifecycle.State.CREATED)
                scenario.moveToState(Lifecycle.State.RESUMED)
                page.awaitText(child.task)
                page.awaitSelector(photoPreview, present = false)
                page.awaitNoText(privateNote)
                assertLocked(page)
            }
        } finally {
            auth.signOut()
        }
    }

    private fun generatedProofPhoto(): Blob {
        val picture = Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)
        val jpeg = ByteArrayOutputStream()
        try {
            picture.eraseColor(Color.YELLOW)
            assertTrue(picture.compress(Bitmap.CompressFormat.JPEG, 85, jpeg))
        } finally {
            picture.recycle()
        }
        return Blob.fromBytes(jpeg.toByteArray())
    }

    @Test
    fun parentSchedulesEditsAndArchivesWithoutPublishingADay() {
        val pin = InstrumentationRegistry.getArguments().getString("sparkDevicePin")
        assumeTrue("Use a disposable emulator with a screen-lock credential", pin != null)
        val (auth, db) = emulator()
        val child = DemoAccount("Vitor", "Ler um livro", "Passeio")
        val parent = DemoAccount("Responsável", "Uma tarefa", "Um prêmio")
        val name = "Preparar a mochila para o treino"
        val tomorrow = child.today.plusDays(1).dayOfWeek.value
        val today = child.today.dayOfWeek.value
        try {
            auth.signOut()
            val childUid = signIn(auth, child)
            val parentUid = signIn(auth, parent)
            publish(child, childUid, listOf(DemoTask("livro", child.task, "📚", "17:00", 2)), publishDay = false)
            publishMembership(parentUid, child.familyId, active = true)
            publishReviewer(child.familyPath, parentUid, active = true)
            publishHeadline()
            auth.signOut()
            val templates = db.collection("${child.familyPath}/routineTasks")
            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                fun enterEditor() {
                    unlock(page, checkNotNull(pin))
                    page.awaitSelector("#manage-routine")
                    page.click("", "#manage-routine")
                    page.awaitSelector("#routine-create")
                }
                fun clickTask(id: String) {
                    val selector = "[data-task-id=${JSONObject.quote(id)}]"
                    page.awaitSelector(selector)
                    page.click("", selector)
                    page.awaitSelector("#routine-name")
                }
                fun switchAccount(account: DemoAccount) {
                    signOut(page)
                    page.awaitText("Entrar com Google")
                    signIn(auth, account)
                    page.awaitText(child.task)
                }
                page.awaitText("Entrar com Google")
                signIn(auth, parent)
                enterEditor()
                page.click("", "#routine-create")
                page.awaitSelector("#routine-name")
                page.fill("routine-name", name)
                page.fill("routine-emoji", "🎒")
                page.fill("routine-time", "07:15")
                page.fill("routine-stars", "4")
                for (weekday in 1..7) {
                    if (weekday != tomorrow) page.click("", "#routine-day-$weekday[aria-pressed=true]")
                }
                page.capture("tarefa-spark6.png")
                page.click("", "#routine-save")
                page.awaitSelector("[data-task-id]")
                page.awaitText(name)
                val stored = await(templates.whereEqualTo("name", name).get(Source.SERVER)).documents.single()
                val id = stored.id
                assertEquals(listOf(tomorrow.toLong()), stored.get("weekdays"))
                assertEquals("07:15", stored.getString("startTime"))
                assertEquals(1L, stored.getLong("revision"))
                page.click("", "#routine-lock")
                assertLocked(page)
                switchAccount(child)
                assertFalse(name in page.awaitText(child.task))
                val familyView = SparkToday.parse(checkNotNull(await(db.document(child.todayPath).get(Source.SERVER)).data))
                val nextMorning = child.today.plusDays(1).atTime(7, 15).atZone(ZoneId.of("America/Sao_Paulo")).toInstant()
                val nextTask = runBlocking { readSparkRoutine(db, childUid, child.familyId, familyView, now = nextMorning) }
                    .today!!.tasks.single { it.id == id }
                assertEquals(name, nextTask.name)
                assertEquals("07:15", nextTask.startTime)
                assertEquals(4, nextTask.stars)
                assertEquals(child.today.plusDays(1).toString(), nextTask.day)
                assertFalse(await(db.document(child.dayPath(child.today.plusDays(1))).get(Source.SERVER)).exists())
                page.awaitSelector("#manage-routine", false)
                switchAccount(parent)
                enterEditor()
                clickTask(id)
                page.click("", "#routine-day-$today[aria-pressed=false]")
                page.click("", "#routine-save")
                page.awaitText(name)
                page.awaitSelector("[data-task-id=${JSONObject.quote(id)}]")
                page.capture("gerenciar-spark6.png")
                page.click("", "#routine-lock")
                assertLocked(page)
                switchAccount(child)
                page.awaitText(name)
                page.awaitText("07:15")
                assertFalse(await(db.document(child.dayPath).get(Source.SERVER)).exists())
                page.click(name)
                page.awaitText("Completar tarefa?")
                page.click("Fiz sim!")
                awaitCelebration(page)
                page.awaitText(HEADLINE)
                page.back()
                page.awaitSelector("[aria-modal=true]", false)
                val snapshot = db.document("${child.dayPath}/scheduledSnapshots/$id")
                assertEquals(4L, await(snapshot.get(Source.SERVER)).getLong("starValue"))
                switchAccount(parent)
                enterEditor()
                clickTask(id)
                page.fill("routine-stars", "9")
                page.click("", "#routine-save")
                page.awaitSelector("[data-task-id=${JSONObject.quote(id)}]")
                clickTask(id)
                page.click("", "#routine-archive")
                page.click("", "#routine-confirm-archive")
                page.awaitSelector("#routine-create")
                assertTrue(await(templates.document(id).get(Source.SERVER)).getBoolean("archived") == true)
                page.click("", "#routine-lock")
                assertLocked(page)
                unlock(page, checkNotNull(pin))
                page.awaitSelector(decisionButton("Aprovar", name))
                page.click("", decisionButton("Aprovar", name))
                page.awaitText("Tarefa aprovada.")
                val credit = await(db.document("${child.familyPath}/taskLedger/${child.today}_$id").get(Source.SERVER))
                assertEquals(4L, credit.getLong("stars"))
                assertEquals(24L, await(db.document(child.todayPath).get(Source.SERVER)).getLong("starBalance"))
            }
        } finally { auth.signOut() }
    }

    @Test
    fun parentApprovesOneDebitAndDeliversTheChildsPrize() {
        val pin = InstrumentationRegistry.getArguments().getString("sparkDevicePin")
        assumeTrue("Use a disposable emulator with a screen-lock credential", pin != null)
        val (auth, db) = emulator()
        val child = DemoAccount("Vitor", "Ler um livro", "Videogame")
        val parent = DemoAccount("Responsável", "Outra tarefa", "Outro prêmio")
        val prize = "Jogar bola com o pai"
        try {
            auth.signOut()
            val childUid = signIn(auth, child)
            val parentUid = signIn(auth, parent)
            assertFalse(parentUid == childUid)
            publish(child, childUid)
            publishMembership(parentUid, child.familyId, active = true)
            publishReviewer(child.familyPath, parentUid, active = true)
            auth.signOut()
            val request = db.document("${child.familyPath}/rewardRequests/videogame")
            val second = db.document("${child.familyPath}/rewardRequests/filme")
            fun balance() = await(db.document(child.todayPath).get(Source.SERVER)).getLong("starBalance")
            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                fun openManager() {
                    unlock(page, checkNotNull(pin))
                    page.awaitEnabledButton("Gerenciar prêmios")
                    page.click("", "#manage-rewards")
                    page.awaitSelector("#reward-catalog")
                }
                fun switchTo(account: DemoAccount) {
                    signOut(page)
                    page.awaitText("Entrar com Google")
                    signIn(auth, account)
                    page.awaitText(child.task)
                }
                page.awaitText("Entrar com Google")
                signIn(auth, parent)
                openManager()
                page.click("", "#reward-catalog")
                page.click("", decisionButton("Editar", child.reward))
                page.awaitSelector("#reward-name")
                page.fill("reward-name", prize)
                page.fill("reward-cost", "10")
                page.fill("reward-emoji", "⚽")
                page.click("", "#reward-save")
                page.awaitText("Prêmio salvo.")
                page.awaitSelector(decisionButton("Editar", prize))
                page.capture("catalogo-spark6.png")
                page.click("", "#reward-lock")
                switchTo(child)
                page.click("Prêmios", "nav a")
                page.awaitText(prize)
                page.click("Resgatar")
                page.awaitText("Pedido!")
                page.awaitText("Aguardando aprovação")
                page.awaitSelector("[data-reward-id='videogame'][data-state='pending']")
                val pending = await(request.get(Source.SERVER))
                assertEquals("pending", pending.getString("status"))
                assertEquals(childUid, pending.getString("requestedBy"))
                val requestId = requireNotNull(pending.getString("requestId"))
                page.awaitEnabledButton("Resgatar")
                page.click("Resgatar")
                page.awaitText("Filme à noite")
                page.awaitSelector("[data-reward-id='filme'][data-state='pending']")
                val deadline = SystemClock.elapsedRealtime() + 10_000
                while (!await(second.get(Source.SERVER)).exists() && SystemClock.elapsedRealtime() < deadline) {
                    SystemClock.sleep(80)
                }
                assertEquals("pending", await(second.get(Source.SERVER)).getString("status"))
                page.click("Hoje", "nav a")
                switchTo(parent)
                openManager()
                val approve = decisionButton("Aprovar", prize)
                val decline = decisionButton("Recusar", "Filme à noite")
                page.awaitSelector(approve)
                page.awaitSelector(decline)
                page.capture("pedidos-spark6.png")
                assertEquals(20L, balance())
                page.click("", approve, times = 2)
                page.awaitText("Pedido aprovado.")
                assertEquals(10L, balance())
                val debit = db.document("${child.familyPath}/rewardLedger/$requestId")
                val posted = await(debit.get(Source.SERVER))
                assertEquals(10L, posted.getLong("stars"))
                assertEquals(parentUid, posted.getString("reviewedBy"))
                // Replay after a committed response is lost, in addition to the fast double tap above.
                val retry = SparkAction.ReviewReward("videogame", requestId, SparkRewardDecision.APPROVE, UUID.randomUUID().toString())
                assertEquals(SparkRewardChange.ACKNOWLEDGED, runBlocking {
                    reviewSparkReward(db, parentUid, child.familyId, retry) { true }
                })
                page.click("", decline)
                page.awaitText("Pedido recusado.")
                assertEquals("declined", await(second.get(Source.SERVER)).getString("status"))
                page.click("", decisionButton("Marcar", "$prize como entregue"))
                page.awaitText("Prêmio marcado como entregue.")
                assertEquals("delivered", await(request.get(Source.SERVER)).getString("status"))
                assertEquals(posted.data, await(debit.get(Source.SERVER)).data)
                assertEquals(10L, balance())
                page.click("", "#reward-lock")
                switchTo(child)
                page.click("Prêmios", "nav a")
                page.awaitText("Prêmio entregue")
                page.awaitText("Pedido recusado")
                assertEquals(10L, balance())
            }
        } finally { auth.signOut() }
    }

    private fun checkHeadlineLoaded(page: SparkPage) {
        page.click("Notícias", "nav a")
        page.awaitText(HEADLINE)
        page.back()
        page.awaitSelector("main [data-state]")
    }

    @Test
    fun trackedPrizeCanBeRefundedOnceAndRequestedAgain() {
        val pin = InstrumentationRegistry.getArguments().getString("sparkDevicePin")
        assumeTrue("Use a disposable emulator with a screen-lock credential", pin != null)
        val (auth, db) = emulator()
        val child = DemoAccount("Vitor", "Ler um livro", "Videogame")
        val parent = DemoAccount("Responsável", "Outra tarefa", "Outro prêmio")
        val catalogPath = "${child.familyPath}/rewardCatalog/videogame"
        val catalog = db.document(catalogPath)
        val request = db.document("${child.familyPath}/rewardRequests/videogame")
        val today = db.document(child.todayPath)
        val card = "[data-reward-id=videogame]"
        try {
            auth.signOut()
            val childUid = signIn(auth, child)
            val parentUid = signIn(auth, parent)
            publish(child, childUid)
            publishMembership(parentUid, child.familyId, active = true)
            publishReviewer(child.familyPath, parentUid, active = true)
            writeFixture(catalogPath, JSONObject().put("name", string(child.reward))
                .put("emoji", string("🎮")).put("description", string("")).put("starCost", integer(10))
                .put("archived", field("booleanValue", false)).put("revision", integer(1)).put("stock", integer(1)))
            signIn(auth, child)
            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val page = SparkPage(scenario)
                fun switchTo(account: DemoAccount) {
                    signOut(page)
                    page.awaitText("Entrar com Google")
                    signIn(auth, account)
                    page.awaitText(child.task)
                }
                fun balance() = await(today.get(Source.SERVER)).getLong("starBalance")
                fun stock() = await(catalog.get(Source.SERVER)).getLong("stock")
                page.awaitText(child.task)
                page.click("Prêmios", "nav a")
                page.awaitText("1 disponível")
                page.click("Resgatar", "$card button")
                page.awaitSelector("$card[data-state=pending]")
                val firstId = requireNotNull(await(request.get(Source.SERVER)).getString("requestId"))
                assertEquals(1L, stock())
                assertEquals(20L, balance())

                switchTo(parent)
                unlock(page, checkNotNull(pin))
                page.awaitEnabledButton("Gerenciar prêmios")
                page.click("", "#manage-rewards")
                page.awaitSelector(decisionButton("Aprovar", child.reward))
                page.click("", decisionButton("Aprovar", child.reward))
                page.awaitText("Pedido aprovado.")
                assertEquals(0L, stock())
                assertEquals(10L, balance())
                val debit = db.document("${child.familyPath}/rewardLedger/$firstId")
                val approved = await(debit.get(Source.SERVER)).data
                assertEquals(true, approved?.get("stockConsumed"))
                page.click("", decisionButton("Estornar", child.reward))
                page.click("Confirmar estorno", times = 2)
                page.awaitText("Pedido estornado. Estrelas devolvidas.")
                assertEquals(1L, stock())
                assertEquals(20L, balance())
                assertEquals(3L, await(catalog.get(Source.SERVER)).getLong("revision"))
                val receipt = db.document("${child.familyPath}/rewardRefunds/$firstId")
                assertEquals(10L, await(receipt.get(Source.SERVER)).getLong("stars"))
                assertEquals(approved, await(debit.get(Source.SERVER)).data)
                val retry = SparkAction.ReviewReward("videogame", firstId, SparkRewardDecision.REFUND, UUID.randomUUID().toString())
                assertEquals(SparkRewardChange.ACKNOWLEDGED, runBlocking {
                    reviewSparkReward(db, parentUid, child.familyId, retry) { true }
                })

                page.click("", "#reward-lock")
                switchTo(child)
                page.click("Prêmios", "nav a")
                page.awaitText("Pedido estornado")
                page.click("Resgatar", "$card button")
                page.awaitSelector("$card[data-state=pending]")
                val replacement = await(request.get(Source.SERVER))
                assertEquals("pending", replacement.getString("status"))
                assertFalse(firstId == replacement.getString("requestId"))
                val archived = await(db.document("${child.familyPath}/rewardRequestHistory/$firstId").get(Source.SERVER))
                assertEquals("refunded", archived.getString("status"))
                assertEquals("videogame", archived.getString("rewardId"))
                assertEquals(parentUid, archived.getString("refundedBy"))
                assertEquals(1L, stock())
                assertEquals(20L, balance())
            }
        } finally { auth.signOut() }
    }

    /** Opens "Conta e opções" from the crest unless it is already open; "Área dos pais" and "Sair" live there. */
    private fun openAccount(page: SparkPage) {
        if (page.evaluate("document.querySelector(${JSONObject.quote(ACCOUNT_SHEET)}) !== null") != "true") {
            page.awaitSelector(ACCOUNT_BUTTON)
            page.click("", ACCOUNT_BUTTON)
        }
        page.awaitSelector(ACCOUNT_SHEET)
    }

    /** "Sair" (`#logout`) in the account sheet; the sheet closes as the session ends. */
    private fun signOut(page: SparkPage) {
        openAccount(page)
        page.click("Sair", "#logout")
    }

    /** The celebration's word depends on the tasks finished today; the waiting line proves the stars were not added early. */
    private fun awaitCelebration(page: SparkPage) {
        page.awaitAnyText(*CHEERS)
        page.awaitText("Esperando o OK de um responsável")
    }

    /** Leaves the account sheet open on the child's view, showing an enabled "Área dos pais". */
    private fun assertLocked(page: SparkPage) {
        openAccount(page)
        assertFalse("Painel dos Pais" in page.awaitText(REVIEW_ENTRY))
        page.awaitEnabledButton(REVIEW_ENTRY)
        page.awaitSelector("button[aria-label^='Aprovar ']", present = false)
    }

    private fun unlock(page: SparkPage, pin: String) {
        openAccount(page)
        page.awaitEnabledButton(REVIEW_ENTRY)
        page.click(REVIEW_ENTRY)
        awaitCredentialPrompt()
        val keys = pin.map { "KEYCODE_$it" } + "KEYCODE_ENTER"
        runShell("input keyevent ${keys.joinToString(" ")}")
        page.awaitWindowFocus()
        page.awaitText("Painel dos Pais")
    }

    private fun cancelCredentialPrompt() {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        // Back may dismiss just the keyboard. Only send another Back when
        // Android still owns the same credential prompt after the transition.
        repeat(2) {
            val root = automation.rootInActiveWindow
            if (root?.packageName?.toString() !in setOf("com.android.systemui", "com.android.settings") ||
                !containsText(root, "Desbloquear área do responsável")) return
            check(automation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK))
            automation.waitForIdle(750, 5_000)
        }
    }

    private fun awaitCredentialPrompt() {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        val deadline = SystemClock.elapsedRealtime() + 10_000
        do {
            val root = automation.rootInActiveWindow
            val owner = root?.packageName?.toString()
            val titleVisible = owner in setOf("com.android.systemui", "com.android.settings") &&
                containsText(root, "Desbloquear área do responsável")
            if (titleVisible) {
                // The prompt title precedes input focus during Android's window transition.
                automation.waitForIdle(500, 5_000)
                val settled = automation.rootInActiveWindow
                if (settled?.packageName?.toString() == owner &&
                    containsText(settled, "Desbloquear área do responsável")) return
            }
            SystemClock.sleep(100)
        } while (SystemClock.elapsedRealtime() < deadline)
        throw AssertionError("Android's device credential prompt did not open")
    }

    private fun containsText(node: AccessibilityNodeInfo?, text: String): Boolean {
        if (node == null) return false
        if (node.text?.toString() == text || node.contentDescription?.toString() == text) return true
        return (0 until node.childCount).any { containsText(node.getChild(it), text) }
    }

    private fun clickSystemButton(text: String) {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        val deadline = SystemClock.elapsedRealtime() + 10_000
        do {
            val nodes = automation.rootInActiveWindow?.findAccessibilityNodeInfosByText(text).orEmpty()
            if (nodes.any { it.isClickable && it.performAction(AccessibilityNodeInfo.ACTION_CLICK) }) return
            SystemClock.sleep(50)
        } while (SystemClock.elapsedRealtime() < deadline)
        throw AssertionError("Could not click system button '$text'")
    }

    private fun runShell(command: String) {
        val automation = InstrumentationRegistry.getInstrumentation().uiAutomation
        ParcelFileDescriptor.AutoCloseInputStream(automation.executeShellCommand(command)).use { it.readBytes() }
    }

    private fun decisionButton(action: String, name: String) = "button[aria-label=${JSONObject.quote("$action $name")}]"

    private fun emulator(): Pair<FirebaseAuth, FirebaseFirestore> {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        assumeTrue(context.getString(R.string.spark_firebase_project_id) == PROJECT_ID)
        val cloud = checkNotNull(SparkFirebase.create(context))
        val firestore = FirebaseFirestore.getInstance(FirebaseApp.getInstance("galo-spark"))
        if (!emulatorConfigured) {
            cloud.auth.useEmulator(HOST, AUTH_PORT)
            firestore.useEmulator(HOST, FIRESTORE_PORT)
            emulatorConfigured = true
        }
        return cloud.auth to firestore
    }

    private fun signIn(auth: FirebaseAuth, account: DemoAccount): String {
        val result = await(auth.signInWithCredential(GoogleAuthProvider.getCredential(account.token, null)))
        val user = checkNotNull(result.user)
        assertEquals(true, user.isEmailVerified)
        assertEquals("google.com", await(user.getIdToken(false)).signInProvider)
        return user.uid
    }

    private fun publish(
        account: DemoAccount,
        uid: String,
        tasks: List<DemoTask> = listOf(
            DemoTask("cafe", "Tomar café da manhã", "☕", "08:00", 1, true),
            DemoTask("dentes-manha", "Escovar os dentes", "🪥", "09:00", 1, true),
            DemoTask("brincar", "Hora de brincar", "🏃", "10:00", 4),
            DemoTask("cachorro", "Andar com o cachorro", "🐕", "10:15", 2),
            DemoTask("almoco", "Hora do almoço", "🍽️", "12:30", 1, true),
            DemoTask("banho", "Hora do banho", "🚿", "19:00", 1),
            DemoTask("task", account.task, "📖", "19:30", 2),
            DemoTask("jantar", "Hora do jantar", "🍽️", "20:00", 1),
        ),
        publishDay: Boolean = true,
    ) {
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
        publishMembership(uid, account.familyId, active = true)
        if (!publishDay) return
        val now = Instant.now()
        writeFixture(account.dayPath, JSONObject().put("opensAt", field("timestampValue", now.minusSeconds(3600).toString()))
            .put("closesAt", field("timestampValue", now.plusSeconds(3600).toString())))
        for (task in tasks) {
            writeFixture("${account.dayPath}/tasks/${task.id}", JSONObject()
                .put("name", string(task.name)).put("starValue", integer(task.stars)))
        }
    }

    private fun publishHeadline() {
        publishHeadlines(DemoHeadline(
            id = "copa-do-brasil-sub-20-2026",
            title = HEADLINE,
            ageSeconds = 3_600,
            summary = "O Atlético empatou no fim e derrotou o Palmeiras por 5 a 3 nos pênaltis. O Galo terminou o torneio invicto.",
            url = "https://atletico.com.br/e-bicampeao-galo-conquista-a-copa-do-brasil-sub-20/",
        ))
    }

    private fun publishHeadlines(vararg articles: DemoHeadline) {
        val now = Instant.now()
        val items = articles.map { article ->
            JSONObject().put("id", string(article.id)).put("title", string(article.title))
                .put("source", string("Clube Atlético Mineiro"))
                .put("publishedAt", string(now.minusSeconds(article.ageSeconds).toString()))
                .put("summary", string(article.summary))
                .put("url", string(article.url))
        }
        writeFixture("clubFeed/current", JSONObject().put("items", rows(items)))
    }

    private fun awaitSeen(firestore: FirebaseFirestore, family: DemoAccount, articleId: String) {
        val document = firestore.document("${family.familyPath}/newsHistory/$articleId")
        val deadline = SystemClock.elapsedRealtime() + 10_000
        do {
            val seen = await(document.get(Source.SERVER))
            if (seen.exists() && !seen.metadata.hasPendingWrites()) {
                assertEquals(setOf("seenAt"), seen.data?.keys)
                assertTrue(seen.getTimestamp("seenAt") != null)
                return
            }
            SystemClock.sleep(50)
        } while (SystemClock.elapsedRealtime() < deadline)
        throw AssertionError("Expected a saved reading record for $articleId in ${family.familyPath}")
    }

    private fun publishTemplate(account: DemoAccount, task: DemoTask, revision: Int, archived: Boolean) {
        writeFixture("${account.familyPath}/routineTasks/${task.id}", JSONObject()
            .put("name", string(task.name)).put("emoji", string(task.emoji)).put("starValue", integer(task.stars))
            .put("startTime", string(task.startTime)).put("revision", integer(revision))
            .put("archived", field("booleanValue", archived))
            .put("weekdays", field("arrayValue", field("values", JSONArray(listOf(integer(account.today.dayOfWeek.value)))))))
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

    private fun publishReviewer(familyPath: String, uid: String, active: Boolean) {
        writeFixture("$familyPath/reviewers/$uid", JSONObject().put("active", field("booleanValue", active)))
    }

    private fun publishPastSubmission(dayPath: String, task: DemoTask, childUid: String) {
        val yesterday = Instant.now().minusSeconds(86_400)
        writeFixture(dayPath, JSONObject().put("opensAt", field("timestampValue", yesterday.minusSeconds(3600).toString()))
            .put("closesAt", field("timestampValue", yesterday.plusSeconds(3600).toString())))
        writeFixture("$dayPath/tasks/${task.id}", JSONObject().put("name", string(task.name))
            .put("starValue", integer(task.stars)))
        val submissionId = UUID.randomUUID().toString()
        writeFixture("$dayPath/completions/${task.id}", JSONObject().put("status", string("pending"))
            .put("submittedBy", string(childUid)).put("submissionId", string(submissionId))
            .put("submittedAt", field("timestampValue", yesterday.toString())))
        writeFixture("$dayPath/tasks/${task.id}/submissions/$submissionId", JSONObject()
            .put("submittedBy", string(childUid)).put("createdAt", field("timestampValue", yesterday.toString())))
    }

    private fun writeFixture(path: String, fields: JSONObject) {
        // After disableNetwork, the emulator can fail a seed PATCH with HTTP 500 while
        // removing a closed listen stream. Retry only this idempotent, emulator-only write.
        val body = field("fields", fields).toString().toByteArray()
        for (attempt in 1..3) {
            val request = fixtureRequest(path)
            val code = try {
                request.requestMethod = "PATCH"
                request.setRequestProperty("Content-Type", "application/json")
                request.doOutput = true
                request.outputStream.use { it.write(body) }
                request.responseCode
            } finally {
                request.disconnect()
            }
            if (code != 500 || attempt == 3) {
                assertEquals("Firestore fixture write for $path", 200, code)
                return
            }
            SystemClock.sleep(250L * attempt)
        }
    }

    private fun fixtureStatus(path: String): Int {
        val request = fixtureRequest(path)
        return try { request.responseCode } finally { request.disconnect() }
    }

    private fun fixtureRequest(path: String): HttpURLConnection {
        val endpoint = "http://$HOST:$FIRESTORE_PORT/v1/projects/$PROJECT_ID/databases/(default)/documents/$path"
        return (URL(endpoint).openConnection() as HttpURLConnection).apply {
            connectTimeout = 5_000
            readTimeout = 15_000
            // The emulator-only owner credential seeds documents outside the client access rules.
            setRequestProperty("Authorization", "Bearer owner")
        }
    }

    private fun field(type: String, value: Any) = JSONObject().put(type, value)

    private fun assertPermissionDenied(firestore: FirebaseFirestore, path: String) =
        assertPermissionDenied(firestore.document(path).get(Source.SERVER))

    private fun assertPermissionDenied(operation: Task<*>) {
        val result = assertThrows(ExecutionException::class.java) {
            await(operation)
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

    private data class DemoHeadline(
        val id: String, val title: String, val ageSeconds: Long,
        val summary: String = "Confira as últimas notícias do Galo.",
        val url: String = "https://atletico.com.br/$id/",
    )

    private data class DemoTask(val id: String, val name: String, val emoji: String, val startTime: String,
        val stars: Int, val done: Boolean = false)

    private data class DemoReward(val id: String, val name: String, val emoji: String, val cost: Int)

    private class DemoAccount(val child: String, val task: String, val reward: String) {
        private val subject = UUID.randomUUID().toString()
        val familyId = "android-$subject"
        val familyPath = "families/$familyId"
        val todayPath = "$familyPath/views/today"
        val today = LocalDate.now(ZoneId.of("America/Sao_Paulo"))
        val dayPath = dayPath(today)
        val email = "$subject@example.test"
        val token = JSONObject().put("sub", subject).put("email", email)
            .put("email_verified", true).toString()

        fun dayPath(day: LocalDate) = "$familyPath/taskDays/$day"
    }

    private companion object {
        const val PROJECT_ID = "demo-galo-spark"
        const val HOST = "127.0.0.1"
        const val AUTH_PORT = 9099
        const val FIRESTORE_PORT = 8085
        const val REVIEW_ENTRY = "Área dos pais"
        const val ACCOUNT_BUTTON = "main:not([inert]) button[aria-label='Conta e opções']"
        const val ACCOUNT_SHEET = "[role=dialog][aria-label='Conta e opções']"
        val CHEERS = arrayOf("Arrasou!", "Golaço!", "Que jogada!", "É Galo!", "Dia completo!")
        const val HEADLINE = "É BICAMPEÃO! Galo conquista a Copa do Brasil Sub-20"
        private var emulatorConfigured = false
    }
}
