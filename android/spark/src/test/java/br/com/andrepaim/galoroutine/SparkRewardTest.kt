package br.com.andrepaim.galoroutine

import org.junit.Assert.assertEquals
import org.junit.Test

class SparkRewardTest {
    private val original = SparkRewardDetails("Filme", "🎬", "", 10)
    private val edited = SparkRewardDetails("Cinema", "🍿", "", 20)

    @Test
    fun existingRequestsKeepTheirOriginalDetailsAfterAnEditOrArchive() {
        val catalog = listOf(
            SparkRewardOffer("edited", edited, archived = false, revision = 2),
            SparkRewardOffer("archived", edited, archived = true, revision = 3),
            SparkRewardOffer("hidden", edited, archived = true, revision = 2),
            SparkRewardOffer("available", edited, archived = false, revision = 1),
        )
        val requests = listOf(
            SparkRequestedReward("edited", "first", original, SparkRewardStatus.PENDING, null),
            SparkRequestedReward("archived", "second", original, SparkRewardStatus.APPROVED, null),
        )
        assertEquals(
            listOf(
                SparkReward("edited", original, SparkRewardStatus.PENDING),
                SparkReward("archived", original, SparkRewardStatus.APPROVED, archived = true),
                SparkReward("available", edited, null),
            ),
            projectSparkRewards(catalog, requests),
        )
    }

    @Test
    fun terminalRequestsKeepTheirStatusAndUseTheOfferAvailableForTheNextRequest() {
        val offers = listOf(
            SparkRewardOffer("film", edited, archived = false, revision = 2, stock = 1),
            SparkRewardOffer("archived", edited, archived = true, revision = 3, stock = 0),
        )
        val requests = listOf(
            SparkRequestedReward("film", "first", original, SparkRewardStatus.REFUNDED, null),
            SparkRequestedReward("archived", "second", original, SparkRewardStatus.DECLINED, null),
        )
        assertEquals(
            listOf(
                SparkReward("film", edited, SparkRewardStatus.REFUNDED, stock = 1),
                SparkReward("archived", original, SparkRewardStatus.DECLINED, stock = 0, archived = true),
            ),
            projectSparkRewards(offers, requests),
        )
    }

    @Test
    fun publishedRewardsWithoutAnEmojiOrDescriptionRemainEditable() {
        val offer = SparkRewardOffer.legacy(mapOf("id" to "film", "name" to "Filme", "starCost" to 10L))
        assertEquals(SparkRewardOffer("film", original.copy(emoji = "🎁"), archived = false, revision = 0), offer)
    }

    @Test
    fun pricesMustBePositiveIntegers() {
        for (invalid in listOf(0L, 1_000_001L, 5.5, "5")) {
            val fields = original.fields() + ("starCost" to invalid)
            org.junit.Assert.assertThrows(IllegalArgumentException::class.java) { SparkRewardDetails.fromFields(fields) }
        }
    }
}
