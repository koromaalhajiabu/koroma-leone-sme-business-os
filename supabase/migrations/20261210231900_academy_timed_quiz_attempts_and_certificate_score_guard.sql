-- Database functions for timed quizzes and learner completion certificates.
-- Definitions are restricted to the intended caller roles below.
CREATE OR REPLACE FUNCTION public.academy_start_quiz(p_quiz_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_uid uuid:=auth.uid();
 v_quiz public.academy_quizzes%rowtype;
 v_total integer;
 v_attempts integer;
 v_attempt_id uuid;
 v_started timestamptz:=now();
begin
 if v_uid is null then raise exception 'Sign in before starting this quiz.'; end if;
 select q.* into v_quiz
 from public.academy_quizzes q
 join public.academy_course_enrollments e on e.business_id=q.business_id and e.course_id=q.course_id
 where q.id=p_quiz_id and q.business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid
 and q.is_published and e.student_user_id=v_uid and e.enrollment_status='active' and e.payment_status in('paid','waived');
 if not found then raise exception 'This quiz is unavailable or your enrolment is not active.'; end if;
 select count(*) into v_total from public.academy_quiz_questions q where q.business_id=v_quiz.business_id and q.quiz_id=v_quiz.id;
 if v_total<1 then raise exception 'This quiz does not have any questions yet.'; end if;
 select count(*) into v_attempts from public.academy_quiz_attempts a where a.business_id=v_quiz.business_id and a.quiz_id=v_quiz.id and a.student_user_id=v_uid;
 if v_attempts>=v_quiz.max_attempts then raise exception 'You have reached the maximum number of attempts for this quiz.'; end if;
 insert into public.academy_quiz_attempts(business_id,quiz_id,student_user_id,total_questions,score,score_percentage,passed,submitted_at)
 values(v_quiz.business_id,v_quiz.id,v_uid,v_total,0,0,false,null) returning id into v_attempt_id;
 return jsonb_build_object('attempt_id',v_attempt_id,'quiz_id',v_quiz.id,'title',v_quiz.title,
  'time_limit_minutes',v_quiz.time_limit_minutes,'started_at',v_started,
  'expires_at',v_started+make_interval(mins=>v_quiz.time_limit_minutes),'total_questions',v_total);
end;
$function$

revoke all on function public.academy_start_quiz(uuid) from public,anon;
grant execute on function public.academy_start_quiz(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.academy_submit_quiz(p_attempt_id uuid, p_answers jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_uid uuid:=auth.uid();
 v_attempt public.academy_quiz_attempts%rowtype;
 v_quiz public.academy_quizzes%rowtype;
 v_item jsonb;
 v_question_id uuid;
 v_selected integer;
 v_correct integer;
 v_option_count integer;
 v_explanation text;
 v_score integer:=0;
 v_results jsonb:='[]'::jsonb;
 v_is_correct boolean;
begin
 if v_uid is null then raise exception 'Sign in before submitting this quiz.'; end if;
 if jsonb_typeof(p_answers)<>'array' then raise exception 'Quiz answers must be submitted as a list.'; end if;
 select * into v_attempt from public.academy_quiz_attempts a
 where a.id=p_attempt_id and a.business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and a.student_user_id=v_uid;
 if not found then raise exception 'Quiz attempt not found.'; end if;
 if v_attempt.submitted_at is not null then raise exception 'This quiz attempt has already been submitted.'; end if;
 select * into v_quiz from public.academy_quizzes q where q.id=v_attempt.quiz_id and q.business_id=v_attempt.business_id and q.is_published;
 if not found then raise exception 'This quiz is no longer available.'; end if;
 if now()>v_attempt.started_at+make_interval(mins=>v_quiz.time_limit_minutes) then
  update public.academy_quiz_attempts set submitted_at=now(),score=0,score_percentage=0,passed=false
   where id=v_attempt.id and business_id=v_attempt.business_id;
  return jsonb_build_object('expired',true,'score',0,'total_questions',v_attempt.total_questions,'score_percentage',0,'passed',false,'results','[]'::jsonb);
 end if;
 if jsonb_array_length(p_answers)<>v_attempt.total_questions then raise exception 'Answer every question before submitting.'; end if;
 if (select count(distinct x->>'question_id') from jsonb_array_elements(p_answers) x)<>v_attempt.total_questions
   then raise exception 'Each quiz question must be answered once.'; end if;
 for v_item in select value from jsonb_array_elements(p_answers)
 loop
  v_question_id:=(v_item->>'question_id')::uuid;
  v_selected:=(v_item->>'selected_option')::integer;
  select k.correct_option,k.explanation,jsonb_array_length(q.options)
    into v_correct,v_explanation,v_option_count
  from public.academy_quiz_questions q join public.academy_quiz_answer_keys k
   on k.question_id=q.id and k.business_id=q.business_id
  where q.id=v_question_id and q.quiz_id=v_quiz.id and q.business_id=v_quiz.business_id;
  if not found then raise exception 'A quiz question or answer key is unavailable.'; end if;
  if v_selected<0 or v_selected>=v_option_count then raise exception 'A selected option is invalid.'; end if;
  v_is_correct:=v_selected=v_correct;
  if v_is_correct then v_score:=v_score+1; end if;
  insert into public.academy_quiz_responses(business_id,attempt_id,question_id,selected_option,is_correct)
  values(v_quiz.business_id,v_attempt.id,v_question_id,v_selected,v_is_correct);
  v_results:=v_results||jsonb_build_array(jsonb_build_object('question_id',v_question_id,'correct',v_is_correct,'correct_option',v_correct,'explanation',coalesce(v_explanation,'')));
 end loop;
 update public.academy_quiz_attempts set score=v_score,
  score_percentage=round((v_score::numeric/v_attempt.total_questions::numeric)*100,2),
  passed=(v_score::numeric/v_attempt.total_questions::numeric)>=0.60,
  submitted_at=now()
 where id=v_attempt.id and business_id=v_attempt.business_id;
 return jsonb_build_object('attempt_id',v_attempt.id,'score',v_score,'total_questions',v_attempt.total_questions,
  'score_percentage',round((v_score::numeric/v_attempt.total_questions::numeric)*100,2),
  'passed',(v_score::numeric/v_attempt.total_questions::numeric)>=0.60,'expired',false,'results',v_results);
end;
$function$

revoke all on function public.academy_submit_quiz(uuid,jsonb) from public,anon;
grant execute on function public.academy_submit_quiz(uuid,jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.academy_issue_certificate(p_enrollment_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_uid uuid:=auth.uid();
 v_enrol public.academy_course_enrollments%rowtype;
 v_course public.academy_courses%rowtype;
 v_lessons integer;
 v_lessons_done integer;
 v_assignments integer;
 v_assignments_done integer;
 v_quizzes integer;
 v_quizzes_passed integer;
 v_assessment_score numeric:=0;
 v_assessment_max numeric:=0;
 v_pct numeric;
 v_cert public.academy_certificates%rowtype;
 v_cert_number text;
begin
 if v_uid is null then raise exception 'Sign in before requesting a certificate.'; end if;
 select * into v_enrol from public.academy_course_enrollments e
 where e.id=p_enrollment_id and e.business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid
 and e.student_user_id=v_uid and e.enrollment_status='active' and e.payment_status in('paid','waived');
 if not found then raise exception 'An active, paid or authorised waived enrolment is required.'; end if;
 select * into v_cert from public.academy_certificates c where c.enrollment_id=v_enrol.id and c.status='valid';
 if found then return jsonb_build_object('certificate_number',v_cert.certificate_number,'student_name',v_cert.student_name,'course_title',v_cert.course_title,'study_level',v_cert.study_level,'score_percentage',v_cert.score_percentage,'issued_at',v_cert.issued_at,'status',v_cert.status); end if;
 select * into v_course from public.academy_courses c where c.id=v_enrol.course_id and c.business_id=v_enrol.business_id;
 select count(*) into v_lessons from public.academy_lessons l where l.course_id=v_enrol.course_id and l.business_id=v_enrol.business_id and l.is_published;
 select count(*) into v_lessons_done from public.academy_lesson_progress p join public.academy_lessons l on l.id=p.lesson_id and l.business_id=p.business_id
 where p.business_id=v_enrol.business_id and p.student_user_id=v_uid and l.course_id=v_enrol.course_id and l.is_published;
 if v_lessons=0 or v_lessons_done<v_lessons then raise exception 'Complete every published course lesson before requesting your certificate.'; end if;
 select count(*) into v_assignments from public.academy_assignments a where a.business_id=v_enrol.business_id and a.course_id=v_enrol.course_id and a.is_published;
 select count(*) into v_assignments_done from public.academy_assignments a
 where a.business_id=v_enrol.business_id and a.course_id=v_enrol.course_id and a.is_published
 and exists(
  select 1 from (select distinct on (s.assignment_id) s.assignment_id,s.score
   from public.academy_assignment_submissions s
   where s.business_id=v_enrol.business_id and s.student_user_id=v_uid
   order by s.assignment_id,s.submitted_at desc) latest
  where latest.assignment_id=a.id and latest.score is not null
 );
 select count(*) into v_quizzes from public.academy_quizzes q where q.business_id=v_enrol.business_id and q.course_id=v_enrol.course_id and q.is_published;
 select count(*) into v_quizzes_passed from public.academy_quizzes q
 where q.business_id=v_enrol.business_id and q.course_id=v_enrol.course_id and q.is_published
 and exists(
  select 1 from (select distinct on (t.quiz_id) t.quiz_id,t.passed
   from public.academy_quiz_attempts t
   where t.business_id=v_enrol.business_id and t.student_user_id=v_uid
   order by t.quiz_id,t.submitted_at desc nulls first) latest
  where latest.quiz_id=q.id and latest.passed
 );
 if v_assignments+v_quizzes=0 or v_assignments_done+v_quizzes_passed<v_assignments+v_quizzes then
  raise exception 'Complete every published assignment and pass every published quiz before requesting your certificate.';
 end if;
 select coalesce(sum(latest.score),0),coalesce(sum(latest.max_score),0)
 into v_assessment_score,v_assessment_max
 from (select distinct on (s.assignment_id) s.score,a.max_score
  from public.academy_assignment_submissions s join public.academy_assignments a on a.id=s.assignment_id and a.business_id=s.business_id
  where s.business_id=v_enrol.business_id and s.student_user_id=v_uid and a.course_id=v_enrol.course_id and a.is_published
  order by s.assignment_id,s.submitted_at desc) latest
 where latest.score is not null;
 select v_assessment_score+coalesce(sum(t.score),0),v_assessment_max+coalesce(sum(t.total_questions),0)
 into v_assessment_score,v_assessment_max
 from (select distinct on (t.quiz_id) t.score,t.total_questions
  from public.academy_quiz_attempts t join public.academy_quizzes q on q.id=t.quiz_id and q.business_id=t.business_id
  where t.business_id=v_enrol.business_id and t.student_user_id=v_uid and q.course_id=v_enrol.course_id and q.is_published
   and t.submitted_at is not null
  order by t.quiz_id,t.submitted_at desc) t;
 if v_assessment_max<=0 then raise exception 'No completed assessment scores were found.'; end if;
 v_pct:=round((v_assessment_score/v_assessment_max)*100,2);
 if v_pct<60 then raise exception 'A minimum overall assessment score of 60 percent is required. Your current score is % percent.',v_pct; end if;
 v_cert_number:='KLT-ACA-'||to_char(now(),'YYYY')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 insert into public.academy_certificates(business_id,enrollment_id,student_user_id,student_name,course_title,study_level,certificate_number,score_percentage,issued_by)
 values(v_enrol.business_id,v_enrol.id,v_uid,v_enrol.student_name,v_course.title,v_course.study_level,v_cert_number,v_pct,v_uid)
 returning * into v_cert;
 return jsonb_build_object('certificate_number',v_cert.certificate_number,'student_name',v_cert.student_name,'course_title',v_cert.course_title,'study_level',v_cert.study_level,'score_percentage',v_cert.score_percentage,'issued_at',v_cert.issued_at,'status',v_cert.status);
end;
$function$

revoke all on function public.academy_issue_certificate(uuid) from public,anon;
grant execute on function public.academy_issue_certificate(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.academy_verify_certificate(p_certificate_number text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('certificate_number',c.certificate_number,'student_name',c.student_name,
  'course_title',c.course_title,'study_level',c.study_level,'score_percentage',c.score_percentage,
  'issued_at',c.issued_at,'status',c.status,'issuer','Koroma Leone Tech Digital Academy')
 from public.academy_certificates c
 where c.certificate_number=upper(trim(p_certificate_number))
$function$

revoke all on function public.academy_verify_certificate(text) from public;
grant execute on function public.academy_verify_certificate(text) to anon,authenticated;
