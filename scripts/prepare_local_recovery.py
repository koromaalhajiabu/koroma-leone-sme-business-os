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
-- Auth managed schemas are omitted from Supabase application schema dumps.
-- Restore the complete production Auth table/column shape before importing
-- the corresponding Auth rows from database/data.sql.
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

    AUTH_COMPAT_COLUMNS = {
        'audit_log_entries': [
            ('instance_id', 'uuid'),
            ('id', 'uuid'),
            ('payload', 'json'),
            ('created_at', 'timestamptz'),
            ('ip_address', 'varchar'),
        ],
        'custom_oauth_providers': [
            ('id', 'uuid'),
            ('provider_type', 'text'),
            ('identifier', 'text'),
            ('name', 'text'),
            ('client_id', 'text'),
            ('client_secret', 'text'),
            ('acceptable_client_ids', 'text[]'),
            ('scopes', 'text[]'),
            ('pkce_enabled', 'boolean'),
            ('attribute_mapping', 'jsonb'),
            ('authorization_params', 'jsonb'),
            ('enabled', 'boolean'),
            ('email_optional', 'boolean'),
            ('issuer', 'text'),
            ('discovery_url', 'text'),
            ('skip_nonce_check', 'boolean'),
            ('cached_discovery', 'jsonb'),
            ('discovery_cached_at', 'timestamptz'),
            ('authorization_url', 'text'),
            ('token_url', 'text'),
            ('userinfo_url', 'text'),
            ('jwks_uri', 'text'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('custom_claims_allowlist', 'text[]'),
            ('client_auth_method', 'text'),
            ('client_assertion_audience', 'text'),
        ],
        'flow_state': [
            ('id', 'uuid'),
            ('user_id', 'uuid'),
            ('auth_code', 'text'),
            ('code_challenge_method', 'text'),
            ('code_challenge', 'text'),
            ('provider_type', 'text'),
            ('provider_access_token', 'text'),
            ('provider_refresh_token', 'text'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('authentication_method', 'text'),
            ('auth_code_issued_at', 'timestamptz'),
            ('invite_token', 'text'),
            ('referrer', 'text'),
            ('oauth_client_state_id', 'uuid'),
            ('linking_target_id', 'uuid'),
            ('email_optional', 'boolean'),
        ],
        'identities': [
            ('provider_id', 'text'),
            ('user_id', 'uuid'),
            ('identity_data', 'jsonb'),
            ('provider', 'text'),
            ('last_sign_in_at', 'timestamptz'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('email', 'text'),
            ('id', 'uuid'),
        ],
        'instances': [
            ('id', 'uuid'),
            ('uuid', 'uuid'),
            ('raw_base_config', 'text'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
        ],
        'mfa_amr_claims': [
            ('session_id', 'uuid'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('authentication_method', 'text'),
            ('id', 'uuid'),
        ],
        'mfa_challenges': [
            ('id', 'uuid'),
            ('factor_id', 'uuid'),
            ('created_at', 'timestamptz'),
            ('verified_at', 'timestamptz'),
            ('ip_address', 'inet'),
            ('otp_code', 'text'),
            ('web_authn_session_data', 'jsonb'),
        ],
        'mfa_factors': [
            ('id', 'uuid'),
            ('user_id', 'uuid'),
            ('friendly_name', 'text'),
            ('factor_type', 'text'),
            ('status', 'text'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('secret', 'text'),
            ('phone', 'text'),
            ('last_challenged_at', 'timestamptz'),
            ('web_authn_credential', 'jsonb'),
            ('web_authn_aaguid', 'uuid'),
            ('last_webauthn_challenge_data', 'jsonb'),
        ],
        'mfa_recovery_code_sets': [
            ('id', 'uuid'),
            ('user_id', 'uuid'),
            ('mfa_factor_id', 'uuid'),
            ('failed_verification_count', 'integer'),
            ('verification_locked_until', 'timestamptz'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
        ],
        'mfa_recovery_codes': [
            ('id', 'uuid'),
            ('mfa_recovery_code_set_id', 'uuid'),
            ('code_hash', 'text'),
            ('consumed_at', 'timestamptz'),
            ('created_at', 'timestamptz'),
        ],
        'oauth_authorizations': [
            ('id', 'uuid'),
            ('authorization_id', 'text'),
            ('client_id', 'uuid'),
            ('user_id', 'uuid'),
            ('redirect_uri', 'text'),
            ('scope', 'text'),
            ('state', 'text'),
            ('resource', 'text'),
            ('code_challenge', 'text'),
            ('code_challenge_method', 'text'),
            ('response_type', 'text'),
            ('status', 'text'),
            ('authorization_code', 'text'),
            ('created_at', 'timestamptz'),
            ('expires_at', 'timestamptz'),
            ('approved_at', 'timestamptz'),
            ('nonce', 'text'),
        ],
        'oauth_client_states': [
            ('id', 'uuid'),
            ('provider_type', 'text'),
            ('code_verifier', 'text'),
            ('created_at', 'timestamptz'),
        ],
        'oauth_clients': [
            ('id', 'uuid'),
            ('client_secret_hash', 'text'),
            ('registration_type', 'text'),
            ('redirect_uris', 'text'),
            ('grant_types', 'text'),
            ('client_name', 'text'),
            ('client_uri', 'text'),
            ('logo_uri', 'text'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('deleted_at', 'timestamptz'),
            ('client_type', 'text'),
            ('token_endpoint_auth_method', 'text'),
        ],
        'oauth_consents': [
            ('id', 'uuid'),
            ('user_id', 'uuid'),
            ('client_id', 'uuid'),
            ('scopes', 'text'),
            ('granted_at', 'timestamptz'),
            ('revoked_at', 'timestamptz'),
        ],
        'one_time_tokens': [
            ('id', 'uuid'),
            ('user_id', 'uuid'),
            ('token_type', 'text'),
            ('token_hash', 'text'),
            ('relates_to', 'text'),
            ('created_at', 'timestamp without time zone'),
            ('updated_at', 'timestamp without time zone'),
            ('expires_at', 'timestamptz'),
            ('link_token_hash', 'text'),
        ],
        'refresh_tokens': [
            ('instance_id', 'uuid'),
            ('id', 'bigint'),
            ('token', 'varchar'),
            ('user_id', 'varchar'),
            ('revoked', 'boolean'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('parent', 'varchar'),
            ('session_id', 'uuid'),
        ],
        'saml_providers': [
            ('id', 'uuid'),
            ('sso_provider_id', 'uuid'),
            ('entity_id', 'text'),
            ('metadata_xml', 'text'),
            ('metadata_url', 'text'),
            ('attribute_mapping', 'jsonb'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('name_id_format', 'text'),
            ('dedicated_scope', 'boolean'),
        ],
        'saml_relay_states': [
            ('id', 'uuid'),
            ('sso_provider_id', 'uuid'),
            ('request_id', 'text'),
            ('for_email', 'text'),
            ('redirect_to', 'text'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('flow_state_id', 'uuid'),
        ],
        'schema_migrations': [
            ('version', 'varchar'),
        ],
        'scim_tokens': [
            ('id', 'uuid'),
            ('sso_provider_id', 'uuid'),
            ('token_hash', 'text'),
            ('prefix', 'text'),
            ('created_at', 'timestamptz'),
            ('expires_at', 'timestamptz'),
            ('revoked_at', 'timestamptz'),
            ('last_used_at', 'timestamptz'),
        ],
        'scim_users': [
            ('id', 'uuid'),
            ('sso_provider_id', 'uuid'),
            ('user_id', 'uuid'),
            ('resource', 'jsonb'),
            ('user_name', 'text'),
            ('external_id', 'text'),
            ('active', 'boolean'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('deleted_at', 'timestamptz'),
        ],
        'sessions': [
            ('id', 'uuid'),
            ('user_id', 'uuid'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('factor_id', 'uuid'),
            ('aal', 'text'),
            ('not_after', 'timestamptz'),
            ('refreshed_at', 'timestamp without time zone'),
            ('user_agent', 'text'),
            ('ip', 'inet'),
            ('tag', 'text'),
            ('oauth_client_id', 'uuid'),
            ('refresh_token_hmac_key', 'text'),
            ('refresh_token_counter', 'bigint'),
            ('scopes', 'text'),
        ],
        'sso_domains': [
            ('id', 'uuid'),
            ('sso_provider_id', 'uuid'),
            ('domain', 'text'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
        ],
        'sso_providers': [
            ('id', 'uuid'),
            ('resource_id', 'text'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('disabled', 'boolean'),
        ],
        'users': [
            ('instance_id', 'uuid'),
            ('id', 'uuid'),
            ('aud', 'varchar'),
            ('role', 'varchar'),
            ('email', 'varchar'),
            ('encrypted_password', 'varchar'),
            ('email_confirmed_at', 'timestamptz'),
            ('invited_at', 'timestamptz'),
            ('confirmation_token', 'varchar'),
            ('confirmation_sent_at', 'timestamptz'),
            ('recovery_token', 'varchar'),
            ('recovery_sent_at', 'timestamptz'),
            ('email_change_token_new', 'varchar'),
            ('email_change', 'varchar'),
            ('email_change_sent_at', 'timestamptz'),
            ('last_sign_in_at', 'timestamptz'),
            ('raw_app_meta_data', 'jsonb'),
            ('raw_user_meta_data', 'jsonb'),
            ('is_super_admin', 'boolean'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('phone', 'text'),
            ('phone_confirmed_at', 'timestamptz'),
            ('phone_change', 'text'),
            ('phone_change_token', 'varchar'),
            ('phone_change_sent_at', 'timestamptz'),
            ('confirmed_at', 'timestamptz'),
            ('email_change_token_current', 'varchar'),
            ('email_change_confirm_status', 'smallint'),
            ('banned_until', 'timestamptz'),
            ('reauthentication_token', 'varchar'),
            ('reauthentication_sent_at', 'timestamptz'),
            ('is_sso_user', 'boolean'),
            ('deleted_at', 'timestamptz'),
            ('is_anonymous', 'boolean'),
        ],
        'webauthn_challenges': [
            ('id', 'uuid'),
            ('user_id', 'uuid'),
            ('challenge_type', 'text'),
            ('session_data', 'jsonb'),
            ('created_at', 'timestamptz'),
            ('expires_at', 'timestamptz'),
        ],
        'webauthn_credentials': [
            ('id', 'uuid'),
            ('user_id', 'uuid'),
            ('credential_id', 'bytea'),
            ('public_key', 'bytea'),
            ('attestation_type', 'text'),
            ('aaguid', 'uuid'),
            ('sign_count', 'bigint'),
            ('transports', 'jsonb'),
            ('backup_eligible', 'boolean'),
            ('backed_up', 'boolean'),
            ('friendly_name', 'text'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('last_used_at', 'timestamptz'),
        ],
    }

    for table, columns in AUTH_COMPAT_COLUMNS.items():
        if not table.replace("_", "").isalnum():
            raise SystemExit(f"Unsafe Auth table name in compatibility map: {table!r}")
        definitions = ", ".join(f'"{column}" {column_type}' for column, column_type in columns)
        statements.append(f'CREATE TABLE IF NOT EXISTS auth."{table}" ({definitions});')
        for column, column_type in columns:
            if not column.replace("_", "").isalnum():
                raise SystemExit(f"Unsafe Auth column name in compatibility map: {column!r}")
            statements.append(
                f'ALTER TABLE auth."{table}" ADD COLUMN IF NOT EXISTS "{column}" {column_type};'
            )

    statements.extend([
        "CREATE SEQUENCE IF NOT EXISTS auth.refresh_tokens_id_seq;",
        "ALTER TABLE auth.refresh_tokens ALTER COLUMN id SET DEFAULT nextval('auth.refresh_tokens_id_seq'::regclass);",
        "ALTER SEQUENCE auth.refresh_tokens_id_seq OWNED BY auth.refresh_tokens.id;",
    ])


    STORAGE_COMPAT_COLUMNS = {
        'bucket_lifecycle_states': [
            ('bucket_id', 'text'),
            ('generation', 'uuid'),
            ('next_run_at', 'timestamptz'),
            ('claim_id', 'uuid'),
            ('claim_until', 'timestamptz'),
            ('continuation', 'jsonb'),
            ('last_started_at', 'timestamptz'),
            ('last_completed_at', 'timestamptz'),
            ('last_success_at', 'timestamptz'),
            ('last_result', 'jsonb'),
            ('failure_count', 'integer'),
            ('last_error', 'jsonb'),
            ('updated_at', 'timestamptz'),
        ],
        'buckets': [
            ('id', 'text'),
            ('name', 'text'),
            ('owner', 'uuid'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('public', 'boolean'),
            ('avif_autodetection', 'boolean'),
            ('file_size_limit', 'bigint'),
            ('allowed_mime_types', 'text[]'),
            ('owner_id', 'text'),
            ('type', 'text'),
            ('versioning_status', 'text'),
            ('lifecycle_configuration', 'jsonb'),
            ('lifecycle_configuration_generation', 'uuid'),
        ],
        'buckets_analytics': [
            ('name', 'text'),
            ('type', 'text'),
            ('format', 'text'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('id', 'uuid'),
            ('deleted_at', 'timestamptz'),
        ],
        'buckets_vectors': [
            ('id', 'text'),
            ('type', 'text'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
        ],
        'lifecycle_abandoned_artifacts': [
            ('bucket_id', 'text'),
            ('key', 'text'),
            ('name', 'text'),
            ('version', 'text'),
            ('attempted_at', 'timestamptz'),
        ],
        'migrations': [
            ('id', 'integer'),
            ('name', 'varchar'),
            ('hash', 'varchar'),
            ('executed_at', 'timestamp without time zone'),
        ],
        'objects': [
            ('id', 'uuid'),
            ('bucket_id', 'text'),
            ('name', 'text'),
            ('owner', 'uuid'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
            ('last_accessed_at', 'timestamptz'),
            ('metadata', 'jsonb'),
            ('path_tokens', 'text[]'),
            ('version', 'text'),
            ('owner_id', 'text'),
            ('user_metadata', 'jsonb'),
            ('archived_at', 'timestamptz'),
            ('is_delete_marker', 'boolean'),
            ('is_versioned', 'boolean'),
        ],
        's3_multipart_uploads': [
            ('id', 'text'),
            ('in_progress_size', 'bigint'),
            ('upload_signature', 'text'),
            ('bucket_id', 'text'),
            ('key', 'text'),
            ('version', 'text'),
            ('owner_id', 'text'),
            ('created_at', 'timestamptz'),
            ('user_metadata', 'jsonb'),
            ('metadata', 'jsonb'),
        ],
        's3_multipart_uploads_parts': [
            ('id', 'uuid'),
            ('upload_id', 'text'),
            ('size', 'bigint'),
            ('part_number', 'integer'),
            ('bucket_id', 'text'),
            ('key', 'text'),
            ('etag', 'text'),
            ('owner_id', 'text'),
            ('version', 'text'),
            ('created_at', 'timestamptz'),
        ],
        'vector_indexes': [
            ('id', 'text'),
            ('name', 'text'),
            ('bucket_id', 'text'),
            ('data_type', 'text'),
            ('dimension', 'integer'),
            ('distance_metric', 'text'),
            ('metadata_configuration', 'jsonb'),
            ('created_at', 'timestamptz'),
            ('updated_at', 'timestamptz'),
        ],
    }

    for table, columns in STORAGE_COMPAT_COLUMNS.items():
        if not table.replace("_", "").isalnum():
            raise SystemExit(f"Unsafe Storage table name in compatibility map: {table!r}")
        definitions = ", ".join(f'"{column}" {column_type}' for column, column_type in columns)
        statements.append(f'CREATE TABLE IF NOT EXISTS storage."{table}" ({definitions});')
        for column, column_type in columns:
            if not column.replace("_", "").isalnum():
                raise SystemExit(f"Unsafe Storage column name in compatibility map: {column!r}")
            statements.append(
                f'ALTER TABLE storage."{table}" ADD COLUMN IF NOT EXISTS "{column}" {column_type};'
            )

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
