package br.com.andrepaim.galoroutine

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.time.Instant
import java.time.temporal.ChronoUnit

internal class SparkInvitations(private val auth: FirebaseAuth, private val db: FirebaseFirestore) {
    private fun recipient(uid: String): String {
        val current = checkNotNull(auth.currentUser)
        check(current.uid == uid && current.isEmailVerified)
        return checkNotNull(current.email)
    }

    suspend fun isOwner(familyId: String, uid: String): Boolean = try {
        db.collection("families").document(familyId).get(Source.SERVER).await().getString("ownerUid") == uid
    } catch (_: FirebaseFirestoreException) {
        false
    }

    suspend fun send(familyId: String, uid: String, action: SparkAction.Invite, unlocked: () -> Boolean) {
        val inviter = recipient(uid)
        val destination = db.collection("familyInvites").document(action.email)
        db.runTransaction { tx ->
            val family = tx.get(db.document("families/$familyId"))
            check(family.getString("ownerUid") == uid && auth.currentUser?.uid == uid && unlocked())
            if (action.cancel) {
                tx.delete(destination)
            } else {
                tx.set(destination, mapOf(
                    "ownerUid" to uid, "familyId" to familyId, "parent" to action.parent, "inviter" to inviter,
                    "createdAt" to FieldValue.serverTimestamp(), "id" to action.requestId,
                ))
            }
            true
        }.await()
    }

    suspend fun find(uid: String): JSONObject? {
        val email = recipient(uid).lowercase()
        val invite = db.collection("familyInvites").document(email).get(Source.SERVER).await()
        val issued = invite.getTimestamp("createdAt")?.toDate()?.toInstant() ?: return null
        if (!Instant.now().isBefore(issued.plus(24, ChronoUnit.HOURS))) return null
        return JSONObject().put("inviter", invite.getString("inviter")).put("id", invite.getString("id"))
            .put("parent", invite.getBoolean("parent") == true)
    }

    suspend fun answer(uid: String, action: SparkAction.AnswerInvite) {
        val invite = db.collection("familyInvites").document(recipient(uid).lowercase())
        db.runTransaction { tx ->
            val invitation = tx.get(invite)
            if (invitation.getString("id") != action.id) return@runTransaction false
            check(auth.currentUser?.uid == uid)
            if (action.accept) {
                val familyId = requireNotNull(invitation.getString("familyId"))
                tx.set(db.collection("memberships").document(uid), mapOf("active" to true, "familyId" to familyId))
                if (invitation.getBoolean("parent") == true) {
                    tx.set(db.document("families/$familyId/reviewers/$uid"), mapOf("active" to true))
                }
            }
            tx.delete(invite)
            true
        }.await()
    }
}
