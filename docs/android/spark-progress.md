# Meu progresso · Spark.13

On Android and the companion website, tap the gold star balance in the header or open **Conta e opções → Meu progresso**. The original three tabs stay in place. This view needs a connection. It reads the current household, so all invited child accounts see that household's shared progress and star history.

## Metas

- **Meta de hoje** counts approved tasks out of all of today's tasks. A submission can still earn the on-screen celebration before a parent reviews it. Sending the final task adds the trophy and full burst before opening a Galo headline. Pending and queued tasks do not grant stars.
- **Sequência** counts consecutive São Paulo calendar days with one or more approved tasks. Until today has its first approval, the streak can still end yesterday. A missed calendar day, including an unscheduled day, breaks the streak. A trailing plus sign means the streak began at or before the visible data boundary.
- **Esta semana** shows Monday through Sunday. The number in a circle is the count of approved tasks on that date. The weekly target is five active days. The total shows stars earned before spending. Approvals count toward the task date even if the review happened later. A zero-star task still counts.
- **Conquistas da semana** are calculated independently for each week. Golaço needs one approval, Hat-trick needs three on the same day, and Craque needs five active days. These badges are visual and never change the balance.
- Use the arrows to explore this week and the three previous weeks. If the household exceeds 128 recent approvals, the oldest incomplete week is labeled partial. A question mark identifies a date without complete data. Tap **Metas** again to reload.

## Extrato

The statement merges task credits, reward approvals, and refunds in reverse posting order, ten at a time. **Antigos** opens an older page and **Novos** returns. Tap **Extrato** to refresh the first page. Names come from the saved task assignment or the reward offer attached to the original request. Legacy reward requests without a saved offer show a generic label. An initial balance is not a ledger transaction.

## Operational notes

Deploy the Firestore rules before upgrading either client. No new database writes, composite indexes or paid services are needed. The UI makes no new requests on app launch. Opening **Metas** performs one bounded query, up to 129 task ledger documents including one for truncation detection. Each **Extrato** page reads up to eleven records per remaining journal and resolves only the ten visible names with up to two lookups each. Pagination anchors each journal to its first unread receipt. No history is added to the offline routine.

Rules permit a verified Google account with active family membership to use limited queries on that family's immutable task, reward and refund ledgers. The ledger documents contain actor UIDs. The UI does not display those identifiers, send them through the Android bridge or query private task attachments.

The browser emulator test exercises a ten-day streak and two pages with a debit, refund and ten credits. The Android emulator task withdrawal test checks that a resubmitted, approved assignment appears once in the statement. Neither test uses a personal household.

## Preview

Synthetic accounts on 360 × 800 screens show the shared Android UI and browser statement.

<p>
  <img src="../../screenshots/spark/progresso-spark13.png" width="260" alt="Meu progresso with a weekly calendar and badges">
  <img src="../../screenshots/spark/extrato-spark13.png" width="260" alt="Extrato with credits, a reward and a refund">
</p>
