package br.com.andrepaim.rotinadecraque

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test

class TeamFeedsTest {
    private val base = "https://appassets.androidplatform.net/craque/schedules/"

    @Test
    fun onlyExactLocalCalendarRequestsCanDownload() {
        for (team in listOf("atletico", "cruzeiro", "flamengo", "corinthians", "palmeiras")) {
            val slug = if (team == "atletico") "atletico-mg" else team
            assertEquals("https://ge.globo.com/futebol/times/$slug/agenda-de-jogos-do-$slug/",
                TeamFeeds.source("GET", "$base$team.json", false))
        }
        val url = "${base}atletico.json"
        assertNull(TeamFeeds.source("POST", url, false))
        assertNull(TeamFeeds.source("GET", url, true))
        for (other in listOf("$url?profile=abc", "${base}neutral.json", "${base}../atletico.json",
            url.replace("https:", "http:"), "https://ge.globo.com/")) {
            assertNull(TeamFeeds.source("GET", other, false))
        }
    }

    @Test
    fun onlyKnownTeamsCanReadTheFixedNewsFeeds() {
        val news = "https://appassets.androidplatform.net/craque/news/"
        for (team in listOf("atletico", "cruzeiro", "flamengo", "corinthians", "palmeiras")) {
            val slug = if (team == "atletico") "atletico-mg" else team
            assertEquals("https://ge.globo.com/rss/ge/futebol/times/$slug/",
                TeamFeeds.source("GET", "$news$team.json", false))
        }
        val url = "${news}atletico.json"
        assertNull(TeamFeeds.source("GET", url, true))
        assertNull(TeamFeeds.source("POST", url, false))
        assertNull(TeamFeeds.source("GET", "$url?q=abc", false))
        assertNull(TeamFeeds.source("GET", "${news}neutral.json", false))
        assertNull(TeamFeeds.source("GET", "${news}../foo.json", false))
    }

    @Test
    fun onlyTheFutureArrayIsReturnedAndMissingDataIsAnError() {
        val page = """
            <script>
              scheduleTeam: {"teamAgenda":{"future":[{"id":21}],"past":[{"id":10}]}},
            </script>
        """
        assertEquals("""[{"id":21}]""", TeamFeeds.extract(page))
        assertThrows(Exception::class.java) { TeamFeeds.extract(page.replace("future", "other")) }
        assertThrows(Exception::class.java) { TeamFeeds.extract("<h1>Unavailable</h1>") }
    }
}
