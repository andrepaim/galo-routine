package br.com.andrepaim.rotinadecraque

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test

class TeamScheduleTest {
    private val base = "https://appassets.androidplatform.net/craque/schedules/"

    @Test
    fun onlyExactLocalCalendarRequestsCanDownload() {
        for (team in listOf("atletico", "cruzeiro", "flamengo", "corinthians", "palmeiras")) {
            val slug = if (team == "atletico") "atletico-mg" else team
            assertEquals("https://ge.globo.com/futebol/times/$slug/agenda-de-jogos-do-$slug/",
                TeamSchedule.source("GET", "$base$team.json", false))
        }
        val url = "${base}atletico.json"
        assertNull(TeamSchedule.source("POST", url, false))
        assertNull(TeamSchedule.source("GET", url, true))
        for (other in listOf("$url?profile=abc", "${base}neutral.json", "${base}../atletico.json",
            url.replace("https:", "http:"), "https://ge.globo.com/")) {
            assertNull(TeamSchedule.source("GET", other, false))
        }
    }

    @Test
    fun onlyTheFutureArrayIsReturnedAndMissingDataIsAnError() {
        val page = """
            <script>
              scheduleTeam: {"teamAgenda":{"future":[{"id":21}],"past":[{"id":10}]}},
            </script>
        """
        assertEquals("""[{"id":21}]""", TeamSchedule.extract(page))
        assertThrows(Exception::class.java) { TeamSchedule.extract(page.replace("future", "other")) }
        assertThrows(Exception::class.java) { TeamSchedule.extract("<h1>Unavailable</h1>") }
    }
}
