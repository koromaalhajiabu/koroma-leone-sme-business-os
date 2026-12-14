# Koroma Leone Tech SME Business OS — backup validation and recovery

## What the scheduled backup contains

The GitHub Actions workflow at .github/workflows/supabase-backup.yml runs manually or daily at 02:30 UTC. It creates an encrypted recovery package containing:

- Every readable public REST resource exposed by the Supabase PostgREST OpenAPI document, paginated as JSON.
- Auth user metadata returned by the Auth Admin API. This is not a complete Auth backup: passwords, MFA secrets, active sessions, provider secrets and all Auth/project configuration are not included.
- Every Supabase Storage bucket and its objects, including the bucket ID, public/private flag and object count.
- Repository SQL migrations and this recovery guide.
- PostgreSQL logical SQL exports (roles.sql, schema.sql, data.sql) when the protected SUPABASE_DB_URL GitHub Actions secret authenticates successfully. A run that cannot create all three files preserves an encrypted partial artifact but ends as FAILED, not a successful full backup.

The package is checked before encryption. The workflow verifies the encrypted file's SHA-256 checksum and HMAC, decrypts it again in the runner, checks the archive, extracts it into a temporary directory and re-runs the package validator before artifact upload. Only the encrypted archive and its checksum/HMAC sidecars are uploaded.

GitHub Actions artifacts are retained for **90 days**. Download successful artifacts periodically and keep encrypted copies in a separate secure location for longer-term retention.

## Backup limitations

The REST/Auth/Storage package can still be created without a working SUPABASE_DB_URL, but it is only partial recovery coverage. The workflow uploads that encrypted partial artifact for diagnosis and then marks the run FAILED. A successful backup run now requires a complete roles.sql, schema.sql and data.sql export.

### PostgreSQL connection preflight

The backup workflow validates the connection URI's scheme, host and username without printing the URI or password, then performs a real PostgreSQL password-authentication test using the URL-decoded password. The latest inspected run (#195) passed URI preflight with username `postgres.nclncqlgnxnijlumznnt` and host `aws-0-eu-west-1.pooler.supabase.com`, but PostgreSQL then rejected authentication. The username and host therefore passed the workflow's checks; the current password in the secret is stale, incorrect or not correctly URL-encoded.

### Fix the current authentication failure

1. Open the Supabase project [Connect dialog](https://supabase.com/dashboard/project/nclncqlgnxnijlumznnt) and choose **Session pooler**. Copy the complete connection URI and use port **5432**. Use the host and username shown by Supabase rather than composing them yourself. For the last checked configuration, the format was:

`postgresql://postgres.nclncqlgnxnijlumznnt:<URL-ENCODED-PASSWORD>@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`

2. Replace only the password placeholder with the current database password. Percent-encode reserved characters in the password (for example `@`, `#`, `?`, `&`, spaces and `%`). Do not use the service-role key, anon key or encryption passphrase as the database password.

3. If you no longer know the database password, reset it in Supabase's Connect dialog or **Database Settings → Database access → Password access**. A password reset breaks existing connections that still use the old password; update any other direct database clients that depend on it.

4. Open [GitHub Actions repository secrets](https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/settings/secrets/actions), edit `SUPABASE_DB_URL`, paste the newly copied and corrected URI into the secret value and save. Never paste the URI or password into source files, chat or screenshots.

5. Open [GitHub Actions](https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/actions), select **Supabase off-site backup**, choose **Run workflow**, and start it on `main`. The new password-authentication step must pass before the three SQL export files are created. The recovery drill will then run automatically after a successful complete backup.

Run #195 (13 December 2026) was the historical failure that exposed the stale or incorrectly encoded database password: its Session Pooler username and hostname passed preflight, but password authentication failed. The protected SUPABASE_DB_URL secret was subsequently updated. A retry must still complete the SQL export and package checks before it can be classed as a complete backup. Do not infer success from the password test alone.

For Supabase's current connection and password guidance, see [Connect to your database](https://supabase.com/docs/guides/database/connecting-to-postgres) and [FATAL: Password authentication failed](https://supabase.com/kb/troubleshooting/fatal-password-authentication-failed).

## Monitoring, recovery checks and failure alerts

Open the **Platform Assurance & Business Continuity Centre** inside the SME Business OS and run the checks. Its Backup & Recovery Monitor reads the recent public GitHub Actions history and displays the latest workflow result, PostgreSQL authentication, logical SQL export, encrypted artifact presence, package validation, local recovery-drill state and failure-email step.

The monitor deliberately separates **artifact presence** from **backup completeness**. A failed workflow may still upload an encrypted diagnostic/partial artifact. That artifact is retained for investigation, but it is not a full database recovery point unless roles.sql, schema.sql and data.sql were exported and the package validation/encryption checks passed.

The freshness indicator is based on the most recent successful run whose job steps confirm PostgreSQL authentication, all three SQL exports (created by the single logical-export step), package validation and encrypted archive verification. An older workflow run that merely showed a green success badge is not counted as a fully verified SQL backup.

When the backup job fails, the workflow calls the protected website-enquiry-alert Edge Function using the server-side Supabase service-role credential. The function accepts this credential only for the platform_backup_failure event and sends the notification to the Koroma Leone Tech administrator Gmail address. The Actions step reports that Gmail SMTP accepted the message; this does not prove final inbox delivery. No database URL, password, SQL rows or artifact contents are included in the alert email.

The local PostgreSQL recovery drill runs only after a successful backup workflow. A skipped drill means the backup did not qualify to trigger the test; it is not a successful recovery result. The local drill is not a production project clone and does not restore managed Auth passwords, MFA secrets, active sessions, provider configuration, project settings or all external integrations.

Even when the PostgreSQL SQL export is included, a full project clone is not created. Auth users and login state, MFA/provider configuration, custom settings in managed auth and storage schemas, Storage access policies, Edge Functions and secrets, Realtime publications, webhooks, project settings, Vault encryption root keys and other external integrations need separate review or reconstruction. Review the current Supabase migration/restore documentation before a real recovery.

## Configure backup secrets

Open:
https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/settings/secrets/actions

Required repository Actions secrets:

1. SUPABASE_SERVICE_ROLE_KEY — service-role key for the production Supabase project. It is used only by the GitHub-hosted runner.
2. BACKUP_ENCRYPTION_PASSPHRASE — a long, unique passphrase. Store it securely and separately; without it, encrypted artifacts cannot be decrypted.

Recommended optional secret for SQL-level database recovery:

3. SUPABASE_DB_URL — the production PostgreSQL connection URI copied from Supabase Dashboard → Connect. For the Session Pooler on port 5432, use the exact username supplied in Connect (last verified as `postgres.nclncqlgnxnijlumznnt`). The previous historical secret passed username/host preflight but failed actual password authentication; the protected secret has since been updated. Verify or reset the database password, URL-encode reserved characters, and save the corrected URI as this secret. Do not paste the password into source files, browser code, screenshots or chat.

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
