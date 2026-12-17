#!/usr/bin/env python3
"""Idempotently reconcile Storage bucket metadata after a local PostgreSQL SQL restore.

The PostgreSQL data.sql export is authoritative where it includes Storage buckets.
The encrypted Storage manifest fills any missing metadata rows without creating
duplicate keys. Storage object bytes are not restored by this helper.
"""
import argparse
import json
import subprocess
from pathlib import Path


def literal(value):
    if value is None:
        return "NULL"
    return "'" + str(value).replace("'", "''") + "'"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default="/tmp/recovery-package/backup")
    parser.add_argument("--database-url", required=True)
    args = parser.parse_args()

    root = Path(args.root).resolve()
    manifest_path = root / "storage" / "STORAGE_BUCKET_MANIFEST.json"
    if not manifest_path.is_file():
        raise SystemExit("Storage bucket manifest is missing.")

    buckets = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(buckets, list):
        raise SystemExit("Storage bucket manifest has an invalid format.")

    statements = ["BEGIN;"]
    seen = set()
    for bucket in buckets:
        if not isinstance(bucket, dict) or not bucket.get("id"):
            raise SystemExit("Storage manifest contains a bucket without an ID.")
        bucket_id = str(bucket["id"])
        if "/" in bucket_id or "\\" in bucket_id or bucket_id in (".", ".."):
            raise SystemExit(f"Unsafe Storage bucket ID: {bucket_id!r}")
        if bucket_id in seen:
            continue
        seen.add(bucket_id)
        name = str(bucket.get("name") or bucket_id)
        is_public = "TRUE" if bucket.get("public") is True else "FALSE"
        statements.append(
            "INSERT INTO storage.buckets (id,name,public) "
            f"VALUES ({literal(bucket_id)},{literal(name)},{is_public}) "
            "ON CONFLICT (id) DO UPDATE "
            "SET name=EXCLUDED.name, public=EXCLUDED.public;"
        )
    statements.append("COMMIT;")

    sql_path = Path("/tmp/local-recovery-storage-buckets.sql")
    sql_path.write_text("\n".join(statements) + "\n", encoding="utf-8")
    result = subprocess.run(
        ["psql", args.database_url, "-X", "-v", "ON_ERROR_STOP=1",
         "--single-transaction", "--file", str(sql_path)],
        text=True, capture_output=True
    )
    if result.returncode:
        raise SystemExit((result.stderr or result.stdout or "Storage metadata reconciliation failed").strip())

    print(f"Reconciled {len(seen)} Storage bucket metadata record(s). Object bytes are not restored by this step.")


if __name__ == "__main__":
    main()
