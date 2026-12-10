-- Final permission tightening and instructor grading field guard.
revoke all on public.academy_course_instructors,public.academy_quizzes,public.academy_quiz_questions,
 public.academy_quiz_answer_keys,public.academy_quiz_attempts,public.academy_quiz_responses,
 public.academy_certificates from anon,public;
grant select,insert,update,delete on public.academy_course_instructors,public.academy_quizzes,
 public.academy_quiz_questions,public.academy_quiz_answer_keys,public.academy_quiz_attempts,
 public.academy_quiz_responses,public.academy_certificates to authenticated;

drop policy if exists academy_enrollments_instructor_read on public.academy_course_enrollments;

CREATE OR REPLACE FUNCTION public.academy_guard_submission_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_is_staff boolean;
begin
 select exists(
  select 1 from public.business_members bm
  where bm.business_id=old.business_id and bm.user_id=auth.uid() and bm.is_active
   and bm.role::text in ('owner','admin','manager')
 ) into v_is_staff;
 if not v_is_staff and (
   new.id is distinct from old.id or
   new.business_id is distinct from old.business_id or
   new.assignment_id is distinct from old.assignment_id or
   new.student_user_id is distinct from old.student_user_id or
   new.response_text is distinct from old.response_text or
   new.submitted_at is distinct from old.submitted_at
 ) then
  raise exception 'Course instructors may update grading fields only.';
 end if;
 return new;
end;
$function$

drop trigger if exists academy_guard_submission_update on public.academy_assignment_submissions;
create trigger academy_guard_submission_update before update on public.academy_assignment_submissions
for each row execute function public.academy_guard_submission_update();
revoke all on function public.academy_guard_submission_update() from public,anon;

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
