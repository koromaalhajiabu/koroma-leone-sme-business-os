-- Koroma Leone Tech Digital Academy learning data foundation.
create table if not exists public.academy_courses (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 title text not null check(length(trim(title)) between 3 and 160),
 slug text not null,
 category text not null default 'Academic support',
 study_level text not null check(study_level in('diploma_support','bachelors_support','masters_support','professional')),
 delivery_mode text not null default 'blended' check(delivery_mode in('self_paced','live','blended')),
 description text not null default '', learning_outcomes text not null default '',
 duration_weeks integer not null default 4 check(duration_weeks between 1 and 104),
 price numeric(12,2) not null default 0 check(price>=0),
 currency text not null default 'SLE' check(currency in('SLE','USD')),
 status text not null default 'draft' check(status in('draft','published','archived')),
 is_featured boolean not null default false,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), published_at timestamptz,
 constraint academy_courses_business_slug_key unique(business_id,slug),
 constraint academy_courses_id_business_key unique(id,business_id)
);
create table if not exists public.academy_lessons (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 course_id uuid not null,
 title text not null check(length(trim(title)) between 2 and 180),
 lesson_order integer not null default 1 check(lesson_order>0),
 content_type text not null default 'text' check(content_type in('text','video','resource')),
 content text not null default '', video_url text, resource_url text, is_published boolean not null default false,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint academy_lessons_course_fk foreign key(course_id,business_id) references public.academy_courses(id,business_id) on delete cascade,
 constraint academy_lessons_id_business_key unique(id,business_id)
);
create table if not exists public.academy_live_sessions (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 course_id uuid not null, title text not null check(length(trim(title)) between 3 and 180),
 description text not null default '', starts_at timestamptz not null, ends_at timestamptz not null,
 meeting_url text, recording_url text, is_published boolean not null default true,
 session_status text not null default 'scheduled' check(session_status in('scheduled','completed','cancelled')),
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 constraint academy_live_sessions_time_check check(ends_at>starts_at),
 constraint academy_live_sessions_course_fk foreign key(course_id,business_id) references public.academy_courses(id,business_id) on delete cascade
);
create table if not exists public.academy_assignments (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 course_id uuid not null, title text not null check(length(trim(title)) between 3 and 180),
 instructions text not null default '', due_at timestamptz, max_score numeric(8,2) not null default 100 check(max_score>0),
 is_published boolean not null default false, created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint academy_assignments_course_fk foreign key(course_id,business_id) references public.academy_courses(id,business_id) on delete cascade,
 constraint academy_assignments_id_business_key unique(id,business_id)
);
create table if not exists public.academy_course_enrollments (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 course_id uuid not null, student_user_id uuid not null references auth.users(id) on delete cascade,
 student_name text not null check(length(trim(student_name)) between 2 and 160),
 student_email text not null, student_phone text,
 amount_due numeric(12,2) not null default 0 check(amount_due>=0),
 amount_paid numeric(12,2) not null default 0 check(amount_paid>=0 and amount_paid<=amount_due),
 payment_status text not null default 'unpaid' check(payment_status in('unpaid','submitted','paid','waived','refunded')),
 enrollment_status text not null default 'pending' check(enrollment_status in('pending','active','completed','rejected','cancelled')),
 payment_method text, payment_reference text, payment_note text,
 requested_at timestamptz not null default now(), verified_at timestamptz,
 verified_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint academy_course_enrollments_course_fk foreign key(course_id,business_id) references public.academy_courses(id,business_id) on delete cascade,
 constraint academy_course_enrollments_once unique(course_id,student_user_id)
);
create table if not exists public.academy_assignment_submissions (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 assignment_id uuid not null, student_user_id uuid not null references auth.users(id) on delete cascade,
 response_text text not null check(length(trim(response_text)) between 1 and 20000),
 submitted_at timestamptz not null default now(), score numeric(8,2), feedback text,
 graded_at timestamptz, graded_by uuid references auth.users(id) on delete set null,
 constraint academy_assignment_submissions_assignment_fk foreign key(assignment_id,business_id) references public.academy_assignments(id,business_id) on delete cascade,
 constraint academy_assignment_submissions_once unique(assignment_id,student_user_id)
);
create table if not exists public.academy_lesson_progress (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 lesson_id uuid not null, student_user_id uuid not null references auth.users(id) on delete cascade,
 completed_at timestamptz not null default now(),
 constraint academy_lesson_progress_lesson_fk foreign key(lesson_id,business_id) references public.academy_lessons(id,business_id) on delete cascade,
 constraint academy_lesson_progress_once unique(lesson_id,student_user_id)
);
create index if not exists academy_courses_public_idx on public.academy_courses(status,is_featured,created_at desc);
create index if not exists academy_lessons_course_idx on public.academy_lessons(business_id,course_id,lesson_order);
create index if not exists academy_sessions_course_idx on public.academy_live_sessions(business_id,course_id,starts_at);
create index if not exists academy_assignments_course_idx on public.academy_assignments(business_id,course_id,due_at);
create index if not exists academy_enrollments_student_idx on public.academy_course_enrollments(student_user_id,enrollment_status);
create index if not exists academy_enrollments_business_idx on public.academy_course_enrollments(business_id,payment_status,enrollment_status);
create index if not exists academy_submissions_student_idx on public.academy_assignment_submissions(student_user_id,submitted_at desc);

alter table public.academy_courses enable row level security;
alter table public.academy_lessons enable row level security;
alter table public.academy_live_sessions enable row level security;
alter table public.academy_assignments enable row level security;
alter table public.academy_course_enrollments enable row level security;
alter table public.academy_assignment_submissions enable row level security;
alter table public.academy_lesson_progress enable row level security;

create policy academy_courses_public_catalog on public.academy_courses for select to anon,authenticated using(status='published');
create policy academy_courses_staff_manage on public.academy_courses for all to authenticated
 using(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
create policy academy_lessons_enrolled_read on public.academy_lessons for select to authenticated using(is_published and exists(
 select 1 from public.academy_course_enrollments e where e.business_id=academy_lessons.business_id and e.course_id=academy_lessons.course_id
 and e.student_user_id=(select auth.uid()) and e.enrollment_status='active' and e.payment_status in('paid','waived')));
create policy academy_lessons_staff_manage on public.academy_lessons for all to authenticated
 using(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
create policy academy_sessions_enrolled_read on public.academy_live_sessions for select to authenticated using(is_published and exists(
 select 1 from public.academy_course_enrollments e where e.business_id=academy_live_sessions.business_id and e.course_id=academy_live_sessions.course_id
 and e.student_user_id=(select auth.uid()) and e.enrollment_status='active' and e.payment_status in('paid','waived')));
create policy academy_sessions_staff_manage on public.academy_live_sessions for all to authenticated
 using(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
create policy academy_assignments_enrolled_read on public.academy_assignments for select to authenticated using(is_published and exists(
 select 1 from public.academy_course_enrollments e where e.business_id=academy_assignments.business_id and e.course_id=academy_assignments.course_id
 and e.student_user_id=(select auth.uid()) and e.enrollment_status='active' and e.payment_status in('paid','waived')));
create policy academy_assignments_staff_manage on public.academy_assignments for all to authenticated
 using(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
create policy academy_enrollments_student_read on public.academy_course_enrollments for select to authenticated using(student_user_id=(select auth.uid()));
create policy academy_enrollments_staff_manage on public.academy_course_enrollments for all to authenticated
 using(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
create policy academy_submissions_student_read on public.academy_assignment_submissions for select to authenticated using(student_user_id=(select auth.uid()));
create policy academy_submissions_staff_manage on public.academy_assignment_submissions for all to authenticated
 using(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
create policy academy_submissions_student_insert on public.academy_assignment_submissions for insert to authenticated with check(
 student_user_id=(select auth.uid()) and exists(select 1 from public.academy_assignments a join public.academy_course_enrollments e on e.business_id=a.business_id and e.course_id=a.course_id
 where a.id=academy_assignment_submissions.assignment_id and a.is_published and (a.due_at is null or a.due_at>=now())
 and e.student_user_id=(select auth.uid()) and e.enrollment_status='active' and e.payment_status in('paid','waived')));
create policy academy_progress_student_read on public.academy_lesson_progress for select to authenticated using(student_user_id=(select auth.uid()));
create policy academy_progress_student_insert on public.academy_lesson_progress for insert to authenticated with check(
 student_user_id=(select auth.uid()) and exists(select 1 from public.academy_lessons l join public.academy_course_enrollments e on e.business_id=l.business_id and e.course_id=l.course_id
 where l.id=academy_lesson_progress.lesson_id and l.is_published and e.student_user_id=(select auth.uid())
 and e.enrollment_status='active' and e.payment_status in('paid','waived')));
create policy academy_progress_staff_manage on public.academy_lesson_progress for all to authenticated
 using(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
 with check(has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));

grant select,insert,update,delete on public.academy_courses,public.academy_lessons,public.academy_live_sessions,
 public.academy_assignments,public.academy_course_enrollments,public.academy_assignment_submissions,public.academy_lesson_progress to authenticated;
grant select on public.academy_courses to anon;
