#!/usr/bin/env python3
"""Safely initialize or validate the local Cloudflare D1 SQLite store.

Default behavior is non-destructive. A missing or completely empty local store
is initialized from migrations and business-data seed, then baseline accounts
are created using DOGAR_SEED_PASSWORD supplied by the caller. An existing
populated store is validated in place; it is never wiped or reseeded by
ordinary startup or repeated initialization.

Destructive rebuilds require both --reset and --yes and are refused when
DOGAR_ENV is production-like.
"""
from __future__ import annotations

import argparse
import glob
import hashlib
import json
import os
import pathlib
import secrets
import sqlite3
import sys
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parents[1]
D1_DIR = ROOT / ".wrangler/state/v3/d1/miniflare-D1DatabaseObject"
MIGRATIONS_DIR = ROOT / "migrations"
SEED = ROOT / "d1/seed.sql"
BASELINE_USERS = ROOT / "d1/baseline_users.json"
BASELINE_COUNTS = ROOT / "d1/baseline_counts.json"
KNOWN_DB = D1_DIR / "9ccdc94de84e8dafea3a8267d1223fc85fd224a84a5e0c467ed408cdec778d05.sqlite"
PBKDF2_ITER = 210_000

REQUIRED_TABLES = {
    "auth_users", "auth_sessions", "profiles", "user_roles", "cities",
    "visa_categories", "embassies", "medical_centers", "clients",
    "client_contacts", "demand_files", "demand_trades", "candidates",
    "trade_assignments", "transactions", "settings", "depositors",
    "document_templates", "storage_objects", "candidate_status_history",
    "candidate_checklists", "document_print_logs", "audit_log",
    "login_history", "login_attempts", "password_resets", "tenants",
    "tenant_domains", "tenant_memberships", "tenant_file_sequences",
}
COUNT_TABLES = [
    "clients", "demand_files", "demand_trades", "candidates",
    "trade_assignments", "cities", "visa_categories", "embassies",
    "medical_centers", "auth_users",
]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reset", action="store_true", help="rebuild the local store from migrations and seed")
    parser.add_argument("--yes", action="store_true", help="confirm the destructive --reset operation")
    parser.add_argument("--schema-only", action="store_true", help="initialize schema without business-data seed")
    parser.add_argument("--strict-baseline", action="store_true", help="fail if checked-in baseline row counts differ")
    return parser.parse_args()


def db_path() -> pathlib.Path:
    D1_DIR.mkdir(parents=True, exist_ok=True)
    files = sorted(pathlib.Path(p) for p in glob.glob(str(D1_DIR / "*.sqlite")))
    if len(files) > 1:
        raise RuntimeError(f"multiple local D1 files found; refusing to guess: {[str(p) for p in files]}")
    return files[0] if files else KNOWN_DB


def remove_store(path: pathlib.Path) -> None:
    for suffix in ("", "-wal", "-shm"):
        candidate = pathlib.Path(str(path) + suffix)
        if candidate.exists():
            candidate.unlink()


def table_names(con: sqlite3.Connection) -> set[str]:
    rows = con.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
    return {str(row[0]) for row in rows}


def counts(con: sqlite3.Connection) -> dict[str, int]:
    result: dict[str, int] = {}
    for table in COUNT_TABLES:
        if table in table_names(con):
            result[table] = int(con.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0])
    return result


def load_json(path: pathlib.Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def baseline_differences(actual: dict[str, int]) -> dict[str, dict[str, int]]:
    expected = load_json(BASELINE_COUNTS)
    return {
        table: {"expected": int(value), "actual": int(actual.get(table, 0))}
        for table, value in expected.items()
        if int(actual.get(table, 0)) != int(value)
    }


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), PBKDF2_ITER).hex()
    return f"pbkdf2${PBKDF2_ITER}${salt}${digest}"


def validate_password(password: str) -> None:
    if len(password) < 8 or len(password) > 200 or not any(c.isalpha() for c in password) or not any(c.isdigit() for c in password):
        raise RuntimeError("DOGAR_SEED_PASSWORD must be 8-200 characters and contain at least one letter and one number")


def ensure_baseline_users(con: sqlite3.Connection, *, password: str) -> None:
    validate_password(password)
    users = load_json(BASELINE_USERS)
    for user in users:
        existing = con.execute("SELECT id, email FROM auth_users WHERE id = ? OR email = ?", (user["id"], user["email"])).fetchall()
        conflicting = [row for row in existing if row[0] != user["id"] or row[1] != user["email"]]
        if conflicting:
            raise RuntimeError(f"baseline account conflicts with existing auth identity: {user['email']}")
        if not existing:
            con.execute(
                "INSERT INTO auth_users (id,email,password_hash,full_name,is_active,must_change_password) VALUES (?,?,?,?,1,1)",
                (user["id"], user["email"], hash_password(password), user["full_name"]),
            )
        con.execute(
            "INSERT INTO profiles (id,tenant_id,full_name,email) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET tenant_id=excluded.tenant_id,full_name=excluded.full_name,email=excluded.email",
            (user["id"], "dogar", user["full_name"], user["email"]),
        )
        con.execute(
            "INSERT INTO user_roles (id,tenant_id,user_id,role) VALUES (?,?,?,?) ON CONFLICT(user_id,role) DO UPDATE SET tenant_id=excluded.tenant_id",
            (f"baseline-role:{user['id']}:{user['role']}", "dogar", user["id"], user["role"]),
        )
        con.execute(
            "INSERT INTO tenant_memberships (id,tenant_id,user_id,role,is_active) VALUES (?,?,?,?,1) ON CONFLICT(tenant_id,user_id,role) DO UPDATE SET is_active=1",
            (f"dogar-membership:{user['id']}:{user['role']}", "dogar", user["id"], user["role"]),
        )


def apply_fresh(con: sqlite3.Connection, *, schema_only: bool, password: str | None) -> None:
    migrations = sorted(MIGRATIONS_DIR.glob("*.sql"))
    if not migrations:
        raise RuntimeError("no migration files found")
    for migration in migrations:
        con.executescript(migration.read_text(encoding="utf-8"))
        print(f"[init] applied {migration.name}")
    if not schema_only:
        if not SEED.exists():
            raise RuntimeError(f"business-data seed missing: {SEED}")
        con.executescript(SEED.read_text(encoding="utf-8"))
        print("[init] business-data seed applied")
    if password is not None:
        ensure_baseline_users(con, password=password)
    con.commit()


def validate_store(con: sqlite3.Connection, *, strict_baseline: bool) -> None:
    tables = table_names(con)
    missing = sorted(REQUIRED_TABLES - tables)
    if missing:
        raise RuntimeError(f"database is partially initialized; missing tables: {', '.join(missing)}")
    foreign_keys = con.execute("PRAGMA foreign_key_check").fetchall()
    if foreign_keys:
        raise RuntimeError(f"foreign-key integrity check failed with {len(foreign_keys)} issue(s)")
    actual = counts(con)
    differences = baseline_differences(actual)
    print(f"[init] counts: {json.dumps(actual, sort_keys=True)}")
    if differences:
        print(f"[init] baseline differences: {json.dumps(differences, sort_keys=True)}")
        if strict_baseline:
            raise RuntimeError("strict baseline count validation failed")
    users = load_json(BASELINE_USERS)
    missing_users = [u["email"] for u in users if con.execute("SELECT 1 FROM auth_users WHERE id=? AND email=?", (u["id"], u["email"])).fetchone() is None]
    if missing_users:
        raise RuntimeError(f"required baseline accounts are missing: {', '.join(missing_users)}")
    if con.execute("SELECT 1 FROM tenants WHERE id='dogar' AND status='active'").fetchone() is None:
        raise RuntimeError("required Dogar tenant is missing or inactive")
    missing_memberships = [u["email"] for u in users if con.execute("SELECT 1 FROM tenant_memberships WHERE tenant_id='dogar' AND user_id=? AND role=? AND is_active=1", (u["id"], u["role"])).fetchone() is None]
    if missing_memberships:
        raise RuntimeError(f"required Dogar tenant memberships are missing: {', '.join(missing_memberships)}")
    candidate_columns = {str(row[1]) for row in con.execute("PRAGMA table_info(candidates)").fetchall()}
    missing_candidate_columns = sorted({"embassy", "visa_form", "bataq_no"} - candidate_columns)
    if missing_candidate_columns:
        raise RuntimeError(f"reference-workflow candidate columns are missing: {', '.join(missing_candidate_columns)}")
    sequence = con.execute("SELECT next_number FROM tenant_file_sequences WHERE tenant_id='dogar'").fetchone()
    if sequence is None or int(sequence[0]) < 1:
        raise RuntimeError("Dogar tenant file-number sequence is missing or invalid")
    print("[init] schema, foreign keys, and baseline accounts validated")


def main() -> int:
    args = parse_args()
    path = db_path()
    production = os.getenv("DOGAR_ENV", "development").lower() in {"prod", "production", "staging"}
    if args.reset:
        if production:
            raise RuntimeError("refusing destructive local-D1 reset when DOGAR_ENV is production-like")
        if not args.yes:
            raise RuntimeError("--reset is destructive; repeat with --reset --yes")
        remove_store(path)
        print(f"[init] reset requested for local store {path}")

    exists = path.exists()
    password = os.getenv("DOGAR_SEED_PASSWORD")
    if not exists:
        if not args.schema_only and not password:
            raise RuntimeError("DOGAR_SEED_PASSWORD is required to initialize baseline accounts")
        con = sqlite3.connect(path)
        con.execute("PRAGMA foreign_keys = ON")
        apply_fresh(con, schema_only=args.schema_only, password=None if args.schema_only else password)
        validate_store(con, strict_baseline=args.strict_baseline)
        con.close()
        print("[init] fresh initialization complete")
        return 0

    con = sqlite3.connect(path)
    con.execute("PRAGMA foreign_keys = ON")
    tables = table_names(con)
    if not tables:
        if not args.schema_only and not password:
            raise RuntimeError("empty local store requires DOGAR_SEED_PASSWORD for baseline accounts")
        apply_fresh(con, schema_only=args.schema_only, password=None if args.schema_only else password)
        validate_store(con, strict_baseline=args.strict_baseline)
        con.close()
        print("[init] empty-store initialization complete")
        return 0

    # Existing data is never reseeded by ordinary initialization.
    validate_store(con, strict_baseline=args.strict_baseline)
    con.close()
    print("[init] existing store left unchanged")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (RuntimeError, sqlite3.Error) as exc:
        print(f"[init] ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
