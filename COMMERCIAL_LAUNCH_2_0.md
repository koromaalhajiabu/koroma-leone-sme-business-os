# KLT Commercial Launch 2.0 — Build, Sell, Manage and Scale

**Status:** Active official development milestone  
**Product scope:** Koroma Leone Tech SME Business OS  
**Independent product excluded:** SLFA League App (separate repository and Supabase database)

## Purpose

Move the SME Business OS from a feature-rich software workspace into a commercially operable subscription product. The milestone prioritises customer onboarding, self-service, payment controls, supportability, retention and reliable operations. It does not combine the separately operated SLFA League App with SME OS accounts, billing, code or data.

## Delivered checkpoint

- One-time 14-day Professional free trial for an eligible account's first SME workspace. Trial allocation is server-side and limited to one per account.
- Customer Self-Service Centre embedded in Plans & Billing.
- Owner/admin business profile editing for workspace name, contact email, telephone, address and website.
- Owner/admin team access management for existing, email-confirmed Koroma Leone accounts.
- Owner membership cannot be changed through the team manager. Customers cannot self-change their own team membership.
- Team access changes are checked against the active subscription's seat capacity and recorded in the business audit log.
- Only the workspace owner can grant, change or deactivate another administrator; workspace admins cannot escalate another account to admin.
- Subscription status, plan choices, invoice history, and submitted payment status remain visible in the customer workspace.
- Printable subscription invoices.
- Time-limited signed URLs for private subscription-payment receipt evidence.
- Existing manual developer verification remains required before subscription activation.
- SME OS release metadata, service-worker cache and GitHub Pages asset references updated.

## Commercial workflow

1. Customer registers and verifies their account.
2. Customer submits a business application and waits for platform approval under the existing onboarding gate.
3. Eligible first-time accounts receive the Professional 14-day trial.
4. Customer reviews plans and requests a SLE or USD invoice when ready to subscribe or renew.
5. Customer pays using the invoice's published manual payment instructions and submits the exact amount, transaction reference and receipt.
6. The platform developer checks the payment and manually verifies or rejects it.
7. The subscription activates only after verification; the customer sees the result in the Self-Service Centre.
8. Workspace owners/admins maintain profile and team access within their plan limits.

## Safety and operating rules

- Trial entitlement is one per customer account, not one per workspace.
- A new payment reference or receipt is evidence for review, not proof of funds and not an activation event.
- Private receipts remain in the private storage bucket; customer links are short-lived signed URLs.
- Team-management RPCs are authenticated and owner/admin scoped. The owner cannot be changed through this workflow.
- Seat limits are enforced by the database capacity trigger as well as the user interface.
- Existing seven-day renewal grace policy remains separate from the 14-day free trial.
- The SME OS and SLFA League App must remain separate in their repositories, Supabase projects, release management and customer/billing models.

## Remaining acceptance work

- Run a complete customer test using a non-developer account: registration, approval, 14-day trial, profile save, team add/deactivate/reactivate, invoice creation, receipt submission and developer verification.
- Confirm 14-day expiry and online-access transitions with safe test subscriptions in a non-production test workspace.
- Test invoice print/save-to-PDF and private receipt links on Android Chrome and desktop browsers.
- Verify emails and support-ticket response workflows for trial expiry, renewal and payment outcomes.
- Establish a documented customer onboarding and support-response procedure.
- Add an operational commercial dashboard for trials, conversions, renewals, churn, verified revenue and outstanding payment reviews.
- Review plan pricing and product packaging before broad public advertising.

## Definition of completion

The milestone is complete only when the remaining acceptance tests have passed with test customer accounts, manual payment verification and workspace isolation confirmed, and the release record and customer-facing terms match the implemented behaviour.
