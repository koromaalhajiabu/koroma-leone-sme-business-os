# Official development milestone

**KLT Commercial Launch 2.0 — Build, Sell, Manage and Scale**

This is the active commercialisation milestone for the Koroma Leone Tech SME Business OS. Its purpose is to turn the existing SME OS into a customer-ready, supportable subscription product without merging the separately operated SLFA League App.

Current implementation checkpoint:
- 14-day one-time Professional trial, enforced in database provisioning and approval routines.
- Customer Self-Service Centre for workspace profile maintenance, owner/admin team access, subscription status, invoice history and payment evidence.
- Manual payment verification remains the activation control; a submitted reference or receipt never activates a subscription by itself.
- Team access is limited to existing email-confirmed accounts, protected by role checks, seat limits and business audit events. Only the workspace owner can grant or change another administrator's access.
- Printable subscription invoices and time-limited signed links to private payment receipts.
- The SLFA League App and its separate Supabase database remain independent and are not part of this SME OS milestone.

The milestone remains in progress. Future acceptance work includes live customer onboarding tests, end-to-end payment verification tests, subscription-renewal messaging, a customer support service-level workflow, and operational revenue/retention reporting. See `COMMERCIAL_LAUNCH_2_0.md` for the milestone scope and acceptance criteria.

---

# Koroma Leone Tech Business Operating System

A multi-industry SME operations platform by Koroma Leone Tech. The frontend is deployed as a static Progressive Web App through GitHub Pages; Supabase provides authentication, cloud data and tenant security.

**Developer:** Designed by Alhaji Abu Koroma  
**Live application:** https://koromaalhajiabu.github.io/koroma-leone-sme-business-os/  
**Repository:** https://github.com/koromaalhajiabu/koroma-leone-sme-business-os

## Platform capabilities

- Multi-industry business profiles and workspace membership. 
- Sales/POS, products, purchasing, customers, suppliers and expenses.
- Cloud HR employee directory, daily attendance register and payroll runs with draft review, approval, deductions and payment-reference recording.
- Customer loyalty accounts, points ledger, redemption controls and balance-based reward tiers.
- Online storefront and customer orders; delivery dispatch, rider management and public tracking.
- Supplier portal and procurement intelligence; executive insights and business automation.
- Supabase authentication, business membership and row-level security.
- IndexedDB local persistence and offline transaction synchronisation.
- Multi-branch operations, branch access and stock transfers.
- Returns/refunds, cashbook, receivables/payables and financial payment records.
- Professional Bookkeeping & Accounting workspace: business-scoped cashbook, receivables/payables, printable sales/purchase documents, CSV bank/mobile-money statement import and reconciliation, payroll accrual/settlement journals, chart of accounts, balanced manual journals, Profit & Loss, trial balance, balance sheet, cash-flow reports, GST profile and guarded GST worksheets.
- Barcode, batch/expiry and controlled stock adjustment features.
- Private business document storage.
- Optional tenant-scoped Hospital Management for hospital and clinic workspaces: patient registration, appointments, clinical encounters, observations and diagnoses, admissions and bed occupancy, medicine stock and prescription dispensing, laboratory requests, invoices/payments, and staff/departments. Patient and clinical data is cloud-only and role-scoped; it is not stored in the offline cache. Hospital staff accounts can be linked by verified email to existing platform accounts; linked users receive a viewer workspace role unless they already hold another role, while their hospital staff role controls clinical module permissions.
- Sports and local-league competition management, plus the Football Club Website Studio for managing separate client club websites.
- Developer administration, account controls and business/platform audit logging.
- English, French, Arabic (RTL), Spanish, Hindi and Simplified Chinese language options.
- Responsive PWA shell, install support, service-worker caching and light/dark appearance.


## Professional Bookkeeping & Accounting Workspace

The main SME workspace includes a dedicated Bookkeeping & Accounting section. It reuses the existing business-scoped general ledger, journal entries, cashbook, receivables/payables and secured obligation-payment RPC. It provides ledger reports, chart-of-accounts visibility, manual balanced journal posting for owners/administrators/accountants, cashbook review, obligation tracking, CSV exports and a GST profile/worksheet centre.

The GST centre stores the business's registration status and identifiers under owner/administrator/accountant access. It keeps standard-rated, zero-rated, exempt and outside-scope sales separate, calculates an editable worksheet output-tax amount, records eligible input GST and adjustments, and tracks draft/reviewed/filed/paid references with private change events. The 15% GST rate is an editable starting reference, not an automatic classification of all sales. The workspace does not file returns with the National Revenue Authority, calculate corporate income tax, connect to banks or prove input-tax eligibility. Confirm the current law, registration status and each supply's tax treatment with the NRA or a qualified Sierra Leone tax professional.

The workspace deliberately does not write directly to the cashbook or edit posted journals. Receivable/payable settlements use the existing secured payment/approval functions so the outstanding balance, cashbook, journal and audit entry stay linked. Bank statements are imported by CSV through the existing protected RPC; reconciliation matches require the same account, exact amount and debit/credit direction. Payroll posting creates an accrual journal only after approval and a settlement journal only after the payroll run is marked paid and all employee payment references are present. Posted journals remain immutable. Historical transactions are not automatically backfilled; an authorised finance user must reconcile source coverage and opening balances before relying on the ledger for statutory accounts.

## Standalone SLFA Match Operations product

Koroma Leone Tech provides a separately licensed Match Operations application for football associations. Its standalone entry point is:

**https://koromaalhajiabu.github.io/koroma-leone-sme-business-os/slfa-match-operations/**

The portal is dedicated to electronic team sheets, referee and Match Commissioner reports, official assignments, report verification, evidence review and matchday compliance. It uses the existing SME OS Supabase authentication and tenant-scoped database; it has its own sign-in page and does not expose the wider SME dashboard to match officials. Public self-registration is disabled. Only approved members of a workspace with the Match Operations module enabled can enter the product, and the product licence must be active for submissions and reviews.

Association competition setup, fixture data and official account onboarding are managed by authorised association administrators through the main SME Business OS. This is a separate portal URL, not a separate Supabase project. Production use requires an association-owned workspace, a signed commercial agreement, a configured licence, real staff accounts and successful acceptance testing.

## Football Club Website Studio

The Football Club Website Studio is an optional business workspace tool and a central service for the Koroma Leone Tech platform developer. It manages multiple club websites from the same SME OS while keeping every club's content and enquiries scoped to that club's business workspace.

Website features include club identity and colour branding; crest and banner media uploads; editable public pages; news and match reports; player profiles and squad groups; coaching and staff profiles; fixtures and results; league standings; transfer announcements; photo/video galleries; sponsor listings; academy, trial and community events; honours and trophies; SEO title and description fields; publication and unpublication controls; and a private club enquiry inbox.

Public club websites use the GitHub Pages entry page `club-website.html?slug=<club-slug>`. Once a club website is published, its manager sees copy-link and share controls inside the Studio and can send the same public link to international scouts, agents, sponsors, supporters and the public. Public visitors can read published website content and submit a club enquiry. They cannot access draft content, website administration or the enquiry inbox. Club owners, administrators and managers can manage their own club website. The platform developer can centrally create club sites, but cannot manage a client site until that club explicitly authorises Koroma Leone Tech. Each club can choose direct publishing or require manager approval before developer-submitted content goes live. The club can suspend, restore or revoke the developer's access at any time. Delegated access can be limited separately for club identity, pages, news, players, staff, fixtures/results, standings, transfers, gallery, sponsors, events, honours and the private enquiry inbox. Row-level security and storage policies enforce these scopes. Direct database writes are blocked when approval-required mode is selected; proposed public-content edits must use the approval workflow.

The Management authorisation tab lets the club approve or suspend Koroma Leone Tech's access and select its publishing policy. In approval-required mode, developer-submitted inserts, edits, profile changes and deletions are staged in the manager's Approval inbox; the manager can approve or reject each request with a note. Changes to club content, approval decisions and delegation changes are recorded in the Activity history. Notifications are sent to the club's active owners/managers when the developer submits content or makes direct-mode changes, and to the developer when the club changes access or reviews a request. The developer's directory only opens clubs with an active authorisation.

Club media is stored in the public `club-website-media` Supabase Storage bucket. Uploads require an authenticated club website manager, are stored under the club business ID, and are limited to 50 MB per file for JPG, PNG, WEBP, GIF, MP4 and WEBM media.

**Current implementation limits:** club fixtures and scores are entered by authorised club staff; there is no automatic live-data feed. Shop, ticketing and membership fields link to external services and do not create a built-in payment or ticketing checkout. Club sites currently use the shared GitHub Pages domain and slug-based URLs; individual custom domains require separate DNS and hosting configuration.

Database setup is recorded in the club website and delegation SQL migrations under `supabase/migrations/` and has been applied to the connected Koroma Leone Tech Supabase project. GitHub Pages automatically builds and publishes from the repository's configured Pages source; the built-in Pages build-and-deployment workflow is the single publishing path.

## International Football Scouting & Player Discovery Portal

The International Football Scouting Portal is part of the same Koroma Leone Tech SME Business OS and uses the same Supabase project and GitHub Pages deployment. It is not a separate product or a separate club database.

Public club directory: `football-clubs.html`. It lists only club websites with a platform-verified club application, a published website and maintenance mode disabled. The directory links to each independent club website and its club-scoped player discovery results. “Verified” is a Koroma Leone Tech review status, not FIFA, SLFA, league or government accreditation.

Public portal: `football-scouting.html`. Public player profiles use `football-scouting.html?player=<player-slug>`; a club-scoped directory uses `football-scouting.html?club=<club-slug>`. Published club websites link to the scouting directory, and the Business Tools menu opens the portal.

The portal provides a searchable public directory with filters for name, club, position, age group and nationality; individual player discovery profiles; club and squad links; player statistics, playing history and achievements; highlight video links or MP4/WEBM uploads; scout and agency sign-up; verified scout enquiries routed to the club; a private scout inbox; and a private club-side scouting enquiry inbox. The platform developer can review scout accounts and verify, reject, suspend or restore them. Scouts can maintain their own professional profiles; changes to a previously verified scout's identity or organisation details automatically return the account to pending review.

Player profiles are linked to the club's existing squad records. They remain drafts until the club records the required consent and a club owner, administrator or manager approves publication. Under-18 profiles require both player/parent permission and guardian consent. Youth public names and slugs are automatically generalised; the scouting portal does not publish dates of birth, personal player contact details or guardian contact information. Consent records remain private to club management. Scout enquiries are available only to registered, email-confirmed scout accounts verified by Koroma Leone Tech, and are rate-limited at the database layer.

This is a scouting discovery and introduction service, not a FIFA or national-association accreditation scheme. It does not guarantee trials, contracts, representation or transfers. Clubs and scouts remain responsible for verifying identity, eligibility, safeguarding and applicable football regulations.

Database setup is recorded in `supabase/migrations/20261124140000_football_player_scouting_portal.sql` and the follow-up youth privacy hardening migration under `supabase/migrations/`; both migrations have been applied to the connected Koroma Leone Tech Supabase project. No sample clubs or player profiles are seeded. A club must add real squad records, record consent and publish eligible profiles before they appear in the public directory.

## Hospital Management module

The Hospital Management workspace is an optional business module for hospital, clinic, medical-centre and diagnostic-facility workspaces. It is integrated with the active Koroma Leone Tech Supabase project and uses the current business workspace as its tenant boundary.

Hospital access is restricted through Row Level Security and linked hospital staff roles. A hospital staff account must also be an active member of the relevant business workspace. Business owners, administrators and managers have workspace-level management access; clinical, reception, pharmacy, laboratory and billing actions are separated by role.

**Development status:** this is an active development release, not a certified clinical record system. The current version provides the core records and workflow screens, but it still requires end-to-end testing with separate role accounts, independent security review, clinical workflow validation, backup/restore testing and review against applicable Sierra Leone health and privacy requirements before real patient information is used. Clinical data is deliberately excluded from offline local persistence.

## Retired device-provider integrations

DeviceDecoded, IMEI.org and ServiceCoded integrations and the former phone-unlocking/device-services interface have been retired. The SME OS does not provide phone unlocking or security-lock bypass services. Historical database migrations and records remain for audit continuity; apply `supabase/migrations/054_retire_device_provider_integrations.sql` to deactivate previously synced provider catalogue entries. See [PHONE_UNLOCKING_SETUP.md](PHONE_UNLOCKING_SETUP.md) for the retirement checklist.

## Technology and deployment

- Frontend: HTML, CSS and JavaScript.
- Hosting: GitHub Pages.
- Cloud: Supabase.
- Local persistence: IndexedDB.
- PWA: Web App Manifest and Service Worker.

Do not add a Supabase service-role key to browser code or the public repository. Only the intended publishable/anon key may be used in the browser, with Row Level Security correctly configured.

## Database setup

SQL migrations are in `supabase/migrations/`. The HR/payroll and customer-loyalty enhancement is recorded in `supabase/migrations/055_hr_loyalty_workflows.sql`; the business-scoped attendance register is in `supabase/migrations/056_employee_attendance_register.sql`, with least-privilege role policies refined in `supabase/migrations/057_attendance_policy_roles.sql`. It adds the transactional `apply_customer_loyalty_points` RPC; the employee and payroll tables were already present. The HR/payroll UI records payroll drafts and approvals but does not initiate bank/mobile-money transfers or calculate statutory tax automatically. Configure and review deductions under applicable local rules. Loyalty tiers use default balance thresholds (Bronze 100+, Silver 500+, Gold 1,000+) in this release.\n\nThe consolidated operations installer is:

`supabase/INSTALL_ALL_OPERATIONS.sql`

This is a legacy operations installer, not a complete installer for every migration in the repository. Review each later numbered migration and apply it only when its prerequisites and current project state have been checked.

The installer includes the business operations, inventory/finance controls and the bank/mobile-money statement reconciliation foundation. Review the SQL and execute it in the correct Supabase project. A GitHub commit does not execute database migrations automatically.

### Historical accounting, opening balances and period controls

Apply `supabase/migrations/045_historical_backfill_opening_balances_period_close.sql` in the Supabase SQL Editor after migrations 018, 019 and 028 are installed and verified. This migration does not automatically post historical data. An authorised owner, administrator or accountant must explicitly call the secured RPCs from an authenticated application session:

- `backfill_accounting_history(business_id)` — posts eligible historical cloud sales, offline sales, purchases, expenses and recorded offline refunds once. Local-only device transactions must be synchronised first. Historical COGS is included only when a recorded cost exists; missing costs are not estimated.
- `post_accounting_opening_balances(business_id, effective_date, balances_json)` — posts one opening-balance journal and calculates the Owner capital balancing line.
- `reverse_accounting_journal(business_id, journal_id, reversal_date, reason)` — creates an immutable equal-and-opposite journal; it never edits the original.
- `close_accounting_period(business_id, period_start, period_end)` — transfers period income/expenses to retained earnings and blocks new journals dated in the closed period.

The migration also enables the Accounting workflow controls panel in Business Intelligence for eligible finance users. Test the controls in a non-production business first and reconcile source records to bank, supplier, customer and inventory evidence before posting.

### Bank and mobile-money reconciliation

Migration 017 adds:
- Business-scoped bank and mobile-money account records.
- Statement-line import through a role-checked RPC.
- Duplicate external-reference protection.
- Matching to cashbook entries with account, amount and debit/credit validation.
- Audit log events for imports and matches.

This is a manual statement import and matching foundation. It does not connect directly to a bank or mobile-money provider. Migration 017 must be installed for the reconciliation screen.

## Accounting, security and backup limitations

- Migrations 018 and 019 provide the double-entry ledger, chart of accounts, balanced journals, trial balance, Profit & Loss, Balance Sheet, cash-flow reporting, moving weighted-average stock valuation and COGS posting foundation. Migration 045 adds explicit historical transaction backfill, one-time opening balances, immutable journal reversals and accounting-period close locks. Migration 045 is a separate SQL migration and must be applied manually in Supabase; GitHub Pages commits do not execute database migrations. Review the business data and cutover date before invoking its backfill or opening-balance RPCs.
- Existing operational dashboard totals are not audited net profit or available cash. Do not use the platform as the sole statutory accounting record until independent accounting acceptance tests are complete.
- The browser JSON export is a local-device backup, not a full Supabase backup.
- A scheduled encrypted logical JSON + Auth metadata + private Storage backup workflow is in `.github/workflows/supabase-backup.yml`. It reads the `SUPABASE_SERVICE_ROLE_KEY` and `BACKUP_ENCRYPTION_PASSPHRASE` GitHub Actions secrets. It is not a physical PostgreSQL dump; a full recovery test in a separate Supabase project is still required.
- Subscription plans, business trials, invoice records, payment submissions and administrator verification are present in the repository migrations and billing interface. Payments are manually submitted and verified; direct Orange Money/AfriMoney/bank API checkout, automated recurring collection and independent end-to-end billing acceptance remain outstanding. Do not advertise automatic provider integration.

## Production readiness

Run the read-only [production security audit](supabase/PRODUCTION_SECURITY_AUDIT.sql) in the Supabase SQL Editor before launch. It reports RLS coverage, public grants and SECURITY DEFINER functions for review; it does not modify data or certify tenant isolation.

Migration 058 hardens the retained legacy device-services financial view by enabling invoker permissions and underlying-table RLS. Migration 059 restricts platform administration and branch transaction RPC grants to authenticated callers and disables the legacy auto-first-branch sync RPC. See [PROFESSIONAL_READINESS.md](PROFESSIONAL_READINESS.md) for the feature inventory, known gaps, security follow-up and required acceptance tests.

See [BACKUP_GUIDE.md](BACKUP_GUIDE.md) for GitHub Actions secret setup, encrypted backups, integrity checks and recovery instructions.

## Local run

Serve the repository over HTTPS or localhost for service-worker and PWA behaviour. Opening the HTML file directly with a `file://` URL does not provide the full PWA experience.


### Financial integrity hardening

Migration 063 adds database-level checks for sales discounts, payment limits and sale/purchase line arithmetic; tightens the canonical sale RPC; and restricts internal accounting journal helpers and selected finance RPCs to their intended API roles. It is applied to the connected Supabase project. See [PROFESSIONAL_READINESS.md](PROFESSIONAL_READINESS.md) for the verification results and remaining acceptance tests.


### Financial ageing, commitments forecast and controlled period reopening

Migration 064 adds business-scoped receivables/payables ageing and a 90-day contractual cash-commitments forecast to Business Intelligence. These reports include only entered, open or part-paid obligations; they are not forecasts of unentered sales or bank-confirmed cash. The migration also restricts bank statement import/matching RPC grants to authenticated users and adds owner/admin-controlled period reopening. Reopening requires a reason, reverses the original closing journal without editing it, and is audited; a re-closed period is locked again. Apply and acceptance-test migration 064 before using these controls on live accounting records.


Business Intelligence also displays rule-based in-app financial anomaly alerts for overdue customer/supplier obligations and near-term contractual cash gaps. These are management alerts from recorded data, not push notifications, fraud detection or bank monitoring.


### Subscription notification centre

Migration 065 adds a private, owner-scoped in-app notification table and a daily scheduled generator for 7-day, 3-day and 1-day subscription renewal reminders, overdue unpaid invoices, verified payments, grace-period starts and expiry events. Notifications are visible only to the signed-in owner who owns the relevant workspace. Migration 066 restricts customer updates to the read-state field only. The notification centre is loaded from `subscription-notifications.js`; it uses the existing authenticated Supabase session and does not send SMS, email or provider push messages. The existing subscription expiry job and seven-day grace period are preserved.


## External subscription notifications (migrations 067–069)

- Added opt-in email, SMS and WhatsApp preferences with recorded consent timestamps. All external channels are OFF by default.
- Added a private outbound delivery queue and delivery-attempt history. Queue and attempt tables are inaccessible to browser roles; only the service role can process them.
- New in-app subscription/payment notifications are copied into the queue only for channels the recipient explicitly enabled and supplied a valid destination for.
- Deployed Supabase Edge Function `dispatch-notifications`. It uses Resend for transactional email and Twilio Programmable Messaging for SMS and WhatsApp templates. Provider credentials are read only from Supabase Edge Function secrets; never place them in GitHub or frontend code.
- The scheduled dispatcher runs every five minutes after the two Vault entries `notification_project_url` and `notification_dispatch_key` are created. Until those Vault entries and provider credentials are configured, no external messages are sent. Missing provider credentials block the affected delivery rather than exposing secrets or sending through a fallback.
- Required Edge Function secrets: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_SMS_FROM`, `TWILIO_WHATSAPP_FROM`, and `TWILIO_WHATSAPP_CONTENT_SID`. WhatsApp requires an approved Meta/Twilio template whose first two variables map to notification title and body.
- To enable the schedule, create Vault secrets in Supabase SQL Editor (never share the service-role key in chat):
  `select vault.create_secret('https://nclncqlgnxnijlumznnt.supabase.co','notification_project_url');`
  `select vault.create_secret('<PASTE YOUR SUPABASE SERVICE ROLE KEY HERE>','notification_dispatch_key');`
  Then confirm the `koroma-notification-dispatch` job exists in pg_cron. Keep the service-role key only in Vault; do not commit it.
- Before live use, verify sender identity and SMS delivery on Africell, Orange, QCell and Sierratel. Twilio documents that two-way SMS is not supported for Sierra Leone and generic alphanumeric sender IDs may be filtered on Africell. WhatsApp is supported for +232 destinations, but template approval and Meta fees apply.
- The in-app notification centre remains independent and continues to work when all external channels are disabled.

- Delivery callbacks are enabled: Twilio SMS/WhatsApp status callbacks use the signed `twilio-status-webhook`; Resend delivery/bounce/complaint events use the signed `resend-status-webhook`. Configure the Resend webhook URL as `https://nclncqlgnxnijlumznnt.supabase.co/functions/v1/resend-status-webhook` and add `RESEND_WEBHOOK_SECRET` to Edge Function secrets. Twilio status callbacks are automatically attached by the dispatcher. Provider API acceptance and final delivery status are recorded separately.

## Football Player Network & Transfer Opportunities

This module is for managing individual football clubs and their players, presenting adult players to scouts and clubs internationally, and recording formal club-to-club transfer decisions. It is not a league competition administration system. The separate Sports & Local League module remains an independent existing tool and has not been expanded by this player-network phase.

- Club manager workspace: open **Football Player Network** from Business Tools after signing in to the club workspace.
- Public player transfer market: `football-player-marketplace.html`. It lists only active adult-player listings backed by a published player discovery profile, active player consent and a Koroma Leone Tech verified/published club website.
- Player discovery: `football-scouting.html`. Verified scout accounts can submit player evaluations, trial enquiries, transfer interest and loan interest. Enquiries are delivered to the relevant club; player phone numbers, personal email addresses and guardian contacts are not published.
- Career history: club managers can create structured career timelines with previous clubs, seasons, positions, appearances, goals, assists and honours.
- Club match performance: clubs can record player-level minutes, goals, assists, clean sheets, cards, saves and ratings against their own club fixture records. These are club records, not league administration. Public match statistics appear only after club approval and while the linked player profile has current consent.
- Market listings: club managers can list an eligible adult player for permanent transfer, loan, trial opportunity or free-agent availability, with an optional indicative fee, currency, negotiation status and expiry. Under-18 players cannot be listed for transfer through this module.
- Transfer workflow: a source club starts a request from a published player listing; the destination club accepts or declines first; the source club then approves or declines player release; authorised source-club management records completion and the market listing is closed. Both club decisions are retained. This workflow records club confirmations; it does not execute a legal contract, settle a fee or submit a player registration to FIFA Connect, SLFA or another association.
- Scout reports: verified scouts can submit private professional assessments with technical, tactical, physical, mental and potential ratings, strengths, development areas and a recommendation. The scout chooses whether to share a report with the club.
- Reports and comparison: the public market supports shortlisting and side-by-side player comparison. The club workspace can print individual player briefs and a club player register.
- Public pages: public player market, player profiles and club pages explain that Koroma Leone Tech platform verification is not FIFA, SLFA, league or government accreditation. The parties remain responsible for identity, safeguarding, contract, eligibility and association checks.

Supabase setup for this phase is recorded in:
- `20261124191027_football_network_performance_expansion.sql`
- `20261124191255_football_player_marketplace_activation.sql`
- `20261124191446_football_transfer_completion_market_sync.sql`
- `20261124192102_football_network_trigger_insert_guard.sql`
- `20261124192514_football_network_public_projection_hardening.sql`
- `20261124192536_football_network_public_consent_predicate.sql`
- `20261124192606_football_network_public_select_policy_split.sql`
- `20261124193000_football_transfer_offer_amounts.sql`

No players, transfer offers, fees, scout reports or sample clubs are seeded. Clubs must enter real information, confirm consent and publish eligible profiles before records appear publicly.

## Football Club Onboarding & Verification

- Public club application (unified business registration): `business-application.html?application=football-club`
- Developer review module: `football-club-onboarding-admin.js`
- Public website verification badge: `club-website.html`
- Club manager workspace: sign in through `index.html`; the Football Club Website Studio opens automatically for the `Sports & Local League Management` workspace.
- Supabase migrations:
  - `20261124131250_football_club_media_storage_policy_fix.sql`
  - `20261124135312_football_player_scouting_portal.sql`
  - `20261124143125_football_club_onboarding_verification_centre.sql`
  - `20261124143656_football_club_onboarding_verification_guard.sql`
  - `20261124144223_football_club_onboarding_private_rpc_hardening.sql`

Email-confirmed applicants can submit club details and optional private supporting evidence. The platform developer can request information, reject, or approve an application. Approval atomically approves the platform account, creates a club-owned workspace, assigns the applicant as workspace owner, activates the football website module, creates a verified but unpublished website draft, and leaves developer delegation inactive until the club explicitly authorises it. A verified badge represents Koroma Leone Tech's platform review only; it is not FIFA, SLFA, league or government accreditation.


## Global Scout Recruitment Centre

The private developer console links to `football-scout-recruitment.html`, a developer-only outreach CRM for recording professional scout, club recruitment, academy and agency prospects; tracking contact status and follow-up dates; and drafting invitation emails for the developer to review and send. It does not automatically contact prospects, create scout accounts or mark anyone verified. Actual scout registration and platform verification continue through `football-scouting.html`. Apply `supabase/migrations/20261125180000_football_scout_recruitment_centre.sql` in the connected Supabase SQL Editor before using the centre. The migration exposes developer-checked RPCs and does not grant public or ordinary business users access to recruitment records.
