package br.com.andrepaim.galoroutine

import org.junit.Assert.assertEquals
import org.junit.Test

class SparkParentPinTest {
    @Test fun fiveAttemptsLockForFiveMinutesAndRestartBudget() {
        var policy = PinAttempts(0, 0, 0)
        repeat(5) {
            assertEquals(0L, policy.remaining(30_000, 2))
            policy = policy.failed(30_000, 2)
        }
        assertEquals(300_000L, policy.remaining(30_000, 2))
        assertEquals(1L, policy.remaining(329_999, 2))
        assertEquals(0L, policy.remaining(330_000, 2))
        assertEquals(1, policy.failed(330_000, 2).attempts)
        assertEquals(280_000L, policy.remaining(20_000, 3))
    }
}
