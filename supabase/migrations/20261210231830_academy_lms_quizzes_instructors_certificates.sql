-- Digital Academy LMS expansion: instructor assignments, assessments and completion certificates.
-- All tables are isolated to the existing Koroma Leone Tech Academy business.
create table if not exists public.academy_course_instructors (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 course_id uuid not null references public.academy_courses(id) on delete cascade,
 instructor_user_id uuid not null references auth.users(id) on delete cascade,
 instructor_name text not null check(length(trim(instructor_name)) between 2 and 160),
 instructor_email text not null check(length(trim(instructor_email)) between 3 and 254),
 assigned_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 unique(course_id,instructor_user_id)
);
create index if not exists academy_course_instructors_user_idx on public.academy_course_instructors(business_id,instructor_user_id,course_id);

create table if not exists public.academy_quizzes (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 course_id uuid not null references public.academy_courses(id) on delete cascade,
 title text not null check(length(trim(title)) between 3 and 180),
 instructions text not null default '',
 time_limit_minutes integer not null default 20 check(time_limit_minutes between 1 and 240),
 max_attempts integer not null default 2 check(max_attempts between 1 and 10),
 is_published boolean not null default false,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists academy_quizzes_course_idx on public.academy_quizzes(business_id,course_id,created_at desc);

create table if not exists public.academy_quiz_questions (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 quiz_id uuid not null references public.academy_quizzes(id) on delete cascade,
 question_text text not null check(length(trim(question_text)) between 5 and 2000),
 options jsonb not null check(jsonb_typeof(options)='array' and jsonb_array_length(options) between 2 and 6),
 question_order integer not null default 1 check(question_order>0),
 created_at timestamptz not null default now(),
 unique(quiz_id,question_order)
);
create index if not exists academy_quiz_questions_order_idx on public.academy_quiz_questions(quiz_id,question_order);

-- Correct answers are stored separately and have no learner SELECT policy.
create table if not exists public.academy_quiz_answer_keys (
 question_id uuid primary key references public.academy_quiz_questions(id) on delete cascade,
 business_id uuid not null references public.businesses(id) on delete cascade,
 correct_option integer not null check(correct_option between 0 and 5),
 explanation text not null default '',
 created_at timestamptz not null default now()
);

create table if not exists public.academy_quiz_attempts (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 quiz_id uuid not null references public.academy_quizzes(id) on delete cascade,
 student_user_id uuid not null references auth.users(id) on delete cascade,
 started_at timestamptz not null default now(),
 submitted_at timestamptz,
 score integer not null default 0 check(score>=0),
 total_questions integer not null check(total_questions>0),
 score_percentage numeric(5,2) not null default 0 check(score_percentage between 0 and 100),
 passed boolean not null default false,
 unique(id,business_id)
);
create index if not exists academy_quiz_attempts_student_idx on public.academy_quiz_attempts(business_id,student_user_id,quiz_id,submitted_at desc);

create table if not exists public.academy_quiz_responses (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 attempt_id uuid not null references public.academy_quiz_attempts(id) on delete cascade,
 question_id uuid not null references public.academy_quiz_questions(id) on delete cascade,
 selected_option integer not null check(selected_option between 0 and 5),
 is_correct boolean not null,
 created_at timestamptz not null default now(),
 unique(attempt_id,question_id)
);

create table if not exists public.academy_certificates (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 enrollment_id uuid not null references public.academy_course_enrollments(id) on delete cascade,
 student_user_id uuid not null references auth.users(id) on delete cascade,
 student_name text not null,
 course_title text not null,
 study_level text not null,
 certificate_number text not null unique,
 score_percentage numeric(5,2) not null check(score_percentage between 60 and 100),
 issued_at timestamptz not null default now(),
 issued_by uuid references auth.users(id) on delete set null,
 status text not null default 'valid' check(status in('valid','revoked')),
 unique(enrollment_id)
);
create index if not exists academy_certificates_student_idx on public.academy_certificates(business_id,student_user_id,issued_at desc);

alter table public.academy_course_instructors enable row level security;
alter table public.academy_quizzes enable row level security;
alter table public.academy_quiz_questions enable row level security;
alter table public.academy_quiz_answer_keys enable row level security;
alter table public.academy_quiz_attempts enable row level security;
alter table public.academy_quiz_responses enable row level security;
alter table public.academy_certificates enable row level security;

revoke all on public.academy_course_instructors,public.academy_quizzes,public.academy_quiz_questions,
 public.academy_quiz_answer_keys,public.academy_quiz_attempts,public.academy_quiz_responses,
 public.academy_certificates from public,anon;
grant select,insert,update,delete on public.academy_course_instructors,public.academy_quizzes,
 public.academy_quiz_questions,public.academy_quiz_answer_keys,public.academy_quiz_attempts,
 public.academy_quiz_responses,public.academy_certificates to authenticated;

drop policy if exists academy_course_instructors_staff_manage on public.academy_course_instructors;
create policy academy_course_instructors_staff_manage on public.academy_course_instructors for all to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
drop policy if exists academy_course_instructors_self_read on public.academy_course_instructors;
create policy academy_course_instructors_self_read on public.academy_course_instructors for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and instructor_user_id=(select auth.uid()));

drop policy if exists academy_courses_instructor_read on public.academy_courses;
create policy academy_courses_instructor_read on public.academy_courses for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_course_instructors i where i.business_id=academy_courses.business_id and i.course_id=academy_courses.id and i.instructor_user_id=(select auth.uid())));
drop policy if exists academy_lessons_instructor_manage on public.academy_lessons;
create policy academy_lessons_instructor_manage on public.academy_lessons for all to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_course_instructors i where i.business_id=academy_lessons.business_id and i.course_id=academy_lessons.course_id and i.instructor_user_id=(select auth.uid())))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_course_instructors i where i.business_id=academy_lessons.business_id and i.course_id=academy_lessons.course_id and i.instructor_user_id=(select auth.uid())));
drop policy if exists academy_sessions_instructor_manage on public.academy_live_sessions;
create policy academy_sessions_instructor_manage on public.academy_live_sessions for all to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_course_instructors i where i.business_id=academy_live_sessions.business_id and i.course_id=academy_live_sessions.course_id and i.instructor_user_id=(select auth.uid())))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_course_instructors i where i.business_id=academy_live_sessions.business_id and i.course_id=academy_live_sessions.course_id and i.instructor_user_id=(select auth.uid())));
drop policy if exists academy_assignments_instructor_manage on public.academy_assignments;
create policy academy_assignments_instructor_manage on public.academy_assignments for all to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_course_instructors i where i.business_id=academy_assignments.business_id and i.course_id=academy_assignments.course_id and i.instructor_user_id=(select auth.uid())))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_course_instructors i where i.business_id=academy_assignments.business_id and i.course_id=academy_assignments.course_id and i.instructor_user_id=(select auth.uid())));
drop policy if exists academy_enrollments_instructor_read on public.academy_course_enrollments;
create policy academy_enrollments_instructor_read on public.academy_course_enrollments for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_course_instructors i where i.business_id=academy_course_enrollments.business_id and i.course_id=academy_course_enrollments.course_id and i.instructor_user_id=(select auth.uid())));
drop policy if exists academy_submissions_instructor_read on public.academy_assignment_submissions;
create policy academy_submissions_instructor_read on public.academy_assignment_submissions for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_assignments a join public.academy_course_instructors i on i.business_id=a.business_id and i.course_id=a.course_id
  where a.id=academy_assignment_submissions.assignment_id and a.business_id=academy_assignment_submissions.business_id and i.instructor_user_id=(select auth.uid())));
drop policy if exists academy_submissions_instructor_grade on public.academy_assignment_submissions;
create policy academy_submissions_instructor_grade on public.academy_assignment_submissions for update to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_assignments a join public.academy_course_instructors i on i.business_id=a.business_id and i.course_id=a.course_id
  where a.id=academy_assignment_submissions.assignment_id and a.business_id=academy_assignment_submissions.business_id and i.instructor_user_id=(select auth.uid())))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_assignments a join public.academy_course_instructors i on i.business_id=a.business_id and i.course_id=a.course_id
  where a.id=academy_assignment_submissions.assignment_id and a.business_id=academy_assignment_submissions.business_id and i.instructor_user_id=(select auth.uid())));

drop policy if exists academy_quizzes_student_read on public.academy_quizzes;
create policy academy_quizzes_student_read on public.academy_quizzes for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and is_published and exists(
  select 1 from public.academy_course_enrollments e where e.business_id=academy_quizzes.business_id and e.course_id=academy_quizzes.course_id
  and e.student_user_id=(select auth.uid()) and e.enrollment_status='active' and e.payment_status in('paid','waived')));
drop policy if exists academy_quizzes_staff_manage on public.academy_quizzes;
create policy academy_quizzes_staff_manage on public.academy_quizzes for all to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
drop policy if exists academy_quizzes_instructor_manage on public.academy_quizzes;
create policy academy_quizzes_instructor_manage on public.academy_quizzes for all to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_course_instructors i where i.business_id=academy_quizzes.business_id and i.course_id=academy_quizzes.course_id and i.instructor_user_id=(select auth.uid())))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_course_instructors i where i.business_id=academy_quizzes.business_id and i.course_id=academy_quizzes.course_id and i.instructor_user_id=(select auth.uid())));
drop policy if exists academy_quiz_questions_student_read on public.academy_quiz_questions;
create policy academy_quiz_questions_student_read on public.academy_quiz_questions for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_quizzes q join public.academy_course_enrollments e on e.business_id=q.business_id and e.course_id=q.course_id
  where q.id=academy_quiz_questions.quiz_id and q.business_id=academy_quiz_questions.business_id and q.is_published
   and e.student_user_id=(select auth.uid()) and e.enrollment_status='active' and e.payment_status in('paid','waived')));
drop policy if exists academy_quiz_questions_staff_manage on public.academy_quiz_questions;
create policy academy_quiz_questions_staff_manage on public.academy_quiz_questions for all to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
drop policy if exists academy_quiz_questions_instructor_manage on public.academy_quiz_questions;
create policy academy_quiz_questions_instructor_manage on public.academy_quiz_questions for all to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_quizzes q join public.academy_course_instructors i on i.business_id=q.business_id and i.course_id=q.course_id
  where q.id=academy_quiz_questions.quiz_id and q.business_id=academy_quiz_questions.business_id and i.instructor_user_id=(select auth.uid())))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_quizzes q join public.academy_course_instructors i on i.business_id=q.business_id and i.course_id=q.course_id
  where q.id=academy_quiz_questions.quiz_id and q.business_id=academy_quiz_questions.business_id and i.instructor_user_id=(select auth.uid())));
drop policy if exists academy_answer_keys_staff_manage on public.academy_quiz_answer_keys;
create policy academy_answer_keys_staff_manage on public.academy_quiz_answer_keys for all to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
drop policy if exists academy_answer_keys_instructor_manage on public.academy_quiz_answer_keys;
create policy academy_answer_keys_instructor_manage on public.academy_quiz_answer_keys for all to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_quiz_questions qq join public.academy_quizzes q on q.id=qq.quiz_id and q.business_id=qq.business_id
  join public.academy_course_instructors i on i.business_id=q.business_id and i.course_id=q.course_id
  where qq.id=academy_quiz_answer_keys.question_id and qq.business_id=academy_quiz_answer_keys.business_id and i.instructor_user_id=(select auth.uid())))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_quiz_questions qq join public.academy_quizzes q on q.id=qq.quiz_id and q.business_id=qq.business_id
  join public.academy_course_instructors i on i.business_id=q.business_id and i.course_id=q.course_id
  where qq.id=academy_quiz_answer_keys.question_id and qq.business_id=academy_quiz_answer_keys.business_id and i.instructor_user_id=(select auth.uid())));

drop policy if exists academy_quiz_attempts_student_read on public.academy_quiz_attempts;
create policy academy_quiz_attempts_student_read on public.academy_quiz_attempts for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and student_user_id=(select auth.uid()));
drop policy if exists academy_quiz_attempts_staff_read on public.academy_quiz_attempts;
create policy academy_quiz_attempts_staff_read on public.academy_quiz_attempts for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
drop policy if exists academy_quiz_attempts_instructor_read on public.academy_quiz_attempts;
create policy academy_quiz_attempts_instructor_read on public.academy_quiz_attempts for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_quizzes q join public.academy_course_instructors i on i.business_id=q.business_id and i.course_id=q.course_id
  where q.id=academy_quiz_attempts.quiz_id and q.business_id=academy_quiz_attempts.business_id and i.instructor_user_id=(select auth.uid())));
drop policy if exists academy_quiz_responses_student_read on public.academy_quiz_responses;
create policy academy_quiz_responses_student_read on public.academy_quiz_responses for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_quiz_attempts a where a.id=academy_quiz_responses.attempt_id and a.business_id=academy_quiz_responses.business_id and a.student_user_id=(select auth.uid())));
drop policy if exists academy_quiz_responses_staff_read on public.academy_quiz_responses;
create policy academy_quiz_responses_staff_read on public.academy_quiz_responses for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
drop policy if exists academy_quiz_responses_instructor_read on public.academy_quiz_responses;
create policy academy_quiz_responses_instructor_read on public.academy_quiz_responses for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and exists(
  select 1 from public.academy_quiz_attempts a join public.academy_quizzes q on q.id=a.quiz_id and q.business_id=a.business_id
  join public.academy_course_instructors i on i.business_id=q.business_id and i.course_id=q.course_id
  where a.id=academy_quiz_responses.attempt_id and a.business_id=academy_quiz_responses.business_id and i.instructor_user_id=(select auth.uid())));
drop policy if exists academy_certificates_student_read on public.academy_certificates;
create policy academy_certificates_student_read on public.academy_certificates for select to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and student_user_id=(select auth.uid()));
drop policy if exists academy_certificates_staff_manage on public.academy_certificates;
create policy academy_certificates_staff_manage on public.academy_certificates for all to authenticated
 using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
