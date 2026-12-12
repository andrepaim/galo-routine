# Preview legacy history for Spark

Run the preview locally with Python 3.11 or later and system time-zone data. It accepts a closed SQLite snapshot of the self-hosted Galo Routine schema after migrations 1 and 2. Use a synthetic fixture for rehearsal. The input must be a standalone SQLite backup copy with its connection closed. SQLite sidecar files, a changing snapshot, schema mismatches and failed integrity checks stop the preview.

```sh
python3 scripts/test-preview-spark-history.py -v
python3 scripts/preview-spark-history.py /path/to/synthetic.sqlite
python3 scripts/preview-spark-history.py /path/to/synthetic.sqlite --mapping /path/to/private-mapping.json
```

The preview runs locally and opens SQLite in immutable read-only mode. It reports counts, anonymous row positions and validation findings. Treat the report as private household metadata. Keep snapshots and mapping files outside the repository.

## Verify account mappings

Without a mapping, the report counts the legacy members and flags each household that needs a mapping. Use the shape below. Supply the Google provider subject verified for the Firebase UID. The preview compares it with `users.google_id` for the specified source member. Account verification in Firebase is a separate operator step. Each source family, Spark family, Google subject and Firebase UID may appear only once.

```json
{
  "families": [
    {
      "legacyFamilyId": "synthetic-legacy-family",
      "sparkFamilyId": "synthetic-spark-family",
      "members": [
        {
          "legacyUserId": "synthetic-legacy-member",
          "googleSubject": "synthetic-google-subject",
          "firebaseUid": "synthetic-firebase-user"
        }
      ]
    }
  ]
}
```

## Read the findings

- **Balances and ledger.** Check running balances in SQLite `rowid` order, the final family balance, and each charge, credit or refund against its referenced record. The opening balance can already include older task or quiz credits. Keep those events in history without crediting them again. Compare open-period totals with saved imported stars and the approved and pending completions.
- **Tasks and approvals.** Daily and supported weekday tasks are candidates for Spark `routineTasks`. Historical completions use the saved household day, task name and star value for their dated assignment. Spark has one current completion per task and day. It needs a plan for extra attempts, legacy receipt IDs and pending approvals with missing actor provenance. Keep notes and photos in the future private proof import.
- **Prizes.** Spark.7 has one request per prize. Preserve repeated historical requests separately or adopt a compatible request shape. An unpaid legacy pending request needs a verified requester. A request that already reserved stars or inventory also needs an adapter to carry that reservation across. An ordinary Spark.7 approval would charge the saved cost again.
- **Other records.** The preview counts saved periods, proofs, legacy command receipts, Canguru sessions, match schedules, news state and users without a household. Legacy completions and requests need separate actor provenance because the membership mapping only identifies household members.

Findings give a stable code and suggested action. `family:N` is the household's position when sorted by legacy ID. `member:N`, `task:N`, `period:N`, `completion:N`, `reward:N`, `request:N` and `quiz:N` count rows within that household in ID order. `ledger:N` uses SQLite insertion order. These are 1-based positions in the same snapshot, so an authorized operator can locate a row privately.

The command exits `0` for a report with no blockers, `1` for a report with blockers and `2` for input errors. A report without blockers covers these checks only. The migration plan still requires a private importer, target-side reconciliation and an agreed policy for historical records that Spark cannot represent. [Firebase migration plan](firebase-migration-plan.md)
