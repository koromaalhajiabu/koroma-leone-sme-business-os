-- Prevent edits to exam questions after publication or the first attempt.
create or replace function public.academy_guard_quiz_question_change()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_quiz_id uuid; v_business_id uuid;
begin
 if tg_op='DELETE' then v_quiz_id:=old.quiz_id;v_business_id:=old.business_id;
 else v_quiz_id:=new.quiz_id;v_business_id:=new.business_id;end if;
 if exists(select 1 from public.academy_quizzes q where q.id=v_quiz_id and q.business_id=v_business_id and q.is_published)
  or exists(select 1 from public.academy_quiz_attempts a where a.quiz_id=v_quiz_id and a.business_id=v_business_id) then
  raise exception 'This quiz question is locked because the quiz is published or has attempts. Unpublish the quiz; if attempts exist, create a new quiz version.';
 end if;
 if tg_table_name='academy_quiz_answer_keys' and tg_op<>'DELETE' then
  if not exists(select 1 from public.academy_quiz_questions q where q.id=new.question_id and q.business_id=new.business_id and new.correct_option<jsonb_array_length(q.options)) then
   raise exception 'The correct option must exist in the question option list.';
  end if;
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end; $$;
drop trigger if exists academy_quiz_question_change_guard on public.academy_quiz_questions;
create trigger academy_quiz_question_change_guard before insert or update or delete on public.academy_quiz_questions
for each row execute function public.academy_guard_quiz_question_change();
drop trigger if exists academy_quiz_answer_key_change_guard on public.academy_quiz_answer_keys;
create trigger academy_quiz_answer_key_change_guard before insert or update or delete on public.academy_quiz_answer_keys
for each row execute function public.academy_guard_quiz_question_change();
revoke all on function public.academy_guard_quiz_question_change() from public,anon,authenticated;
