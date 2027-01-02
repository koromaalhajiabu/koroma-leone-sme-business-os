-- Photo Studio acceptance test
-- (MODULE_READINESS_ACCEPTANCE_MATRIX.md: PST-004, PST-005, partial PST-002).
-- Exercises the REAL public.photo_studio_reserve_ai_edit RPC and REAL Row
-- Level Security policies against two synthetic photo studio businesses -
-- it does not mock anything.
--
-- SAFE TO RUN AGAINST PRODUCTION: everything happens inside one statement
-- (an anonymous DO block). It never issues COMMIT. On success it finishes by
-- deliberately raising an exception carrying the JSON test report, which
-- rolls back every insert/update it made automatically. Nothing persists
-- either way. Confirmed empirically on 2027-01-02 against the live
-- "Koroma Leone Tech" project: re-querying for the synthetic studio names
-- immediately after running this returned zero rows.
--
-- Run it with:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=0 -f supabase/tests/photo_studio_acceptance_test.sql
-- or paste it into the Supabase SQL Editor. The test result is the error
-- message text starting with "QA_TEST_RESULT:" - every "ok" field must be
-- true; any "ok": false names a real regression, not an expected failure.
--
-- Context: Photo Studio is staff-operated, not customer-self-service -
-- clients are booking records (photo_studio_bookings.client_name), not
-- separate logins. So "Customer A cannot access Customer B's originals"
-- (PST-004) is enforced here as business-to-business tenant isolation: one
-- studio's staff cannot see a different studio's bookings or gallery items.
-- There is no customer-facing portal table to test for a cross-customer
-- login scenario because none exists in this module.
--
-- What this verifies:
--   - A non-manager business member (e.g. a viewer-role staff account) can
--     still upload to the gallery (matches the deployed policy, which
--     allows any active business member to upload) but cannot delete a
--     gallery item - that is manager-tier only.
--   - A non-manager cannot use AI photo editing at all -
--     photo_studio_reserve_ai_edit requires owner/admin/manager.
--   - A second studio's staff cannot read the first studio's bookings or
--     gallery items at all (tenant isolation) - PST-004.
--   - photo_studio_reserve_ai_edit refuses to proceed without explicit
--     client consent, refuses a stale/mismatched consent notice version,
--     and refuses an unrecognised operation name - PST-005.
--   - A valid, consented edit succeeds and is recorded with its consent
--     audit fields (client_consent, client_consent_at,
--     consent_notice_version) intact - PST-005.
--   - The per-user daily AI-edit rate limit (10/day) is genuinely
--     enforced: nine more edits after the first succeed (ten total), and
--     an eleventh for the same user on the same day is refused - partial
--     PST-002 (this is an output/usage control, not a dimension/quality
--     check).
--
-- What this does NOT cover (left out deliberately):
--   - PST-001 (upload limits, MIME/content validation) - no file actually
--     leaves the browser in this test; photo_studio_gallery_items.mime_type
--     and file_size_bytes are plain columns here, not validated against a
--     real upload. The real validation (if any) lives in the upload
--     path/Edge Function, which this SQL-only test cannot exercise.
--   - PST-002 (output dimensions/quality preserved) and PST-003 (save/
--     reopen, failure recovery) - these require actually calling the AI
--     image-processing Edge Function and inspecting a real image, which is
--     out of scope for a database-level test and also costs real API calls
--     against a real provider.
--   - The business-today (40/day) and business-month (500/month) studio-
--     wide rate limits - only the per-user 10/day limit was exercised, to
--     keep this test's running time and synthetic row count reasonable.
--
-- Confirmed before writing this test: this module already has dedicated
-- consent-notice-validation and AI-client-consent-audit migrations in this
-- repo's history (see the "photo_studio_consent_notice_validation" and
-- "photo_studio_ai_client_consent_audit" migrations) - this test found no
-- regression in that existing work.

do $$
declare
  v_owner_a uuid := gen_random_uuid();
  v_owner_b uuid := gen_random_uuid();
  v_viewer_a uuid := gen_random_uuid();
  v_business_a uuid := gen_random_uuid();
  v_business_b uuid := gen_random_uuid();
  v_booking_a uuid := gen_random_uuid();
  v_gallery_a uuid := gen_random_uuid();
  v_log jsonb := '[]'::jsonb;
  v_count int;
  v_bool boolean;
  v_edit_id uuid;
  i int;
begin
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_owner_a, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-pst-owner-a@example.invalid','x', now(), now(), now(), '{}', '{}'),
    (v_owner_b, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-pst-owner-b@example.invalid','x', now(), now(), now(), '{}', '{}'),
    (v_viewer_a, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-pst-viewer-a@example.invalid','x', now(), now(), now(), '{}', '{}');
  v_log := v_log || jsonb_build_object('step','setup_users','ok',true);

  insert into public.businesses(id, name, industry, owner_user_id)
  values
    (v_business_a, 'QA Photo Studio A', 'Photo Studio', v_owner_a),
    (v_business_b, 'QA Photo Studio B', 'Photo Studio', v_owner_b);
  v_log := v_log || jsonb_build_object('step','setup_businesses','ok',true);

  insert into public.platform_customer_approvals(user_id, status)
  values (v_owner_a,'approved'),(v_owner_b,'approved'),(v_viewer_a,'approved')
  on conflict (user_id) do update set status='approved';
  v_log := v_log || jsonb_build_object('step','setup_approvals','ok',true);

  insert into public.business_members(business_id, user_id, role, is_active)
  values
    (v_business_a, v_owner_a, 'owner', true),
    (v_business_b, v_owner_b, 'owner', true),
    (v_business_a, v_viewer_a, 'viewer', true);
  v_log := v_log || jsonb_build_object('step','setup_business_members','ok',true);

  -- a trigger auto-creates a business_industry_modules row when a business
  -- is created with a matching industry, so this is an upsert rather than a
  -- plain insert.
  insert into public.business_industry_modules(business_id, module_key, is_enabled)
  values (v_business_a, 'photo_studio', true), (v_business_b, 'photo_studio', true)
  on conflict (business_id, module_key) do update set is_enabled=true;
  v_log := v_log || jsonb_build_object('step','setup_module_enabled','ok',true);

  insert into public.photo_studio_bookings(id, business_id, booking_reference, client_name)
  values (v_booking_a, v_business_a, 'QA-BOOK-1', 'QA Test Client A');
  v_log := v_log || jsonb_build_object('step','setup_booking','ok',true);

  -- a plain viewer (not manager) can still upload to the gallery (per the
  -- deployed policy), but cannot delete
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_viewer_a,'role','authenticated')::text, true);
  set local role authenticated;
  insert into public.photo_studio_gallery_items(id, business_id, booking_id, storage_path, file_name, mime_type, file_size_bytes)
  values (v_gallery_a, v_business_a, v_booking_a, 'qa/test.jpg', 'test.jpg', 'image/jpeg', 123456);
  v_log := v_log || jsonb_build_object('step','pst_viewer_can_upload_gallery_item','ok',true);

  begin
    delete from public.photo_studio_gallery_items where id=v_gallery_a;
    get diagnostics v_count = row_count;
    v_log := v_log || jsonb_build_object('step','pst_viewer_cannot_delete_gallery_item','ok',v_count=0,'rows_affected',v_count);
  exception when others then
    v_log := v_log || jsonb_build_object('step','pst_viewer_cannot_delete_gallery_item','ok',true,'expected_denial',SQLERRM);
  end;

  -- PST-005: a non-manager cannot use AI editing at all
  begin
    select public.photo_studio_reserve_ai_edit(v_business_a,'portrait_retouch',true,'2026-12-v1') into v_edit_id;
    v_log := v_log || jsonb_build_object('step','pst005_viewer_cannot_use_ai_editing','ok',false,'problem','non-manager used AI editing - GAP');
  exception when others then
    v_log := v_log || jsonb_build_object('step','pst005_viewer_cannot_use_ai_editing','ok',true,'expected_denial',SQLERRM);
  end;
  reset role;

  -- PST-004: a different studio cannot see this booking/gallery item at all
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_owner_b,'role','authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_count from public.photo_studio_bookings where id=v_booking_a;
  v_log := v_log || jsonb_build_object('step','pst004_other_studio_cannot_read_booking','ok',v_count=0,'rows_visible',v_count);
  select count(*) into v_count from public.photo_studio_gallery_items where id=v_gallery_a;
  v_log := v_log || jsonb_build_object('step','pst004_other_studio_cannot_read_gallery_item','ok',v_count=0,'rows_visible',v_count);
  reset role;

  -- owner A: consent, consent-notice-version and operation-name validation
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_owner_a,'role','authenticated')::text, true);
  set local role authenticated;
  begin
    select public.photo_studio_reserve_ai_edit(v_business_a,'portrait_retouch',false,'2026-12-v1') into v_edit_id;
    v_log := v_log || jsonb_build_object('step','pst005_ai_edit_without_consent_denied','ok',false,'problem','AI edit proceeded without client consent - GAP');
  exception when others then
    v_log := v_log || jsonb_build_object('step','pst005_ai_edit_without_consent_denied','ok',true,'expected_denial',SQLERRM);
  end;

  begin
    select public.photo_studio_reserve_ai_edit(v_business_a,'portrait_retouch',true,'stale-version') into v_edit_id;
    v_log := v_log || jsonb_build_object('step','pst005_ai_edit_stale_consent_notice_denied','ok',false,'problem','AI edit proceeded with a stale consent notice version - GAP');
  exception when others then
    v_log := v_log || jsonb_build_object('step','pst005_ai_edit_stale_consent_notice_denied','ok',true,'expected_denial',SQLERRM);
  end;

  begin
    select public.photo_studio_reserve_ai_edit(v_business_a,'not_a_real_operation',true,'2026-12-v1') into v_edit_id;
    v_log := v_log || jsonb_build_object('step','pst_unsupported_operation_denied','ok',false,'problem','an unrecognised AI operation was accepted - GAP');
  exception when others then
    v_log := v_log || jsonb_build_object('step','pst_unsupported_operation_denied','ok',true,'expected_denial',SQLERRM);
  end;

  -- a valid, consented edit succeeds and is recorded with its consent audit fields
  select public.photo_studio_reserve_ai_edit(v_business_a,'portrait_retouch',true,'2026-12-v1') into v_edit_id;
  v_log := v_log || jsonb_build_object('step','pst005_valid_consented_edit_succeeds','ok',v_edit_id is not null);
  select (client_consent=true and client_consent_at is not null and consent_notice_version='2026-12-v1')
    into v_bool from public.photo_studio_ai_usage where id=v_edit_id;
  v_log := v_log || jsonb_build_object('step','pst005_consent_audit_fields_recorded','ok',v_bool);

  -- per-user daily rate limit: nine more edits succeed (ten total today),
  -- the eleventh must be refused
  for i in 1..9 loop
    perform public.photo_studio_reserve_ai_edit(v_business_a,'portrait_retouch',true,'2026-12-v1');
  end loop;
  select count(*) into v_count from public.photo_studio_ai_usage where business_id=v_business_a and user_id=v_owner_a;
  v_log := v_log || jsonb_build_object('step','pst_ten_edits_recorded','ok',v_count=10,'count',v_count);

  begin
    perform public.photo_studio_reserve_ai_edit(v_business_a,'portrait_retouch',true,'2026-12-v1');
    v_log := v_log || jsonb_build_object('step','pst_daily_rate_limit_enforced','ok',false,'problem','an 11th same-day AI edit for one user was accepted - rate limit not enforced');
  exception when others then
    v_log := v_log || jsonb_build_object('step','pst_daily_rate_limit_enforced','ok',true,'expected_denial',SQLERRM);
  end;
  reset role;

  raise exception 'QA_TEST_RESULT: %', v_log::text;
end $$;
