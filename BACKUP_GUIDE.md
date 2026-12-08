# Koroma Leone Tech SME Business OS — backup validation and recovery

## What the scheduled backup contains

The GitHub Actions workflow at .github/workflows/supabase-backup.yml runs manually or daily at 02:30 UTC. It creates an encrypted recovery package containing:

- Every readable public REST resource exposed by the Supabase PostgREST OpenAPI document, paginated as JSON.
- Auth user metadata returned by the Auth Admin API. This is not a complete Auth backup: passwords, MFA secrets, active sessions, provider secrets and all Auth/project configuration are not included.
- Every Supabase Storage bucket and its objects, including the bucket ID, public/private flag and object count.
- Repository SQL migrations and this recovery guide.
- Optional PostgreSQL logical SQL exports (roles.sql, schema.sql, data.sql) when the SUPABASE_DB_URL GitHub Actions secret is configured.

The package is checked before encryption. The workflow verifies the encrypted file's SHA-256 checksum and HMAC, decrypts it again in the runner, checks the archive, extracts it into a temporary directory and re-runs the package validator before artifact upload. Only the encrypted archive and its checksum/HMAC sidecars are uploaded.

GitHub Actions artifacts are retained for **90 days**. Download successful artifacts periodically and keep encrypted copies in a separate secure location for longer-term retention.

## Backup limitations

The PostgreSQL SQL export is optional. Without SUPABASE_DB_URL, the scheduled package contains REST JSON data, Auth user metadata, Storage objects and repository migrations, but not a complete PostgreSQL schema-and-data SQL export. The dashboard reports this condition instead of treating it as a fully covered database backup.

### PostgreSQL connection preflight

The backup workflow validates the connection URI's scheme, host and username without printing the URI or password. For this project, if the host is a Supabase Session Pooler host ending in `.pooler.supabase.com`, the username must be exactly `postgres.nclncqlgnxnijlumznnt`. A generic `postgres` username is rejected before the logical export is attempted. Do not put square brackets around a DNS pooler hostname; square brackets are reserved for IPv6 literals. The host should be a plain DNS hostname, such as `aws-0-eu-west-1.pooler.supabase.com`, not that hostname wrapped in brackets.

Update the `SUPABASE_DB_URL` Actions secret at [GitHub repository secrets](https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/settings/secrets/actions). Use the current database password from Supabase Database Settings, not the service-role key or publishable key. URL-encode reserved characters in the password before placing it in the URI. Save the secret and run the off-site backup workflow again. Do not paste the connection URI or database password into source files, chat or screenshots.


Even when the PostgreSQL SQL export is included, a full project clone is not created. Auth users and login state, MFA/provider configuration, custom settings in managed auth and storage schemas, Storage access policies, Edge Functions and secrets, Realtime publications, webhooks, project settings, Vault encryption root keys and other external integrations need separate review or reconstruction. Review the current Supabase migration/restore documentation before a real recovery.

## Configure backup secrets

Open:
https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/settings/secrets/actions

Required repository Actions secrets:

1. SUPABASE_SERVICE_ROLE_KEY — service-role key for the production Supabase project. It is used only by the GitHub-hosted runner.
2. BACKUP_ENCRYPTION_PASSPHRASE — a long, unique passphrase. Store it securely and separately; without it, encrypted artifacts cannot be decrypted.

Recommended optional secret for SQL-level database recovery:

3. SUPABASE_DB_URL — the production PostgreSQL connection URI copied from Supabase Dashboard → Connect. For the Session Pooler on port 5432, the username must be `postgres.nclncqlgnxnijlumznnt` (the literal `postgres.` followed by this project's reference), not plain `postgres`. The currently configured secret was rejected with password authentication failure for user `postgres`, so correct the username and confirm the current database password in Supabase Database Settings. Do not paste the database password into source files, browser code, screenshots or chat.

The source project URL is fixed in the workflow:
https://nclncqlgnxnijlumznnt.supabase.co.

After adding or changing a secret, open Actions → Supabase off-site backup → Run workflow. Choose a run whose backup, validation and encrypted-artifact steps all succeed. A run without the optional database URI can still succeed, but it is not ready for the automated database recovery drill.

## Run an isolated recovery drill

The workflow .github/workflows/supabase-recovery-drill.yml is manual-only and is intentionally guarded. It never accepts the production project as its destination.

First create a **new, empty Supabase recovery project**. Do not use the live project, an active pilot workspace, or a project containing records you need to keep.

Add these repository Actions secrets:

- SUPABASE_RECOVERY_DB_URL — PostgreSQL connection URI for the new recovery project.
- SUPABASE_RECOVERY_URL — URL in the form https://YOUR_RECOVERY_PROJECT_REF.supabase.co.
- SUPABASE_RECOVERY_SERVICE_ROLE_KEY — service-role key for the new recovery project only.

The existing BACKUP_ENCRYPTION_PASSPHRASE secret is also required. Never reuse the production service-role key as the recovery-project key.

Then open Actions → Isolated Supabase recovery drill → Run workflow and provide:

- backup_run_id: the run ID of a successful Supabase off-site backup run whose validation included the PostgreSQL SQL dump.
- recovery_project_ref: the exact project reference of the new recovery project.
- confirm_empty_recovery_project: set to true only after confirming the destination is new and empty.

The workflow checks that the selected run is a successful backup run, verifies the SHA-256 checksum and HMAC, decrypts and validates the package, confirms the SQL dump is present, verifies that the database URI and API URL identify the supplied recovery project, rejects the production project reference, and stops if application tables already exist in the destination. It then restores the SQL roles/schema/data and restores Storage buckets and objects. The Storage step never uses upsert and downloads each restored object again to compare its SHA-256 checksum with the backup copy.

**Do not run this workflow against a project containing data you want to preserve.** It is intended for a fresh, isolated recovery project. The database restore is not an in-place merge or a production rollback.

## What a successful drill proves — and what remains manual

A successful drill proves that the selected encrypted package could be authenticated and decrypted, the PostgreSQL roles/schema/data SQL could be restored into a clean separate project, and the Storage objects restored into that project passed read-after-write checksum verification.

A successful drill does **not** prove that Auth users can sign in or that the project is an exact clone. The following still need manual recovery and validation:

- Recreate or invite Auth users and arrange password resets. Review MFA and identity-provider setup.
- Recreate and verify RLS policies or customizations to Supabase-managed auth and storage schemas.
- Recreate Storage bucket access policies and test public/private file access.
- Reconfigure Edge Functions, secrets, webhooks, Realtime publications, integrations and project settings.
- Review any custom roles and permissions, migration history and encryption/Vault requirements.
- Sign in with a test user, inspect representative business workspaces, and verify inventory, accounting, memberships and business isolation.

Do not describe disaster recovery as fully complete until the manual checks above have been performed and recorded.

## Security and retention

- Never place service-role keys, database passwords or the encryption passphrase in browser code, GitHub source files, screenshots or chat.
- Keep the encryption passphrase separate from downloaded artifacts.
- Restrict access to repository Actions artifacts and secrets.
- GitHub Actions artifacts expire after 90 days; keep encrypted copies in a separate secure location for longer-term recovery.
- Rotate any secret that has ever been exposed.

## Existing browser export limitation

The app's browser JSON export covers only IndexedDB records on the current device. It does not replace the cloud backup or this recovery procedure.

## Readiness checkpoint — 6 December 2026

The latest backup artifact independently inspected during the readiness review was workflow run #50, created on 6 December 2026. GitHub listed an encrypted artifact of approximately 2.16 MB, with 90-day retention. The inspected job steps confirmed REST data, Auth user metadata, Storage objects and encrypted artifact creation, but did not include a PostgreSQL logical SQL export. Treat that artifact as an off-site data package, not as a complete database restore point.

The current backup workflow includes a PostgreSQL logical export stage when `SUPABASE_DB_URL` is configured. A fresh run must show the PostgreSQL export step completed successfully, package validation passed, the encrypted archive was re-opened and revalidated, and the encrypted artifact was uploaded. A successful REST/Storage package with a failed or skipped PostgreSQL export is useful off-site data coverage, but it is not a complete database restore point. A run that records a PostgreSQL export failure or not-configured marker is not eligible for the automated database recovery drill.

Do not start the recovery drill until a validated backup includes `roles.sql`, `schema.sql` and `data.sql`, and a separate new empty recovery project has been provisioned with its own database URI, API URL and service-role key. Never use the production project or another workspace containing records that must be preserved.

## Free local PostgreSQL recovery drill

The workflow `.github/workflows/supabase-local-recovery-drill.yml` runs automatically after successful off-site backup runs and can also be started from GitHub Actions. It uses a disposable Supabase PostgreSQL 17 container within GitHub Actions. It does not create a Supabase project, incur a new Supabase project charge, or connect to the production database.

The workflow authenticates and decrypts the selected encrypted backup, validates the REST export, Auth metadata and Storage manifest, seeds temporary Auth user IDs and Storage bucket metadata, rebuilds the public application schema by applying the archived repository SQL migrations, and loads the backed-up public table rows from JSON. It then checks restored business records, RLS coverage, policy definitions, indexes and foreign-key references for orphaned rows.

This is a **migration-plus-REST-data database recovery test**, not a PostgreSQL SQL-dump restore. It is useful while the optional `SUPABASE_DB_URL` secret is failing authentication, but it does not prove that a complete SQL dump can be restored. The older project-to-project recovery workflow still requires a successful `roles.sql`, `schema.sql` and `data.sql` export and a separate empty Supabase project.

The local drill does not restore Auth passwords, MFA, sessions, identity-provider configuration, Storage object bytes, Edge Functions, secrets, Realtime settings, webhooks or other project configuration. It is not an exact project clone or a full disaster-recovery certification.
