package br.com.andrepaim.galoroutine

private val sparkDocumentId = Regex("[A-Za-z0-9_-]{1,80}")

internal data class SparkToday(
    val childName: String, val starBalance: Int, val tasks: List<SparkTask>,
    val avatar: String? = null, val playerRevision: Long? = null,
) {
    companion object {
        fun parse(data: Map<String, Any>): SparkToday {
            require(data.keys.all { it in setOf("childName", "starBalance", "tasks", "updatedAt") })
            val childName = data["childName"] as? String
            require(childName != null && childName.codePointCount(0, childName.length) in 1..80)
            val balance = data["starBalance"].starAmount(1_000_000)
            val rows = data["tasks"] as? List<*>
            require(rows != null && rows.size <= 12)
            return SparkToday(childName, balance, rows.map(SparkTask::parse))
        }
    }
}

internal data class SparkTask(
    val name: String, val stars: Int, val done: Boolean, val id: String = "",
    val status: String = if (done) "done" else "pending",
    val day: String? = null, val emoji: String? = null, val startTime: String? = null,
    val revision: Int? = null, val withdrawal: SparkPendingSubmission? = null,
) {
    companion object {
        fun parse(value: Any?): SparkTask {
            val data = value as? Map<*, *>
            require(data != null && data.keys.all { it in setOf("id", "name", "starValue", "status") })
            val id = data["id"] as? String
            require(id != null && sparkDocumentId.matches(id))
            val name = data["name"] as? String
            require(name != null && name.codePointCount(0, name.length) in 1..120)
            val status = if (data.containsKey("status")) data["status"] else "pending"
            require(status == "pending" || status == "done")
            return SparkTask(name, data["starValue"].starAmount(1_000), status == "done", id)
        }
    }
}

internal data class SparkPendingSubmission(val day: String, val submissionId: String)

internal fun sparkFamilyId(membership: Map<String, Any>?): String? {
    if (membership?.get("active") != true) return null
    return (membership["familyId"] as? String)?.takeIf(sparkDocumentId::matches)
}

private fun Any?.starAmount(maximum: Int): Int {
    val number = when (this) {
        is Long -> this
        is Int -> toLong()
        else -> error("Expected an integer star count")
    }
    require(number in 0..maximum.toLong())
    return number.toInt()
}
