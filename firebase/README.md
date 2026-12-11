# Galo Routine Spark M1

The dedicated Spark project runs Google sign-in with Firebase Authentication, serves the web build from `spark-web/dist`, and stores one read-only Hoje snapshot per enrolled demo household.

## Access contract

| Path | Allowed client access | Document |
| --- | --- | --- |
| `memberships/{uid}` | Single document get by that UID using a verified Google sign-in | `active` boolean and `familyId` ID |
| `families/{familyId}/views/today` | Single document get by a verified Google user with active membership for that family | `childName`, `starBalance`, `tasks`, and optional Firestore `updatedAt` timestamp |

Family and task IDs use 1–80 ASCII letters, digits, underscores or hyphens. `childName` has 1–80 characters. `starBalance` is an integer from 0 to 1,000,000. `tasks` holds up to 12 entries with `id`, `name` (1–120 characters), `starValue` (integer from 0 to 1,000), and optional `status` (`pending` or `done`, with `pending` as the default).

All client writes, collection queries and other document paths are denied. Revocation takes effect on the next server read. A verified Google user can get their own missing membership document to detect that enrollment is needed. Rules reject unexpected fields at every readable level. Firestore returns the entire document, so the operator must keep the allowed text fields synthetic and omit notes, proofs, emails, roles and other private details. [Firestore field access](https://firebase.google.com/docs/firestore/security/rules-fields)

## Verify locally

Run from the repository root with Node.js 22 and Java 21. The tests start isolated Auth and Firestore emulators for `demo-galo-spark`, covering the access contract and exercising the enrollment CLI against a simulated Google account.

```sh
npm --prefix firebase ci
npm --prefix firebase run test:emulator
```

To keep the emulators running for client testing, use `firebase/node_modules/.bin/firebase emulators:start --only auth,firestore --project demo-galo-spark`. Auth listens on `127.0.0.1:9099` and Firestore on `127.0.0.1:8085`. To use `enroll-demo` against this project, set `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` and `FIRESTORE_EMULATOR_HOST=127.0.0.1:8085` and pass the UID from a simulated Google sign-in.

## Deploy and enroll in the dedicated Spark project

Enable the Google provider and create the default Firestore database and Hosting site in the dedicated project. Register each client with that project. Set `GALO_SPARK_PROJECT_ID` to the dedicated project ID. Authenticate the Firebase CLI with an account authorized to deploy to it. [Firebase Hosting setup](https://firebase.google.com/docs/hosting/quickstart)

```sh
npm --prefix firebase ci
npm --prefix spark-web ci
npm --prefix spark-web run build
firebase/node_modules/.bin/firebase deploy --only firestore:rules,hosting --project "${GALO_SPARK_PROJECT_ID:?Set the dedicated Spark project ID}"
```

An invited tester first signs in with Google. The operator confirms the tester’s account in Firebase Authentication, copies its Firebase UID, and sets `GALO_SPARK_TEST_UID`. Run the following with local Application Default Credentials authorized to look up Auth users and write the demo documents. Keep the credentials outside the repo and client distributions. [Application Default Credentials](https://firebase.google.com/docs/admin/setup#initialize_the_sdk_in_non-google_environments)

```sh
npm --prefix firebase run enroll-demo -- --project "$GALO_SPARK_PROJECT_ID" --uid "$GALO_SPARK_TEST_UID"
```

The CLI requires an enabled Firebase Auth user with a verified email and a linked Google identity. It creates a dedicated synthetic household and membership in one transaction. Repeating enrollment leaves that household as it is, and a UID with an existing different or inactive membership remains unchanged. To revoke a tester, set `active` to `false` on their membership in the dedicated project.
