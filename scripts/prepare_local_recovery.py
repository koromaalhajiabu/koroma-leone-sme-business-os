#!/usr/bin/env python3
"""Prepare minimal Supabase-managed schema stubs for an isolated local SQL restore.

This is only a compatibility layer for the temporary PostgreSQL recovery drill.
It does not recreate Auth credentials, MFA, sessions, Storage objects, or project settings.
"""
import argparse
import json
import uuid
from pathlib import Path


def literal(value):
    if value is None:
        return "NULL"
    return "'" + str(value).replace("'", "''") + "'"


def jsonb_literal(value):
    if value is None:
        return "'{}'::jsonb"
    return literal(json.dumps(value, separators=(",", ":"), ensure_ascii=False)) + "::jsonb"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default="/tmp/recovery-package/backup")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    root = Path(args.root).resolve()
    users_path = root / "data" / "AUTH_USERS.json"
    buckets_path = root / "storage" / "STORAGE_BUCKET_MANIFEST.json"
    if not users_path.is_file() or not buckets_path.is_file():
        raise SystemExit("Auth user metadata or Storage bucket manifest is missing.")

    users = json.loads(users_path.read_text(encoding="utf-8"))
    buckets = json.loads(buckets_path.read_text(encoding="utf-8"))
    if not isinstance(users, list) or not isinstance(buckets, list):
        raise SystemExit("Auth user metadata or Storage bucket manifest has an invalid format.")

    statements = [
        "-- Temporary Supabase-managed schema compatibility objects for local restore only.",
        "CREATE SCHEMA IF NOT EXISTS auth;",
        "CREATE SCHEMA IF NOT EXISTS storage;",
        "CREATE SCHEMA IF NOT EXISTS extensions;",
        """
CREATE TABLE IF NOT EXISTS auth.users (
  instance_id uuid,
  id uuid PRIMARY KEY,
  aud varchar(255),
  role varchar(255),
  email varchar(255),
  encrypted_password varchar(255),
  email_confirmed_at timestamptz,
  invited_at timestamptz,
  confirmation_token varchar(255),
  confirmation_sent_at timestamptz,
  recovery_token varchar(255),
  recovery_sent_at timestamptz,
  email_change_token_new varchar(255),
  email_change varchar(255),
  email_change_sent_at timestamptz,
  last_sign_in_at timestamptz,
  raw_app_meta_data jsonb,
  raw_user_meta_data jsonb,
  is_super_admin boolean,
  created_at timestamptz,
  updated_at timestamptz,
  phone text,
  phone_confirmed_at timestamptz,
  phone_change text,
  phone_change_token text,
  phone_change_sent_at timestamptz,
  confirmed_at timestamptz,
  email_change_token_current text,
  email_change_confirm_status smallint,
  banned_until timestamptz,
  reauthentication_token text,
  reauthentication_sent_at timestamptz,
  is_sso_user boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  is_anonymous boolean NOT NULL DEFAULT false
);""",
        """
-- The Supabase PostgreSQL service image may already contain auth.users,
-- so CREATE TABLE IF NOT EXISTS alone does not add columns that were introduced
-- in newer Auth schema versions. Add every column referenced by the current
-- production logical data export before psql imports auth.users rows.
ALTER TABLE auth.users
  ADD COLUMN IF NOT EXISTS instance_id uuid,
  ADD COLUMN IF NOT EXISTS aud varchar(255),
  ADD COLUMN IF NOT EXISTS role varchar(255),
  ADD COLUMN IF NOT EXISTS email varchar(255),
  ADD COLUMN IF NOT EXISTS encrypted_password varchar(255),
  ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS invited_at timestamptz,
  ADD COLUMN IF NOT EXISTS confirmation_token varchar(255),
  ADD COLUMN IF NOT EXISTS confirmation_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS recovery_token varchar(255),
  ADD COLUMN IF NOT EXISTS recovery_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS email_change_token_new varchar(255),
  ADD COLUMN IF NOT EXISTS email_change varchar(255),
  ADD COLUMN IF NOT EXISTS email_change_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_sign_in_at timestamptz,
  ADD COLUMN IF NOT EXISTS raw_app_meta_data jsonb,
  ADD COLUMN IF NOT EXISTS raw_user_meta_data jsonb,
  ADD COLUMN IF NOT EXISTS is_super_admin boolean,
  ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS phone_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS phone_change text,
  ADD COLUMN IF NOT EXISTS phone_change_token text,
  ADD COLUMN IF NOT EXISTS phone_change_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS email_change_token_current text,
  ADD COLUMN IF NOT EXISTS email_change_confirm_status smallint,
  ADD COLUMN IF NOT EXISTS banned_until timestamptz,
  ADD COLUMN IF NOT EXISTS reauthentication_token text,
  ADD COLUMN IF NOT EXISTS reauthentication_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_sso_user boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_anonymous boolean NOT NULL DEFAULT false;
""",
        """
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid LANGUAGE sql STABLE
AS $fn$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), ''),
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb->>'sub'
  )::uuid;
$fn$;""",
        """
CREATE OR REPLACE FUNCTION auth.role()
RETURNS text LANGUAGE sql STABLE
AS $fn$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb->>'role'
  );
$fn$;""",
        """
CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS jsonb LANGUAGE sql STABLE
AS $fn$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb,
    '{}'::jsonb
  );
$fn$;""",
        """
CREATE OR REPLACE FUNCTION auth.email()
RETURNS text LANGUAGE sql STABLE
AS $fn$
  SELECT NULLIF(current_setting('request.jwt.claim.email', true), '');
$fn$;""",
        """
CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL,
  owner uuid,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  public boolean DEFAULT false,
  avif_autodetection boolean DEFAULT false,
  file_size_limit bigint,
  allowed_mime_types text[],
  owner_id text
);""",
        """
CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text,
  name text,
  owner uuid,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  last_accessed_at timestamptz,
  metadata jsonb,
  path_tokens text[],
  version text,
  owner_id text
);""",
        """
CREATE OR REPLACE FUNCTION storage.foldername(object_name text)
RETURNS text[] LANGUAGE sql IMMUTABLE
AS $fn$
  SELECT CASE
    WHEN strpos(object_name, '/') = 0 THEN ARRAY[]::text[]
    ELSE string_to_array(regexp_replace(object_name, '/[^/]*$', ''), '/')
  END;
$fn$;""",
        "GRANT USAGE ON SCHEMA auth, storage TO PUBLIC;",
        "GRANT SELECT ON auth.users, storage.buckets, storage.objects TO PUBLIC;",
    ]

    valid_users = []
    seen = set()
    for user in users:
        if not isinstance(user, dict) or not user.get("id"):
            raise SystemExit("Auth export contains a user without an ID.")
        try:
            user_id = str(uuid.UUID(str(user["id"])))
        except ValueError as exc:
            raise SystemExit(f"Auth export contains an invalid user UUID: {user.get('id')!r}") from exc
        if user_id in seen:
            continue
        seen.add(user_id)
        valid_users.append((user_id, user))

    statements.append("-- Seed only Auth user identifiers and non-secret profile metadata needed by foreign keys.")
    for user_id, user in valid_users:
        statements.append(
            "INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) "
            f"VALUES ({literal(user_id)}::uuid, {literal(user.get('email'))}, "
            f"{jsonb_literal(user.get('app_metadata'))}, {jsonb_literal(user.get('user_metadata'))}, "
            f"{literal(user.get('created_at'))}::timestamptz, {literal(user.get('updated_at'))}::timestamptz) "
            "ON CONFLICT (id) DO NOTHING;"
        )

    statements.append("-- Seed Storage bucket metadata only; object bytes remain in the encrypted backup.")
    seen_buckets = set()
    for bucket in buckets:
        if not isinstance(bucket, dict) or not bucket.get("id"):
            raise SystemExit("Storage manifest contains a bucket without an ID.")
        bucket_id = str(bucket["id"])
        if bucket_id in seen_buckets:
            continue
        seen_buckets.add(bucket_id)
        public_value = "TRUE" if bucket.get("public") is True else "FALSE"
        name = bucket.get("name") or bucket_id
        statements.append(
            "INSERT INTO storage.buckets (id, name, public) "
            f"VALUES ({literal(bucket_id)}, {literal(name)}, {public_value}) "
            "ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, public = EXCLUDED.public;"
        )

    output = Path(args.output).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text("\n\n".join(statements) + "\n", encoding="utf-8")
    print(f"Prepared temporary Supabase compatibility schema; Auth IDs: {len(valid_users)}, Storage buckets: {len(seen_buckets)}.")


if __name__ == "__main__":
    main()
