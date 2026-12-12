# Household backup, recovery and proof retention

An operator can back up **one** Galo Stars household to a private Linux machine. The app continues to work while that machine is off. Backup jobs need the machine, a working connection and available Firebase quota. These tools use the existing Firebase Admin SDK and local storage. There is no Cloud Function, managed export or new paid service.

No job runs on installation. The optional timer runs only `backup`. Both `restore` and `cleanup` default to a read-only plan. They require the exact plan token to write.

## Scope

- One Firestore read transaction captures the household, its direct collections, membership mappings, access roles, routine, profile, progress and prize records. It also reads the nested Spark task collections, including receipts, completions, frozen assignments and private proofs under missing parent documents. New nested collection types must be added to `nestedCollections` in [household.mjs](../firebase/ops/household.mjs).
- The encrypted archive includes private names, member addresses where available, Google subject bindings for active accounts, notes and JPEGs. The local key is essential for recovery. Keep the key and a recovery copy separate from the archives. Restrict access to both.
- The archive excludes outstanding invitations, shared club feeds, Google sessions, Firebase Auth account records, local PINs and unsent device queues. The linked Google accounts and Firebase UIDs must still exist when restoring. The CLI checks each active member against the original Google provider ID.
- A backup reads the entire household and checks each active member with Firebase Auth. Restore scans the target several times and creates a document for each restored record. Cleanup reads proof metadata, receipts and completions. Budget reads, writes and deletes against the project's remaining Spark quota. Keep one job at a time.
- This tool targets small households. It rejects archives at 64 MiB of encoded data, unsupported Firestore values and restores with over 400 memberships. It preserves the timestamps in document fields and binary photo bytes. Firestore assigns new document creation and update metadata during restore.

## Set up the operator machine

Use Node 22 or newer and the repository checkout. Run `npm --prefix firebase ci` once. Use a dedicated OS account and Application Default Credentials approved for the target project. For scheduled backups grant Firestore reads, query and collection listing access, and Firebase Auth user lookup. Use a separate operator credential for recovery or cleanup, with only the additional document write or delete permissions required. Keep credentials and operator files outside the repository.

Create a 32-byte key once. This command refuses to overwrite an existing key.

```sh
umask 077
install -d -m 700 "$HOME/.config/galo-routine" "$HOME/.local/share/galo-routine/archives"
( set -C && openssl rand 32 > "$HOME/.config/galo-routine/archive.key" )
```

Create a private file at `~/.config/galo-routine/spark-ops.env` with mode 0600. Replace the placeholders with your own values. Use absolute paths without shell expansion. Keep this file private even though it contains only identifiers and paths.

```sh
GALO_SPARK_PROJECT_ID=galo-routine-spark
GALO_SPARK_FAMILY_ID=REPLACE_WITH_HOUSEHOLD_ID
GALO_BACKUP_KEY_FILE=/home/OPERATOR/.config/galo-routine/archive.key
GALO_BACKUP_DIR=/home/OPERATOR/.local/share/galo-routine/archives
GOOGLE_APPLICATION_CREDENTIALS=/home/OPERATOR/.config/galo-routine/adc.json
```

Omit the credentials line if the operator has another working ADC source. Cloud runs reject configured Auth or Firestore emulator hosts. Emulator runs require a `demo-*` project and both emulator hosts on 127.0.0.1.

## Save and verify

From the repository root, load only your own trusted environment file. The tool writes a unique file with mode 0600 in the private archive directory. It checks the saved bytes and decrypts them successfully before publishing the file locally.

```sh
set -a
. "$HOME/.config/galo-routine/spark-ops.env"
set +a
node firebase/ops/spark-ops.mjs backup
archive="$GALO_BACKUP_DIR/REPLACE_WITH_FILENAME.galo"
node firebase/ops/spark-ops.mjs verify "$archive"
```

The offline `verify` command checks the AES-256-GCM authentication tag, format, target, owner, membership bindings, summary and pending proof references. It makes no Firebase requests. Copy verified ciphertext to a second private location. Set a retention period and remove expired copies there and on the operator machine. The tool never prunes older archives. Private photos stay in existing archives even after cleanup in Firestore.

## Optional daily timer

The [service](../firebase/ops/systemd/galo-spark-backup.service) assumes the checkout is at `~/src/galo-routine` and Node is at `/usr/bin/node`. Adjust the installed unit for your machine. Once manual backup and verification work, install the [timer](../firebase/ops/systemd/galo-spark-backup.timer) as the same user.

```sh
install -d -m 700 "$HOME/.config/systemd/user"
install -m 600 firebase/ops/systemd/galo-spark-backup.* "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
systemctl --user enable --now galo-spark-backup.timer
systemctl --user list-timers galo-spark-backup.timer
journalctl --user -u galo-spark-backup.service -n 20
```

The job runs around 04:30 local time, with up to ten minutes of jitter. A missed run can catch up on the next user manager start. Check the journal and archive timestamps regularly. Stop future runs with `systemctl --user disable --now galo-spark-backup.timer`.

## Recover into an empty household

Use the original project, family ID and Google identities. This is disaster recovery for a missing household. Never delete a running household to make a restore fit.

1. Pause app writes and other operator jobs. Check that no invitation remains for this household and no active or inactive UID in the backup has a membership in the target.
2. Confirm the occupants and reviewer grants as of the backup. **Restoring an older backup can reinstate access later revoked.** Keep clients offline until you have reconciled access changes. Use the matching Firestore rules and compatible app version.
3. Run the offline check above, then run a read-only destination check.

```sh
node firebase/ops/spark-ops.mjs restore "$archive"
```

4. Review the document count and the `resumed` flag. Pass the returned 64-character token only after confirming the plan.

```sh
node firebase/ops/spark-ops.mjs restore "$archive" --apply "$RESTORE_PLAN_TOKEN"
```

Records are created in bounded batches under a temporary restore marker. Memberships and the family root become visible together after staged records match the archive. On interruption, rerun the plan with the same archive. A resumable plan checks every staged record. Unrelated data, occupied UIDs and changed identities block restoration. The last step rereads the household and verifies every document. If verification reports changes after commit, inspect the restored household before reopening it. Rerun the identity and role checks, then test the child screen, balance, pending review and reward history.

## Clean up old private attachments

```sh
node firebase/ops/spark-ops.mjs cleanup
```

The plan reports the numbers examined and eligible. It excludes matching pending proofs and records with missing receipts. Reviewed proofs must have both a receipt and a review older than 30 days. For a withdrawn or superseded submission, the receipt must be older than 30 days. Withdrawal removes the completion without recording a separate closing timestamp, so an old submission withdrawn today may qualify immediately. Review that retention policy before proceeding.

```sh
node firebase/ops/spark-ops.mjs cleanup --apply "$CLEANUP_PLAN_TOKEN"
```

Use the token from the cleanup plan. Each deletion transaction rechecks the proof version, receipt and current completion. It deletes only the matching private proof document. Receipts, tasks, completion history and balances remain intact. Changed plans require a new dry run. A later restore of an older archive may bring back expired proofs. Review retention again after recovery.

## Rehearse with synthetic data

```sh
npm --prefix firebase run test:emulator
```

The [operator tests](../firebase/tests/spark-ops.test.mjs) use local Auth and Firestore emulators. They cover full recovery with nested missing parents, timestamp and byte preservation, invalid keys, tampering, unrelated households, Google identity changes, interrupted restore, stale cleanup plans and pending proof protection. No schedule or real household is required.
