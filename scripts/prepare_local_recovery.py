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
CREATE TABLE IF NOT EXISTS auth.custom_oauth_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_type text NOT NULL CHECK (provider_type IN ('oauth2','oidc')),
  identifier text NOT NULL UNIQUE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  client_id text NOT NULL CHECK (char_length(client_id) BETWEEN 1 AND 512),
  client_secret text NOT NULL,
  acceptable_client_ids text[] NOT NULL DEFAULT '{}'::text[],
  scopes text[] NOT NULL DEFAULT '{}'::text[],
  pkce_enabled boolean NOT NULL DEFAULT true,
  attribute_mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
  authorization_params jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  email_optional boolean NOT NULL DEFAULT false,
  issuer text,
  discovery_url text,
  skip_nonce_check boolean NOT NULL DEFAULT false,
  cached_discovery jsonb,
  discovery_cached_at timestamptz,
  authorization_url text,
  token_url text,
  userinfo_url text,
  jwks_uri text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  custom_claims_allowlist text[] NOT NULL DEFAULT '{}'::text[],
  client_auth_method text NOT NULL DEFAULT 'client_secret',
  client_assertion_audience text,
  CHECK (provider_type <> 'oauth2' OR (authorization_url IS NOT NULL AND token_url IS NOT NULL AND userinfo_url IS NOT NULL)),
  CHECK (provider_type <> 'oidc' OR issuer IS NOT NULL),
  CHECK (issuer IS NULL OR issuer LIKE 'https://%'),
  CHECK (discovery_url IS NULL OR discovery_url LIKE 'https://%'),
  CHECK (authorization_url IS NULL OR authorization_url LIKE 'https://%'),
  CHECK (token_url IS NULL OR token_url LIKE 'https://%'),
  CHECK (userinfo_url IS NULL OR userinfo_url LIKE 'https://%'),
  CHECK (jwks_uri IS NULL OR jwks_uri LIKE 'https://%')
);
CREATE INDEX IF NOT EXISTS custom_oauth_providers_created_at_idx ON auth.custom_oauth_providers(created_at);
CREATE INDEX IF NOT EXISTS custom_oauth_providers_enabled_idx ON auth.custom_oauth_providers(enabled);
CREATE INDEX IF NOT EXISTS custom_oauth_providers_identifier_idx ON auth.custom_oauth_providers(identifier);
CREATE INDEX IF NOT EXISTS custom_oauth_providers_provider_type_idx ON auth.custom_oauth_providers(provider_type);
""",
        """
-- Match the production Auth audit table export in the disposable recovery target.
-- The Supabase postgres container may not yet include this Auth-managed column.
ALTER TABLE auth.audit_log_entries
  ADD COLUMN IF NOT EXISTS ip_address varchar;
""",
        """
-- Supabase Auth schema compatibility for managed tables introduced after
-- the pinned disposable Postgres image. These are empty schema stubs only;
-- the PostgreSQL data.sql export remains the source of truth for their rows.
CREATE TABLE IF NOT EXISTS auth.flow_state (
  id uuid, user_id uuid, auth_code text, code_challenge_method text,
  code_challenge text, provider_type text, provider_access_token text,
  provider_refresh_token text, created_at timestamptz, updated_at timestamptz,
  authentication_method text, auth_code_issued_at timestamptz,
  invite_token text, referrer text, oauth_client_state_id uuid,
  linking_target_id uuid, email_optional boolean
);
ALTER TABLE auth.flow_state
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS auth_code text,
  ADD COLUMN IF NOT EXISTS code_challenge_method text,
  ADD COLUMN IF NOT EXISTS code_challenge text,
  ADD COLUMN IF NOT EXISTS provider_type text,
  ADD COLUMN IF NOT EXISTS provider_access_token text,
  ADD COLUMN IF NOT EXISTS provider_refresh_token text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS authentication_method text,
  ADD COLUMN IF NOT EXISTS auth_code_issued_at timestamptz,
  ADD COLUMN IF NOT EXISTS invite_token text,
  ADD COLUMN IF NOT EXISTS referrer text,
  ADD COLUMN IF NOT EXISTS oauth_client_state_id uuid,
  ADD COLUMN IF NOT EXISTS linking_target_id uuid,
  ADD COLUMN IF NOT EXISTS email_optional boolean;

CREATE TABLE IF NOT EXISTS auth.oauth_authorizations (
  id uuid, authorization_id text, client_id uuid, user_id uuid,
  redirect_uri text, scope text, state text, resource text,
  code_challenge text, code_challenge_method text, response_type text,
  status text, authorization_code text, created_at timestamptz,
  expires_at timestamptz, approved_at timestamptz, nonce text
);
ALTER TABLE auth.oauth_authorizations
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS authorization_id text,
  ADD COLUMN IF NOT EXISTS client_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS redirect_uri text,
  ADD COLUMN IF NOT EXISTS scope text,
  ADD COLUMN IF NOT EXISTS state text,
  ADD COLUMN IF NOT EXISTS resource text,
  ADD COLUMN IF NOT EXISTS code_challenge text,
  ADD COLUMN IF NOT EXISTS code_challenge_method text,
  ADD COLUMN IF NOT EXISTS response_type text,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS authorization_code text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS nonce text;

CREATE TABLE IF NOT EXISTS auth.oauth_client_states (
  id uuid, provider_type text, code_verifier text, created_at timestamptz
);
ALTER TABLE auth.oauth_client_states
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS provider_type text,
  ADD COLUMN IF NOT EXISTS code_verifier text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz;

CREATE TABLE IF NOT EXISTS auth.oauth_clients (
  id uuid, client_secret_hash text, registration_type text,
  redirect_uris text, grant_types text, client_name text, client_uri text,
  logo_uri text, created_at timestamptz, updated_at timestamptz,
  deleted_at timestamptz, client_type text, token_endpoint_auth_method text
);
ALTER TABLE auth.oauth_clients
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS client_secret_hash text,
  ADD COLUMN IF NOT EXISTS registration_type text,
  ADD COLUMN IF NOT EXISTS redirect_uris text,
  ADD COLUMN IF NOT EXISTS grant_types text,
  ADD COLUMN IF NOT EXISTS client_name text,
  ADD COLUMN IF NOT EXISTS client_uri text,
  ADD COLUMN IF NOT EXISTS logo_uri text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS client_type text,
  ADD COLUMN IF NOT EXISTS token_endpoint_auth_method text;

CREATE TABLE IF NOT EXISTS auth.oauth_consents (
  id uuid, user_id uuid, client_id uuid, scopes text,
  granted_at timestamptz, revoked_at timestamptz
);
ALTER TABLE auth.oauth_consents
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS client_id uuid,
  ADD COLUMN IF NOT EXISTS scopes text,
  ADD COLUMN IF NOT EXISTS granted_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz;

CREATE TABLE IF NOT EXISTS auth.one_time_tokens (
  id uuid, user_id uuid, token_type text, token_hash text, relates_to text,
  created_at timestamp without time zone, updated_at timestamp without time zone,
  expires_at timestamptz, link_token_hash text
);
ALTER TABLE auth.one_time_tokens
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS token_type text,
  ADD COLUMN IF NOT EXISTS token_hash text,
  ADD COLUMN IF NOT EXISTS relates_to text,
  ADD COLUMN IF NOT EXISTS created_at timestamp without time zone,
  ADD COLUMN IF NOT EXISTS updated_at timestamp without time zone,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS link_token_hash text;

CREATE TABLE IF NOT EXISTS auth.scim_tokens (
  id uuid, sso_provider_id uuid, token_hash text, prefix text,
  created_at timestamptz, expires_at timestamptz, revoked_at timestamptz,
  last_used_at timestamptz
);
ALTER TABLE auth.scim_tokens
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS sso_provider_id uuid,
  ADD COLUMN IF NOT EXISTS token_hash text,
  ADD COLUMN IF NOT EXISTS prefix text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_used_at timestamptz;

CREATE TABLE IF NOT EXISTS auth.scim_users (
  id uuid, sso_provider_id uuid, user_id uuid, resource jsonb,
  user_name text, external_id text, active boolean,
  created_at timestamptz, updated_at timestamptz, deleted_at timestamptz
);
ALTER TABLE auth.scim_users
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS sso_provider_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS resource jsonb,
  ADD COLUMN IF NOT EXISTS user_name text,
  ADD COLUMN IF NOT EXISTS external_id text,
  ADD COLUMN IF NOT EXISTS active boolean,
  ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE TABLE IF NOT EXISTS auth.webauthn_challenges (
  id uuid, user_id uuid, challenge_type text, session_data jsonb,
  created_at timestamptz, expires_at timestamptz
);
ALTER TABLE auth.webauthn_challenges
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS challenge_type text,
  ADD COLUMN IF NOT EXISTS session_data jsonb,
  ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

CREATE TABLE IF NOT EXISTS auth.webauthn_credentials (
  id uuid, user_id uuid, credential_id bytea, public_key bytea,
  attestation_type text, aaguid uuid, sign_count bigint, transports jsonb,
  backup_eligible boolean, backed_up boolean, friendly_name text,
  created_at timestamptz, updated_at timestamptz, last_used_at timestamptz
);
ALTER TABLE auth.webauthn_credentials
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS credential_id bytea,
  ADD COLUMN IF NOT EXISTS public_key bytea,
  ADD COLUMN IF NOT EXISTS attestation_type text,
  ADD COLUMN IF NOT EXISTS aaguid uuid,
  ADD COLUMN IF NOT EXISTS sign_count bigint,
  ADD COLUMN IF NOT EXISTS transports jsonb,
  ADD COLUMN IF NOT EXISTS backup_eligible boolean,
  ADD COLUMN IF NOT EXISTS backed_up boolean,
  ADD COLUMN IF NOT EXISTS friendly_name text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_used_at timestamptz;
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

    # Validate the Auth and Storage manifests, but do not pre-seed their rows here.
    # The PostgreSQL logical data.sql export is the single source of truth for Auth
    # user records. Pre-seeding user IDs creates duplicate primary keys during COPY.
    valid_user_ids = set()
    for user in users:
        if not isinstance(user, dict) or not user.get("id"):
            raise SystemExit("Auth export contains a user without an ID.")
        try:
            user_id = str(uuid.UUID(str(user["id"])))
        except ValueError as exc:
            raise SystemExit(f"Auth export contains an invalid user UUID: {user.get('id')!r}") from exc
        valid_user_ids.add(user_id)

    # Storage bucket rows are reconciled after the SQL data restore with an
    # idempotent upsert, so a bucket already present in data.sql is not duplicated.
    seen_buckets = set()
    for bucket in buckets:
        if not isinstance(bucket, dict) or not bucket.get("id"):
            raise SystemExit("Storage manifest contains a bucket without an ID.")
        bucket_id = str(bucket["id"])
        if "/" in bucket_id or "\\" in bucket_id or bucket_id in (".",".."):
            raise SystemExit(f"Unsafe Storage bucket ID: {bucket_id!r}")
        seen_buckets.add(bucket_id)

    statements.append("-- Auth user rows are restored from the PostgreSQL logical data.sql export.")
    statements.append("-- Storage bucket rows are reconciled after the SQL import from the encrypted manifest.")
    output = Path(args.output).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text("\n\n".join(statements) + "\n", encoding="utf-8")
    print(f"Prepared temporary Supabase compatibility schema; validated Auth users: {len(valid_user_ids)}, Storage buckets: {len(seen_buckets)}. No Auth or Storage rows were pre-seeded.")


if __name__ == "__main__":
    main()
