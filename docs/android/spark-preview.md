# Galo Stars on Android and Firebase Spark

Install the [signed Galo Stars APK](https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-spark.2) over the previous Spark pilot or open the [companion website](https://galo-routine-spark.web.app). Both use the original web design and the same family data. The original comparison APK and the deprecated paired app have distinct Android packages.

1. On Wi-Fi or mobile data, choose **Entrar com Google** and select the enrolled Google account.
2. On **Hoje**, choose a task published for the current day. Confirm with **Fiz sim!**. A successful first submission shows the original eight-star **Arrasou!** celebration followed by a sourced Galo headline. The task awaits review before the balance increases.
3. Open **Prêmios** and request an affordable published reward. It stays pending for the family. Open **Notícias** to read club coverage or follow its publisher link in the browser.
4. Sign out and choose an unenrolled account to verify access isolation. The signed-in routine needs a connection. The cloud pilot uses operator-enrolled test households.

The task commands also support withdrawal and authorized parent review. Shared-device parent unlock, private photo proofs, an offline outbox, reward fulfillment and importing legacy household history remain in migration. [Firestore command contract](../../firebase/README.md) · [Canonical design reference](official-design.md)

## Release configuration

Use the dedicated `galo-routine-spark` project. Google is the enabled identity provider. The registered Android package is `br.com.andrepaim.galoroutine.spark`. Register the release SHA-1 and SHA-256, then download the matching updated Android SDK configuration after enabling Google sign-in. The file includes a web OAuth client as well as the Android client. Keep signing credentials outside the checkout. [Firebase Android sign-in](https://firebase.google.com/docs/auth/android/google-signin)

From the repository root, prepare the Android runtime and build with a configured Android SDK and JDK 21:

```sh
npm --prefix frontend ci
android/prepare-omnishell
cd android
./gradlew -PgaloSpark=true -PgaloSparkFirebaseConfig=/absolute/path/google-services.json :spark:testDebugUnitTest :spark:lintDebug :spark:assembleRelease
```

Use the existing `scripts/sign-android-release.sh` with the staging module's unsigned release APK. An unconfigured debug build can exercise the configuration-error screen. A signed release uses project configuration. The public release includes an [Android Hoje screenshot with synthetic test data](https://github.com/andrepaim/galo-routine/releases/download/android-1.0.0-spark.2/hoje-spark.png). Web build, access rules, emulator checks and enrollment live under [spark-web](../../spark-web/) and [firebase](../../firebase/).
