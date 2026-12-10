revoke all privileges on table
 public.academy_courses,
 public.academy_lessons,
 public.academy_live_sessions,
 public.academy_assignments,
 public.academy_course_enrollments,
 public.academy_assignment_submissions,
 public.academy_lesson_progress
from anon, authenticated;

grant select on public.academy_courses to anon;
grant select,insert,update on public.academy_courses to authenticated;
grant select,insert,update on public.academy_lessons to authenticated;
grant select,insert,update on public.academy_live_sessions to authenticated;
grant select,insert,update on public.academy_assignments to authenticated;
grant select,insert,update on public.academy_course_enrollments to authenticated;
grant select,insert,update on public.academy_assignment_submissions to authenticated;
grant select,insert on public.academy_lesson_progress to authenticated;
