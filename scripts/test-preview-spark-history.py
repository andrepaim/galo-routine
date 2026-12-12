"""Create temporary synthetic snapshots from the tracked SQLite schema and exercise the CLI."""

from contextlib import closing
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
# The application bootstrap is intentionally never imported. It opens and migrates a database.
BASE_SQL = re.search(r"db\.exec\(`([\s\S]+?)`\)", (ROOT / "backend/src/db.js").read_text()).group(1)
MIGRATION_SQL = re.findall(r"db\.exec\(`([\s\S]+?)`\)", (ROOT / "backend/src/services/migrations.js").read_text())
CREATED = "2026-01-04T14:00:00.000Z"
OPENING = "2026-01-05T14:00:00.000Z"
AFTER = "2026-01-06T14:00:00.000Z"
FAMILY = "synthetic-private-household"
SUBJECT = "synthetic-private-google-subject"
USER = "synthetic-private-legacy-user"
CHILD = "Synthetic private child name"
PROOF = "Synthetic private proof"


class PreviewTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder = Path(self.temp.name)
        self.snapshot = self.folder / "synthetic-private-filename.db"
        self.mapping = self.folder / "synthetic-private-mapping.json"
        self.bindings = {"families": [{"legacyFamilyId": FAMILY, "sparkFamilyId": "synthetic-private-spark-family",
            "members": [{"legacyUserId": USER, "googleSubject": SUBJECT, "firebaseUid": "synthetic-private-firebase-uid"}]}]}
        self.write_mapping()
        with closing(sqlite3.connect(self.snapshot)) as db:
            db.executescript(BASE_SQL + "CREATE TABLE app_migrations (version INTEGER PRIMARY KEY);" +
                             "\n".join(MIGRATION_SQL) + "INSERT INTO app_migrations VALUES (1);")
            db.execute("INSERT INTO families (id, child_name, star_balance, lifetime_stars_earned) VALUES (?, ?, 14, 33)",
                       (FAMILY, CHILD))
            db.execute("INSERT INTO users (id, google_id, email, created_at, family_id) VALUES (?, ?, ?, ?, ?)",
                       (USER, SUBJECT, "synthetic-private-email@example.test", CREATED, FAMILY))
            db.execute("INSERT INTO tasks (id, family_id, name, recurrence, icon) VALUES (?, ?, ?, ?, ?)",
                       ("read", FAMILY, "Synthetic private task", '{"type":"specific_days","days":[0,1]}', "⭐"))
            db.execute("""INSERT INTO periods (id,family_id,start_date,end_date,start_day,end_day,status,star_budget,
                          stars_earned,stars_pending,imported_stars_earned,outcome)
                          VALUES ('closed', ?, ?, ?, '2026-01-01','2026-01-04','completed',10,8,0,0,'reward'),
                                 ('open', ?, ?, ?, '2026-01-05','2026-01-11','active',12,5,0,2,NULL)""",
                       (FAMILY, CREATED, CREATED, FAMILY, OPENING, AFTER))
            self.completion(db, "legacy-read_2026-01-04", "approved", "2026-01-04", "closed", CREATED)
            self.completion(db, "current-read", "approved")
            self.reward(db, "signed-ball")
            self.request(db, "legacy-request", "signed-ball", "fulfilled", reserved=0, fulfilled=AFTER)
            self.ledger(db, "opening_balance", FAMILY, 20, 20, OPENING)
            self.ledger(db, "task_approved", "current-read", 3, 23)
            self.ledger(db, "reward_reserved", "legacy-request", -9, 14)
            self.ledger(db, "reward_fulfilled", "legacy-request", 0, 14)
            db.commit()

    def write_mapping(self):
        self.mapping.write_text(json.dumps(self.bindings), encoding="utf-8")

    def completion(self, db, key, status, local_date="2026-01-06", period="open", at=AFTER):
        db.execute("""INSERT INTO completions (id, family_id, period_id, task_id, task_name, task_star_value,
                      date, local_date, status, completed_at, reviewed_at) VALUES (?, ?, ?, 'read', ?, 3, ?, ?, ?, ?, ?)""",
                   (key, FAMILY, period, "Synthetic private task", local_date, local_date, status, at,
                    None if status == "pending" else at))

    def reward(self, db, key):
        db.execute("INSERT INTO rewards (id,family_id,name,star_cost,icon) VALUES (?, ?, ?, 9, '🎁')",
                   (key, FAMILY, "Synthetic private reward"))

    def request(self, db, key, reward, status, reserved, fulfilled=None):
        db.execute("""INSERT INTO redemptions (id, family_id, reward_id, reward_name, star_cost, redeemed_at,
                      status, fulfilled_at, reserved_stars) VALUES (?, ?, ?, ?, 9, ?, ?, ?, ?)""",
                   (key, FAMILY, reward, "Synthetic private reward", AFTER, status, fulfilled, reserved))

    def ledger(self, db, kind, key, amount, balance, created=AFTER):
        db.execute("""INSERT INTO star_ledger (id,family_id,kind,reference_id,amount,balance_after,created_at)
                      VALUES (?, ?, ?, ?, ?, ?, ?)""", (kind + key, FAMILY, kind, key, amount, balance, created))

    def change(self, sql, parameters=()):
        with closing(sqlite3.connect(self.snapshot)) as db:
            db.execute(sql, parameters)
            db.commit()

    def preview(self, *extra, mapped=True, source=None):
        args = [sys.executable, str(ROOT / "scripts/preview-spark-history.py"), str(source or self.snapshot)]
        if mapped:
            args += ["--mapping", str(self.mapping)]
        result = subprocess.run(args + list(extra), capture_output=True, text=True, check=False)
        combined = (result.stdout + result.stderr).lower()
        for sample in ("synthetic-private", "synthetic private", "signed-ball", "current-read", "legacy-request"):
            self.assertNotIn(sample, combined)
        return result

    def report(self, exit_code, **kwargs):
        result = self.preview(**kwargs)
        self.assertEqual(result.returncode, exit_code, result.stderr or result.stdout)
        return json.loads(result.stdout)

    def test_valid_snapshot_is_repeatable_and_read_only(self):
        before = hashlib.sha256(self.snapshot.read_bytes()).digest()
        first = self.report(0)
        self.assertEqual(first, self.report(0))
        self.assertEqual(before, hashlib.sha256(self.snapshot.read_bytes()).digest())
        self.assertEqual(set(self.folder.iterdir()), {self.snapshot, self.mapping})
        self.assertEqual(first["blockers"], 0)
        family = first["families"][0]
        self.assertEqual(family["identity"]["matchedMembers"], 1)
        self.assertTrue(family["balance"]["reconciles"])
        self.assertEqual(family["taskHistory"]["templateCandidates"], 1)
        self.assertEqual(family["taskHistory"]["datedOccurrences"], 2)
        self.assertEqual(family["rewardHistory"]["requests"]["fulfilled"], 1)
        self.assertIn("CREDIT_COVERED_BY_OPENING", {issue["code"] for issue in family["findings"]})
        self.assertIn("HISTORIC_PERIOD_CARRYOVER", {issue["code"] for issue in family["findings"]})

    def test_pending_approvals_and_reserved_or_legacy_requests_have_distinct_migration_findings(self):
        with closing(sqlite3.connect(self.snapshot)) as db:
            self.completion(db, "private-pending", "pending", local_date="2026-01-07")
            db.execute("INSERT INTO completion_proofs (completion_id, note) VALUES ('private-pending', ?)", (PROOF,))
            db.execute("UPDATE periods SET stars_pending = 3 WHERE id = 'open'")
            self.reward(db, "private-unpaid")
            self.request(db, "private-legacy-unpaid", "private-unpaid", "pending", reserved=0)
            self.reward(db, "private-held")
            self.request(db, "private-held-request", "private-held", "pending", reserved=9)
            self.ledger(db, "reward_reserved", "private-held-request", -9, 5)
            db.execute("UPDATE families SET star_balance = 5")
            db.commit()
        family = self.report(1)["families"][0]
        self.assertTrue(family["balance"]["reconciles"])
        self.assertEqual(family["taskHistory"]["completions"]["pending"], 1)
        self.assertEqual(family["rewardHistory"]["requests"]["pending"], 2)
        self.assertEqual(family["rewardHistory"]["reservedPendingRequests"], 1)
        self.assertEqual(family["privateArchive"]["proofNotes"], 1)
        codes = [issue["code"] for issue in family["findings"]]
        self.assertEqual(codes.count("PENDING_REQUEST_ACTOR_REQUIRED"), 2)
        self.assertEqual(codes.count("REQUEST_RESERVATION_REQUIRES_ADAPTER"), 1)
        self.assertIn("PENDING_APPROVAL_ACTOR_REQUIRED", codes)
        self.assertIn("PENDING_ATTACHMENT_REQUIRES_PRIVATE_IMPORT", codes)
        self.assertNotIn("REQUEST_LEDGER_MISMATCH", codes)

    def test_reports_asymmetric_ledger_steps_missing_credits_and_collisions(self):
        with closing(sqlite3.connect(self.snapshot)) as db:
            db.execute("UPDATE star_ledger SET amount = -8 WHERE kind = 'reward_reserved'")
            self.request(db, "private-duplicate-reward", "signed-ball", "pending", reserved=0)
            self.completion(db, "private-duplicate-task", "approved")
            db.commit()
        family = self.report(1)["families"][0]
        self.assertFalse(family["balance"]["reconciles"])
        codes = {issue["code"] for issue in family["findings"]}
        self.assertTrue({"LEDGER_STEP_MISMATCH", "FAMILY_BALANCE_MISMATCH", "MISSING_LEDGER_CREDIT", "TASK_DAY_COLLISION",
                         "REWARD_HISTORY_COLLISION", "REQUEST_LEDGER_MISMATCH", "OPEN_PERIOD_TOTAL_MISMATCH"} <= codes)

    def test_identity_mappings_must_match_source_subject_and_avoid_reusing_target_users(self):
        family = self.report(1, mapped=False)["families"][0]
        self.assertIn("FAMILY_MAPPING_REQUIRED", {issue["code"] for issue in family["findings"]})
        row = self.bindings["families"][0]["members"][0]
        row["googleSubject"] = "synthetic-private-incorrect"
        self.write_mapping()
        family = self.report(1)["families"][0]
        self.assertEqual(family["identity"]["matchedMembers"], 0)
        self.assertIn("GOOGLE_SUBJECT_MISMATCH", {issue["code"] for issue in family["findings"]})
        self.bindings["families"].append({"legacyFamilyId": "other", "sparkFamilyId": "other",
            "members": [dict(row, legacyUserId="other-user")]})
        self.write_mapping()
        result = self.preview()
        self.assertEqual(result.returncode, 2)
        self.assertIn("Firebase UID may appear only once", result.stderr)

    def test_rejects_sidecars_and_incompatible_schema_without_migrating(self):
        sidecar = Path(str(self.snapshot) + "-wal")
        sidecar.write_bytes(b"Synthetic private sidecar")
        result = self.preview()
        self.assertEqual(result.returncode, 2)
        self.assertIn("sidecars are present", result.stderr)
        self.assertEqual(sidecar.read_bytes(), b"Synthetic private sidecar")
        sidecar.unlink()
        self.change("DELETE FROM app_migrations WHERE version = 2")
        result = self.preview()
        self.assertEqual(result.returncode, 2)
        self.assertIn("Unsupported legacy migrations", result.stderr)
        self.assertEqual(result.stdout, "")
        with closing(sqlite3.connect(self.snapshot)) as db:
            self.assertEqual(db.execute("SELECT version FROM app_migrations").fetchall(), [(1,)])

    def test_reports_relationships_that_cross_households_and_unassigned_users(self):
        other = "synthetic-private-other-family"
        with closing(sqlite3.connect(self.snapshot)) as db:
            db.execute("INSERT INTO families (id, child_name) VALUES (?, ?)", (other, CHILD))
            db.execute("UPDATE tasks SET family_id = ? WHERE id = 'read'", (other,))
            db.execute("UPDATE rewards SET family_id = ? WHERE id = 'signed-ball'", (other,))
            db.execute("INSERT INTO users (id,google_id,email,created_at) VALUES (?, ?, ?, ?)",
                       ("synthetic-private-other-user", "synthetic-private-other-subject", "another@example.test", CREATED))
            db.commit()
        report = self.report(1)
        self.assertEqual(report["unassignedUsers"], 1)
        family = report["families"][0]
        codes = {issue["code"] for issue in family["findings"]}
        self.assertTrue({"COMPLETION_TASK_WRONG_FAMILY", "REQUEST_REWARD_WRONG_FAMILY"} <= codes)

    def test_rejects_other_files_and_schema_views_without_leaking_the_input_name(self):
        other = self.folder / "synthetic-private-nondatabase"
        other.write_text("Synthetic private file content", encoding="utf-8")
        result = self.preview(source=other)
        self.assertEqual(result.returncode, 2)
        self.assertIn("not a SQLite database", result.stderr)
        with closing(sqlite3.connect(self.snapshot)) as db:
            db.executescript("ALTER TABLE users RENAME TO shadow; CREATE VIEW users AS SELECT * FROM shadow;")
        result = self.preview()
        self.assertEqual(result.returncode, 2)
        self.assertIn("Required legacy table users is missing", result.stderr)


if __name__ == "__main__":
    unittest.main()
