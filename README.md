<div align="center">
  <img src="frontend/public/icon-192.png" width="72" height="72" alt="Galo Stars app icon">
  <h1>Rotina do Atleticano</h1>
  <p><strong>A daily routine for a young Galo fan.</strong></p>
  <p>Finish a task, celebrate with gold stars and catch a headline from Atlético Mineiro.</p>
  <p>
    <a href="https://github.com/andrepaim/galo-routine/actions/workflows/android.yml"><img src="https://github.com/andrepaim/galo-routine/actions/workflows/android.yml/badge.svg?branch=master" alt="Android build and tests"></a>
  </p>
  <p><a href="https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-spark.5"><strong>Get the Android APK</strong></a> · <a href="#get-started">Getting started</a> · <a href="#build-from-source">Build from source</a></p>
</div>

<p align="center">
  <a href="screenshots/spark/entrar-spark2.png"><img src="screenshots/spark/entrar-spark2.png" width="270" alt="Galo Stars login with the CAM crest and Entrar com Google"></a>
  <a href="screenshots/spark/hoje-spark2.png"><img src="screenshots/spark/hoje-spark2.png" width="270" alt="Hoje greets Vitor and shows 20 stars, three of eight tasks complete and the Android bottom menu"></a>
</p>

I built this for my son, an Atlético Mineiro supporter. Packing a school bag and brushing your teeth are familiar parts of the day. In his routine, they belong alongside stars, match days and news from the club he loves.

## Get started

The official Android app appears on your phone as **Galo Stars**. The Android app and companion website use the original web design and share family data through Firebase Authentication and Cloud Firestore.

1. On Android 11 or later, install the signed APK. It updates an existing Spark installation in place. [Download the Android release](https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-spark.5)
2. Connect to the internet, tap **Entrar com Google**, and choose the account enrolled for your family. A new account needs enrollment before it can open a private household. [Enrollment guide](firebase/README.md)
3. Open **Hoje** to see the day's tasks, progress and star balance. The same Google account can open the routine from a browser. [Open Galo Stars on the web](https://galo-routine-spark.web.app/) · [Android pilot guide](docs/android/spark-preview.md)

## Set up the weekly routine

On the parent’s Android phone, scroll to **Área dos pais** in **Hoje**, unlock, and tap **Gerenciar tarefas → + Nova tarefa**. Give the task a name and emoji, set its stars, choose the weekdays, and add a time if you want one. Tap **Criar tarefa**. For example, a school-bag task set for Monday through Friday appears on school days on both Android and the companion website. The family calendar uses São Paulo time.

Open a task to edit or archive it. A change applies to upcoming occurrences. A task already submitted keeps its original star value for parent approval.

<p align="center">
  <a href="screenshots/spark/gerenciar-spark4.png"><img src="screenshots/spark/gerenciar-spark4.png" width="270" alt="Parent’s task list with weekday schedules, times and star values"></a>
  <a href="screenshots/spark/tarefa-spark4.png"><img src="screenshots/spark/tarefa-spark4.png" width="270" alt="Creating a recurring task with name, emoji, weekdays, time and stars"></a>
</p>

## Finish a task

Tap a task and confirm with **Fiz sim!**. Once Firebase receives the submission, gold stars bounce around **Arrasou!** and a Galo headline opens. The card carries the publisher's name, date and a link to the full article. The task awaits family approval before its stars are added to the balance.

<p align="center">
  <a href="screenshots/spark/confirmar-spark2.png"><img src="screenshots/spark/confirmar-spark2.png" width="235" alt="Confirmation for Fazer uma leitura, worth two stars"></a>
  <a href="screenshots/spark/estrelas-spark2.png"><img src="screenshots/spark/estrelas-spark2.png" width="235" alt="Arrasou! and eight animated gold stars after submitting the reading task"></a>
  <a href="screenshots/spark/manchete-spark2.png"><img src="screenshots/spark/manchete-spark2.png" width="235" alt="Clube Atlético Mineiro headline celebrating its second Copa do Brasil Sub-20 title"></a>
</p>

## Approve a task on your phone

On the adult’s Android phone, sign in with the Google account enrolled as the family reviewer. Scroll to the bottom of **Hoje**, tap **Área dos pais**, and unlock with the phone’s PIN, pattern, or password. Choose a date to see the tasks awaiting review that day.

**Sim** approves the submission and credits the task’s published stars once. **Não** rejects it, leaves the balance unchanged and lets the child try again while the task is open. Tap **Voltar para o filho** to leave the panel. On a second Android phone, tap **Atualizar** in Hoje to see the updated balance. [Reviewer enrollment](firebase/README.md#publish-a-day-and-provision-a-reviewer)

<p align="center">
  <a href="screenshots/spark/aprovacoes-spark3.png"><img src="screenshots/spark/aprovacoes-spark3.png" width="270" alt="Painel dos Pais shows three pending tasks with star values and Não and Sim buttons"></a>
</p>

## Set up and deliver a reward

1. On the adult’s Android phone, unlock **Área dos pais** and open **Gerenciar prêmios → Catálogo → + Novo prêmio**. Enter a name and cost in stars, choose an emoji, and tap **Criar prêmio**. Open a prize in the catalog to edit or archive it.
2. On Android or the companion website, the child opens **Prêmios** and taps **Resgatar** on a prize they can afford. The request records the price shown. The child keeps their stars while waiting for approval.
3. In **Gerenciar prêmios → Pedidos**, tap **Sim** to approve and spend the saved cost once, or **Não** to decline. Approval requires enough stars in the current balance. When you give the child the prize, tap **Marcar como entregue** under **Aguardando entrega**.
4. The child can follow the request in **Prêmios**, from approval through delivery, or see that it was declined. Tap **Atualizar** on Android to check for a parent's decision. Each catalog item accepts one request.

<p align="center">
  <a href="screenshots/spark/pedidos-spark5.png"><img src="screenshots/spark/pedidos-spark5.png" width="270" alt="Android parent panel with sections for reward requests awaiting approval and prizes awaiting delivery"></a>
  <a href="screenshots/spark/catalogo-spark5.png"><img src="screenshots/spark/catalogo-spark5.png" width="270" alt="Parent reward catalog with a button to create a prize and cards showing costs in stars"></a>
</p>

## Rewards and club news

The bottom menu opens **Hoje**, **Prêmios** and **Notícias**. In **Notícias**, the child can revisit the club headline between tasks and open the full story at the publisher.

<p align="center">
  <a href="screenshots/spark/premios-spark2.png"><img src="screenshots/spark/premios-spark2.png" width="250" alt="Prêmios shows videogame time, a movie night and ice cream with their star costs"></a>
  <a href="screenshots/spark/noticias-spark2.png"><img src="screenshots/spark/noticias-spark2.png" width="250" alt="Notícias tab with the club crest, a dated article and a button to read it at the publisher"></a>
</p>

The screenshots are Android captures. The login comes from the signed APK. The family screens use the same interface connected to local Firebase emulators with a fictional household. To try the routine without enrolling a Google account, open the separate demo. [Try the demo](https://galo-routine-spark.web.app/original/) · [Official design reference](docs/android/official-design.md) · [Illustrated HTML guide](https://github.com/andrepaim/galo-routine/releases/download/android-1.0.0-spark.5/official-design.html)

## Build from source

Kotlin handles Android sign-in and Firebase access. The APK bundles the original React screens and gets its routine labels from Pronto. Use Node.js 22, JDK 21, Android SDK platform 36 and Build Tools 35.0.0. Set `ANDROID_HOME` to your SDK directory or set `sdk.dir` in `android/local.properties`.

```sh
git clone https://github.com/andrepaim/galo-routine.git
cd galo-routine
npm --prefix frontend ci
cd android
./prepare-omnishell
./gradlew assembleDebug testDebugUnitTest
```

The default build produces `android/spark/build/outputs/apk/debug/spark-debug.apk` for package `br.com.andrepaim.galoroutine.spark`. A build without Firebase configuration opens a setup message. To use Google sign-in with your own project, register the app and signing certificate and provide its Android configuration at build time. [Android setup and release builds](android/README.md) · [Emulator tests](android/spark/src/androidTest/README.md)

## Existing installations

The self-hosted Node/SQLite server, React PWA and paired Android release candidate are **deprecated**. Keep the existing app and its pending queue when trying Spark, which installs alongside it. Moving a household's history and pending actions requires a separate migration. [Legacy installation, backups and operations](docs/legacy-self-hosting.md) · [Firebase migration plan](docs/firebase-migration-plan.md)

## License and source

The shared Android code and Pronto presentation are licensed under GNU GPL version 3. Each APK release links to its matching source tag. [GPL text](android/shared/src/main/assets/licenses/GPL-3.0.txt) · [Spark notices](android/spark/src/main/assets/licenses/NOTICE.txt)
