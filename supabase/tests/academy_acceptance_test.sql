-- Digital Academy acceptance test (MODULE_READINESS_ACCEPTANCE_MATRIX.md: ACA-002,
-- ACA-003, ACA-005, ACA-006). Exercises the REAL public RPCs and REAL Row Level
-- Security policies against a live course/quiz already in this project -
-- it does not mock anything.
--
-- SAFE TO RUN AGAINST PRODUCTION: everything happens inside one statement
-- (an anonymous DO block). It never issues COMMIT. On success it finishes by
-- deliberately raising an exception carrying the JSON test report, which
-- rolls back every insert/update it made (two disposable auth.users rows,
-- one enrollment, one quiz attempt) automatically. Nothing persists either
-- way. Confirmed empirically on 2026-12-31 against the live
-- "Koroma Leone Tech" project: auth.users count and academy_quiz_attempts
-- count were unchanged after running this.
--
-- Run it with:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=0 -f supabase/tests/academy_acceptance_test.sql
-- or paste it into the Supabase SQL Editor. The test result is the error
-- message text starting with "QA_TEST_RESULT:" - every "ok" field must be
-- true; any "ok": false names a real regression, not an expected failure.
--
-- What this does NOT cover (left out deliberately, see comments below):
--   ACA-001 (registration/email confirmation) - that is Supabase Auth/GoTrue's
--     own signup flow, not business-logic SQL; test it by actually signing up
--     a real test account through the academy.html UI.
--   ACA-004 (instructor/admin permissions) - this script only exercises the
--     STUDENT-facing RPCs. Admin/staff-side functions (payment verification,
--     grading written submissions) need a second test with a staff account.
--   Written-response/assignment marking (part of ACA-005) - this run only
--     covers the QUIZ half of scoring, since the test course's "knowledge
--     check" items are quizzes, not written assignments.
--
-- Before trusting this course/quiz id, confirm it still exists and is
-- published:
--   select id, title, status from public.academy_courses
--   where id = '5401195e-f72d-4e06-8bd7-1daaa908ff3f';
-- If it has been removed or unpublished, point v_course_id/v_quiz_id at
-- another real published course+quiz pair before rerunning.

do $$
declare
  v_student_a uuid := gen_random_uuid();
  v_student_b uuid := gen_random_uuid();
  v_course_id uuid := '5401195e-f72d-4e06-8bd7-1daaa908ff3f'; -- "Undergraduate ... Research Proposal" course
  v_quiz_id uuid := '47c20837-9718-49cc-9d62-961f057c157a';   -- its published knowledge-check quiz
  v_enrollment_id uuid;
  v_attempt_id uuid;
  v_quiz_result jsonb;
  v_cert_result jsonb;
  v_log jsonb := '[]'::jsonb;
  v_count int;
  v_answers jsonb;
begin
  insert into auth.users(id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values
    (v_student_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qa-student-a@example.invalid', 'x', now(), now(), now(), '{}', '{}'),
    (v_student_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'qa-student-b@example.invalid', 'x', now(), now(), now(), '{}', '{}');
  v_log := v_log || jsonb_build_object('step','setup_users','ok',true);

  -- Pre-fetch the real correct answers as superuser (back-channel), BEFORE
  -- ever switching into a student's RLS-restricted session context - doing
  -- this fetch AS the student would (wrongly) rely on RLS letting a learner
  -- read the answer key directly, which it correctly does not.
  select jsonb_agg(jsonb_build_object('question_id',q.id,'selected_option',k.correct_option))
  into v_answers
  from public.academy_quiz_questions q
  join public.academy_quiz_answer_keys k on k.question_id=q.id and k.business_id=q.business_id
  where q.quiz_id=v_quiz_id;

  -- ACA student flow: enrollment via the real, RLS-respecting public RPC.
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_student_a,'role','authenticated')::text, true);
  set local role authenticated;
  v_enrollment_id := public.academy_request_enrollment(v_course_id, 'QA Student A', null);
  v_log := v_log || jsonb_build_object('step','enrollment_request','ok',v_enrollment_id is not null);

  -- ACA-002: student tries the quiz BEFORE payment is verified - must be denied.
  begin
    perform public.academy_start_quiz(v_quiz_id);
    v_log := v_log || jsonb_build_object('step','aca002_quiz_blocked_before_payment','ok',false,'problem','quiz started with an unpaid/pending enrollment - ACCESS CONTROL GAP');
  exception when others then
    v_log := v_log || jsonb_build_object('step','aca002_quiz_blocked_before_payment','ok',true,'expected_denial',SQLERRM);
  end;

  -- Simulate staff payment verification (what the real admin RPC does).
  reset role;
  update public.academy_course_enrollments set enrollment_status='active', payment_status='paid', amount_paid=amount_due
  where id=v_enrollment_id;

  -- ACA-002 (continued) + ACA-005: student takes the quiz for real with the
  -- genuinely correct answers and the score/pass calculation must match.
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_student_a,'role','authenticated')::text, true);
  set local role authenticated;
  v_quiz_result := public.academy_start_quiz(v_quiz_id);
  v_attempt_id := (v_quiz_result->>'attempt_id')::uuid;
  v_log := v_log || jsonb_build_object('step','aca002_quiz_start_after_payment','ok',v_attempt_id is not null,'total_questions',v_quiz_result->>'total_questions');

  v_quiz_result := public.academy_submit_quiz(v_attempt_id, v_answers);
  v_log := v_log || jsonb_build_object('step','aca005_quiz_scoring','ok',(v_quiz_result->>'passed')::boolean=true and (v_quiz_result->>'score')::int=jsonb_array_length(v_answers),'result',v_quiz_result-'results');

  -- ACA-003: a different, never-enrolled student must be denied the same quiz.
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_student_b,'role','authenticated')::text, true);
  begin
    perform public.academy_start_quiz(v_quiz_id);
    v_log := v_log || jsonb_build_object('step','aca003_cross_student_quiz_denial','ok',false,'problem','a non-enrolled student could start the quiz - ACCESS CONTROL GAP');
  exception when others then
    v_log := v_log || jsonb_build_object('step','aca003_cross_student_quiz_denial','ok',true,'expected_denial',SQLERRM);
  end;

  -- ACA-003: a different student must not be able to directly read student A's
  -- quiz attempt or enrollment row (RLS SELECT policy check, not just the RPC).
  select count(*) into v_count from public.academy_quiz_attempts where id=v_attempt_id;
  v_log := v_log || jsonb_build_object('step','aca003_cross_student_attempt_read_denial','ok',v_count=0,'rows_visible_to_student_b',v_count);
  select count(*) into v_count from public.academy_course_enrollments where id=v_enrollment_id;
  v_log := v_log || jsonb_build_object('step','aca003_cross_student_enrollment_read_denial','ok',v_count=0,'rows_visible_to_student_b',v_count);

  -- ACA-005: certificate issuance must still correctly refuse (lessons and
  -- assignments for this course are not complete) rather than silently issue
  -- a certificate on quiz completion alone.
  perform set_config('request.jwt.claims', jsonb_build_object('sub',v_student_a,'role','authenticated')::text, true);
  begin
    v_cert_result := public.academy_issue_certificate(v_enrollment_id);
    v_log := v_log || jsonb_build_object('step','aca005_certificate_guard','ok',false,'problem','certificate issued despite incomplete lessons/assignments - GRADING GAP','result',v_cert_result);
  exception when others then
    v_log := v_log || jsonb_build_object('step','aca005_certificate_guard','ok',true,'expected_denial',SQLERRM);
  end;

  -- ACA-006: public certificate verification must not error and must not
  -- leak anything for a certificate number that does not exist.
  reset role;
  v_cert_result := public.academy_verify_certificate('QA-CERT-DOES-NOT-EXIST');
  v_log := v_log || jsonb_build_object('step','aca006_public_verification_unknown_number','ok',v_cert_result is null,'result',v_cert_result);

  raise exception 'QA_TEST_RESULT: %', v_log::text;
end $$;
