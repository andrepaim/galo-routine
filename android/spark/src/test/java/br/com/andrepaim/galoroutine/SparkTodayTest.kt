package br.com.andrepaim.galoroutine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test

class SparkTodayTest {
    @Test
    fun readsOnlyActiveMembershipWithSingleValidDocumentId() {
        assertEquals("spark-demo", sparkFamilyId(mapOf("active" to true, "familyId" to "spark-demo")))
        assertNull(sparkFamilyId(null))
        assertNull(sparkFamilyId(mapOf("active" to false, "familyId" to "spark-demo")))
        assertNull(sparkFamilyId(mapOf("active" to "true", "familyId" to "spark-demo")))
        assertNull(sparkFamilyId(mapOf("active" to true, "familyId" to "demo/views/today")))
    }

    @Test
    fun parsesFirestoreIntegerValuesAndDefaultsMissingStatusToPending() {
        val data = SparkToday.parse(view(listOf(task, task + ("status" to "done"))))
        assertEquals(SparkToday("Bia", 9, listOf(SparkTask("Ler", 2, false, "ler"), SparkTask("Ler", 2, true, "ler"))), data)
    }

    @Test
    fun rejectsMalformedOrOutOfScopeViewData() {
        assertThrows(IllegalArgumentException::class.java) { SparkToday.parse(view(List(13) { task })) }
        assertThrows(IllegalArgumentException::class.java) { SparkToday.parse(view(listOf(task + ("status" to "rejected")))) }
        assertThrows(IllegalArgumentException::class.java) { SparkToday.parse(view(listOf(task + ("proof" to "private")))) }
        assertThrows(IllegalArgumentException::class.java) { SparkToday.parse(view(emptyList()) + ("starBalance" to -1L)) }
        assertThrows(IllegalStateException::class.java) { SparkToday.parse(view(emptyList()) + ("starBalance" to 4.5)) }
    }

    private val task = mapOf("id" to "ler", "name" to "Ler", "starValue" to 2L)
    private fun view(tasks: List<Any>) = mapOf("childName" to "Bia", "starBalance" to 9L, "tasks" to tasks)
}
