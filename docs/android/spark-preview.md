# Test the Galo Routine Spark preview

Open the [Spark website](https://galo-routine-spark.web.app) or install the [signed Android preview](https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-spark.1). On the S22 this edition uses a separate package, so you can keep the family release and its local queue installed.

1. Disconnect USB and use Wi-Fi or mobile data.
2. Choose **Entrar com Google** and select the Google account enrolled for this pilot.
3. Look for **Galo Mirim**, 18 available stars, and the demonstration tasks. The website and APK read the same private Firestore document.
4. Switch to a different Google account. It should give an access message without revealing the child's name, balance or tasks. Signing out should immediately hide the routine.

The published Spark APK and website currently provide read-only screens. The Firebase backend now supports online task submission, undo and review with atomic star credits. [Backend command contract](../../firebase/README.md)

Task submission, the goal and headline, proof review, rewards and family administration are available in the existing family edition. The Spark preview verifies membership online. A missing connection offers a retry, and the staging routine is never a copy of personal family records.

## Release configuration

Use the dedicated `galo-routine-spark` project. Google is the enabled identity provider. The registered Android package is `br.com.andrepaim.galoroutine.spark`. Register the release SHA-1 and SHA-256, then download the matching updated Android SDK configuration after enabling Google sign-in. The file includes a web OAuth client as well as the Android client. Keep signing credentials outside the checkout. [Firebase Android sign-in](https://firebase.google.com/docs/auth/android/google-signin)

From the repository root, prepare the Android runtime and build with a configured Android SDK and JDK 21:

```sh
android/prepare-omnishell
cd android
./gradlew -PgaloSpark=true -PgaloSparkFirebaseConfig=/absolute/path/google-services.json :spark:testDebugUnitTest :spark:lintDebug :spark:assembleRelease
```

Use the existing `scripts/sign-android-release.sh` with the staging module's unsigned release APK. An unconfigured debug build can exercise the configuration-error screen. A signed release uses project configuration. The public release includes a [native Hoje screenshot with synthetic test data](https://github.com/andrepaim/galo-routine/releases/download/android-1.0.0-spark.1/hoje-spark.png). Web build, access rules, emulator checks and enrollment live under [spark-web](../../spark-web/) and [firebase](../../firebase/).

## Coverage of the server migration

| Existing server area | Spark pilot | Next parity test |
|---|---|---|
| Google login, device pairing, family membership | Built-in Google login in the new web and Android clients. One authenticated account has an explicitly provisioned membership. | Existing family owner verified on upgrade, child profile and adult unlock distinct. |
| Family settings, tasks, today's completion state and balance | Only an admin-published, child-safe projection is visible. | Account-bound outbox, recurrence, time zones and parent updates agree across devices. |
| Completion, undo, review, proof | Firestore supports online submit, undo, reject and approve for published plain tasks. Account-scoped mobile commands, parent unlock and proof handling remain open. | One accepted submission after reconnect, authorized parent-only proof and exact approval credit. |
| Periods, catalog, rewards, redemptions, ledger | Approved task stars have an immutable Firestore credit. The other ledger operations and rewards still run in the deprecated family edition. | Simultaneous approvals, refund, last item in stock, period rollover and reconciliation. |
| Shared club news, fixture fetch, read history and suggestion jobs | Kept in the current family edition. | Goal opens a sourced article, previously read stories are labeled, and failed upstream refresh preserves news. |
| Web-only Canguru, importer and backup tooling | Remain part of legacy operations pending a rehearsed cutover. | Historical data, restore and access control match. Android continues to omit Canguru. |

The pilot uses Firebase's Spark plan. Functions, paid managed backups, scheduled jobs and photo buckets have not been provisioned for it.
