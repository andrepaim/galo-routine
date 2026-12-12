package br.com.andrepaim.galoroutine

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.Duration
import java.time.Instant

class SparkOfflineLeaseTest {
    @Test
    fun expiresAfterTwelveHoursAndRequiresTheSameBoot() {
        val start = 500L
        val lease = SparkOfflineLease.new(3, start, Instant.parse("2026-12-12T04:00:00Z"))
        val twelveHours = Duration.ofHours(12).toMillis()
        assertEquals(twelveHours, lease.remaining(3, start))
        assertEquals(1L, lease.remaining(3, start + twelveHours - 1))
        assertEquals(0L, lease.remaining(3, start + twelveHours))
        assertEquals(0L, lease.remaining(3, start - 1))
        assertEquals(0L, lease.remaining(4, start))
        assertEquals(0L, lease.remaining(-1, start))
    }

    @Test
    fun expiresAtTheSaoPauloDayBoundaryWhenItComesFirst() {
        val lease = SparkOfflineLease.new(7, 200, Instant.parse("2026-12-13T02:59:57Z"))
        assertEquals(3_000L, lease.remaining(7, 200))
        assertEquals(0L, lease.remaining(7, 3_200))
    }
}
