package br.com.andrepaim.galoroutine

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.tasks.await
import org.json.JSONArray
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

    suspend fun family(familyId: String, uid: String): JSONObject = coroutineScope {
        val family = db.document("families/$familyId")
        val profile = async { family.collection("views").document("player").get(Source.SERVER).await() }
        val reviewers = async { family.collection("reviewers").get(Source.SERVER).await().documents
            .filter { it.getBoolean("active") == true }.map { it.id }.toSet() }
        val directory = async { family.collection("memberDirectory").get(Source.SERVER).await().documents
            .associate { it.id to it.getString("email") } }
        val members = db.collection("memberships").whereEqualTo("familyId", familyId).whereEqualTo("active", true)
            .get(Source.SERVER).await().documents
        val addresses = directory.await()
        val parents = reviewers.await()
        val ownerEmail = recipient(uid)
        val rows = members.sortedByDescending { it.id == uid }.map {
            JSONObject().put("uid", it.id).put("owner", it.id == uid).put("parent", it.id in parents)
                .put("email", if (it.id == uid) ownerEmail else addresses[it.id])
        }
        JSONObject().put("members", JSONArray(rows)).put("player", profile.await().data?.let { JSONObject(it) })
    }

    suspend fun change(familyId: String, uid: String, action: SparkAction.FamilyAction, unlocked: () -> Boolean) {
        val family = db.document("families/$familyId")
        db.runTransaction { tx ->
            check(tx.get(family).getString("ownerUid") == uid)
            when (action) {
                is SparkAction.SavePlayer -> {
                    val ref = family.collection("views").document("player")
                    check((tx.get(ref).getLong("revision") ?: 0L) == action.revision.toLong())
                    tx.set(ref, mapOf("name" to action.name, "nickname" to action.nickname,
                        "avatar" to action.avatar, "revision" to action.revision + 1))
                }
                is SparkAction.RemoveMember -> {
                    check(action.uid != uid)
                    val entry = family.collection("memberDirectory").document(action.uid)
                    val reviewer = family.collection("reviewers").document(action.uid)
                    val named = tx.get(entry).exists()
                    val parent = tx.get(reviewer).exists()
                    if (parent) tx.delete(reviewer)
                    if (named) tx.delete(entry)
                    tx.set(db.collection("memberships").document(action.uid), mapOf(
                        "active" to false, "familyId" to familyId, "removedAt" to FieldValue.serverTimestamp(),
                    ))
                }
                SparkAction.LoadFamily -> error("Expected a family edit")
            }
            check(unlocked() && auth.currentUser?.uid == uid)
            true
        }.await()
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
        val prior = db.collection("memberships").document(uid).get(Source.SERVER).await()
        if (prior.exists()) {
            val removed = prior.getTimestamp("removedAt")?.toDate()?.toInstant() ?: return null
            if (prior.getString("familyId") != invite.getString("familyId") || !issued.isAfter(removed)) return null
        }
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
                tx.set(db.document("families/$familyId/memberDirectory/$uid"), mapOf("email" to invite.id))
                if (invitation.getBoolean("parent") == true) {
                    tx.set(db.document("families/$familyId/reviewers/$uid"), mapOf("active" to true))
                }
            }
            tx.delete(invite)
            true
        }.await()
    }
}
