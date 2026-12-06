#!/usr/bin/env python3
"""Restore Supabase REST-exported rows into a temporary migrated PostgreSQL database."""
import argparse
import base64
import json
import subprocess
from pathlib import Path


def ident(value):
    return '"' + str(value).replace('"', '""') + '"'


def literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def run_psql(database_url, sql=None, sql_file=None):
    cmd = ["psql", database_url, "-X", "-v", "ON_ERROR_STOP=1", "-A", "-t"]
    if sql_file:
        cmd += ["--file", str(sql_file)]
    else:
        cmd += ["--command", sql or ""]
    result = subprocess.run(cmd, text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError((result.stderr or result.stdout or "psql failed").strip())
    return result.stdout.strip()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default="/tmp/recovery-package/backup")
    parser.add_argument("--database-url", required=True)
    parser.add_argument("--report", default="/tmp/local-api-restore.json")
    args = parser.parse_args()

    root = Path(args.root).resolve()
    data_root = (root / "data").resolve()
    manifest_path = data_root / "REST_EXPORT_MANIFEST.json"
    if not manifest_path.is_file():
        raise SystemExit("REST export manifest is missing.")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    resources = manifest.get("resources")
    if not isinstance(resources, list) or not resources:
        raise SystemExit("REST export manifest has no resources.")

    payloads = {}
    source_row_count = 0
    for item in resources:
        if not isinstance(item, dict):
            raise SystemExit("REST export manifest contains an invalid entry.")
        name = str(item.get("resource") or "")
        relative = Path(str(item.get("file") or ""))
        if not name or relative.is_absolute() or ".." in relative.parts:
            raise SystemExit("REST export contains an unsafe resource name or path.")
        path = (data_root / relative).resolve()
        if not path.is_relative_to(data_root) or not path.is_file() or path.is_symlink():
            raise SystemExit(f"REST resource file is missing or unsafe: {relative}")
        rows = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(rows, list) or len(rows) != int(item.get("rows", -1)):
            raise SystemExit(f"REST row count or format mismatch for resource {name!r}.")
        if name in payloads:
            raise SystemExit(f"Duplicate REST resource {name!r}.")
        payloads[name] = rows
        source_row_count += len(rows)

    resource_names = sorted(payloads)
    array_value = "ARRAY[" + ",".join(literal(name) for name in resource_names) + "]::text[]"
    relation_sql = f"""
SELECT COALESCE(json_agg(json_build_object(
  'name', c.relname,
  'kind', c.relkind,
  'columns', COALESCE((
    SELECT json_agg(a.attname ORDER BY a.attnum)
    FROM pg_attribute a
    WHERE a.attrelid = c.oid
      AND a.attnum > 0
      AND NOT a.attisdropped
      AND a.attgenerated = ''
  ), '[]'::json),
  'identity_always', EXISTS (
    SELECT 1 FROM pg_attribute a
    WHERE a.attrelid = c.oid
      AND a.attnum > 0
      AND NOT a.attisdropped
      AND a.attidentity = 'a'
  )
)), '[]'::json)::text
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r','p','v','m')
  AND c.relname = ANY({array_value});
"""
    relations = json.loads(run_psql(args.database_url, relation_sql) or "[]")
    relation_map = {row["name"]: row for row in relations}

    missing = []
    derived = []
    importable = {}
    for name, rows in payloads.items():
        if not rows:
            continue
        relation = relation_map.get(name)
        if relation is None:
            missing.append(name)
        elif relation["kind"] not in ("r", "p") or not relation.get("columns"):
            derived.append(name)
        else:
            importable[name] = (rows, relation["columns"], bool(relation.get("identity_always")))
    if missing:
        raise SystemExit("Non-empty REST resources have no migrated public relation: " + ", ".join(sorted(missing)[:30]))
    if not importable:
        raise SystemExit("No non-empty REST resources matched migrated public tables.")

    sql_parts = [
        "BEGIN;",
        "SET LOCAL session_replication_role = replica;"
    ]
    for name in sorted(importable):
        rows, columns, identity_always = importable[name]
        encoded = base64.b64encode(
            json.dumps(rows, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        ).decode("ascii")
        target = "public." + ident(name)
        col_list = ", ".join(ident(col) for col in columns)
        select_list = ", ".join("r." + ident(col) for col in columns)
        overriding = " OVERRIDING SYSTEM VALUE" if identity_always else ""
        sql_parts.append(
            f"INSERT INTO {target} ({col_list}){overriding} "
            f"SELECT {select_list} FROM jsonb_populate_recordset(NULL::{target}, "
            f"convert_from(decode('{encoded}', 'base64'), 'UTF8')::jsonb) AS r "
            "ON CONFLICT DO NOTHING;"
        )
    sql_parts.append("COMMIT;")
    sql_file = Path("/tmp/local-api-restore.sql")
    sql_file.write_text("\n\n".join(sql_parts) + "\n", encoding="utf-8")
    psql_output = run_psql(args.database_url, sql_file=sql_file)

    inserted = 0
    for line in psql_output.splitlines():
        if line.startswith("INSERT 0 "):
            try:
                inserted += int(line.split()[-1])
            except (ValueError, IndexError):
                pass
    if inserted <= 0:
        raise SystemExit("REST restore completed but inserted no rows; refusing to mark the drill successful.")

    report = {
        "overall_status": "pass",
        "source_resource_count": len(resources),
        "source_row_count": source_row_count,
        "imported_table_resource_count": len(importable),
        "inserted_row_count": inserted,
        "derived_resource_count": len(derived),
        "derived_resources_skipped": sorted(derived),
        "foreign_key_checks": "constraints and data will be checked by the workflow after import"
    }
    Path(args.report).write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
