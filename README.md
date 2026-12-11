<div align="center">
  <img src="frontend/public/atletico-badge.png" width="72" alt="Atlético Mineiro crest">
  <h1>Rotina do Atleticano</h1>
  <p><strong>A daily routine for a young Galo fan.</strong></p>
  <p>Open <em>Hoje</em> together to see the day's tasks, what your child has already done and how many stars they have.</p>
  <p>
    <a href="https://github.com/andrepaim/galo-routine/actions/workflows/android.yml"><img src="https://github.com/andrepaim/galo-routine/actions/workflows/android.yml/badge.svg?branch=master" alt="Android build and tests"></a>
  </p>
  <p><a href="https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-spark.1"><strong>Get the Android APK</strong></a> · <a href="#get-started">Getting started</a> · <a href="#build-from-source">Build from source</a></p>
</div>

<p align="center">
  <a href="screenshots/spark/login.png"><img src="screenshots/spark/login.png" width="270" alt="Official Android app welcoming the family with Entrar com Google"></a>
  <a href="screenshots/spark/hoje.png"><img src="screenshots/spark/hoje.png" width="270" alt="Official Hoje screen greeting Bia, with nine stars, one completed reading task and a backpack still to pack"></a>
</p>

I built this for my son, an Atlético Mineiro supporter. Packing a school bag and brushing your teeth are familiar parts of the day. In his routine, they belong alongside stars, match days and news from the club he loves.

## Get started

The **official Android app** uses Firebase Authentication and Cloud Firestore. The signed **1.0.0-spark.1** pilot runs on Android 11 or later and gives enrolled Google accounts read-only access to a private demonstration routine. The two Android screenshots above show a fictional household.

1. Install `galo-routine-1.0.0-spark.1.apk` from the [Spark release](https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-spark.1). Android may ask you to allow installation from your browser or file manager.
2. Connect to the internet, choose **Entrar com Google** and select your Google account. On first sign-in, a project operator must enroll that account before it can see its assigned household. [Enrollment guide](firebase/README.md)
3. Open **Hoje** (“Today”) to see the balance, each task's star value and which tasks are complete. Tap **Atualizar** to check for changes or **Sair** to sign out.

The companion website reads the same private routine. Both clients check the signed-in account's membership online. Losing the connection hides the household view until access can be checked again. [Open Hoje on the web](https://galo-routine-spark.web.app/) · [Android pilot guide](docs/android/spark-preview.md)

## Try the stars and headlines

The **original-design demo** shows the intended experience for completing a task. On **Hoje**, tap **Hora de brincar** and confirm. Gold stars bounce around the four-star result, then a Galo headline opens with a link to the publisher. Use the bottom menu to return to **Hoje**, browse **Prêmios** (rewards) or revisit **Notícias** (news).

<p align="center">
  <a href="screenshots/original/hoje.png"><img src="screenshots/original/hoje.png" width="245" alt="Original-design Android demo showing Vitor’s emoji tasks and the Hoje, Prêmios and Notícias menu"></a>
  <a href="screenshots/original/estrelas.png"><img src="screenshots/original/estrelas.png" width="245" alt="Gold stars surrounding the four-star celebration for Hora de brincar"></a>
  <a href="screenshots/original/manchete.png"><img src="screenshots/original/manchete.png" width="245" alt="Galo news card following the celebration, with a ge headline and Ler artigo completo button"></a>
</p>

These screenshots come from the separate **1.0.0-original.1** Android APK. Anyone can try its fictional family and bundled articles. Demo actions stay in memory and reset when the app restarts or the page reloads. Task completion, celebrations, rewards and news are available here for design testing. [Try the demo in your browser](https://galo-routine-spark.web.app/original/) · [Get the demo APK](https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-original.1) · [Design and testing guide](docs/android/original-design.md)

## Build from source

The Kotlin Android client renders Hoje from the [Pronto presentation](pronto/spark.cue). Use JDK 21, Android SDK platform 36 and Build Tools 35.0.0. Set `ANDROID_HOME` to your SDK directory or set `sdk.dir` in `android/local.properties`.

```sh
git clone https://github.com/andrepaim/galo-routine.git
cd galo-routine/android
./prepare-omnishell
./gradlew assembleDebug testDebugUnitTest
```

The default build produces `android/spark/build/outputs/apk/debug/spark-debug.apk` for package `br.com.andrepaim.galoroutine.spark`. A build without Firebase configuration opens a setup message. To use Google sign-in with your own project, register the app and signing certificate and provide its Android configuration at build time. [Android setup and release builds](android/README.md) · [Emulator tests](android/spark/src/androidTest/README.md)

## Existing installations

The self-hosted Node/SQLite server, React PWA and paired Android release candidate are **deprecated**. Keep the existing app and its pending queue when trying Spark, which installs alongside it. Moving a household's history and pending actions requires a separate migration. The original-design demo still uses the React components and the official Android build shares resources with the paired edition. [Legacy installation, backups and operations](docs/legacy-self-hosting.md) · [Firebase migration plan](docs/firebase-migration-plan.md)

## License and source

The shared Android code and Pronto presentation are licensed under GNU GPL version 3. Each APK release links to its matching source tag. The Google Sans font has its own license. [GPL text](android/shared/src/main/assets/licenses/GPL-3.0.txt) · [Spark notices](android/spark/src/main/assets/licenses/NOTICE.txt) · [Font license](android/spark/src/main/assets/licenses/Google-Sans-OFL.txt)
