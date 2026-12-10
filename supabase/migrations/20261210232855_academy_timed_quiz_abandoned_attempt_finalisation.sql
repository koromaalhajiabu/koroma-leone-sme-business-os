-- Finalise abandoned timed-out attempts and accept expiry at the exact deadline.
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
 update public.academy_quiz_attempts
 set submitted_at=started_at+make_interval(mins=>v_quiz.time_limit_minutes),
  score=0,score_percentage=0,passed=false
 where business_id=v_quiz.business_id and quiz_id=v_quiz.id and student_user_id=v_uid
  and submitted_at is null and started_at+make_interval(mins=>v_quiz.time_limit_minutes)<=now();
 select count(*) into v_attempts from public.academy_quiz_attempts a where a.business_id=v_quiz.business_id and a.quiz_id=v_quiz.id and a.student_user_id=v_uid;
 if v_attempts>=v_quiz.max_attempts then raise exception 'You have reached the maximum number of attempts for this quiz.'; end if;
 insert into public.academy_quiz_attempts(business_id,quiz_id,student_user_id,total_questions,score,score_percentage,passed,submitted_at)
 values(v_quiz.business_id,v_quiz.id,v_uid,v_total,0,0,false,null) returning id into v_attempt_id;
 return jsonb_build_object('attempt_id',v_attempt_id,'quiz_id',v_quiz.id,'title',v_quiz.title,
  'time_limit_minutes',v_quiz.time_limit_minutes,'started_at',v_started,
  'expires_at',v_started+make_interval(mins=>v_quiz.time_limit_minutes),'total_questions',v_total);
end;
$function$
;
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
 if now()>=v_attempt.started_at+make_interval(mins=>v_quiz.time_limit_minutes) then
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
;
revoke all on function public.academy_submit_quiz(uuid,jsonb) from public,anon;
grant execute on function public.academy_submit_quiz(uuid,jsonb) to authenticated;
