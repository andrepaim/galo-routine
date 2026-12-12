package br.com.andrepaim.galoroutine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class SparkClubMatchesTest {
    @Test fun malformedGamesDoNotHideValidMatches() {
        val row = mapOf("side" to "home", "source" to "Atlético", "date" to "2027-01-06", "time" to "20:00",
            "competition" to "Mineiro", "opponent" to "Visitante", "venue" to "")
        assertEquals(listOf(row), sparkClubMatches(listOf(null, row + ("date" to "2027-02-30"), row,
            row + ("time" to "24:70"), row + ("side" to "unknown"))))
    }

    @Test fun theOneOffChallengeNeverReappearsAndTheOfferExpiresAfterMatchDay() {
        val day = LocalDate.of(2027, 1, 6)
        val challenge = SparkRoutineTask("match", SparkTaskDetails("Manto", 3, "👕", "18:00"),
            listOf(day.dayOfWeek.value), false, 1, day)
        assertEquals(challenge, SparkRoutineTask.fromFields("match", challenge.fields()))
        assertTrue(challenge.isDue(day))
        assertFalse(challenge.isDue(day.plusWeeks(1)))
        assertFalse(challenge.snapshotFields().containsKey("matchDay"))
        val offer = SparkRewardOffer("match", SparkRewardDetails("Jogo", "📺", "", 10), false, 1, 1, day)
        assertEquals(offer, SparkRewardOffer.managed("match", offer.fields()))
        assertFalse(offer.expired(day))
        assertTrue(offer.expired(day.plusDays(1)))
    }
}
