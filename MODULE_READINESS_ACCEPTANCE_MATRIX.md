# Koroma Leone SME Business OS — Module Readiness and Acceptance Matrix

**Assessment date:** 17 December 2026  
**Assessment owner:** Koroma Leone Tech  
**Purpose:** Separate implemented features from tested, pilot-ready and independently assured modules.  
**Assessment type:** Internal engineering readiness register. This is not a certification, penetration-test report, statutory audit or accounting opinion.

## 1. Readiness levels

Use these labels consistently:

- **PASS — retained evidence:** the stated scenario has been executed and a sanitized log, test run or reproducible result is retained.
- **DEVELOPER-ATTESTED:** the developer reports that the flow worked, but the evidence package is incomplete.
- **IMPLEMENTED / NOT TESTED:** code, database objects or interface exist, but a successful acceptance run has not been retained.
- **PARTIAL — CONTROL VERIFIED:** selected technical controls passed, but full module workflows remain untested.
- **PAUSED / DEVELOPER-ONLY:** the module is not currently offered as a customer-facing production service.
- **BLOCKED FOR LIVE SENSITIVE DATA:** do not enter real sensitive records until the required privacy, security and recovery gates pass.

A module is not production-ready merely because its menu item, page, database tables or API exist.

## 2. Current module snapshot

| Module | Evidence currently available | Readiness status | Gate before ordinary customer production use |
|---|---|---|---|
| Core SME sales, POS, products and inventory | Business/product tenant-read test passed with two temporary authenticated accounts. Subscription-expiry write gate and storefront/branch extensions are active on 22 core SME tables; controlled expiry, delivery-continuity and storefront tests have passed. Browser and PWA smoke checks exist. | **PARTIAL — CONTROL VERIFIED** | Complete full cashier/manager/admin workflows, offline checkout and reconnect, duplicate retry, stock accuracy, sale/purchase reversal, branch scoping and device recovery using a dedicated test workspace. |
| Customers, suppliers, purchasing and expenses | Business-scoped sync RPCs, stable client IDs and sync receipts exist; approval gates exist for expenses and purchases. Core tables are included in subscription write enforcement. | **PARTIAL — CONTROL VERIFIED** | Test each role's permitted and denied actions, approvals, duplicate sync, failed sync recovery, receipts and audit trail with separate test accounts. |
| Bookkeeping and accounting | Double-entry posting, posting triggers, journal protections, period controls and bookkeeping workspace exist. Accounting JavaScript/PWA checks have passed. No qualified accountant's sign-off is recorded. | **IMPLEMENTED — ACCOUNTANT REVIEW OPEN** | Reconcile representative sales, purchases, COGS, expenses, cashbook, payroll, tax, bank reconciliation, journal reversal, period close and financial statements. Obtain qualified accountant review of the accounting policy and IFRS for SMEs mapping. |
| Plans, subscriptions and billing | Manual payment submission and developer verification functions enforce invoice amount/currency, receipt and duplicate-reference controls. Expiry and grace processing exist. Core SME write restriction is live and passed 13 controlled tests. | **PARTIAL — BACKEND CONTROL VERIFIED** | Complete a real customer test cycle in a non-production workspace: invoice, payment receipt submission, developer approval/rejection, renewal, grace, expiry, read-only restriction and reactivation. Verify payment and export remain available at each step. |
| School Management | School, parent, teacher and student portals, admission, progression and reporting objects/scripts exist. The developer previously reported a functional test, but dated test artifacts were not supplied to the evidence register. | **DEVELOPER-ATTESTED** | Test a synthetic school end to end: admission, student/guardian linking, photo and document upload, teacher/role access, attendance, grades, progression, parent messages, export, audit and cross-school denial. |
| Freetown City Council / Municipal Revenue | `supabase/tests/municipal_revenue_acceptance_test.sql` verifies, against the live database with synthetic data, that collector area-scoping, taxpayer self-view limits, taxpayer-identity write protection, payment idempotency and anonymous denial (MUN-001 through MUN-004) all genuinely hold. The FCC workspace is present and developer-owned. | **PARTIAL — CORE RPC/RLS ACCEPTANCE RUN RETAINED** | Reconciliation/audit export (MUN-005) and collector password change are not yet exercised. Do not claim integration with a council payment provider until a live provider/council test exists (MUN-006). |
| Hospital Management | `supabase/tests/hospital_acceptance_test.sql` verifies, against the live database with synthetic data, that tenant isolation and role-based clinical-data scoping (HOS-002, HOS-004) genuinely hold at the RLS layer. No retained end-to-end patient workflow, attachment/backup test or independent privacy review is recorded, and this module's 18 tables have no migration file in this repo. | **BLOCKED FOR LIVE PATIENT DATA** | Before real patient records: assess health-data privacy, consent, secure document storage, retention, incident response and restore; add a baseline migration capturing the live hospital schema. Then test synthetic patient registration UI flow, prescriptions/billing linkage and attachment handling. |
| Professional Photo Studio | `supabase/tests/photo_studio_acceptance_test.sql` verifies, against the live database with synthetic data, that the AI-editing RPC genuinely enforces client consent, a current consent-notice version, a valid operation name and the per-user daily rate limit (PST-005, partial PST-002), and that one studio's staff cannot read a different studio's bookings or gallery items (PST-004). A successful end-to-end edit/export/persistence test against the real image-processing Edge Function has not been retained. | **PARTIAL — CONSENT/RATE-LIMIT/TENANT ACCEPTANCE RUN RETAINED** | Still open: upload limits and MIME/content validation (PST-001), output dimensions/quality and save/reopen/failure-recovery against the real Edge Function (PST-002, PST-003), and mobile usability. |
| Public Storefront and Delivery Tracking | Public storefront and tracking pages/RPCs exist. Production DB privacy hardening has removed address, rider identity/contact and event-note fields from public tracking; anonymous access to legacy checkout RPC v1/v2 was revoked. | **PARTIAL — PRIVACY DB CONTROL APPLIED** | Merge and run the updated browser regression test, then test public order creation through v3, duplicate checkout, customer order status, merchant fulfilment, delivery updates and private-field non-disclosure. |
| Digital Academy / WASSCE | Student and administrator pages exist. The Playwright smoke test still verifies only shell rendering and mobile overflow. `supabase/tests/academy_acceptance_test.sql` now exercises the real student-facing RPCs and RLS policies end to end (run and passed against the live project on 2026-12-31; it is self-rolling-back and leaves no data behind). Confirmed: enrolment is payment-gated before quiz access (ACA-002), quiz scoring is correct and attempts/enrolments are invisible to a different student (ACA-003, part of ACA-005), certificate issuance correctly refuses an incomplete course, and public certificate verification does not leak on an unknown number (ACA-006). | **PARTIAL — STUDENT RPC/RLS ACCEPTANCE RUN RETAINED** | Still untested: student registration/email confirmation (ACA-001, a Supabase Auth/GoTrue flow, not SQL), instructor/admin-side permissions (ACA-004), written-response/assignment marking (the other half of ACA-005), and WASSCE-specific flows. Re-run `supabase/tests/academy_acceptance_test.sql` after any change to academy RLS policies or RPCs, and whenever the referenced course/quiz id changes. |
| Affiliate Marketing / External Networks | Affiliate foundation, membership, commission and external-network schema/functions exist. No independent payout reconciliation or live provider-account verification is retained. | **PAUSED / DEVELOPER-ONLY UNTIL VERIFIED** | Verify program eligibility, attribution, commission calculation, reversals, fraud/duplicate protection, payout identity and settlement against provider statements before exposing to customers. |
| Football Club / Player / Scout tools | `supabase/tests/football_scouting_acceptance_test.sql` verifies, against the live database with synthetic data, that the publication guard trigger genuinely refuses to expose a player's discovery profile without recorded consent (guardian consent specifically for a minor), that withdrawing consent hides an already-published profile, and that a club's private consent records stay private to that club while its public, consented profile is correctly visible to other clubs and anonymous visitors (FTR-001 consent half, FTR-002). | **PARTIAL — CONSENT/VISIBILITY ACCEPTANCE RUN RETAINED** | Still open: club onboarding, scout verification gating (the other half of FTR-001), transfer offers/approvals (FTR-003), club approvals, and cross-club denial on non-public tables beyond consents. |
| Travel & Migration Desk | Portal, invite, applicant and document workflows are present in the repository. The project is not part of the current delivery priority and is developer-reserved. | **PAUSED / DEVELOPER-ONLY** | Do not market or accept real recruitment/visa cases until legal, licensing, consent, document-security, partner verification, applicant privacy and full case-lifecycle review are complete. |

## 3. Cross-module acceptance gates

Every customer-facing module must pass the relevant gates below. A test must use synthetic data in a dedicated test workspace unless a qualified reviewer has approved a controlled production test.

### GATE-A — Authentication, role and tenant isolation
1. Sign in as two different customer identities with two distinct workspaces.
2. Confirm each identity can read only its own workspace records and only the records permitted by its role.
3. Attempt direct API/RPC access to another workspace using a guessed or substituted UUID; expect denial or zero rows.
4. Test owner, administrator, manager, staff and read-only roles separately.
5. Verify suspended, frozen, unapproved and expired accounts cannot bypass server-side checks.

### GATE-B — Business workflow and data correctness
1. Complete the primary create, read, update, approval and export workflow.
2. Verify required fields, bounds, dates, amounts, status transitions and references server-side.
3. Repeat the same request/event to test idempotency and duplicate prevention.
4. Test rejected, interrupted and partially completed workflows.
5. Verify the audit history identifies the actor, workspace, record and action.

### GATE-C — Offline, sync and device loss
1. Create an eligible transaction while offline and confirm it remains queued locally.
2. Reconnect and verify exactly one cloud transaction is created.
3. Retry the same event and verify no duplicate is posted.
4. Simulate an interrupted upload and conflicting server update.
5. Clear site data only in the disposable test profile; confirm cloud-synced records can be recovered and unsynced records are clearly identified as at risk.
6. Verify browser persistent-storage status/request on supported Android and desktop browsers. A granted persistent-storage request is not a backup.

### GATE-D — Data export, backup and restore
1. Export a business's data and verify its contents and workspace scope.
2. Confirm private files remain private and cannot be fetched by another tenant.
3. Restore the latest encrypted database backup into a separate disposable PostgreSQL/Supabase target.
4. Verify business rows, foreign keys, RLS policies, indexes and representative document access.
5. Record exclusions such as Auth passwords/MFA/sessions, project secrets and provider settings.

### GATE-E — Mobile, accessibility and failure recovery
1. Test a 390×844 mobile viewport and a desktop viewport.
2. Confirm navigation, forms, dialogs and tables remain usable without horizontal overflow.
3. Test keyboard access, visible focus, labels and contrast.
4. Test slow network, offline transition, server errors, retry and timeouts.
5. Retain screenshots, console output, exact build commit and test run link.

## 4. Module-specific acceptance suites

Use the IDs below in test records and defects.

### Core SME operations
- **SME-001:** Owner creates a workspace; staff member is invited and receives only assigned role permissions.
- **SME-002:** Cashier records a sale; stock reduces exactly once; receipt totals and payment method are correct.
- **SME-003:** Duplicate sync event is replayed; no second sale or stock deduction occurs.
- **SME-004:** Offline sale is queued, network restored, sync completes; cloud receipt and local status agree.
- **SME-005:** Storekeeper attempts a finance-only action; server denies it.
- **SME-006:** Workspace expires; new sale, purchase, product/customer/supplier change, expense, stock and journal write are blocked while prior records remain readable/exportable.
- **SME-007:** Payment is submitted and verified; access is reactivated only after the authoritative subscription state changes.
- **SME-008:** A second business identity cannot read or change the first business's products, customers, stock or transactions.

### Bookkeeping and accounting
- **ACC-001:** Balanced journal posts; unbalanced journal is rejected.
- **ACC-002:** Posted journal cannot be edited/deleted; reversal creates a linked reversing entry.
- **ACC-003:** Trial balance debits equal credits for the test period.
- **ACC-004:** Inventory receipt, sale, COGS and return postings reconcile to stock valuation.
- **ACC-005:** Cashbook and bank statement reconciliation matches a known test statement.
- **ACC-006:** Period close blocks backdated postings; authorized reopening records a reason and actor.
- **ACC-007:** Financial statements reconcile to the ledger and are reviewed by a qualified accountant.

### School Management
- **SCH-001:** Admin creates a school term and a student admission using synthetic records.
- **SCH-002:** Student photo and admission documents upload to private storage and download only for authorized school staff.
- **SCH-003:** Parent invitation links the correct guardian to the correct student; another guardian cannot enumerate student records.
- **SCH-004:** Teacher sees only assigned classes/subjects and records attendance/marks.
- **SCH-005:** Student progression, term report and parent message receipts reconcile with the student's history.
- **SCH-006:** Student/guardian cannot view another school or student.

### Municipal Revenue
- **MUN-001:** Council admin creates taxpayer and collector accounts; no anonymous self-registration grants operational access. *Verified* — `supabase/tests/municipal_revenue_acceptance_test.sql` confirms anonymous requests are denied on both taxpayer and payment tables.
- **MUN-002:** Collector sees only assigned collection work and cannot edit taxpayer identity or another collector's records. *Verified* — the same test confirms a collector assigned to one ward is denied (by the real RPC's own area check) from recording a payment for a taxpayer in a different ward, and that neither a collector nor a citizen can edit taxpayer identity fields directly (RLS restricts that to manager-tier roles).
- **MUN-003:** Taxpayer sees only their own taxpayer ID, assessment and payment history. *Verified* — a citizen with a linked taxpayer account can read their own taxpayer record but not another taxpayer's.
- **MUN-004:** Payment method, reference, amount, receipt and status are validated; duplicate reference is rejected. *Verified* — a collector recording a cash payment through the real RPC with the same idempotency key twice gets back the same payment both times; only one payment row is created.
- **MUN-005:** Council admin reconciles collections and exports an audit report. *Not verified this round* — the reversal and reconciliation RPCs were not exercised.
- **MUN-006:** External e-payment provider settlement is tested against its authoritative transaction report before the integration is described as live. *Not automatable* — requires a real settlement report from the payment provider to reconcile against.

### Hospital Management
- **HOS-001:** Synthetic patient is registered with a unique patient identity. *Not verified this round* — schema supports it but the registration UI flow itself was not exercised.
- **HOS-002:** Reception, clinician, pharmacy and billing roles see only the minimum required records. *Partially verified* — `supabase/tests/hospital_acceptance_test.sql` confirms a doctor can read/update their own business's patients and diagnoses, and that a receptionist can read the patient roster but is denied the clinical diagnosis table, directly against live RLS policies. Pharmacy/billing roles and the full per-table role matrix were not exercised.
- **HOS-003:** Encounter, diagnosis, prescription, dispensing and payment histories are linked correctly. *Not verified this round* — only patient→encounter→diagnosis linkage was exercised; prescriptions, dispensing and billing were not.
- **HOS-004:** Unauthorized users cannot search, export or download another patient's records. *Verified for the database layer* — the same test confirms a doctor at business A cannot read or update business B's patient, and that anonymous (unauthenticated) requests are denied on both patients and diagnoses. Search/export/download behavior at the UI layer was not exercised.
- **HOS-005:** Patient attachments are private, backed up and restorable. *Not verified.*
- **HOS-006:** Privacy, retention, incident and qualified clinical workflow reviews are documented before live use. *Not verified — requires human/legal review, not automatable.*

### Photo Studio
- **PST-001:** Allowed image types upload; oversized, malformed and unsupported files are rejected. *Not verified this round* — requires exercising the real upload path, not just the gallery table's plain columns.
- **PST-002:** Each editing operation produces the expected output dimensions and preserves the source unless the user explicitly replaces it. *Partially verified* — `supabase/tests/photo_studio_acceptance_test.sql` confirms the per-user daily AI-edit rate limit (10/day) is enforced at the database layer. Output dimensions/quality against the real image-processing Edge Function were not exercised.
- **PST-003:** Edit result saves and reopens correctly; failed external AI calls do not corrupt source assets. *Not verified this round.*
- **PST-004:** Customer A cannot access Customer B's originals or generated images. *Verified as tenant isolation* — the same test confirms a second studio's staff cannot read a different studio's bookings or gallery items at all. (This module is staff-operated; clients are booking records, not separate logins, so there is no customer-to-customer login scenario to test directly.)
- **PST-005:** Consent and external processing disclosures are shown before an image leaves the browser for AI processing. *Verified at the database layer* — `photo_studio_reserve_ai_edit` refuses to proceed without explicit client consent, refuses a stale/mismatched consent-notice version, refuses an unrecognised operation name, and records consent audit fields (who, when, which notice version) on a valid call. Whether the consent dialog is actually shown in the browser before the call is made was not re-verified this round.

### Storefront and Delivery
- **WEB-001:** Public visitor can view only published storefront and product data.
- **WEB-002:** Public checkout v3 validates price, inventory, customer contact and duplicate submission.
- **WEB-003:** Public tracking displays progress and timestamps without customer address, rider identity/contact or private notes.
- **WEB-004:** Merchant can process orders and update delivery status without exposing private details publicly.
- **WEB-005:** Existing order tracking continues while a business is read-only; no new order is accepted after subscription expiry.

### Digital Academy / WASSCE
- **ACA-001:** Student registration and email confirmation work.
- **ACA-002:** Enrollment and payment are verified before access to paid content.
- **ACA-003:** Student progress, assignments and quiz attempts are scoped to the signed-in learner.
- **ACA-004:** Instructor/admin permissions are enforced at the database/API layer.
- **ACA-005:** Written response marking, score calculations and certificate eligibility are reproducible.
- **ACA-006:** Certificate verification returns only the approved public verification data.

### Affiliate and Football/Scouting
- **AFF-001:** Referral attribution and commission are calculated once, with reversals for refunded/fraudulent transactions. *Not verified this round.*
- **AFF-002:** Payout can only be marked complete with a verified provider settlement reference. *Not verified this round.*
- **FTR-001:** Player consent/guardian consent and scout verification are checked before discovery data is exposed. *Verified for consent* — `supabase/tests/football_scouting_acceptance_test.sql` confirms a database-level trigger refuses to publish any discovery profile with no consent recorded, refuses to publish a minor's profile without guardian consent specifically, and that withdrawing consent hides an already-published profile again. Scout verification gating was not exercised this round.
- **FTR-002:** Club staff see only their club's private records; public pages expose only approved projections. *Verified* — the same test confirms a second club cannot read another club's private consent records but can see its public, consented scouting profile, and that an anonymous visitor is denied on the consents table while still seeing the public profile.
- **FTR-003:** Transfer offer and approval transitions are audited and idempotent. *Not verified this round* — `football_transfer_requests` needs its own test given the scaffolding (source/destination club, offer amounts, status transitions) involved.

### Travel & Migration Desk
- **TRV-001:** Only authorized staff create and review applicant cases.
- **TRV-002:** Applicant invitation is single-use, time-limited and links only to the invited email and case.
- **TRV-003:** Applicant can see only explicitly customer-visible case history and documents.
- **TRV-004:** Private case notes, identity documents and partner records are not public.
- **TRV-005:** Licensing, recruitment law, partner verification and consent review are signed off before any real customer case is accepted.

## 5. Evidence currently retained

- Two-account tenant isolation: PASS for business and product read isolation, 17 December 2026; see EV-013 in STANDARDS_EVIDENCE_REGISTER.md.
- Core SME subscription expiry gate: PASS for 13 controlled scenarios; see EV-014 in STANDARDS_EVIDENCE_REGISTER.md.
- Public delivery-tracking database privacy: production RPC change applied; browser/front-end regression must pass before the entire public tracking flow is called accepted.
- PWA and Android build pipelines: current main-branch deployment, syntax, browser and APK checks are recorded in GitHub Actions. A green smoke test does not establish every module workflow.
- Backup run #219: encrypted logical PostgreSQL backup package passed export, validation and encryption checks. The replacement SQL-dump recovery drill is pending a fresh successful restore run.

## 6. Release policy

A module may be labelled **Production-ready** only when:
1. Its required module-specific acceptance cases pass.
2. The relevant tenant/role negative tests pass.
3. Its backup and restore requirements are covered.
4. Critical security findings are remediated or formally accepted.
5. A named module owner signs the release record.
6. High-risk legal/accounting/clinical review is completed where relevant.

Do not use real patient, student, taxpayer or applicant records for exploratory tests. Keep test identities and data synthetic, tenant-scoped and removable. Do not describe an untested external payment, AI, certificate or provider integration as live.
