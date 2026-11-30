# Koroma Leone Tech SME Business OS — automated logical backup and recovery

## Automated backup coverage

The workflow `.github/workflows/supabase-backup.yml` runs manually or daily at 02:30 UTC. It exports:

- Every readable public REST resource exposed by the project's PostgREST OpenAPI document, paginated as JSON.
- Supabase Auth user metadata returned by the Auth Admin API (not passwords, MFA secrets, active sessions, or provider secrets).
- **Every Storage bucket**, public and private, with each bucket's identifier, public/private flag and object count recorded in `STORAGE_BUCKET_MANIFEST.json`.
- Repository SQL migrations and this recovery guide.

The current project contains multiple buckets for business documents, school/campus branding and photos, hospital photos, business branding, league media, club website media, onboarding evidence, club photos, travel-agency documents and match evidence. The workflow now discovers buckets dynamically rather than backing up only `business-documents`.

The complete archive is encrypted before upload. GitHub Actions artifacts are retained for **90 days**. Download successful artifacts periodically and keep encrypted copies in a separate secure location for longer-term retention.

**Important limitation:** this is a logical JSON/data-and-migrations backup, not a PostgreSQL physical or custom-format dump. It does not automatically capture database objects absent from repository migrations, project settings, Edge Function secrets, Auth passwords/MFA/session state, or Storage bucket configuration/policies unless represented in archived migrations. A separate recovery-project restore and validation is required before calling disaster recovery complete.

## One-time GitHub configuration

Open:
https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/settings/secrets/actions

Required Actions secrets (the workflow reads exactly these two):
1. `SUPABASE_SERVICE_ROLE_KEY` — service-role key for this Supabase project. Used only inside the GitHub-hosted runner.
2. `BACKUP_ENCRYPTION_PASSPHRASE` — a long, unique passphrase. Store it securely and separately; without it, artifacts cannot be decrypted.

The project URL is set in the workflow:
`https://nclncqlgnxnijlumznnt.supabase.co`.
No database password or `SUPABASE_DB_URL` is used.

Open Actions → **Supabase off-site backup** → **Run workflow**. A successful run and encrypted artifact are required before considering scheduled backups operational.

## Recovery procedure

Always restore into a separate recovery Supabase project first. Never test restoration over the live production database.

1. Download the encrypted artifact from a successful workflow run.
2. Verify its checksum with `sha256sum -c koroma-leone-supabase-backup.tar.gz.enc.sha256`.
3. Verify its HMAC before decrypting:
   ```bash
   expected=$(awk '{print $2}' koroma-leone-supabase-backup.tar.gz.enc.hmac)
   actual=$(openssl dgst -sha256 -hmac "$BACKUP_ENCRYPTION_PASSPHRASE" koroma-leone-supabase-backup.tar.gz.enc | awk '{print $2}')
   test "$actual" = "$expected" || { echo "Backup authentication failed"; exit 1; }
   ```
4. Decrypt and extract:
   ```bash
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
     -in koroma-leone-supabase-backup.tar.gz.enc \
     -out koroma-leone-supabase-backup.tar.gz \
     -pass env:BACKUP_ENCRYPTION_PASSPHRASE
   tar -xzf koroma-leone-supabase-backup.tar.gz
   ```
5. Apply archived SQL migrations to a fresh recovery project in their reviewed order. Reconcile known historical duplicate migration version labels against the recovery project's migration history before applying them; do not blindly execute the entire directory.
6. Restore JSON table exports using dependency-aware ordering and primary-key upserts. Review tables without primary keys manually.
7. Recreate Auth users using the Auth Admin API. Users may need password resets and provider/MFA reconfiguration because credentials and MFA/session secrets are not exported.
8. Recreate each Storage bucket with its correct public/private setting and reviewed policies using `STORAGE_BUCKET_MANIFEST.json`. Then run `scripts/restore_supabase_storage.py` with the recovery project's URL and service-role key. It restores all manifest buckets and never overwrites existing object names.
9. Verify business workspaces, memberships, RLS, roles, accounting, inventory, branch records, Auth login, and representative public/private file downloads in the recovery project. Record the date and outcome.

The JSON export and repository migrations are recovery inputs, not proof of a successful restore. Do not claim disaster recovery is complete until a separate-project restore is tested.

## Security and retention

- Never place a service-role key or database password in browser code, GitHub source files, screenshots or chat.
- Keep the encryption passphrase separate from downloaded artifacts.
- Restrict access to repository Actions artifacts and secrets.
- GitHub Actions artifacts expire after 90 days; retain encrypted copies outside GitHub for longer-term recovery.
- Rotate any secret that has ever been exposed.

## Existing browser export limitation

The app's browser JSON export covers only IndexedDB records on the current device. It does not replace this cloud logical backup.
