#!/usr/bin/env python3
"""Validate the logical Supabase backup package before and after encryption."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

def fail(message, errors):
    errors.append(str(message))

def safe_path(root, relative, label, errors):
    rel = Path(str(relative))
    if rel.is_absolute() or ".." in rel.parts:
        fail(f"{label}: unsafe relative path {relative!r}", errors)
        return None
    path = (root / rel).resolve()
    if not path.is_relative_to(root.resolve()):
        fail(f"{label}: path escapes backup root: {relative!r}", errors)
        return None
    if not path.is_file() or path.is_symlink():
        fail(f"{label}: missing file or symbolic link: {relative!r}", errors)
        return None
    return path

def read_json(path, label, errors):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        fail(f"{label}: invalid JSON ({exc})", errors)
        return None

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default="backup", help="Extracted backup directory")
    parser.add_argument("--report", default="", help="Optional report output path")
    args = parser.parse_args()
    root = Path(args.root).resolve()
    errors, warnings, checks = [], [], {}
    if not root.is_dir():
        print(f"Backup root does not exist: {root}", file=sys.stderr)
        return 2

    manifest_path = safe_path(root, "MANIFEST.txt", "Backup manifest", errors)
    checks["backup_manifest"] = bool(manifest_path)
    if manifest_path and not manifest_path.read_text(encoding="utf-8").strip():
        fail("Backup manifest is empty.", errors)

    rest_path = safe_path(root, "data/REST_EXPORT_MANIFEST.json", "REST export manifest", errors)
    auth_path = safe_path(root, "data/AUTH_USERS.json", "Auth metadata export", errors)
    buckets_path = safe_path(root, "storage/STORAGE_BUCKET_MANIFEST.json", "Storage manifest", errors)
    checks["rest_export_manifest"] = bool(rest_path)
    checks["auth_metadata_export"] = bool(auth_path)
    checks["storage_bucket_manifest"] = bool(buckets_path)

    resource_count = row_count = auth_count = bucket_count = object_count = migration_count = 0
    if rest_path:
        rest = read_json(rest_path, "REST export manifest", errors)
        if isinstance(rest, dict):
            resources = rest.get("resources")
            if not isinstance(resources, list) or not resources:
                fail("REST export contains no resources; refusing an empty data backup.", errors)
            else:
                resource_count = len(resources)
                for item in resources:
                    if not isinstance(item, dict):
                        fail("REST manifest contains a malformed resource entry.", errors)
                        continue
                    data_file = safe_path(root / "data", item.get("file", ""), "REST resource", errors)
                    if data_file:
                        rows = read_json(data_file, str(item.get("resource", "REST resource")), errors)
                        if not isinstance(rows, list):
                            fail(f"REST resource {item.get('resource')!r} is not a JSON array.", errors)
                        else:
                            row_count += len(rows)
                            if len(rows) != int(item.get("rows", -1)):
                                fail(f"REST row-count mismatch for {item.get('resource')!r}.", errors)
            if rest.get("resource_count") != resource_count:
                fail("REST resource_count does not match the resource list.", errors)
        else:
            fail("REST export manifest is not a JSON object.", errors)

    if auth_path:
        auth = read_json(auth_path, "Auth metadata export", errors)
        if isinstance(auth, list):
            auth_count = len(auth)
        else:
            fail("Auth metadata export must be a JSON array.", errors)

    if buckets_path:
        buckets = read_json(buckets_path, "Storage bucket manifest", errors)
        if not isinstance(buckets, list) or not buckets:
            fail("Storage bucket manifest is empty or malformed.", errors)
        else:
            bucket_count = len(buckets)
            for bucket in buckets:
                if not isinstance(bucket, dict) or not bucket.get("id"):
                    fail("Storage manifest contains a bucket without an ID.", errors)
                    continue
                bucket_id = str(bucket["id"])
                if "/" in bucket_id or "\\" in bucket_id or bucket_id in (".", ".."):
                    fail(f"Unsafe Storage bucket ID: {bucket_id!r}", errors)
                    continue
                bucket_root = (root / "storage" / bucket_id).resolve()
                if not bucket_root.is_relative_to((root / "storage").resolve()) or not bucket_root.is_dir():
                    fail(f"Storage backup directory is missing or unsafe for bucket {bucket_id!r}.", errors)
                    continue
                files = []
                for path in bucket_root.rglob("*"):
                    if path.is_symlink():
                        fail(f"Storage backup contains a symbolic link: {path}", errors)
                        continue
                    if path.is_file():
                        files.append(path)
                actual = len(files)
                expected = int(bucket.get("objects", -1))
                if actual != expected:
                    fail(f"Storage object-count mismatch for bucket {bucket_id!r}: manifest {expected}, files {actual}.", errors)
                object_count += actual

    migration_root = root / "schema" / "migrations"
    if not migration_root.is_dir():
        fail("Archived supabase/migrations directory is missing.", errors)
    else:
        migration_count = sum(1 for path in migration_root.rglob("*.sql") if path.is_file() and not path.is_symlink())
    checks["migration_archive"] = migration_root.is_dir()

    database_root = root / "database"
    sql_names = ("roles.sql", "schema.sql", "data.sql")
    sql_files = [database_root / name for name in sql_names]
    present = [path.is_file() and not path.is_symlink() and path.stat().st_size > 0 for path in sql_files]
    database_dump_included = all(present)
    if any(present) and not database_dump_included:
        fail("PostgreSQL SQL export is incomplete; roles.sql, schema.sql and data.sql must all be present and non-empty.", errors)
    if not database_dump_included:
        auth_failure_marker = database_root / "DB_AUTHENTICATION_FAILED.txt"
        failure_marker = database_root / "DB_DUMP_FAILED.txt"
        not_configured_marker = database_root / "DB_DUMP_NOT_CONFIGURED.txt"
        if auth_failure_marker.is_file():
            warnings.append("PostgreSQL password authentication failed. Copy a fresh Supabase Session Pooler URI, verify the current database password and URL-encode reserved characters in the password.")
        elif failure_marker.is_file():
            warnings.append("PostgreSQL SQL export was attempted but failed. Review the GitHub Actions SUPABASE_DB_URL secret and backup-run logs.")
        elif not_configured_marker.is_file():
            warnings.append("PostgreSQL SQL dump is not configured. The package contains REST JSON exports and migrations, not a complete SQL schema/data export.")
        else:
            warnings.append("PostgreSQL SQL dump is not present. The package contains REST JSON exports and migrations, not a complete SQL schema/data export.")
    checks["postgresql_logical_dump"] = database_dump_included

    inventory = []
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            fail(f"Backup package contains a symbolic link: {path}", errors)
            continue
        if path.is_file() and path.name != "VALIDATION_REPORT.json":
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            inventory.append({"file": path.relative_to(root).as_posix(), "bytes": path.stat().st_size, "sha256": digest})
    payload_bytes = sum(item["bytes"] for item in inventory)

    report = {
        "format": "koroma-leone-supabase-backup-validation-v1",
        "overall_status": "fail" if errors else ("pass" if database_dump_included else "partial"),
        "created_at_utc": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
        "source_project_ref": "nclncqlgnxnijlumznnt",
        "checks": checks,
        "summary": {
            "rest_resource_count": resource_count,
            "rest_row_count": row_count,
            "auth_user_metadata_count": auth_count,
            "storage_bucket_count": bucket_count,
            "storage_object_count": object_count,
            "migration_file_count": migration_count,
            "postgresql_logical_dump_included": database_dump_included,
            "payload_file_count": len(inventory),
            "payload_bytes": payload_bytes,
        },
        "warnings": warnings,
        "errors": errors,
        "file_inventory": inventory,
    }
    output = Path(args.report).resolve() if args.report else root / "VALIDATION_REPORT.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"overall_status": report["overall_status"], "summary": report["summary"], "warnings": warnings, "errors": errors}, indent=2))
    return 0 if not errors else 1

if __name__ == "__main__":
    raise SystemExit(main())
