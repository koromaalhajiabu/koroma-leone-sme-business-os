-- Hospital Management acceptance test (MODULE_READINESS_ACCEPTANCE_MATRIX.md:
-- Hospital Management module). Exercises the REAL Row Level Security policies
-- on hospital_patients, hospital_encounters and hospital_diagnoses against two
-- synthetic hospital businesses - it does not mock anything.
--
-- SAFE TO RUN AGAINST PRODUCTION: everything happens inside one statement
-- (an anonymous DO block). It never issues COMMIT. On success it finishes by
-- deliberately raising an exception carrying the JSON test report, which rolls
-- back every insert/update it made (synthetic auth.users, businesses,
-- approvals, business_members, hospital_staff, patients, an encounter and a
-- diagnosis) automatically. Nothing persists either way. Confirmed empirically
-- on 2027-01-01 against the live "Koroma Leone Tech" project: re-querying for
-- the synthetic business names immediately after the run returned zero rows.
--
-- Run it with:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=0 -f supabase/tests/hospital_acceptance_test.sql
-- or paste it into the Supabase SQL Editor. The test result is the error
-- message text starting with "QA_TEST_RESULT:" - every "ok" field must be
-- true; any "ok": false names a real regression, not an expected failure.
--
-- What this verifies:
--   - A doctor who is an active business member AND an active hospital_staff
--     row at business A can read and update business A's own patients, and
--     can read clinical diagnoses for business A's encounters.
--   - Cross-tenant isolation: that same doctor cannot read or write business
--     B's patient records at all (tenant scoping via has_business_role /
--     is_business_member holds).
--   - Role-based scoping of sensitive clinical data: a receptionist at
--     business A can still read the patient roster (front-desk duties) but
--     is denied read access to hospital_diagnoses (clinical data is
--     restricted to doctor/nurse/administrator, matching the deployed
--     policy on that table).
--   - Unauthenticated (anon) access is fully denied on both patients and
--     diagnoses.
--
-- What this does NOT cover (left out deliberately):
--   - Admissions, appointments, beds/wards, prescriptions, lab tests,
--     invoices/payments and staff shift scheduling - only the
--     patients/encounters/diagnoses slice was exercised this round, since
--     that is where the most sensitive data lives.
--   - Audit logging (hospital_audit_events) - whether writes there are
--     actually produced by the UI layer was not checked here.
--   - UI-level access control in hospital-management.js (this test only
--     proves the database-level RLS policies hold; it does not prove the
--     front end never renders data it shouldn't for a given role).
--   - A pre-existing, separately-flagged gap: none of the 18 hospital_*
--     tables, their RLS policies, or the private.hospital_has_role /
--     hospital_* functions have a corresponding migration file in this
--     repository's supabase/migrations directory, even though they exist in
--     production. That is a schema-reproducibility / disaster-recovery gap,
--     not an access-control gap, and is being tracked separately - it is
--     not fixed by this file.
--
-- Confirmed before writing this test: no real hospital-industry businesses
-- exist yet in production (select count(*) from businesses where industry
-- ilike '%hospital%' returned 0), so this is pre-launch and there is no real
-- patient data this test could be confused with or put at risk.

do $$
declare
  v_owner_a uuid := gen_random_uuid();
  v_owner_b uuid := gen_random_uuid();
  v_doctor_a uuid := gen_random_uuid();
  v_recept_a uuid := gen_random_uuid();
  v_business_a uuid := gen_random_uuid();
  v_business_b uuid := gen_random_uuid();
  v_patient_a uuid := gen_random_uuid();
  v_patient_b uuid := gen_random_uuid();
  v_encounter_a uuid := gen_random_uuid();
  v_log jsonb := '[]'::jsonb;
  v_count int;
begin
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_owner_a, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-hosp-owner-a@example.invalid','x', now(), now(), now(), '{}', '{}'),
    (v_owner_b, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-hosp-owner-b@example.invalid','x', now(), now(), now(), '{}', '{}'),
    (v_doctor_a, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-hosp-doctor-a@example.invalid','x', now(), now(), now(), '{}', '{}'),
    (v_recept_a, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-hosp-recept-a@example.invalid','x', now(), now(), now(), '{}', '{}');
  v_log := v_log || jsonb_build_object('step','setup_users','ok',true);

  insert into public.businesses(id, name, industry, owner_user_id)
  values
    (v_business_a, 'QA Hospital A', 'Hospital', v_owner_a),
    (v_business_b, 'QA Hospital B', 'Hospital', v_owner_b);
  v_log := v_log || jsonb_build_object('step','setup_businesses','ok',true);

  -- account-level platform approval (platform_customer_approvals has no
  -- business_id column - it gates the person, not a specific business)
  insert into public.platform_customer_approvals(user_id, status)
  values (v_owner_a,'approved'),(v_owner_b,'approved'),(v_doctor_a,'approved'),(v_recept_a,'approved')
  on conflict (user_id) do update set status='approved';
  v_log := v_log || jsonb_build_object('step','setup_approvals','ok',true);

  insert into public.business_members(business_id, user_id, role, is_active)
  values
    (v_business_a, v_owner_a, 'owner', true),
    (v_business_b, v_owner_b, 'owner', true),
    (v_business_a, v_doctor_a, 'viewer', true),
    (v_business_a, v_recept_a, 'viewer', true);
  v_log := v_log || jsonb_build_object('step','setup_business_members','ok',true);

  insert into public.hospital_staff(business_id, user_id, staff_number, first_name, last_name, staff_role, employment_status)
  values
    (v_business_a, v_doctor_a, 'QA-DOC-A','QA','DoctorA','doctor','active'),
    (v_business_a, v_recept_a, 'QA-REC-A','QA','ReceptA','receptionist','active');
  v_log := v_log || jsonb_build_object('step','setup_hospital_staff','ok',true);

  insert into public.hospital_patients(id, business_id, patient_number, first_name, last_name)
  values
    (v_patient_a, v_business_a, 'QA-PAT-A','Jane','DoeA'),
    (v_patient_b, v_business_b, 'QA-PAT-B','Jane','DoeB');
  v_log := v_log || jsonb_build_object('step','setup_patients','ok',true);

  insert into public.hospital_encounters(id, business_id, patient_id)
  values (v_encounter_a, v_business_a, v_patient_a);
  v_log := v_log || jsonb_build_object('step','setup_encounter','ok',true);

  insert into public.hospital_diagnoses(business_id, encounter_id, diagnosis_text)
  values (v_business_a, v_encounter_a, 'QA test diagnosis - malaria (synthetic)');
  v_log := v_log || jsonb_build_object('step','setup_diagnosis','ok',true);

  -- Doctor A: full access to business A's own patient + diagnosis
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_doctor_a,'role','authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_count from public.hospital_patients where id=v_patient_a;
  v_log := v_log || jsonb_build_object('step','doctor_a_reads_own_patient','ok',v_count=1);

  update public.hospital_patients set last_name='DoeA-Updated' where id=v_patient_a;
  get diagnostics v_count = row_count;
  v_log := v_log || jsonb_build_object('step','doctor_a_updates_own_patient','ok',v_count=1);

  -- Tenant isolation: doctor A must not see or touch business B's patient
  select count(*) into v_count from public.hospital_patients where id=v_patient_b;
  v_log := v_log || jsonb_build_object('step','tenant_isolation_patient_read','ok',v_count=0,'rows_visible',v_count);

  begin
    update public.hospital_patients set last_name='HACKED' where id=v_patient_b;
    get diagnostics v_count = row_count;
    v_log := v_log || jsonb_build_object('step','tenant_isolation_patient_write','ok',v_count=0,'rows_affected',v_count);
  exception when others then
    v_log := v_log || jsonb_build_object('step','tenant_isolation_patient_write','ok',true,'expected_denial',SQLERRM);
  end;

  select count(*) into v_count from public.hospital_diagnoses where encounter_id=v_encounter_a;
  v_log := v_log || jsonb_build_object('step','doctor_a_reads_diagnosis','ok',v_count=1);

  reset role;

  -- Receptionist A: patient roster yes, clinical diagnosis no
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_recept_a,'role','authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_count from public.hospital_diagnoses where encounter_id=v_encounter_a;
  v_log := v_log || jsonb_build_object('step','receptionist_diagnosis_denial','ok',v_count=0,'rows_visible',v_count);

  select count(*) into v_count from public.hospital_patients where id=v_patient_a;
  v_log := v_log || jsonb_build_object('step','receptionist_patient_read_allowed','ok',v_count=1);

  reset role;

  -- Unauthenticated: nothing at all
  perform set_config('request.jwt.claims', '', true);
  set local role anon;

  select count(*) into v_count from public.hospital_patients where id in (v_patient_a, v_patient_b);
  v_log := v_log || jsonb_build_object('step','anon_patient_denial','ok',v_count=0,'rows_visible',v_count);

  select count(*) into v_count from public.hospital_diagnoses where encounter_id=v_encounter_a;
  v_log := v_log || jsonb_build_object('step','anon_diagnosis_denial','ok',v_count=0,'rows_visible',v_count);

  reset role;

  raise exception 'QA_TEST_RESULT: %', v_log::text;
end $$;
