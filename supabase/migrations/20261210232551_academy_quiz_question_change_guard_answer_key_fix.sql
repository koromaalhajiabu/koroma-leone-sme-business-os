-- Resolve the answer-key row through its parent question.
-- The function definition is the hardened current version, including the
-- foreign-key cascade deletion exception fixed in the subsequent patch.
CREATE OR REPLACE FUNCTION public.academy_guard_quiz_question_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_quiz_id uuid;
 v_business_id uuid;
 v_question_id uuid;
begin
 if tg_table_name='academy_quiz_questions' then
  if tg_op='DELETE' then
   v_quiz_id:=old.quiz_id;v_business_id:=old.business_id;v_question_id:=old.id;
  else
   v_quiz_id:=new.quiz_id;v_business_id:=new.business_id;v_question_id:=new.id;
  end if;
 else
  if tg_op='DELETE' then
   v_question_id:=old.question_id;v_business_id:=old.business_id;
  else
   v_question_id:=new.question_id;v_business_id:=new.business_id;
  end if;
  select q.quiz_id into v_quiz_id
  from public.academy_quiz_questions q
  where q.id=v_question_id and q.business_id=v_business_id;
  -- During a parent question DELETE, the FK cascade removes its answer key
  -- after the question row is no longer visible. The parent trigger has
  -- already enforced the quiz lock, so allow that cascading child deletion.
  if v_quiz_id is null and tg_op='DELETE' then return old; end if;
 end if;
 if v_quiz_id is null then raise exception 'The question record for this answer key was not found.'; end if;
 if exists(select 1 from public.academy_quizzes q
   where q.id=v_quiz_id and q.business_id=v_business_id and q.is_published)
   or exists(select 1 from public.academy_quiz_attempts a
    where a.quiz_id=v_quiz_id and a.business_id=v_business_id) then
  raise exception 'This quiz question is locked because the quiz is published or has attempts. Unpublish the quiz; if attempts exist, create a new quiz version.';
 end if;
 if tg_table_name='academy_quiz_answer_keys' and tg_op<>'DELETE' then
  if not exists(select 1 from public.academy_quiz_questions q
    where q.id=new.question_id and q.business_id=new.business_id
     and new.correct_option<jsonb_array_length(q.options)) then
   raise exception 'The correct option must exist in the question option list.';
  end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$function$

revoke all on function public.academy_guard_quiz_question_change() from public,anon,authenticated;
