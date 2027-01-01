-- Municipal Revenue (FCC) acceptance test
-- (MODULE_READINESS_ACCEPTANCE_MATRIX.md: MUN-001 through MUN-004). Exercises
-- the REAL public RPC (public.municipal_record_collector_payment) and REAL
-- Row Level Security policies against a synthetic council, wards, taxpayers
-- and collectors - it does not mock anything.
--
-- SAFE TO RUN AGAINST PRODUCTION: everything happens inside one statement
-- (an anonymous DO block). It never issues COMMIT. On success it finishes by
-- deliberately raising an exception carrying the JSON test report, which
-- rolls back every insert/update it made automatically. Nothing persists
-- either way. Confirmed empirically on 2027-01-01 against the live
-- "Koroma Leone Tech" project: re-querying for the synthetic council name
-- immediately after running this returned zero rows.
--
-- A NOTE ON METHOD: an early draft of this test wrapped "set local role
-- anon;" inside the same begin/exception block as a query that was expected
-- to (and did) throw "permission denied". That is a trap worth flagging for
-- anyone extending this file: PL/pgSQL rolls back to an implicit savepoint
-- when an exception is caught, and that rollback undoes "set local role"
-- too, silently restoring the previous (far more privileged) session role
-- for every check after it. The first run of this test appeared to show
-- anon reading payment rows it shouldn't be able to; that was this bug in
-- the test script, not a real vulnerability - confirmed by moving
-- "set local role anon" outside any begin/exception block and re-running,
-- which then correctly showed anon denied (and a diagnostic line recording
-- current_user = 'anon' at the moment of the check, to make sure this
-- doesn't regress silently).
--
-- Run it with:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=0 -f supabase/tests/municipal_revenue_acceptance_test.sql
-- or paste it into the Supabase SQL Editor. The test result is the error
-- message text starting with "QA_TEST_RESULT:" - every "ok" field must be
-- true; any "ok": false names a real regression, not an expected failure.
--
-- What this verifies:
--   - A citizen with a linked taxpayer account can read only their own
--     taxpayer record, not another taxpayer's, and cannot edit their own
--     taxpayer identity record (MUN-001, MUN-003).
--   - A revenue collector assigned to Ward 1 can record a cash payment
--     against a Ward 1 taxpayer's bill through the real RPC (MUN-002,
--     MUN-004).
--   - Duplicate idempotency-key submission of the same payment returns the
--     original payment rather than creating a second row - the existing
--     duplicate-submission precedent this codebase already uses (MUN-004).
--   - That same collector is denied (by the RPC's own area check) from
--     recording a payment against a Ward 2 taxpayer's bill - outside their
--     assigned collection area (MUN-002).
--   - Neither a citizen nor a collector can edit a taxpayer's identity
--     fields directly - that is restricted to manager-tier roles
--     (owner/admin/manager/accountant) by RLS (MUN-002).
--   - Unauthenticated (anon) requests are denied on both taxpayers and
--     payments.
--
-- What this does NOT cover (left out deliberately):
--   - MUN-005 (admin reconciliation and audit export) - the reversal and
--     reconciliation RPCs (public.municipal_revenue_reverse_payment,
--     klt_municipal_reconciliation_controls) were not exercised this round.
--   - MUN-006 (external e-payment provider settlement) - that requires a
--     real settlement report from the payment provider to reconcile
--     against, which is not something this script can fabricate safely;
--     it needs a live integration test with the provider, not a SQL test.
--   - Licences, market stalls, properties, inspections and enforcement
--     cases - only the core taxpayer/bill/payment/collector-assignment
--     slice was exercised.
--
-- Confirmed before writing this test: this module already has a normal
-- migration history in this repo (unlike Hospital Management, which has
-- none) and an established idempotency-key pattern that the storefront fix
-- in this same round of work was modeled on.

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_collector_1 uuid := gen_random_uuid();
  v_collector_2 uuid := gen_random_uuid();
  v_citizen_1 uuid := gen_random_uuid();
  v_citizen_2 uuid := gen_random_uuid();
  v_business uuid := gen_random_uuid();
  v_ward_1 uuid := gen_random_uuid();
  v_ward_2 uuid := gen_random_uuid();
  v_taxpayer_1 uuid := gen_random_uuid();
  v_taxpayer_2 uuid := gen_random_uuid();
  v_bill_1 uuid := gen_random_uuid();
  v_bill_2 uuid := gen_random_uuid();
  v_log jsonb := '[]'::jsonb;
  v_count int;
  v_payment record;
  v_payment2 record;
  v_key text := 'qa-mun-test-key-' || gen_random_uuid()::text;
begin
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_owner, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-mun-owner@example.invalid','x', now(), now(), now(), '{}', '{}'),
    (v_collector_1, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-mun-collector-1@example.invalid','x', now(), now(), now(), '{}', '{}'),
    (v_collector_2, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-mun-collector-2@example.invalid','x', now(), now(), now(), '{}', '{}'),
    (v_citizen_1, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-mun-citizen-1@example.invalid','x', now(), now(), now(), '{}', '{}'),
    (v_citizen_2, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-mun-citizen-2@example.invalid','x', now(), now(), now(), '{}', '{}');
  v_log := v_log || jsonb_build_object('step','setup_users','ok',true);

  insert into public.businesses(id, name, industry, owner_user_id)
  values (v_business, 'QA Municipal Council', 'Municipal Revenue', v_owner);
  v_log := v_log || jsonb_build_object('step','setup_business','ok',true);

  insert into public.platform_customer_approvals(user_id, status)
  values (v_owner,'approved'),(v_collector_1,'approved'),(v_collector_2,'approved'),(v_citizen_1,'approved'),(v_citizen_2,'approved')
  on conflict (user_id) do update set status='approved';
  v_log := v_log || jsonb_build_object('step','setup_approvals','ok',true);

  insert into public.business_members(business_id, user_id, role, is_active)
  values
    (v_business, v_owner, 'owner', true),
    (v_business, v_collector_1, 'revenue_collector', true),
    (v_business, v_collector_2, 'revenue_collector', true),
    (v_business, v_citizen_1, 'viewer', true),
    (v_business, v_citizen_2, 'viewer', true);
  v_log := v_log || jsonb_build_object('step','setup_business_members','ok',true);

  insert into public.municipal_revenue_wards(id, business_id, name) values
    (v_ward_1, v_business, 'QA Ward 1'),
    (v_ward_2, v_business, 'QA Ward 2');
  v_log := v_log || jsonb_build_object('step','setup_wards','ok',true);

  insert into public.municipal_revenue_collector_assignments(business_id, user_id, ward_id, is_active)
  values (v_business, v_collector_1, v_ward_1, true);
  v_log := v_log || jsonb_build_object('step','setup_collector_assignment','ok',true);

  insert into public.municipal_revenue_taxpayers(id, business_id, taxpayer_number, full_name, ward_id)
  values
    (v_taxpayer_1, v_business, 'QA-TP-1','Citizen One', v_ward_1),
    (v_taxpayer_2, v_business, 'QA-TP-2','Citizen Two', v_ward_2);
  v_log := v_log || jsonb_build_object('step','setup_taxpayers','ok',true);

  insert into public.municipal_revenue_taxpayer_accounts(business_id, taxpayer_id, user_id)
  values (v_business, v_taxpayer_1, v_citizen_1);
  v_log := v_log || jsonb_build_object('step','setup_taxpayer_account_link','ok',true);

  insert into public.municipal_revenue_bills(id, business_id, bill_number, taxpayer_id, revenue_category, description, amount_due)
  values
    (v_bill_1, v_business, 'QA-BILL-1', v_taxpayer_1, 'property_rate', 'QA test bill 1', 500000),
    (v_bill_2, v_business, 'QA-BILL-2', v_taxpayer_2, 'property_rate', 'QA test bill 2', 300000);
  v_log := v_log || jsonb_build_object('step','setup_bills','ok',true);

  -- Citizen 1: own taxpayer record only, no edit rights
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_citizen_1,'role','authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_count from public.municipal_revenue_taxpayers where id=v_taxpayer_1;
  v_log := v_log || jsonb_build_object('step','citizen_reads_own_taxpayer','ok',v_count=1);
  select count(*) into v_count from public.municipal_revenue_taxpayers where id=v_taxpayer_2;
  v_log := v_log || jsonb_build_object('step','citizen_cannot_read_other_taxpayer','ok',v_count=0,'rows_visible',v_count);

  begin
    update public.municipal_revenue_taxpayers set full_name='Hacked Name' where id=v_taxpayer_1;
    get diagnostics v_count = row_count;
    v_log := v_log || jsonb_build_object('step','citizen_cannot_edit_taxpayer_identity','ok',v_count=0,'rows_affected',v_count);
  exception when others then
    v_log := v_log || jsonb_build_object('step','citizen_cannot_edit_taxpayer_identity','ok',true,'expected_denial',SQLERRM);
  end;
  reset role;

  -- Collector 1 (assigned to Ward 1): records a payment in their own area
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_collector_1,'role','authenticated')::text, true);
  set local role authenticated;
  select * into v_payment from public.municipal_record_collector_payment(v_business, v_bill_1, 100000, 'cash', null, v_key);
  v_log := v_log || jsonb_build_object('step','collector1_records_payment_in_area','ok',v_payment.payment_id is not null,'receipt',v_payment.receipt_number,'new_balance',v_payment.new_balance);

  -- Duplicate idempotency-key submission must return the SAME payment
  select * into v_payment2 from public.municipal_record_collector_payment(v_business, v_bill_1, 100000, 'cash', null, v_key);
  v_log := v_log || jsonb_build_object('step','duplicate_idempotency_key_suppressed','ok',v_payment2.payment_id=v_payment.payment_id);

  select count(*) into v_count from public.municipal_revenue_payments where bill_id=v_bill_1;
  v_log := v_log || jsonb_build_object('step','no_duplicate_payment_row_created','ok',v_count=1,'rows',v_count);

  -- Collector 1 must be denied for a bill outside their assigned ward
  begin
    perform public.municipal_record_collector_payment(v_business, v_bill_2, 50000, 'cash', null, 'qa-mun-test-key-' || gen_random_uuid()::text);
    v_log := v_log || jsonb_build_object('step','collector1_denied_outside_area','ok',false,'problem','collector recorded a payment outside their assigned ward - ACCESS CONTROL GAP');
  exception when others then
    v_log := v_log || jsonb_build_object('step','collector1_denied_outside_area','ok',true,'expected_denial',SQLERRM);
  end;

  -- Collector cannot edit taxpayer identity fields either
  begin
    update public.municipal_revenue_taxpayers set full_name='Hacked By Collector' where id=v_taxpayer_1;
    get diagnostics v_count = row_count;
    v_log := v_log || jsonb_build_object('step','collector_cannot_edit_taxpayer_identity','ok',v_count=0,'rows_affected',v_count);
  exception when others then
    v_log := v_log || jsonb_build_object('step','collector_cannot_edit_taxpayer_identity','ok',true,'expected_denial',SQLERRM);
  end;
  reset role;

  -- Anon checks: "set local role anon" is kept OUTSIDE any begin/exception
  -- block (see header note) so a caught permission-denied error on one
  -- check cannot silently roll back the role change before the next check.
  perform set_config('request.jwt.claims', '', true);
  set local role anon;

  begin
    select count(*) into v_count from public.municipal_revenue_taxpayers where id in (v_taxpayer_1, v_taxpayer_2);
    v_log := v_log || jsonb_build_object('step','anon_taxpayer_denial','ok',v_count=0,'rows_visible',v_count);
  exception when others then
    v_log := v_log || jsonb_build_object('step','anon_taxpayer_denial','ok',true,'expected_denial',SQLERRM);
  end;

  begin
    select count(*) into v_count from public.municipal_revenue_payments where bill_id=v_bill_1;
    v_log := v_log || jsonb_build_object('step','anon_payment_denial','ok',v_count=0,'rows_visible',v_count);
  exception when others then
    v_log := v_log || jsonb_build_object('step','anon_payment_denial','ok',true,'expected_denial',SQLERRM);
  end;

  -- Diagnostic: prove the two anon checks above actually ran as anon.
  v_log := v_log || jsonb_build_object('step','diag_current_role_during_anon_checks','current_user',current_user::text);

  reset role;

  raise exception 'QA_TEST_RESULT: %', v_log::text;
end $$;
