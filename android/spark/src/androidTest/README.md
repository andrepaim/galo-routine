# Spark native Firebase emulator test

The test uses simulated Google identities to exercise native Firebase sign-in, the active household’s Hoje screen, revocation, and switching accounts on the same Android emulator. The opt-in debug APK uses the separate package `br.com.andrepaim.galoroutine.spark.emulatortest`. Its cleartext exception is limited to loopback. [Firebase Auth Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth) · [Android network security configuration](https://developer.android.com/privacy-and-security/security-config)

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
