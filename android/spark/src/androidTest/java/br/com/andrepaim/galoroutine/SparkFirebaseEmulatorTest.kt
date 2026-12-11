package br.com.andrepaim.galoroutine

import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.TextView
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
    fun enrolledGoogleAccountLosesAccessAndSwitchesToAnotherHousehold() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        assumeTrue(context.getString(R.string.spark_firebase_project_id) == PROJECT_ID)
        val cloud = checkNotNull(SparkFirebase.create(context))
        val auth = cloud.auth
        auth.useEmulator(HOST, AUTH_PORT)
        val firestore = FirebaseFirestore.getInstance(FirebaseApp.getInstance("galo-spark"))
        firestore.useEmulator(HOST, FIRESTORE_PORT)

        val first = DemoAccount("Galo Alfa", "Ler um capítulo")
        val second = DemoAccount("Galo Beta", "Guardar os lápis")
        try {
            auth.signOut()
            val ownerUid = signIn(auth, first)
            val secondUid = signIn(auth, second)
            auth.signOut()
            publish(first, ownerUid)
            publish(second, secondUid)

            ActivityScenario.launch(SparkActivity::class.java).use { scenario ->
                val signedOut = context.getString(R.string.spark_sign_in)
                val signOut = context.getString(R.string.spark_sign_out)
                val noAccess = context.getString(R.string.spark_no_access)
                val switchAccount = context.getString(R.string.spark_switch_account)
                awaitLabels(scenario, signedOut)
                assertEquals(ownerUid, signIn(auth, first))
                val firstLabels = awaitLabels(scenario, first.task)
                assertTrue(context.getString(R.string.spark_greeting, first.child) in firstLabels)
                assertAbsent(firstLabels, second)
                assertPermissionDenied(firestore, second.todayPath)

                publishMembership(ownerUid, first.familyId, active = false)
                val revokedLabels = awaitLabels(scenario, noAccess)
                assertTrue(switchAccount in revokedLabels)
                assertAbsent(revokedLabels, first, second)
                assertPermissionDenied(firestore, first.todayPath)

                scenario.onActivity { activity ->
                    viewTree(activity.window.decorView).filterIsInstance<Button>()
                        .single { it.text.toString() == signOut }.performClick()
                }
                assertAbsent(awaitLabels(scenario, signedOut), first, second)
                assertNull(auth.currentUser)

                assertEquals(secondUid, signIn(auth, second))
                val secondLabels = awaitLabels(scenario, second.task)
                assertTrue(context.getString(R.string.spark_greeting, second.child) in secondLabels)
                assertAbsent(secondLabels, first)
                assertPermissionDenied(firestore, first.todayPath)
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
        val task = JSONObject().put("fields", JSONObject()
            .put("id", field("stringValue", "task"))
            .put("name", field("stringValue", account.task))
            .put("starValue", field("integerValue", "3")))
        val fields = JSONObject()
            .put("childName", field("stringValue", account.child))
            .put("starBalance", field("integerValue", "9"))
            .put("tasks", field("arrayValue", field("values", JSONArray().put(field("mapValue", task)))))
        writeFixture(account.todayPath, fields)
        publishMembership(uid, account.familyId, active = true)
    }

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

    private fun awaitLabels(scenario: ActivityScenario<SparkActivity>, expected: String): List<String> {
        val deadline = SystemClock.elapsedRealtime() + 20_000
        var labels: List<String>
        do {
            labels = emptyList()
            scenario.onActivity { activity ->
                labels = viewTree(activity.window.decorView).filterIsInstance<TextView>().map { it.text.toString() }.toList()
            }
            if (expected in labels) return labels
            SystemClock.sleep(100)
        } while (SystemClock.elapsedRealtime() < deadline)
        throw AssertionError("Expected '$expected', saw $labels")
    }

    private fun assertAbsent(labels: List<String>, vararg accounts: DemoAccount) {
        for (account in accounts) {
            assertFalse("Account data remained on screen", labels.any { account.child in it || account.task in it })
        }
    }

    private fun viewTree(view: View): Sequence<View> = sequence {
        yield(view)
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) yieldAll(viewTree(view.getChildAt(index)))
        }
    }

    private fun <T> await(task: Task<T>): T = Tasks.await(task, 15, TimeUnit.SECONDS)

    private class DemoAccount(val child: String, val task: String) {
        private val subject = UUID.randomUUID().toString()
        val familyId = "android-$subject"
        val todayPath = "families/$familyId/views/today"
        val token = JSONObject().put("sub", subject).put("email", "$subject@example.test")
            .put("email_verified", true).toString()
    }

    private companion object {
        const val PROJECT_ID = "demo-galo-spark"
        const val HOST = "127.0.0.1"
        const val AUTH_PORT = 9099
        const val FIRESTORE_PORT = 8085
    }
}
