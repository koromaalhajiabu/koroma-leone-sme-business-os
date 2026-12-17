# Secure account deletion — deployment and recovery

The developer panel uses a 30-day recovery period. A deletion request immediately suspends the target account's platform access. The Supabase Auth identity remains available for recovery until an authorised developer explicitly processes an eligible request.

## Required database migration

The database must have migration `008_account_deletion_recovery.sql` applied. It creates the private deletion-request table and developer-only request, list and cancel RPCs. It protects platform developers, blocks business-owner deletion, restores the prior access state when a request is cancelled and preserves operational/audit records when a non-owner Auth user is deleted.

## Required Edge Function

The production project must have an Edge Function named exactly:

`process-account-deletions`

The developer panel invokes that exact function name. A previously-created function with a trailing hyphen (`process-account-deletions-`) is a different route and is not used.

Source of truth: `supabase/functions/process-account-deletions/index.ts`.

Deploy with JWT verification enabled. The function independently validates the signed-in user and checks that the caller's email is present in `platform_developer_emails`. It then verifies the pending request, the elapsed 30-day period, the unchanged target email, developer protection and business ownership before deleting the Auth identity.

The function reads the default server-side secret API key from Supabase's built-in `SUPABASE_SECRET_KEYS` environment variable, with legacy `SUPABASE_SERVICE_ROLE_KEY` as a fallback. It also reads `SUPABASE_URL`. These are backend-only values. Do not put API secrets in GitHub Pages, the repository, browser storage or chat. Do not paste them into the developer panel.

## How to use it

1. Open the SME Business OS and sign in using the authorised platform developer account.
2. In **Registered accounts**, choose **Request deletion** for a non-owner account and enter its exact email address.
3. The account is suspended immediately and enters the 30-day recovery period.
4. During the recovery period, use **Cancel & restore** to restore the account's previous active/suspended state.
5. After the full 30 days, **Permanently delete** becomes available. This action removes the Auth identity and cannot be undone.

No automatic scheduled deletion is enabled. A developer must explicitly process each eligible request.

## Troubleshooting

- If the panel reports that the function cannot be found, confirm the function slug is exactly `process-account-deletions` (no trailing hyphen).
- If it reports that the secure deletion service is not configured, inspect the Edge Function environment variables in Supabase. Do not expose the secret values while troubleshooting.
- If it reports developer access required, confirm that the signed-in developer email is listed in `platform_developer_emails`.
- If it reports that the request is not eligible, check its status and `scheduled_for` timestamp.
- Business-owner and developer accounts remain protected. Transfer business ownership before requesting deletion.
- Test permanent deletion only with a disposable non-owner test account. Do not use a real customer account as a test.

## Audit and retention

The successful operation writes a platform audit event with the actor snapshot, target email and request ID. If an audit insert fails after the Auth deletion, the function logs the audit failure; the Auth deletion itself is not reversed.
