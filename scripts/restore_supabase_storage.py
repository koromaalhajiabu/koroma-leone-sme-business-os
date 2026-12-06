#!/usr/bin/env python3
"""Restore backed-up Storage objects into a verified, isolated Supabase project.

The guarded recovery-drill mode refuses the production project, refuses a
project-ref/URL mismatch, refuses non-empty destination buckets, creates only
missing buckets, never upserts, and verifies every uploaded object by download.
"""
import argparse
import hashlib
import json
import mimetypes
import os
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

SOURCE_PROJECT_REF = "nclncqlgnxnijlumznnt"

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--target-project-ref")
    parser.add_argument("--source-project-ref")
    parser.add_argument("--create-missing-buckets", action="store_true")
    parser.add_argument("--verify-downloads", action="store_true")
    args = parser.parse_args()

    base = os.environ["SUPABASE_URL"].rstrip("/")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    root = Path(os.environ.get("BACKUP_STORAGE_DIR", "backup/storage")).resolve()
    manifest_path = root / "STORAGE_BUCKET_MANIFEST.json"
    if not manifest_path.is_file():
        raise SystemExit(f"Storage bucket manifest not found: {manifest_path}")

    guarded = bool(args.target_project_ref or args.source_project_ref or args.create_missing_buckets or args.verify_downloads)
    if guarded:
        if not (args.target_project_ref and args.source_project_ref and args.create_missing_buckets and args.verify_downloads):
            raise SystemExit("Guarded mode requires --target-project-ref, --source-project-ref, --create-missing-buckets and --verify-downloads together.")
        if args.source_project_ref != SOURCE_PROJECT_REF:
            raise SystemExit("Source project reference does not match the expected production project.")
        if args.target_project_ref == args.source_project_ref:
            raise SystemExit("Refusing to restore Storage into the production project.")
        parsed = urlparse(base)
        expected_host = f"{args.target_project_ref}.supabase.co"
        if parsed.scheme != "https" or parsed.hostname != expected_host:
            raise SystemExit("Recovery URL must be HTTPS and must exactly match the supplied recovery project reference.")
        if not args.target_project_ref.replace("-", "").isalnum():
            raise SystemExit("Recovery project reference contains invalid characters.")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(manifest, list) or not manifest:
        raise SystemExit("Storage bucket manifest is empty or malformed.")

    headers = {"apikey": key, "Authorization": f"Bearer {key}"}
    def request_json(url, payload=None, method=None):
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        request_headers = dict(headers)
        if payload is not None:
            request_headers["Content-Type"] = "application/json"
        req = urllib.request.Request(url, data=data, headers=request_headers, method=method or ("GET" if payload is None else "POST"))
        try:
            with urllib.request.urlopen(req, timeout=90) as response:
                body = response.read()
                return json.loads(body.decode("utf-8")) if body else None
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode(errors="replace")
            raise RuntimeError(f"Storage API request failed ({exc.code}) at {url.split('?')[0]}: {detail}") from exc

    def list_bucket_objects(bucket):
        url = f"{base}/storage/v1/object/list/{urllib.parse.quote(bucket, safe='')}"
        rows = request_json(url, {"prefix": "", "limit": 1, "offset": 0, "sortBy": {"column": "name", "order": "asc"}})
        if not isinstance(rows, list):
            raise RuntimeError(f"Unexpected object listing for bucket {bucket!r}.")
        return rows

    existing = request_json(f"{base}/storage/v1/bucket")
    if not isinstance(existing, list):
        raise SystemExit("Recovery project did not return a valid Storage bucket list.")
    existing_by_id = {str(item.get("id") or item.get("name")): item for item in existing}

    restored = 0
    verified = 0
    for bucket_info in manifest:
        if not isinstance(bucket_info, dict) or not bucket_info.get("id"):
            raise SystemExit("Storage backup manifest contains an invalid bucket entry.")
        bucket = str(bucket_info["id"])
        if "/" in bucket or "\\" in bucket or bucket in (".", ".."):
            raise SystemExit(f"Unsafe bucket identifier rejected: {bucket!r}")
        bucket_root = (root / bucket).resolve()
        if not bucket_root.is_relative_to(root) or not bucket_root.is_dir():
            raise SystemExit(f"Storage backup folder missing or unsafe for bucket {bucket!r}.")

        current = existing_by_id.get(bucket)
        expected_public = bool(bucket_info.get("public"))
        if current is None:
            if not guarded:
                raise SystemExit(f"Bucket {bucket!r} does not exist. Create it manually before running the legacy restore.")
            request_json(f"{base}/storage/v1/bucket", {"id": bucket, "name": str(bucket_info.get("name") or bucket), "public": expected_public}, "POST")
            refreshed = request_json(f"{base}/storage/v1/bucket")
            existing_by_id = {str(item.get("id") or item.get("name")): item for item in refreshed}
            current = existing_by_id.get(bucket)
            if current is None:
                raise SystemExit(f"Bucket {bucket!r} creation could not be verified.")
        elif bool(current.get("public")) != expected_public:
            raise SystemExit(f"Bucket {bucket!r} has a different public/private setting in the recovery project. Resolve this manually; no objects were uploaded to this bucket.")

        if guarded:
            remote_rows = list_bucket_objects(bucket)
            if remote_rows:
                raise SystemExit(f"Recovery bucket {bucket!r} is not empty. Refusing to merge or overwrite any existing object.")

        files = sorted(path for path in bucket_root.rglob("*") if path.is_file())
        for path in files:
            if path.is_symlink():
                raise SystemExit(f"Symbolic link rejected in Storage backup: {path}")
            object_path = path.relative_to(bucket_root).as_posix()
            if object_path.startswith("/") or ".." in Path(object_path).parts:
                raise SystemExit(f"Unsafe object path rejected: {object_path!r}")
            encoded = urllib.parse.quote(object_path, safe="/")
            url = f"{base}/storage/v1/object/{urllib.parse.quote(bucket, safe='')}/{encoded}"
            mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            upload_headers = dict(headers, **{"Content-Type": mime, "x-upsert": "false"})
            req = urllib.request.Request(url, data=path.read_bytes(), headers=upload_headers, method="POST")
            try:
                with urllib.request.urlopen(req, timeout=180) as response:
                    response.read()
            except urllib.error.HTTPError as exc:
                detail = exc.read().decode(errors="replace")
                raise SystemExit(f"Restore stopped at {bucket}/{object_path} ({exc.code}): {detail}. Existing objects are never overwritten.") from exc
            restored += 1
            print(f"Uploaded {restored}: {bucket}/{object_path}")

            if guarded:
                get_req = urllib.request.Request(url, headers=headers, method="GET")
                try:
                    with urllib.request.urlopen(get_req, timeout=180) as response:
                        remote_digest = hashlib.sha256(response.read()).hexdigest()
                except urllib.error.HTTPError as exc:
                    raise SystemExit(f"Read-after-write verification failed for {bucket}/{object_path}: HTTP {exc.code}.") from exc
                local_digest = hashlib.sha256(path.read_bytes()).hexdigest()
                if remote_digest != local_digest:
                    raise SystemExit(f"Checksum mismatch after restore for {bucket}/{object_path}.")
                verified += 1
                print(f"Verified {verified}: {bucket}/{object_path}")

        print(f"Bucket {bucket!r}: {len(files)} object(s) restored.")
    print(f"Storage restore complete: {restored} object(s) across {len(manifest)} bucket(s).")
    if guarded:
        print(f"Recovery target {args.target_project_ref} verified; {verified}/{restored} restored object(s) passed SHA-256 read-after-write checks.")

if __name__ == "__main__":
    main()
