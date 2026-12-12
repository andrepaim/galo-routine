# Spark native Firebase emulator test

The tests use simulated Google identities to exercise native Firebase sign-in, the active household’s Hoje screen, revocation, and switching accounts on the same Android emulator. The parent review test uses separate child and reviewer identities. The opt-in debug APK uses the separate package `br.com.andrepaim.galoroutine.spark.emulatortest`. Its cleartext exception is limited to loopback. [Firebase Auth Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth) · [Android network security configuration](https://developer.android.com/privacy-and-security/security-config)

From the repository root, start the two emulators with Node.js 22 and Java 21.

```sh
npm --prefix firebase ci
firebase/node_modules/.bin/firebase emulators:start --only auth,firestore --project demo-galo-spark
```

In a second terminal, set `ANDROID_SERIAL` to a disposable Android emulator from `adb devices`. Prepare the Android tools and Omnishell host as described in the [Android README](../../../README.md), then run these commands from the repository root.

```sh
adb reverse tcp:9099 tcp:9099
adb reverse tcp:8085 tcp:8085
android/gradlew -p android -PgaloSpark=true -PgaloSparkEmulatorTest=true \
  :spark:assembleDebug :spark:assembleDebugAndroidTest
adb install -r -t android/spark/build/outputs/apk/debug/spark-debug.apk
adb install -r -t android/spark/build/outputs/apk/androidTest/debug/spark-debug-androidTest.apk
adb shell am instrument -w -e class br.com.andrepaim.galoroutine.SparkFirebaseEmulatorTest \
  br.com.andrepaim.galoroutine.spark.emulatortest.test/androidx.test.runner.AndroidJUnitRunner
```

The parents' entry ("Área dos pais") and "Sair" (`#logout`) live in the "Conta e opções" sheet behind the crest, so the tests open that sheet first. The parent review test checks the unavailable-credential message on an emulator without a screen lock. For the full review path, set a throwaway screen-lock PIN on the disposable emulator and supply it as `sparkDevicePin`. The test enters it in the Android system prompt, then checks approval, rejection of a previous day's task, return to the child view, background lock, and reviewer revocation.

Pass `sparkScreenshots` to write PNG captures to the emulator's app-specific external files directory; without it the captures do nothing. One run of the whole class with a PIN produces this set:

| File | Screen | Test |
| --- | --- | --- |
| `entrar-spark6.png` | Sign-in | `familyUsesRoutineAndLosesAccessAfterRevocation` |
| `hoje-spark6.png` | Hoje | same |
| `premios-spark6.png` | Prêmios | same |
| `noticias-spark6.png` | Notícias | same |
| `confirmar-spark6.png` | Task confirmation | same |
| `estrelas-spark6.png` | Celebration, mid-burst | same |
| `manchete-spark6.png` | Headline after a task | same |
| `conta-spark6.png` | "Conta e opções" with "Área dos pais" | `reviewerUnlocksAndDecidesChildSubmissions` |
| `aprovacoes-spark6.png` | Parent review queue (needs the PIN) | same |
| `tarefa-spark6.png` | Task form | `parentSchedulesEditsAndArchivesWithoutPublishingADay` |
| `gerenciar-spark6.png` | Routine list | same |
| `catalogo-spark6.png` | Reward catalogue | `parentApprovesOneDebitAndDeliversTheChildsPrize` |
| `pedidos-spark6.png` | Reward requests | same |

```sh
adb shell locksettings set-pin 2468
adb shell am instrument -w \
  -e class 'br.com.andrepaim.galoroutine.SparkFirebaseEmulatorTest#reviewerUnlocksAndDecidesChildSubmissions' \
  -e sparkDevicePin 2468 -e sparkScreenshots true \
  br.com.andrepaim.galoroutine.spark.emulatortest.test/androidx.test.runner.AndroidJUnitRunner
adb pull /sdcard/Android/data/br.com.andrepaim.galoroutine.spark.emulatortest/files/aprovacoes-spark6.png
adb shell locksettings clear --old 2468
```

The same disposable-emulator setup runs `parentSchedulesEditsAndArchivesWithoutPublishingADay`. It creates a weekday task from the parent UI, edits it to include today, submits it as a separate child, and then edits and archives it before approval. The test checks the original credit and the absence of an operator-published day. With `sparkScreenshots` enabled it writes `tarefa-spark6.png` and `gerenciar-spark6.png`.

The reward test, `parentApprovesOneDebitAndDeliversTheChildsPrize`, uses separate child and parent accounts. It edits the catalog on the parent phone, requests two prizes as the child, double-taps approval and replays the approved request. It verifies a single 10-star debit, declines the second request, marks the first prize as delivered, and checks both statuses as the child. With `sparkScreenshots` enabled it captures `pedidos-spark6.png` and `catalogo-spark6.png`.

The offline tests disconnect the Firestore client while the disposable emulator keeps its link to the fixture service. They verify the saved routine and headline, task replay after Activity recreation, and the original receipt after reconnecting. They also exercise a changed assignment, a single star credit, sign-out cancellation and discard, account isolation, and revocation. The unit tests cover the 12-hour lease and the São Paulo midnight cutoff.
