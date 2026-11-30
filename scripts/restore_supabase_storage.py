#!/usr/bin/env python3
"""Restore all backed-up Supabase Storage buckets without overwriting objects.

Run only against a verified recovery project. Bucket configuration and policies
must be recreated separately from reviewed SQL/configuration before restoring.
"""
import json
import mimetypes
import os
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

base = os.environ["SUPABASE_URL"].rstrip("/")
key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
root = Path(os.environ.get("BACKUP_STORAGE_DIR", "backup/storage"))
manifest_path = root / "STORAGE_BUCKET_MANIFEST.json"
if not manifest_path.is_file():
    raise SystemExit(f"Storage bucket manifest not found: {manifest_path}")
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
headers = {"apikey": key, "Authorization": f"Bearer {key}", "x-upsert": "false"}
restored = 0

for bucket_info in manifest:
    bucket = bucket_info["id"]
    bucket_root = (root / bucket).resolve()
    if not bucket_root.is_dir():
        raise SystemExit(f"Storage backup folder not found for bucket: {bucket}")
    files = sorted(p for p in bucket_root.rglob("*") if p.is_file())
    for path in files:
        object_path = path.relative_to(bucket_root).as_posix()
        encoded = urllib.parse.quote(object_path, safe="/")
        url = f"{base}/storage/v1/object/{urllib.parse.quote(bucket, safe='')}/{encoded}"
        mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        req_headers = dict(headers, **{"Content-Type": mime})
        req = urllib.request.Request(url, data=path.read_bytes(), headers=req_headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=180) as response:
                response.read()
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode(errors="replace")
            raise SystemExit(
                f"Restore stopped at {bucket}/{object_path} ({exc.code}): {detail}. "
                "No existing objects are overwritten; inspect the recovery bucket before retrying."
            ) from exc
        restored += 1
        print(f"Restored {restored}: {bucket}/{object_path}")
    print(f"Restored {len(files)} object(s) into bucket {bucket!r}.")
print(f"Storage restore complete: {restored} object(s) across {len(manifest)} bucket(s).")
