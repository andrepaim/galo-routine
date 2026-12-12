# Galo Stars on Android and Firebase Spark

Install the signed Galo Stars APK over the previous Spark pilot, or open the companion website. Both use the same black, white and gold interface and the same family data. The original-design comparison APK and the deprecated paired app have distinct Android packages. [Download Spark.11](https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-spark.11) · [Open the companion website](https://galo-routine-spark.web.app)

1. On Wi-Fi or mobile data, choose **Entrar com Google** and select the enrolled Google account.
2. On **Hoje**, choose a task published for the current day. Confirm with **Fiz sim!**. A successful first submission shows the celebration, a gold check with a burst of stars and a cheer such as **Arrasou!** or **É Galo!**, followed by a sourced Galo headline. The task shows **Aguardando aprovação** until it is reviewed, and the balance increases only after approval.
3. Open **Prêmios** and tap **Resgatar** on an affordable reward. The card shows the request’s status: **Pedido!**, **Aprovado**, **Prêmio entregue** or **Pedido recusado**. On Android, tap the crest and **Atualizar** to see the latest decision and balance. Open **Notícias** to read club coverage, pick another story under **Mais notícias**, or follow the publisher link in the browser.
4. Close the app after viewing a headline, then reopen it and finish another task. The newest unseen story comes first. Android and the website share the household’s reading history. Once all the stories have appeared, the least recently seen one returns marked **Já lida**.
5. Sign out with the crest and **Sair**, then choose an unenrolled account to verify access isolation. The operator enrolls the initial household owner.

## Add a note or photo on Android

While online, choose a task and tap **Adicionar comprovante**. Write a short note, select one photo or use both. Tap **Fiz sim!** to submit. For a task without an attachment, keep using the usual confirmation.

On the adult’s phone, unlock **Área dos pais**, find the pending task and tap **Ver comprovante**. Close the preview before approving or refusing. The proof is available to the reviewer while the submission is pending. The files stay in Firestore after review and are no longer available through the app.

## Withdraw a pending task

On Android or the web, open your own task under **Aguardando aprovação**, tap **Retirar envio**, then confirm. It returns to Hoje as available while the assignment is still open. A review that finishes first takes precedence. Your balance stays the same when you withdraw a pending task.

## Complete a task offline on Android

1. In Spark.11, sign in and open **Hoje** while connected. Once today's tasks appear, you can disconnect and keep using the saved routine under the same Google session. Android can show it for up to 12 hours, until midnight in São Paulo, or until the device reboots, whichever comes first.
2. Tap a task and confirm with **Fiz sim!**. The celebration says **Tarefa salva · aguardando sincronização** and opens a saved Galo headline if one is available. The queued task remains in **Hoje** after you close the app. The displayed balance stays at its last verified value.
3. Reconnect and open the app. Android verifies access to the family, then sends the saved tasks. A sent task shows **Aguardando aprovação**. A task whose deadline passed or whose assignment changed shows a message explaining the failed send. Tap the crest and **Atualizar** to retry a connection check.
4. If you tap **Sair** with tasks waiting to sync, choose **Tentar enviar** to stay signed in and retry, **Cancelar** to return to the routine, or **Descartar e sair** to remove the saved tasks and end the session.

**Área dos pais**, prize requests and publisher links require an internet connection. A saved headline includes its original source and date, and shared reading history updates when an article is shown online. The companion website requires a connection to view the family routine.

On the adult’s Android phone, tapping the crest shows **Área dos pais** for an explicitly enrolled reviewer. Unlock using the local parent PIN if set or the device’s screen-lock credential, choose the São Paulo date, and tap **Aprovar** or **Recusar** on each pending submission. An approval credits the published assignment once. A rejection has no effect on the balance. Leaving the parent view or backgrounding the app locks it. The session also expires after 15 minutes.

In **Gerenciar tarefas** create a weekly task, choose its emoji, star value and optional time, and select the days it appears. Edit an active task or archive it from its details. Both clients work out the day’s routine from the family’s saved schedule, including days with no published assignments. A pending submission keeps the stars it had when the child sent it.

In **Gerenciar prêmios → Catálogo**, tap **Novo prêmio**, enter a name and cost in stars, choose an emoji and tap **Criar prêmio**. A description is optional. Open an active prize to edit or archive it. A request keeps its original name and cost if the catalog later changes. Each prize can have one open request. The optional **Quantidade em estoque** sets a limit. Approval uses one unit. Before delivery, **Estornar pedido** and **Confirmar estorno** return the original stars and any stock used. After delivery, refusal or a refund, the child can request an available prize again at its current price. Update all devices before using stock or refunds.

In **Pedidos**, choose **Aprovar** or **Recusar** for a pending request. Approval spends the saved cost once, provided the family still has enough stars. A declined request spends zero. Approved prizes appear under **Aguardando entrega**. After handing over a prize, tap **Marcar como entregue**. The child sees **Prêmio entregue** in **Prêmios** on Android and the web.

To configure **Criar PIN dos pais**, unlock as a reviewer, enter six digits and repeat them. The native dialog keeps the PIN out of the web interface. A keyed verifier bound to this account and household stays on this installation. Five mistakes trigger a five-minute pause. To change the PIN, unlock the panel and choose **Alterar PIN dos pais**. There is no default PIN. Reinstalling clears local settings and unsynced submissions. Firestore checks the Google account’s membership and reviewer role. The PIN is a local control, so use child membership on a child’s device.

With an empty routine, **Montar rotina** opens the parent unlock. In the panel, edit the profile under **Perfil e família** or use suggestions in the task and prize editors. [Progress, streaks and history](spark-progress.md) · [Matchdays and rewards](spark-matches.md) · [Firestore command contract](../../firebase/README.md) · [Canonical design reference](official-design.md)

## Release configuration

Use the dedicated `galo-routine-spark` project. Google is the enabled identity provider. The registered Android package is `br.com.andrepaim.galoroutine.spark`. Register the release SHA-1 and SHA-256, then download the matching updated Android SDK configuration after enabling Google sign-in. The file includes a web OAuth client as well as the Android client. Keep signing credentials outside the checkout. [Firebase Android sign-in](https://firebase.google.com/docs/auth/android/google-signin)

From the repository root, prepare the Android runtime and build with a configured Android SDK and JDK 21:

```sh
npm --prefix frontend ci
android/prepare-omnishell
cd android
./gradlew -PgaloSpark=true -PgaloSparkFirebaseConfig=/absolute/path/google-services.json :spark:testDebugUnitTest :spark:lintDebug :spark:assembleRelease
```

Use the existing `scripts/sign-android-release.sh` with the staging module's unsigned release APK. An unconfigured debug build can exercise the configuration-error screen. A signed release uses project configuration. The release guide shows every screen of the matchday design, including the parent tools, from a synthetic household. [Download the illustrated HTML guide](https://github.com/andrepaim/galo-routine/releases/download/android-1.0.0-spark.11/official-design.html)

Web build, access rules, emulator checks and enrollment live under [spark-web](../../spark-web/) and [firebase](../../firebase/).


## Invite someone to your family

On Android, open **Área dos pais**, unlock the panel and expand **Convidar para a família**. Only the owner can do this. Enter the exact Google email address. **Filho** shares the existing routine and star balance. Choose **Responsável** only for a trusted adult who should edit the routine, approve tasks and authorize rewards. Tap **Criar convite**.

Tell the recipient to open Galo Stars on Android or the companion website within 24 hours and choose that Google account. If already signed in, tap **Verificar convite**. Check the inviter and role before choosing **Aceitar convite** or **Recusar**. Galo Stars sends no email. A Google account already assigned to a family cannot join a second one.

To withdraw a pending invitation, enter the same email and choose **Cancelar convite**. An accepted invitation creates a membership. Removing that access still requires the operator.
