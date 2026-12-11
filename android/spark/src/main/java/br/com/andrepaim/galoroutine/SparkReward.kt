package br.com.andrepaim.galoroutine

import org.json.JSONObject

internal val sparkRewardId = Regex("[A-Za-z0-9_-]{1,80}")

internal data class SparkRewardDetails(val name: String, val emoji: String, val description: String, val starCost: Int) {
    fun fields() = mapOf("name" to name, "emoji" to emoji, "description" to description, "starCost" to starCost)

    companion object {
        fun fromFields(fields: Map<*, *>): SparkRewardDetails {
            val name = fields["name"] as? String
            val emoji = fields["emoji"] as? String
            val description = fields["description"] as? String
            val cost = fields["starCost"].scheduleInteger()
            require(name != null && name.isNotBlank() && name.codePointCount(0, name.length) <= 120)
            require(emoji != null && emoji.isNotBlank() && emoji.codePointCount(0, emoji.length) <= 16)
            require(description != null && description.codePointCount(0, description.length) <= 280)
            require(cost != null && cost in 1..1_000_000)
            return SparkRewardDetails(name, emoji, description, cost)
        }
    }
}

internal data class SparkRewardOffer(
    val id: String, val details: SparkRewardDetails, val archived: Boolean, val revision: Int,
) {
    fun fields() = details.fields() + mapOf("archived" to archived, "revision" to revision)
    fun toJson() = JSONObject(fields()).put("id", id)

    companion object {
        fun managed(id: String, fields: Map<String, Any?>): SparkRewardOffer {
            val archived = fields["archived"] as? Boolean
            val revision = fields["revision"].scheduleInteger()
            require(sparkRewardId.matches(id) && archived != null && revision != null && revision > 0)
            return SparkRewardOffer(id, SparkRewardDetails.fromFields(fields), archived, revision)
        }

        fun legacy(row: Map<*, *>): SparkRewardOffer {
            val details = SparkRewardDetails.fromFields(mapOf(
                "name" to row["name"],
                "emoji" to ((row["emoji"] as? String)?.takeIf(String::isNotBlank) ?: "🎁"),
                "description" to ((row["description"] as? String) ?: ""),
                "starCost" to row["starCost"],
            ))
            return SparkRewardOffer(row.itemId(), details, false, 0)
        }
    }
}

internal enum class SparkRewardStatus(val value: String) {
    PENDING("pending"), APPROVED("approved"), DECLINED("declined"), DELIVERED("delivered")
}

internal enum class SparkRewardDecision(val action: String, val before: SparkRewardStatus, val after: SparkRewardStatus) {
    APPROVE("approve", SparkRewardStatus.PENDING, SparkRewardStatus.APPROVED),
    DECLINE("decline", SparkRewardStatus.PENDING, SparkRewardStatus.DECLINED),
    DELIVER("deliver", SparkRewardStatus.APPROVED, SparkRewardStatus.DELIVERED),
}

internal data class SparkRequestedReward(
    val id: String, val requestId: String, val details: SparkRewardDetails, val status: SparkRewardStatus,
    val requestedAt: String?,
) {
    fun toJson() = JSONObject(details.fields()).put("id", id).put("requestId", requestId)
        .put("status", status.value).put("requestedAt", requestedAt)
}

internal data class SparkReward(val id: String, val details: SparkRewardDetails, val requestStatus: SparkRewardStatus?) {
    fun toJson() = JSONObject(details.fields()).put("id", id)
        .put("requestStatus", requestStatus?.value).put("requested", requestStatus == SparkRewardStatus.PENDING)
}

internal fun projectSparkRewards(
    catalog: List<SparkRewardOffer>, requests: List<SparkRequestedReward>,
): List<SparkReward> {
    val byId = requests.associateBy { it.id }
    val visible = catalog.filter { !it.archived || it.id in byId }
    val catalogIds = visible.mapTo(mutableSetOf()) { it.id }
    return visible.map { offer ->
        val request = byId[offer.id]
        SparkReward(offer.id, request?.details ?: offer.details, request?.status)
    } + requests.filter { it.id !in catalogIds }.map { SparkReward(it.id, it.details, it.status) }
}

internal data class SparkRewardManagerData(
    val catalog: List<SparkRewardOffer> = emptyList(),
    val requests: List<SparkRequestedReward> = emptyList(),
)

internal enum class SparkRewardChange { FRESH, ACKNOWLEDGED, STALE, INSUFFICIENT }
