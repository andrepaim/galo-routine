# Galo Stars on Android and Firebase Spark

Install the [signed Galo Stars APK](https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-spark.4) over the previous Spark pilot or open the [companion website](https://galo-routine-spark.web.app). Both use the original web design and the same family data. The original comparison APK and the deprecated paired app have distinct Android packages.

1. On Wi-Fi or mobile data, choose **Entrar com Google** and select the enrolled Google account.
2. On **Hoje**, choose a task published for the current day. Confirm with **Fiz sim!**. A successful first submission shows the original eight-star **Arrasou!** celebration followed by a sourced Galo headline. The task awaits review before the balance increases.
3. Open **Prêmios** and request an affordable published reward. It stays pending for the family. Open **Notícias** to read club coverage or follow its publisher link in the browser.
4. Sign out and choose an unenrolled account to verify access isolation. The signed-in routine needs a connection. The cloud pilot uses operator-enrolled test households.

On the adult’s Android phone, the **Área dos pais** action appears for an explicitly enrolled reviewer. Unlock using the device’s screen-lock credential, choose the São Paulo date, and approve or reject each pending submission. An approval credits the published assignment once. A rejection has no effect on the balance. Leaving the parent view or backgrounding the app locks it. The session also expires after 15 minutes.

In **Gerenciar tarefas** create a weekly task, choose its emoji, star value and optional time, and select the days it appears. Edit an active task or archive it from its details. Both clients work out the day’s routine from the family’s saved schedule, including days with no published assignments. A pending submission keeps the stars it had when the child sent it.

This pilot uses an adult-controlled device credential and an adult Google account with a reviewer grant. Server-issued unlocks for shared accounts, private photo proofs, an offline outbox, reward fulfillment and importing legacy household history remain in migration. [Firestore command contract](../../firebase/README.md) · [Canonical design reference](official-design.md)

## Release configuration

Use the dedicated `galo-routine-spark` project. Google is the enabled identity provider. The registered Android package is `br.com.andrepaim.galoroutine.spark`. Register the release SHA-1 and SHA-256, then download the matching updated Android SDK configuration after enabling Google sign-in. The file includes a web OAuth client as well as the Android client. Keep signing credentials outside the checkout. [Firebase Android sign-in](https://firebase.google.com/docs/auth/android/google-signin)

From the repository root, prepare the Android runtime and build with a configured Android SDK and JDK 21:

```sh
npm --prefix frontend ci
android/prepare-omnishell
cd android
./gradlew -PgaloSpark=true -PgaloSparkFirebaseConfig=/absolute/path/google-services.json :spark:testDebugUnitTest :spark:lintDebug :spark:assembleRelease
```

Use the existing `scripts/sign-android-release.sh` with the staging module's unsigned release APK. An unconfigured debug build can exercise the configuration-error screen. A signed release uses project configuration. The public release includes the [Android parent panel with synthetic tasks](https://github.com/andrepaim/galo-routine/releases/download/android-1.0.0-spark.3/aprovacoes.png). Web build, access rules, emulator checks and enrollment live under [spark-web](../../spark-web/) and [firebase](../../firebase/).
