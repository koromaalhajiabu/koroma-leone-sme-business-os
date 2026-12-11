-- Restrict anonymous access to the public WASSCE subject catalogue only.
revoke all privileges on table
 public.wassce_topics, public.wassce_lessons, public.wassce_questions, public.wassce_answer_keys,
 public.wassce_student_subjects, public.wassce_lesson_progress, public.wassce_quiz_attempts
from anon, public;
revoke all privileges on table public.wassce_subjects from anon, public;
grant select on table public.wassce_subjects to anon;
grant select on table public.wassce_subjects to authenticated;
grant select,insert,update,delete on table public.wassce_topics to authenticated;
grant select,insert,update,delete on table public.wassce_lessons to authenticated;
grant select,insert,update,delete on table public.wassce_questions to authenticated;
grant select,insert,update,delete on table public.wassce_answer_keys to authenticated;
grant select,insert on table public.wassce_student_subjects to authenticated;
grant select,insert,delete on table public.wassce_lesson_progress to authenticated;
grant select on table public.wassce_quiz_attempts to authenticated;
revoke insert,update,delete on table public.wassce_quiz_attempts from authenticated;