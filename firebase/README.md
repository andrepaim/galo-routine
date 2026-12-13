# Galo Stars on Firebase Spark

Firebase Authentication handles Google sign-in. Firestore stores the family’s Hoje view, recurring routine tasks, dated assignments, submissions, review decisions and star credits. Firebase Hosting serves the web app. The official Android and web clients show the child’s tasks, submit them for review, open sourced club headlines and accept reward requests.

## Access contract

| Path | Allowed client access | Document |
| --- | --- | --- |
| `memberships/{uid}` | Self read with Google sign-in, or an owner query filtered by active membership and family ID | `active` boolean and `familyId` ID |
| `families/{familyId}/views/today` | Single document get by a verified Google user with active membership for that family | `childName`, `starBalance`, `tasks`, and optional Firestore `updatedAt` timestamp |

Family and task IDs use 1–80 ASCII letters, digits, underscores or hyphens. `childName` has 1–80 characters. `starBalance` is an integer from 0 to 1,000,000. `tasks` holds up to 12 entries with `id`, `name` (1–120 characters), `starValue` (integer from 0 to 1,000), and optional `status` (`pending` or `done`, with `pending` as the default).

An operator establishes the household. An owner can then invite additional verified Google accounts. A reviewer’s atomic task or reward approval may update the balance in Hoje. Other client changes to Hoje are denied. Revocation takes effect on the next server read. A verified Google user can get their own missing membership document to detect that enrollment is needed. Rules reject unexpected fields at every readable level. Firestore returns the entire document, so the operator must keep the allowed text fields synthetic and omit notes, proofs, emails, roles and other private details. [Firestore field access](https://firebase.google.com/docs/firestore/security/rules-fields)

## Joining a household

The owner must also have an active reviewer grant. In the unlocked Android or web parent panel, create or cancel an invitation using an exact Google email address. No email is sent. An invite reveals the inviting account’s email and requested role to the recipient. The recipient can accept or decline on Android or the companion site.

Firestore stores a single pending document at `familyInvites/{lowercaseEmail}`. Only the recipient can read it. No client may enumerate invitations. Acceptance consumes it atomically with a new membership and, for a parent invitation only, a reviewer grant. The server verifies the inviting owner still has access. Both acceptance and decline check the currently displayed invitation ID in a transaction. An owner removal atomically marks the membership inactive with a server timestamp and removes the reviewer and directory entries. A later invitation to the same household can restore access. Active memberships, other households and operator revocations block joining.

The owner can edit the revisioned name, nickname and avatar in `views/player`. All members can read it. Only the owner can read `memberDirectory`, where new members register their verified addresses. Earlier enrollments without addresses appear by shortened account ID. [Backup, recovery and attachment retention](../docs/spark-operations.md) Cancelling a pending invitation does not revoke an accepted membership.

Invitations expire for access purposes after 24 hours. The document stays until declined, cancelled, replaced or removed by an operator. Treat email paths and invitation documents as private. No invitation contents belong in logs, screenshots or a public backup.

## Task submission and review

Clients derive today’s recurring tasks from the family’s routine and the weekday in `America/Sao_Paulo`. Firestore rules verify the date and weekday at submission using the server’s request time and São Paulo’s current year-round UTC−03 offset. Update the rules if that offset changes. The optional task start time is displayed in the routine. Recurring tasks require no scheduled job or Firebase Functions.

In the table, `F` means `families/{familyId}` and `D` means `F/taskDays/{YYYY-MM-DD}` in São Paulo time.

| Document | Who can use it |
| --- | --- |
| `F/routineTasks/{taskId}` | Members can read recurring tasks. Only an active family reviewer can create, edit or archive them. Fields are `name`, `emoji`, `startTime` (`HH:mm` or empty), `starValue` (integer 0–1,000), `weekdays` (one or more unique ISO weekdays, Monday = 1), `archived`, and `revision` (starts at 1 and increments on updates). |
| `D` and `D/tasks/{taskId}` | Members can get the day and browse legacy assignments. The operator’s published day and submission window remain in use for tasks without a recurring definition and legacy resubmissions. |
| `D/scheduledSnapshots/{taskId}` | The first submission of a recurring task captures its `name`, `emoji`, `startTime`, `starValue` and `revision` atomically with its completion and receipt. Members can read the snapshot. It stays immutable through edits, archival and withdrawal. |
| `D/completions/{taskId}` | A member can submit an active recurring task due today or an available legacy assignment, and can withdraw their own pending request. An active reviewer can approve or reject pending requests after the day closes, and can query a day with `status == "pending"`. A rejected task can be resubmitted with a fresh ID while the assignment is eligible. |
| `D/tasks/{taskId}/submissions/{submissionId}` | The submitter can read their own immutable receipt. Withdrawing a request preserves its receipt so a delayed retry cannot recreate it. |
| `F/reviewers/{uid}` | A member can check their own reviewer entitlement. The operator can manage the grant. Parent invitation acceptance can create it once. |
| `F/taskLedger/{dayId}_{taskId}` | Members can get an individual credit. Approval creates one immutable entry with the captured value or, for a legacy completion, the original published assignment’s value. |
| `F/private/taskApproval` | The rules use this private document to tie a balance increase to exactly one newly approved task in the same commit. |

The client library exports `createSubmissionId`, `submitTask`, `undoTaskSubmission` and `reviewTaskSubmission` from [task-commands.mjs](task-commands.mjs). Pass the authenticated Firestore instance, UID, family ID, day, task ID and submission ID. For review, also pass `decision` as `approved` or `rejected`. A submission can pass `expectedName` and `expectedStars` from the confirmation prompt so a concurrent edit returns `assignment-changed`. Generate an ID once per submission and reuse it on retries. A replay acknowledges the original command. Read the completion to display its current state.

Approval commits the review, ledger entry and balance together. A pending submission or rejection earns zero stars. Command transactions require a connection. Android uses the phone’s screen lock initially and supports an optional local parent PIN. The web panel asks for Google reauthentication. Firestore checks active membership and reviewer entitlement for every review. The Android unlock is local to the running app and expires after 15 minutes. Spark.8 Android can save child submissions locally, then recheck membership and retry the original receipt ID. It verifies current assignment details before writing a new submission. A receipt can acknowledge a previous commit after the task day closes. A new submission still needs an eligible day and assignment. Server-issued unlocks for shared accounts remain open. [Firestore transactions](https://firebase.google.com/docs/firestore/manage-data/transactions)

## Private task attachments on Android

Spark.11 supports an optional note of up to 500 characters and one JPEG of at most 200 KiB. Android uses the system photo picker, limits the source to 20 MiB and 60 megapixels, scales the long side to at most 960 pixels and re-encodes pixels without the original metadata. Submissions with attachments need a connection. The encrypted offline queue carries standard completions only.

An atomic transaction creates `D/tasks/{taskId}/submissions/{submissionId}/private/proof`, the receipt and the pending completion. Only the last two have a `hasProof` flag. Rules reject independent attachment writes and client listing. An active reviewer can get a proof while its matching submission is pending. The Android parent screen loads the content on demand after the local device unlock. The phone credential protects the interface. Firestore authorizes the Google account, so a reviewer account on a shared device retains reviewer privileges at the API level.

Approval, refusal and withdrawal end client read access to that proof. The separate document remains in Firestore and consumes storage until operator removal. Do not put photos, notes or private paths in public screenshots, logs or issue reports. Use synthetic material for tests.

## Family prizes

In the unlocked Android or web parent panel, an active reviewer can create, edit and archive prizes and set their star costs. Members can see the family’s catalog and request an affordable prize from Android or the web. Each prize ID accepts one open request. A new request archives the previous delivered, declined or refunded receipt atomically. Optional stock decreases at approval. A refund returns the original stars and any stock used before delivery. A request leaves the balance in place. An approval spends the saved price only if the balance still covers it. Declining a request or marking an approved prize delivered leaves the balance in place. The Prêmios screen shows the current status of each requested prize, including archived prizes with a request.

| Document | Who can use it |
| --- | --- |
| `F/rewardCatalog/{rewardId}` | Members can read managed prizes. Active reviewers can set `name`, `emoji`, `description`, `starCost` (integer 1–1,000,000), `archived` and `revision` (starts at 1 and increments on updates). |
| `F/rewardRequests/{rewardId}` | Members can read an individual request and create it when an active prize is affordable. Managed requests capture `offer` with the name, emoji, description and cost. Only an active reviewer can list requests, approve or decline a pending request, or record delivery or a refund for an approved request. |
| `F/rewardLedger/{requestId}` | Members can get an individual debit. Each approval creates one immutable entry and updates the balance in the same commit. |
| `F/rewardRequestHistory/{requestId}` | Immutable copy of a closed request with its original offer. Members can get an individual receipt. Only reviewers can list history. |
| `F/rewardRefunds/{requestId}` | Reviewers can return the stars of an approved, undelivered prize once. The original debit determines the amount and whether to restore a stock unit. |
| `F/private/rewardApproval` | The rules tie a balance change to one new debit or refund in the same commit. |
| `F/views/rewards` and `F/rewardOffers/{rewardId}` | The trusted publisher’s original catalog and prices remain available to members. Managed entries replace the catalog item with the same ID. Requests already created in Spark.4 use the original published price even after a parent edits or archives the prize. |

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
npm --prefix frontend ci
firebase/node_modules/.bin/firebase deploy --only firestore:rules,hosting --project "${GALO_SPARK_PROJECT_ID:?Set the dedicated Spark project ID}"
```

The public Galo Stars address is [galo-stars.web.app](https://galo-stars.web.app/). After deploying to the default site in the dedicated project, copy that Hosting version to the branded site. Keep both domains authorized in Firebase Authentication so existing bookmarks still work. A browser may ask for sign-in again on the new domain.

```sh
firebase/node_modules/.bin/firebase hosting:clone galo-routine-spark:live galo-stars:live --project galo-routine-spark
```

An invited tester first signs in with Google. The operator confirms the tester’s account in Firebase Authentication, copies its Firebase UID, and sets `GALO_SPARK_TEST_UID`. Run the following with local Application Default Credentials authorized to look up Auth users and write the demo documents. Keep the credentials outside the repo and client distributions. [Application Default Credentials](https://firebase.google.com/docs/admin/setup#initialize_the_sdk_in_non-google_environments)

```sh
npm --prefix firebase run enroll-demo -- --project "$GALO_SPARK_PROJECT_ID" --uid "$GALO_SPARK_TEST_UID"
```

The CLI requires an enabled Firebase Auth user with a verified email and a linked Google identity. It creates a dedicated synthetic household and membership in one transaction. Repeating enrollment leaves that household as it is, and a UID with an existing different or inactive membership remains unchanged. To revoke a tester, set `active` to `false` on their membership in the dedicated project.

### Publish a day and provision a reviewer

Publish from the already enrolled synthetic owner's M1 routine. The publisher skips completed tasks and refuses unknown fields, changed fixture text and conflicting existing assignments. Choose the actual São Paulo calendar date. Repeating the same publication preserves the original assignment documents.

```sh
npm --prefix firebase run publish-task-day -- --project "$GALO_SPARK_PROJECT_ID" --uid "$GALO_SPARK_OWNER_UID" --date "$GALO_SPARK_DAY"
```

For the two-account pilot, the child and owner each sign in with their own verified Google account. Confirm the UIDs in Firebase Authentication. These grants are explicit. Creating a demo household alone grants no review privileges.

```sh
npm --prefix firebase run demo-access -- --project "$GALO_SPARK_PROJECT_ID" --owner "$GALO_SPARK_OWNER_UID" --uid "$GALO_SPARK_CHILD_UID" --role child --action grant
npm --prefix firebase run demo-access -- --project "$GALO_SPARK_PROJECT_ID" --owner "$GALO_SPARK_OWNER_UID" --uid "$GALO_SPARK_OWNER_UID" --role reviewer --action grant
```

Use `--action revoke` with the same role and UID to remove access. The child account must be distinct from the owner. An existing membership in a different family is preserved. The owner’s reviewer entitlement applies to their Google account, so use it only on the adult’s own signed-in device for this pilot. These commands manage the dedicated `galo-routine-spark` project and isolated `demo-*` emulator projects.

### Official child screens

The signed-in Android client and website share the React screens in `frontend/src/official`. Task confirmations persist through the task commands above. The star celebration leads to a credited club article. A pending reward request leaves the balance unchanged until it is reviewed.

The trusted operator can populate the enrolled synthetic household’s task icons, schedule and reward catalog, and refresh the shared club headlines. If the upstream news feed returns no stories, the last published headlines remain available with their original publication dates.

```sh
node firebase/publish-routine-content.mjs --project "$GALO_SPARK_PROJECT_ID" --uid "$GALO_SPARK_OWNER_UID"
```

A verified member can read the global `clubFeed/current` projection and their own family’s `views/taskDetails`, `views/rewards` and individual `rewardRequests` documents. A reward request requires a published offer and sufficient stars. The client reads task availability and approval status for today in São Paulo.

### Carry forward a synthetic pilot routine

For an enrolled pilot owner who used the dated demo publisher, initialize their existing pending daily tasks once. This copies their star values and published display times into editable weekday schedules. Running the command again preserves saved edits and archived tasks.

```sh
node firebase/initialize-routine-templates.mjs --project "$GALO_SPARK_PROJECT_ID" --uid "$GALO_SPARK_OWNER_UID"
```

The initializer checks the linked Google identity, active membership, owner and known demo routine. It leaves dated assignments, submissions, balances and historical credits intact.

### Hourly headlines on Spark

The [club news workflow](../.github/workflows/club-news.yml) runs at minute 21 of each hour and supports manual runs on `master`. The job reads RSS sources, merges stories by stable ID and title, and keeps the newest 30. It uses the current Firestore document version to handle overlapping updates. Empty feeds and failed downloads leave the previous edition available.

The workflow uses `GALO_NEWS_PUBLISHER`, a GitHub Actions secret containing a dedicated Firebase Auth refresh token. To enroll or rotate it, use the project's trusted Admin SDK to create a custom token for UID `galo-club-feed` with claim `publishNews: true`, sign in with that custom token, and set the same persistent custom claim on that user. Pass the resulting refresh token through standard input to `gh secret set GALO_NEWS_PUBLISHER`. Keep service account keys and personal credentials out of the repository and workflow. To retire this job, disable the publisher user and revoke its sessions.

The publisher has access only to `clubFeed/current`. Family members store a server timestamp at `families/{familyId}/newsHistory/{articleId}` when a story appears in the celebration sheet or as the featured story. The clients read the 60 latest entries in descending order. Listing a story under **Mais notícias** leaves it unread.
