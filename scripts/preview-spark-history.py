#!/usr/bin/env python3
"""Validate an isolated SQLite snapshot and preview its Spark migration shape."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import date, datetime
import json
from pathlib import Path
import re
import sqlite3
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


SPARK_ID = re.compile(r"[A-Za-z0-9_-]{1,80}\Z")
CLOCK = re.compile(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]\Z")
BALANCE_MAX = 1_000_000
REWARD_EVENTS = {"reward_reserved", "reward_fulfilled", "reward_refunded"}

# Read only identifiers, accounting values, and shape checks. Text that might be personal
# stays in the database, including proof contents, rejection reasons, settings and receipts.
COLUMNS = {
    "families": "id,time_zone,star_balance,lifetime_stars_earned,child_name",
    "users": "id,family_id,google_id",
    "tasks": "id,family_id,name,star_value,icon,recurrence,start_time,end_time,is_active,requires_proof",
    "periods": "id,family_id,start_day,end_day,status,star_budget,stars_earned,stars_pending,imported_stars_earned,outcome",
    "completions": "id,family_id,period_id,task_id,local_date,status,task_star_value,task_name,completed_at,reviewed_at",
    "completion_proofs": "completion_id,note,photo",
    "rewards": "id,family_id,name,description,icon,availability,quantity,star_cost,is_active,requires_approval",
    "redemptions": "id,family_id,reward_id,reward_name,star_cost,redeemed_at,status,fulfilled_at,reserved_stars,reserved_quantity",
    "star_ledger": "id,family_id,kind,reference_id,amount,balance_after,created_at",
    "canguru_sessions": "id,family_id,stars_earned,completed_at",
    "family_commands": "family_id,command_id",
    "galo_news_state": "family_id",
    "galo_schedule": "family_id",
    "app_migrations": "version",
}
PROJECTIONS = {
    "families": "id,time_zone,star_balance,lifetime_stars_earned,"
                "CASE WHEN typeof(child_name)='text' THEN length(child_name) END AS name_length",
    "tasks": "id,star_value,recurrence,start_time,end_time,is_active,requires_proof,"
             "CASE WHEN typeof(name)='text' THEN length(trim(name)) END AS name_length,"
             "CASE typeof(icon) WHEN 'text' THEN length(trim(icon)) WHEN 'null' THEN 0 ELSE -1 END AS icon_length",
    "completions": "id,period_id,task_id,local_date,status,task_star_value,completed_at,reviewed_at,"
                   "CASE WHEN typeof(task_name)='text' THEN length(task_name) END AS name_length",
    "rewards": "id,availability,quantity,star_cost,is_active,requires_approval,"
               "CASE WHEN typeof(name)='text' THEN length(trim(name)) END AS name_length,"
               "CASE WHEN typeof(icon)='text' THEN length(trim(icon)) END AS icon_length,"
               "CASE WHEN typeof(description)='text' THEN length(description) END AS description_length",
    "redemptions": "id,reward_id,star_cost,redeemed_at,status,fulfilled_at,reserved_stars,reserved_quantity,"
                   "CASE WHEN typeof(reward_name)='text' THEN length(reward_name) END AS name_length",
}


class SourceError(Exception):
    """An incompatible input that prevents an accurate preview."""


class Parser(argparse.ArgumentParser):
    def error(self, _message):
        self.exit(2, "Invalid arguments. Run preview-spark-history.py --help.\n")


def bounded(value, low=0, high=BALANCE_MAX):
    return type(value) is int and low <= value <= high


def text_id(value):
    return isinstance(value, str) and bool(value)


def spark_id(value):
    return isinstance(value, str) and SPARK_ID.fullmatch(value) is not None and not re.fullmatch(r"__.*__", value)


def day(value):
    try:
        return date.fromisoformat(value).isoformat() == value
    except (TypeError, ValueError):
        return False


def instant(value):
    try:
        parsed = datetime.fromisoformat(value)
        return parsed if parsed.utcoffset() is not None else None
    except (TypeError, ValueError, OverflowError):
        return None


def canonical_uuid(value):
    try:
        return isinstance(value, str) and str(UUID(value)) == value
    except ValueError:
        return False


def snapshot_state(path):
    if not path.is_file():
        raise SourceError("Choose an existing regular SQLite snapshot file.")
    if any(Path(str(path) + suffix).exists() or Path(str(path) + suffix).is_symlink()
           for suffix in ("-wal", "-shm", "-journal")):
        raise SourceError("SQLite sidecars are present. Use a separate closed SQLite backup copy.")
    stat = path.stat()
    return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns


def validate_schema(db):
    if [row[0] for row in db.execute("PRAGMA quick_check")] != ["ok"]:
        raise SourceError("SQLite quick_check failed. Use an intact snapshot.")
    tables = {row[0] for row in db.execute("SELECT name FROM sqlite_schema WHERE type = 'table'")}
    for table, required in COLUMNS.items():
        if table not in tables:
            raise SourceError(f"Required legacy table {table} is missing. Use a schema version 2 snapshot.")
        columns = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
        if not set(required.split(",")) <= columns:
            raise SourceError(f"Required columns in {table} are missing. Use a schema version 2 snapshot.")
    versions = [row[0] for row in db.execute("SELECT version FROM app_migrations ORDER BY version")]
    if versions != [1, 2]:
        raise SourceError("Unsupported legacy migrations. The preview expects versions 1 and 2.")


def load_mapping(path):
    if path is None:
        return {}
    try:
        body = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise SourceError("Could not read the private identity mapping as JSON.") from None
    if not isinstance(body, dict) or set(body) != {"families"} or not isinstance(body["families"], list):
        raise SourceError("The mapping must contain a families array.")
    mappings = {}
    spark_families = set()
    spark_users = set()
    google_subjects = set()
    for binding in body["families"]:
        if not isinstance(binding, dict) or set(binding) != {"legacyFamilyId", "sparkFamilyId", "members"}:
            raise SourceError("Every family mapping needs legacyFamilyId, sparkFamilyId, and members.")
        source, dest, members = (binding[key] for key in ("legacyFamilyId", "sparkFamilyId", "members"))
        if not text_id(source) or not spark_id(dest) or not isinstance(members, list):
            raise SourceError("Family mappings must use valid identifiers and a members array.")
        if source in mappings or dest in spark_families:
            raise SourceError("Each source family and Spark family may appear only once in the mapping.")
        spark_families.add(dest)
        mappings[source] = {}
        for member in members:
            if not isinstance(member, dict) or set(member) != {"legacyUserId", "googleSubject", "firebaseUid"}:
                raise SourceError("Every member mapping needs legacyUserId, googleSubject, and firebaseUid.")
            user, subject, uid = (member[key] for key in ("legacyUserId", "googleSubject", "firebaseUid"))
            if (not text_id(user) or not text_id(subject) or not text_id(uid) or len(uid) > 128 or "/" in uid or "\0" in uid
                    or uid in (".", "..") or re.fullmatch(r"__.*__", uid)):
                raise SourceError("Member mappings must use valid legacy, Google, and Firebase identifiers.")
            if user in mappings[source] or uid in spark_users:
                raise SourceError("Each member and Firebase UID may appear only once in the mapping.")
            if subject in google_subjects:
                raise SourceError("Each verified Google subject may appear only once in the mapping.")
            spark_users.add(uid)
            google_subjects.add(subject)
            mappings[source][user] = subject
    return mappings


def get_rows(db, table, family):
    fields = PROJECTIONS.get(table, COLUMNS[table])
    order = "rowid" if table == "star_ledger" else "id, rowid"
    return list(db.execute(f"SELECT {fields} FROM {table} WHERE family_id = ? ORDER BY {order}", (family,)))


def finding(findings, severity, code, action, record=None, count=None):
    item = {"severity": severity, "code": code, "action": action}
    if record is not None:
        item["record"] = record
    if count is not None:
        item["count"] = count
    findings.append(item)


def verify_members(findings, users, mapping):
    if not users:
        finding(findings, "blocker", "NO_LEGACY_MEMBER", "Resolve household ownership before creating a membership.")
    if mapping is None:
        finding(findings, "blocker", "FAMILY_MAPPING_REQUIRED", "Provide a private manifest linking this household to Spark.")
        return 0
    matched = 0
    source = {row["id"]: row["google_id"] for row in users}
    if mapping.keys() - source.keys():
        finding(findings, "blocker", "MEMBER_OUTSIDE_FAMILY", "Remove or correct members absent from this source household.",
                count=len(mapping.keys() - source.keys()))
    for number, (user, subject) in enumerate(source.items(), 1):
        if user not in mapping:
            finding(findings, "blocker", "USER_MAPPING_REQUIRED", "Resolve the enrolled account by its verified Google subject.",
                    f"member:{number}")
        elif not text_id(subject) or mapping[user] != subject:
            finding(findings, "blocker", "GOOGLE_SUBJECT_MISMATCH", "Verify and correct the Google provider subject.",
                    f"member:{number}")
        else:
            matched += 1
    return matched


def recurrence_days(raw):
    try:
        data = json.loads(raw)
    except (TypeError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    if data.get("type") == "daily":
        return tuple(range(1, 8))
    days = data.get("days")
    if data.get("type") == "specific_days" and isinstance(days, list) and days and all(bounded(d, 0, 6) for d in days):
        return tuple(sorted({d or 7 for d in days}))
    return None


def task_candidates(findings, tasks):
    candidates = 0
    for number, row in enumerate(tasks, 1):
        label = f"task:{number}"
        if not (spark_id(row["id"]) and bounded(row["name_length"], 1, 120) and bounded(row["star_value"], 0, 1000)
                and bounded(row["is_active"], 0, 1) and bounded(row["requires_proof"], 0, 1)
                and bounded(row["icon_length"], 0, 16)
                and (row["start_time"] in (None, "") or isinstance(row["start_time"], str) and CLOCK.fullmatch(row["start_time"]))):
            finding(findings, "blocker", "TASK_SHAPE_UNSUPPORTED", "Review the task ID, display fields, times and star value.", label)
        elif not recurrence_days(row["recurrence"]) or row["requires_proof"]:
            finding(findings, "blocker" if row["is_active"] else "notice", "TASK_REQUIRES_LEGACY_RULES",
                    "Preserve once-per-period schedules and proof requirements outside the Spark routine template.", label)
        else:
            candidates += 1
            if row["end_time"]:
                finding(findings, "notice", "TASK_END_TIME_ARCHIVE", "Preserve the end time separately from the Spark start time.", label)
    return candidates


def reward_candidates(findings, rewards):
    candidates = 0
    for number, row in enumerate(rewards, 1):
        label = f"reward:{number}"
        if not (spark_id(row["id"]) and bounded(row["name_length"], 1, 120) and bounded(row["description_length"], 0, 280)
                and bounded(row["icon_length"], 0, 16) and bounded(row["star_cost"], 1)
                and bounded(row["is_active"], 0, 1) and bounded(row["requires_approval"], 0, 1)
                and (row["availability"] == "unlimited" or row["availability"] == "limited" and
                     bounded(row["quantity"], 0, 2**63 - 1))):
            finding(findings, "blocker", "REWARD_SHAPE_UNSUPPORTED", "Review the reward ID, display fields, price and inventory.", label)
        elif row["availability"] == "limited" or not row["requires_approval"]:
            finding(findings, "blocker" if row["is_active"] else "notice", "REWARD_REQUIRES_LEGACY_RULES",
                    "Preserve inventory and automatic fulfillment before exposing this prize in Spark.", label)
        else:
            candidates += 1
    return candidates


def verify_completions(findings, completions, periods, task_owners, family, proofs):
    totals = defaultdict(Counter)
    live_occurrences = Counter()
    occurrence_count = defaultdict(int)
    for number, row in enumerate(completions, 1):
        record = f"completion:{number}"
        status, stars = row["status"], row["task_star_value"]
        if not text_id(row["id"]) or status not in ("pending", "approved", "rejected") or not bounded(stars, 0, 1000):
            finding(findings, "blocker", "INVALID_COMPLETION", "Check the recorded status and captured star value.", record)
            continue
        if not spark_id(row["task_id"]) or not bounded(row["name_length"], 1, 120) or not instant(row["completed_at"]):
            finding(findings, "blocker", "COMPLETION_SHAPE_UNSUPPORTED", "Resolve the task ID, captured name and submission timestamp.", record)
        if task_owners.get(row["task_id"], family) != family:
            finding(findings, "blocker", "COMPLETION_TASK_WRONG_FAMILY", "Repair the cross-household task reference.", record)
        elif row["task_id"] not in task_owners:
            finding(findings, "notice", "DELETED_TASK_SNAPSHOT", "Preserve the captured task assignment from this completion.", record)
        period = periods.get(row["period_id"])
        when = row["local_date"]
        if not day(when) or period is None or not day(period["start_day"]) or not day(period["end_day"]) or not (
                period["start_day"] <= when <= period["end_day"]):
            finding(findings, "blocker", "COMPLETION_PERIOD_MISMATCH", "Resolve the original household date and period membership.", record)
        else:
            totals[row["period_id"]][status] += stars
            occurrence = (when, row["task_id"])
            occurrence_count[occurrence] += 1
            if status in ("pending", "approved"):
                live_occurrences[occurrence] += 1
            if live_occurrences[occurrence] > 1:
                finding(findings, "blocker", "TASK_DAY_COLLISION", "Reconcile multiple live submissions for one Spark task and day.", record)
        if status == "pending":
            finding(findings, "blocker", "PENDING_APPROVAL_ACTOR_REQUIRED",
                    "Resolve submitter ownership before creating a reviewable Spark completion.", record)
            if row["id"] in proofs:
                finding(findings, "blocker", "PENDING_ATTACHMENT_REQUIRES_PRIVATE_IMPORT",
                        "Preserve the proof separately before exposing this approval to a reviewer.", record)
    return totals, occurrence_count


def verify_periods(findings, periods, totals):
    for number, row in enumerate(periods, 1):
        record = f"period:{number}"
        status = row["status"]
        if (not day(row["start_day"]) or not day(row["end_day"]) or row["start_day"] > row["end_day"]
                or status not in ("active", "completed")
                or any(not bounded(row[key], 0, 2**63 - 1)
                       for key in ("star_budget", "stars_earned", "stars_pending", "imported_stars_earned"))):
            finding(findings, "blocker", "INVALID_PERIOD", "Resolve the saved dates, status and totals for this period.", record)
            continue
        recorded = totals[row["id"]]
        if status == "active":
            if (row["stars_earned"] != row["imported_stars_earned"] + recorded["approved"]
                    or row["stars_pending"] != recorded["pending"]):
                finding(findings, "blocker", "OPEN_PERIOD_TOTAL_MISMATCH",
                        "Compare saved stars with approved, pending and imported period stars.", record)
        elif row["stars_earned"] < recorded["approved"] or row["stars_pending"] != 0:
            finding(findings, "blocker", "CLOSED_PERIOD_TOTAL_MISMATCH",
                    "Reconcile the closed period separately from outstanding submissions.", record)
        elif row["stars_earned"] > recorded["approved"]:
            finding(findings, "notice", "HISTORIC_PERIOD_CARRYOVER", "Preserve the recorded earned total and historical outcome.", record)


def verify_ledger(findings, family, rows, completions, requests, sessions):
    credits = {("task_approved", row["id"]): row["task_star_value"] for row in completions if row["status"] == "approved"}
    credits.update({("quiz_bonus", row["id"]): row["stars_earned"] for row in sessions})
    redemptions = {row["id"]: row for row in requests}
    moves = defaultdict(dict)
    opening = None
    running = 0
    earned = 0
    reconciles = True
    for number, row in enumerate(rows, 1):
        record = f"ledger:{number}"
        kind, ref, amount = row["kind"], row["reference_id"], row["amount"]
        posted = instant(row["created_at"])
        if not bounded(amount, -(2**63), 2**63 - 1):
            finding(findings, "blocker", "INVALID_LEDGER_AMOUNT", "Recover the recorded integer amount from the source.", record)
            reconciles = False
            continue
        running += amount
        if running != row["balance_after"] or running < 0:
            finding(findings, "blocker", "LEDGER_STEP_MISMATCH", "Trace the running balance in SQLite rowid order.", record)
            reconciles = False
        if posted is None:
            finding(findings, "blocker", "INVALID_LEDGER_TIMESTAMP", "Recover the ledger event timestamp.", record)
        if kind == "opening_balance":
            if number != 1 or ref != family["id"] or amount < 0:
                finding(findings, "blocker", "INVALID_OPENING_BALANCE", "An imported opening balance must be the first family entry.", record)
                reconciles = False
            else:
                opening = posted
        elif kind in ("task_approved", "quiz_bonus"):
            if amount <= 0 or credits.get((kind, ref)) != amount:
                finding(findings, "blocker", "LEDGER_CREDIT_REFERENCE_MISMATCH", "Match the credit to its approved task or quiz record.", record)
                reconciles = False
            earned += amount
        elif kind in REWARD_EVENTS:
            if ref not in redemptions:
                finding(findings, "blocker", "LEDGER_DEBIT_REFERENCE_MISMATCH", "Find the associated request in the same household.", record)
                reconciles = False
        else:
            finding(findings, "blocker", "UNKNOWN_LEDGER_KIND", "Determine the accounting meaning of this event before migration.", record)
            reconciles = False
        if kind in moves[ref]:
            finding(findings, "blocker", "DUPLICATE_LEDGER_EVENT", "Reconcile duplicate entries for the same event and reference.", record)
            reconciles = False
        moves[ref][kind] = amount
    if not bounded(family["star_balance"]) or running != family["star_balance"]:
        finding(findings, "blocker", "FAMILY_BALANCE_MISMATCH", "Match the terminal ledger balance to the stored family balance and Spark limit.")
        reconciles = False
    if not bounded(family["lifetime_stars_earned"], earned, 2**63 - 1):
        finding(findings, "blocker", "LIFETIME_STARS_MISMATCH", "Compare earned stars with documented post-opening credits.")
        reconciles = False

    for kind, events, amount_key, timestamp_key, prefix in (
        ("task_approved", completions, "task_star_value", "reviewed_at", "completion"),
        ("quiz_bonus", sessions, "stars_earned", "completed_at", "quiz"),
    ):
        for number, row in enumerate(events, 1):
            if kind == "task_approved" and row["status"] != "approved":
                continue
            if not bounded(row[amount_key], 1, 2**63 - 1) or kind in moves[row["id"]]:
                continue
            occurred = instant(row[timestamp_key]) or instant(row["completed_at"])
            record = f"{prefix}:{number}"
            if opening is not None and occurred is not None and occurred <= opening:
                finding(findings, "notice", "CREDIT_COVERED_BY_OPENING", "Preserve earlier history without crediting the balance again.", record)
            else:
                finding(findings, "blocker", "MISSING_LEDGER_CREDIT", "Find the recorded credit or prove it was covered by the opening balance.", record)
                reconciles = False
    return moves, opening, reconciles


def verify_requests(findings, requests, reward_owners, family, moves, opening):
    by_reward = Counter()
    reserved_count = 0
    for number, row in enumerate(requests, 1):
        record = f"request:{number}"
        prize, status, cost = row["reward_id"], row["status"], row["star_cost"]
        stars, quantity = row["reserved_stars"], row["reserved_quantity"]
        if not (text_id(row["id"]) and spark_id(prize) and bounded(cost, 1) and bounded(row["name_length"], 1, 120)
                and bounded(stars) and bounded(quantity, 0, 1) and status in ("pending", "rejected", "fulfilled")
                and instant(row["redeemed_at"])):
            finding(findings, "blocker", "INVALID_REWARD_REQUEST", "Resolve the captured offer, timestamp, status and reservations.", record)
            continue
        if reward_owners.get(prize, family) != family:
            finding(findings, "blocker", "REQUEST_REWARD_WRONG_FAMILY", "Repair the cross-household prize reference.", record)
        elif prize not in reward_owners:
            finding(findings, "notice", "DELETED_REWARD_OFFER", "Preserve the captured name and cost with the historical request.", record)
        by_reward[prize] += 1
        if by_reward[prize] > 1:
            finding(findings, "blocker", "REWARD_HISTORY_COLLISION", "Preserve all requests in an archive or adopt a repeat-request shape.", record)
        entries = moves[row["id"]]
        actions = {kind: value for kind, value in entries.items() if kind in REWARD_EVENTS}
        reserve = {"reward_reserved": -cost}
        if status == "pending":
            expected = reserve if stars else {}
            valid = (row["fulfilled_at"] is None and stars in (0, cost) and (not quantity or stars == cost)
                     and actions == expected)
            finding(findings, "blocker", "PENDING_REQUEST_ACTOR_REQUIRED",
                    "Resolve requester ownership before creating a reviewable Spark request.", record)
            if stars:
                reserved_count += 1
                finding(findings, "blocker", "REQUEST_RESERVATION_REQUIRES_ADAPTER",
                        "Carry the existing debit and inventory hold without charging again on Spark approval.", record)
        elif status == "rejected":
            valid = (row["fulfilled_at"] is None and not (stars or quantity) and
                     (not actions or actions == reserve | {"reward_refunded": cost}
                      and list(actions) == ["reward_reserved", "reward_refunded"]))
        else:
            fulfilled_at = instant(row["fulfilled_at"])
            historic = fulfilled_at is not None and opening is not None and fulfilled_at <= opening
            settled_hold = (actions == reserve | {"reward_fulfilled": 0}
                            and list(actions) == ["reward_reserved", "reward_fulfilled"])
            valid = not (stars or quantity) and fulfilled_at is not None and (
                actions == {"reward_fulfilled": -cost} or settled_hold or historic and not actions)
        if not valid:
            finding(findings, "blocker", "REQUEST_LEDGER_MISMATCH", "Reconcile the original debit, reservation, fulfillment or refund.", record)
    return reserved_count


def state_counts(rows, states):
    counted = Counter(row["status"] for row in rows)
    return {state: counted[state] for state in states} | {"invalid": sum(counted.values()) - sum(counted[s] for s in states)}


def inspect_family(db, family, ordinal, mapping, task_owners, reward_owners):
    family_id = family["id"]
    findings = []
    try:
        ZoneInfo(family["time_zone"])
    except (TypeError, ValueError, ZoneInfoNotFoundError):
        finding(findings, "blocker", "INVALID_TIME_ZONE", "Recover a supported IANA time zone before mapping any dates.")
    else:
        if family["time_zone"] != "America/Sao_Paulo":
            finding(findings, "blocker", "SPARK_TIME_ZONE_MISMATCH", "Preserve source dates until Spark can support this household time zone.")
    if not bounded(family["name_length"], 1, 80):
        finding(findings, "blocker", "TODAY_NAME_SHAPE_UNSUPPORTED", "Review the display name length before creating Hoje.")
    users, tasks, periods, completions, rewards, requests, ledger, sessions = (
        get_rows(db, table, family_id) for table in
        ("users", "tasks", "periods", "completions", "rewards", "redemptions", "star_ledger", "canguru_sessions")
    )
    proof_rows = list(db.execute("""
        SELECT p.completion_id, p.note IS NOT NULL AS has_note, p.photo IS NOT NULL AS has_photo,
               typeof(p.note) IN ('null', 'text') AND typeof(p.photo) IN ('null', 'blob') AS valid_types
        FROM completion_proofs p JOIN completions c ON c.id = p.completion_id WHERE c.family_id = ?
    """, (family_id,)))
    proofs = {row["completion_id"] for row in proof_rows}
    if any(row["has_note"] == row["has_photo"] or not row["valid_types"] for row in proof_rows):
        finding(findings, "blocker", "INVALID_PROOF_SHAPE", "Recover the original single proof type from a consistent snapshot.")
    matched = verify_members(findings, users, mapping)
    recurring = task_candidates(findings, tasks)
    catalog = reward_candidates(findings, rewards)
    totals, occurrences = verify_completions(findings, completions, {row["id"]: row for row in periods},
                                             task_owners, family_id, proofs)
    verify_periods(findings, periods, totals)
    moves, opening, ledger_reconciles = verify_ledger(findings, family, ledger, completions, requests, sessions)
    reserved_requests = verify_requests(findings, requests, reward_owners, family_id, moves, opening)
    if any(item["code"] == "REQUEST_LEDGER_MISMATCH" for item in findings):
        ledger_reconciles = False
    if not text_id(family_id):
        finding(findings, "blocker", "INVALID_FAMILY_ID", "Recover the household identifier from the source.")
    archive_counts = {
        output_key: db.execute(f"SELECT count(*) FROM {table} WHERE family_id = ?", (family_id,)).fetchone()[0]
        for table, output_key in (("family_commands", "commandReceipts"), ("galo_news_state", "newsState"),
                                  ("galo_schedule", "matchSchedules"))
    }
    return {
        "family": ordinal,
        "identity": {"members": len(users), "matchedMembers": matched, "familyMappingPresent": mapping is not None},
        "balance": {"ledgerEntries": len(ledger), "openingBalancePresent": opening is not None, "reconciles": ledger_reconciles},
        "taskHistory": {
            "templates": len(tasks), "templateCandidates": recurring, "datedOccurrences": len(occurrences),
            "completions": state_counts(completions, ("pending", "approved", "rejected")),
            "extraAttemptsForArchive": sum(n - 1 for n in occurrences.values()),
            "idsNeedingReceiptMapping": sum(not canonical_uuid(row["id"]) for row in completions),
        },
        "rewardHistory": {
            "catalogItems": len(rewards), "catalogCandidates": catalog,
            "requests": state_counts(requests, ("pending", "fulfilled", "rejected")),
            "reservedPendingRequests": reserved_requests,
            "idsNeedingReceiptMapping": sum(not canonical_uuid(row["id"]) for row in requests),
        },
        "privateArchive": {"periods": len(periods), "proofNotes": sum(row["has_note"] for row in proof_rows),
                           "proofPhotos": sum(row["has_photo"] for row in proof_rows), "quizSessions": len(sessions)} | archive_counts,
        "findings": findings,
    }


def inspect(db, mapping):
    findings = []
    families = list(db.execute(f"SELECT {PROJECTIONS['families']} FROM families ORDER BY id, rowid"))
    legacy_families = {family["id"] for family in families}
    if not families:
        finding(findings, "blocker", "NO_FAMILIES", "Check that the snapshot contains the intended legacy households.")
    missing_mappings = len(mapping.keys() - legacy_families)
    if missing_mappings:
        finding(findings, "blocker", "MAPPED_FAMILY_NOT_IN_SOURCE", "Check which snapshot belongs to the private mapping.",
                count=missing_mappings)
    duplicate_subjects = db.execute("""
        SELECT count(*) FROM (SELECT 1 FROM users GROUP BY google_id HAVING count(*) > 1)
    """).fetchone()[0]
    if duplicate_subjects:
        finding(findings, "blocker", "DUPLICATE_SOURCE_GOOGLE_SUBJECT", "Resolve duplicate legacy Google identities before binding accounts.",
                count=duplicate_subjects)
    unassigned_users = db.execute("SELECT count(*) FROM users WHERE family_id IS NULL").fetchone()[0]
    for table in ("users", "tasks", "periods", "completions", "rewards", "redemptions", "star_ledger", "canguru_sessions",
                  "family_commands", "galo_news_state", "galo_schedule"):
        unassigned = "AND record.family_id IS NOT NULL" if table == "users" else ""
        count = db.execute(f"""
            SELECT count(*) FROM {table} record LEFT JOIN families f ON f.id = record.family_id
            WHERE f.id IS NULL {unassigned}
        """).fetchone()[0]
        if count:
            finding(findings, "blocker", "ORPHANED_FAMILY_ROWS", "Repair or archive rows without a source household.", table, count)
    count = db.execute("""
        SELECT count(*) FROM completion_proofs p LEFT JOIN completions c ON c.id = p.completion_id WHERE c.id IS NULL
    """).fetchone()[0]
    if count:
        finding(findings, "blocker", "ORPHANED_PROOFS", "Recover the original completion links before preserving the proofs.",
                "completion_proofs", count)
    task_owners, reward_owners = (
        dict(db.execute(f"SELECT id, family_id FROM {table}")) for table in ("tasks", "rewards")
    )
    reports = [inspect_family(db, family, f"family:{number}", mapping.get(family["id"]), task_owners, reward_owners)
               for number, family in enumerate(families, 1)]
    blockers = sum(item["severity"] == "blocker" for item in findings)
    blockers += sum(item["severity"] == "blocker" for report in reports for item in report["findings"])
    return {"formatVersion": 1, "sourceSchemaVersion": 2, "mode": "preview", "blockers": blockers,
            "unassignedUsers": unassigned_users, "families": reports, "findings": findings}


def validate_snapshot(path, mapping):
    source = path.resolve(strict=True)
    before = snapshot_state(source)
    with source.open("rb") as raw:
        if raw.read(16) != b"SQLite format 3\0":
            raise SourceError("The input is not a SQLite database file.")
    with closing(sqlite3.connect(source.as_uri() + "?mode=ro&immutable=1", uri=True)) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        validate_schema(db)
        report = inspect(db, mapping)
    if snapshot_state(source) != before:
        raise SourceError("The SQLite file changed during inspection. Use a closed snapshot copy.")
    return report


def main():
    parser = Parser(description=__doc__)
    parser.add_argument("snapshot", type=Path, help="path to a closed legacy SQLite snapshot")
    parser.add_argument("--mapping", type=Path, help="optional private family and verified Google identity mapping")
    args = parser.parse_args()
    try:
        report = validate_snapshot(args.snapshot, load_mapping(args.mapping))
    except SourceError as error:
        parser.exit(2, f"History preview stopped. {error}\n")
    except (OSError, sqlite3.Error, ValueError, RecursionError):
        parser.exit(2, "History preview stopped. Could not read the snapshot safely. Check the file, permissions and schema.\n")
    print(json.dumps(report, ensure_ascii=True, indent=2))
    return int(report["blockers"] > 0)


if __name__ == "__main__":
    raise SystemExit(main())
