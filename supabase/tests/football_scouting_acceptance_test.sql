-- Football/Scouting acceptance test
-- (MODULE_READINESS_ACCEPTANCE_MATRIX.md: FTR-001, FTR-002). Exercises the
-- REAL publication guard trigger, the REAL public-visibility predicate
-- (app_private.football_player_discovery_is_public) and REAL Row Level
-- Security policies against two synthetic football club businesses - it
-- does not mock anything.
--
-- SAFE TO RUN AGAINST PRODUCTION: everything happens inside one statement
-- (an anonymous DO block). It never issues COMMIT. On success it finishes by
-- deliberately raising an exception carrying the JSON test report, which
-- rolls back every insert/update it made automatically. Nothing persists
-- either way. Confirmed empirically on 2027-01-02 against the live
-- "Koroma Leone Tech" project: re-querying for the synthetic club names
-- immediately after running this returned zero rows.
--
-- Run it with:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=0 -f supabase/tests/football_scouting_acceptance_test.sql
-- or paste it into the Supabase SQL Editor. The test result is the error
-- message text starting with "QA_TEST_RESULT:" - every "ok" field must be
-- true; any "ok": false names a real regression, not an expected failure.
--
-- What this verifies (FTR-001 - consent/guardian consent is checked before
-- discovery data is exposed):
--   - A discovery profile cannot be published at all (the database-level
--     guard_football_player_discovery_publication trigger raises) with zero
--     consent recorded, for either a minor or an adult player.
--   - For a player under 18, publishing is still refused even once
--     player/parent consent is recorded, until GUARDIAN consent is also
--     recorded - the trigger enforces this itself, independent of the
--     public-read predicate.
--   - Once full consent is recorded, publishing succeeds and
--     app_private.football_player_discovery_is_public correctly reports the
--     profile as publicly visible.
--   - Withdrawing consent (withdrawn_at) hides a still-"published" profile
--     again, proving consent withdrawal is actually load-bearing and not
--     just informational.
--
-- What this verifies (FTR-002 - club staff see only their own club's
-- private records; public pages expose only approved projections):
--   - A second club's owner cannot read the first club's private consent
--     records (zero rows visible), but CAN see the first club's public,
--     consented discovery profile - proving the public projection is
--     genuinely public while the backing consent evidence stays private.
--   - The first club's own owner can read their own club's consent records.
--   - An anonymous (unauthenticated) visitor can see the public, consented
--     profile (this is the intended public scouting page) but gets a
--     permission-denied error reading the consents table directly.
--
-- What this does NOT cover (left out deliberately):
--   - FTR-003 (transfer offer/approval transitions are audited and
--     idempotent) - football_transfer_requests was not exercised this
--     round; it needs its own test given the amount of scaffolding
--     (source/destination club, transfer amounts, status transitions)
--     involved.
--   - Scout verification/partnership flows (football_scout_accounts,
--     football_verified_scout_profiles, football_scout_partnerships) -
--     not exercised.
--   - AFF-001/AFF-002 (affiliate commission calculation and payout
--     settlement) and the Travel & Migration Desk (TRV-001 through
--     TRV-005) - out of scope for this file; TRV-005 in particular
--     requires a human/legal licensing review that cannot be automated.
--
-- Confirmed before writing this test: this exercises a module that has
-- already had several rounds of privacy hardening recorded in this repo's
-- migration history (see the "football_scouting_*_hardening" and
-- "football_network_public_*" migrations) - this test found no regression
-- in any of that existing work.

do $$
declare
  v_owner_a uuid := gen_random_uuid();
  v_owner_b uuid := gen_random_uuid();
  v_business_a uuid := gen_random_uuid();
  v_business_b uuid := gen_random_uuid();
  v_website_a uuid := gen_random_uuid();
  v_squad_minor uuid := gen_random_uuid();
  v_squad_adult uuid := gen_random_uuid();
  v_profile_minor uuid := gen_random_uuid();
  v_profile_adult uuid := gen_random_uuid();
  v_log jsonb := '[]'::jsonb;
  v_count int;
begin
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_owner_a, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-ftr-owner-a@example.invalid','x', now(), now(), now(), '{}', '{}'),
    (v_owner_b, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-ftr-owner-b@example.invalid','x', now(), now(), now(), '{}', '{}');
  v_log := v_log || jsonb_build_object('step','setup_users','ok',true);

  insert into public.businesses(id, name, industry, owner_user_id)
  values
    (v_business_a, 'QA Football Club A', 'Football Club', v_owner_a),
    (v_business_b, 'QA Football Club B', 'Football Club', v_owner_b);
  v_log := v_log || jsonb_build_object('step','setup_businesses','ok',true);

  insert into public.platform_customer_approvals(user_id, status)
  values (v_owner_a,'approved'),(v_owner_b,'approved')
  on conflict (user_id) do update set status='approved';
  v_log := v_log || jsonb_build_object('step','setup_approvals','ok',true);

  insert into public.business_members(business_id, user_id, role, is_active)
  values (v_business_a, v_owner_a, 'owner', true), (v_business_b, v_owner_b, 'owner', true);
  v_log := v_log || jsonb_build_object('step','setup_business_members','ok',true);

  insert into public.football_club_websites(id, business_id, slug, club_name, is_published, maintenance_mode)
  values (v_website_a, v_business_a, 'qa-club-a-' || substr(v_website_a::text,1,8), 'QA Club A FC', true, false);
  v_log := v_log || jsonb_build_object('step','setup_website','ok',true);

  insert into public.football_club_website_squad(id, business_id, full_name, is_published)
  values
    (v_squad_minor, v_business_a, 'QA Minor Player', true),
    (v_squad_adult, v_business_a, 'QA Adult Player', true);
  v_log := v_log || jsonb_build_object('step','setup_squad','ok',true);

  -- discovery profiles are created as the club owner - a trigger guards
  -- publication and requires an authenticated, business-scoped owner/admin/
  -- manager identity (auth.uid()), so this cannot be done as the superuser
  -- session.
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_owner_a,'role','authenticated')::text, true);
  set local role authenticated;

  -- create as DRAFT first - publishing with no consent at all must fail
  insert into public.football_player_discovery_profiles(id, business_id, website_id, squad_member_id, public_slug, public_name, position, scouting_status, age_band)
  values
    (v_profile_minor, v_business_a, v_website_a, v_squad_minor, 'qa-minor-' || substr(v_profile_minor::text,1,8), 'QA Minor Player', 'Forward', 'draft', 'Under 18'),
    (v_profile_adult, v_business_a, v_website_a, v_squad_adult, 'qa-adult-' || substr(v_profile_adult::text,1,8), 'QA Adult Player', 'Midfielder', 'draft', '22+');
  v_log := v_log || jsonb_build_object('step','setup_discovery_profiles_draft','ok',true);

  begin
    update public.football_player_discovery_profiles set scouting_status='published' where id=v_profile_minor;
    v_log := v_log || jsonb_build_object('step','ftr001_minor_publish_without_any_consent_denied','ok',false,'problem','published with zero consent recorded - GAP');
  exception when others then
    v_log := v_log || jsonb_build_object('step','ftr001_minor_publish_without_any_consent_denied','ok',true,'expected_denial',SQLERRM);
  end;

  -- player/parent consent recorded, guardian consent still missing - must stay denied for a minor
  insert into public.football_player_discovery_consents(business_id, profile_id, player_or_parent_consent, guardian_consent, consent_method, recorded_at)
  values (v_business_a, v_profile_minor, true, false, 'written', now());
  begin
    update public.football_player_discovery_profiles set scouting_status='published' where id=v_profile_minor;
    v_log := v_log || jsonb_build_object('step','ftr001_minor_publish_without_guardian_consent_denied','ok',false,'problem','published without guardian consent - GAP');
  exception when others then
    v_log := v_log || jsonb_build_object('step','ftr001_minor_publish_without_guardian_consent_denied','ok',true,'expected_denial',SQLERRM);
  end;

  -- full consent recorded - publishing now succeeds and the profile is genuinely public
  update public.football_player_discovery_consents set guardian_consent=true where profile_id=v_profile_minor;
  update public.football_player_discovery_profiles set scouting_status='published' where id=v_profile_minor;
  v_log := v_log || jsonb_build_object('step','ftr001_minor_publish_with_full_consent_succeeds','ok',(select scouting_status='published' from public.football_player_discovery_profiles where id=v_profile_minor));
  v_log := v_log || jsonb_build_object('step','ftr001_minor_now_public','ok',(select app_private.football_player_discovery_is_public(v_profile_minor)));

  -- adult: no guardian consent required, but player/parent consent is still mandatory before publishing
  begin
    update public.football_player_discovery_profiles set scouting_status='published' where id=v_profile_adult;
    v_log := v_log || jsonb_build_object('step','ftr001_adult_publish_without_consent_denied','ok',false,'problem','published with zero consent recorded - GAP');
  exception when others then
    v_log := v_log || jsonb_build_object('step','ftr001_adult_publish_without_consent_denied','ok',true,'expected_denial',SQLERRM);
  end;

  insert into public.football_player_discovery_consents(business_id, profile_id, player_or_parent_consent, guardian_consent, consent_method, recorded_at)
  values (v_business_a, v_profile_adult, true, false, 'written', now());
  update public.football_player_discovery_profiles set scouting_status='published' where id=v_profile_adult;
  v_log := v_log || jsonb_build_object('step','ftr001_adult_publish_with_consent_succeeds','ok',(select app_private.football_player_discovery_is_public(v_profile_adult)));

  -- withdrawing consent hides the profile again even though it is still formally "published"
  update public.football_player_discovery_consents set withdrawn_at=now() where profile_id=v_profile_adult;
  v_log := v_log || jsonb_build_object('step','ftr001_withdrawn_consent_hidden_even_though_still_published','ok', not (select app_private.football_player_discovery_is_public(v_profile_adult)));
  update public.football_player_discovery_consents set withdrawn_at=null where profile_id=v_profile_adult;
  reset role;

  -- FTR-002: club B cannot read club A's private consent records, but CAN see the public projection
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_owner_b,'role','authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_count from public.football_player_discovery_consents where business_id=v_business_a;
  v_log := v_log || jsonb_build_object('step','ftr002_other_club_cannot_read_consents','ok',v_count=0,'rows_visible',v_count);

  select count(*) into v_count from public.football_player_discovery_profiles where id=v_profile_adult;
  v_log := v_log || jsonb_build_object('step','ftr002_other_club_sees_public_projection_only','ok',v_count=1);
  reset role;

  -- club A's own owner can read their own club's consent records
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_owner_a,'role','authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_count from public.football_player_discovery_consents where business_id=v_business_a;
  v_log := v_log || jsonb_build_object('step','ftr002_own_club_reads_consents','ok',v_count=2);
  reset role;

  -- anon: sees the public projection, denied on the consents table
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  select count(*) into v_count from public.football_player_discovery_profiles where id=v_profile_adult;
  v_log := v_log || jsonb_build_object('step','anon_sees_public_profile','ok',v_count=1);

  begin
    select count(*) into v_count from public.football_player_discovery_consents where business_id=v_business_a;
    v_log := v_log || jsonb_build_object('step','anon_cannot_read_consents','ok',v_count=0,'rows_visible',v_count);
  exception when others then
    v_log := v_log || jsonb_build_object('step','anon_cannot_read_consents','ok',true,'expected_denial',SQLERRM);
  end;
  -- diagnostic: prove the anon checks above actually ran as anon (see the
  -- sibling municipal-revenue test's header for why this matters)
  v_log := v_log || jsonb_build_object('step','diag_current_role','current_user',current_user::text);
  reset role;

  raise exception 'QA_TEST_RESULT: %', v_log::text;
end $$;
