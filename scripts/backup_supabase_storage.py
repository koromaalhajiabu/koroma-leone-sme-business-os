#!/usr/bin/env python3
"""Back up every Supabase Storage bucket, including public and private objects."""
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

base = os.environ["SUPABASE_URL"].rstrip("/")
key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
root = Path(os.environ.get("BACKUP_STORAGE_DIR", "backup/storage"))
root.mkdir(parents=True, exist_ok=True)
headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}

def open_with_retry(request, timeout=120):
    """Retry transient DNS, connection, timeout and service errors with a bounded backoff."""
    retryable_statuses = {408, 425, 429, 500, 502, 503, 504}
    last_error = None
    for attempt in range(5):
        try:
            return urllib.request.urlopen(request, timeout=timeout)
        except urllib.error.HTTPError as exc:
            if exc.code not in retryable_statuses or attempt == 4:
                raise
            last_error = exc
            exc.close()
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as exc:
            if attempt == 4:
                raise RuntimeError(f"Supabase Storage connection failed after 5 attempts: {exc}") from exc
            last_error = exc
        delay = min(30, 2 ** attempt)
        print(f"Temporary Supabase Storage network error (attempt {attempt + 1}/5); retrying in {delay}s: {last_error}")
        time.sleep(delay)
    raise RuntimeError(f"Supabase Storage connection failed after retries: {last_error}")
def request_json(url, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, headers=headers, method="GET" if payload is None else "POST")
    try:
        with open_with_retry(req, timeout=90) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode(errors="replace")
        raise RuntimeError(f"Supabase Storage request failed ({exc.code}): {detail}") from exc

def download_object(bucket, object_path, bucket_root):
    encoded = urllib.parse.quote(object_path, safe="/")
    url = f"{base}/storage/v1/object/{urllib.parse.quote(bucket, safe='')}/{encoded}"
    req = urllib.request.Request(url, headers={"apikey": key, "Authorization": f"Bearer {key}"})
    destination = (bucket_root / object_path).resolve()
    if not destination.is_relative_to(bucket_root.resolve()):
        raise RuntimeError(f"Unsafe Storage object path rejected: {object_path!r}")
    destination.parent.mkdir(parents=True, exist_ok=True)
    try:
        with open_with_retry(req, timeout=180) as response, destination.open("wb") as output:
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                output.write(chunk)
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode(errors="replace")
        raise RuntimeError(f"Could not download {bucket}/{object_path} ({exc.code}): {detail}") from exc

def walk(bucket, bucket_root, prefix=""):
    count = 0
    offset = 0
    while True:
        rows = request_json(
            f"{base}/storage/v1/object/list/{urllib.parse.quote(bucket, safe='')}",
            {"prefix": prefix, "limit": 100, "offset": offset, "sortBy": {"column": "name", "order": "asc"}},
        )
        if not isinstance(rows, list):
            raise RuntimeError(f"Unexpected Storage listing for bucket {bucket!r}, prefix {prefix!r}: {rows!r}")
        for item in rows:
            name = item.get("name")
            if not name or name in (".", ".."):
                continue
            path = f"{prefix}/{name}" if prefix else name
            if item.get("id") is None and item.get("metadata") is None:
                count += walk(bucket, bucket_root, path)
            else:
                download_object(bucket, path, bucket_root)
                count += 1
                print(f"Backed up {bucket}/{path}")
        if len(rows) < 100:
            break
        offset += len(rows)
    return count

buckets = request_json(f"{base}/storage/v1/bucket")
if not isinstance(buckets, list) or not buckets:
    raise RuntimeError("Storage bucket listing was empty or invalid; refusing to produce an incomplete Storage backup.")
manifest = []
for item in buckets:
    bucket = item.get("id") or item.get("name")
    if not bucket:
        raise RuntimeError(f"Storage returned a bucket without an identifier: {item!r}")
    bucket_root = root / bucket
    bucket_root.mkdir(parents=True, exist_ok=True)
    count = walk(bucket, bucket_root)
    manifest.append({"id": bucket, "name": item.get("name", bucket), "public": item.get("public"), "objects": count})
    print(f"Storage backup complete: {count} object(s) from bucket {bucket!r}.")
(root / "STORAGE_BUCKET_MANIFEST.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
print(f"Storage backup complete: {len(manifest)} bucket(s), {sum(x['objects'] for x in manifest)} object(s).")
