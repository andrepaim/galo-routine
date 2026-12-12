# Matchdays in Galo Stars

## On the phone

Open **Notícias**. The featured story stays at the top. **Próxima manchete** picks another unread headline, falling back to an older story. The post-task celebration also offers **Outra manchete**. Only featured stories enter the family’s reading history.

Below the story, **Próximo jogo** shows the countdown, opponent, competition, home or away, venue and kickoff in Brasília time. **Ver calendário** expands the remaining dates. The countdown uses the phone clock and removes games after kickoff. An internet connection is needed for the calendar.

From the unlocked **Área dos pais**, choose a match and edit a draft before saving it.

<p align="center">
  <img src="../../screenshots/spark/desafio-spark15.png" width="250" alt="Time-limited task suggestions for a game">
  <img src="../../screenshots/spark/premio-jogo-spark15.png" width="250" alt="Ideas for a matchday prize">
</p>

- **Gerenciar tarefas → Desafio do dia de jogo** suggests preparing the jersey or a snack one hour before kickoff. A challenge appears only on that date. The ordinary submission, withdrawal and approval rules apply.
- **Gerenciar prêmios → Catálogo → Prêmios do dia de jogo** suggests watching together or, for home games, going to the stadium. Change the description, cost or stock before publishing. The initial stock is one. The child can request it through the end of match day. Pending requests remain reviewable and approved requests remain deliverable or refundable.

A saved draft keeps its date if the club reschedules a match. Archive it and create a new one for the revised date. The app never creates prizes automatically or buys tickets.

## Publisher and data

The existing hourly GitHub Actions job adds up to 12 games to the same Firestore document used for headlines, `clubFeed/current`. It reads [Atlético's official calendar](https://atletico.com.br/futebol/agenda/) first, then checks ESPN if the club has no usable rows. If neither source returns a usable game, it retains the previous upcoming dates. Each row contains date, time, opponent, side, competition, venue and source. Readers use the existing authenticated feed listener.

Deploy Firestore rules before running the publisher and update every client before creating dated tasks. Pre-Spark.14 clients may display a challenge as weekly. Firestore enforces its actual day. The optional immutable `matchDay` is a São Paulo calendar date in `YYYY-MM-DD` on a routine template or reward catalog entry. It does not change assignment snapshots or request receipts. Tasks keep the matching ISO weekday. Expiration blocks new reward requests without altering existing transactions.

Run the parser and fallback tests offline with `node --test firebase/tests/club-matches.test.mjs`. Check the live sources without Firebase writes using `node --input-type=module -e "import {fetchClubMatches} from './firebase/club-matches.mjs'; console.log(await fetchClubMatches())"`.
