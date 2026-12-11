-- Koroma Leone Tech WASSCE Digital Classroom: standalone Sierra Leone exam-preparation product.
-- Applied to the Koroma Leone Tech Supabase project as migration 20261211064809.

create table if not exists public.wassce_subjects (
 id uuid primary key default gen_random_uuid(), subject_code text not null unique,
 title text not null check(length(trim(title)) between 2 and 120),
 pathway text not null check(pathway in ('Science','Commercial','Arts','Shared','Technical & Applied')),
 subject_group text not null default 'Elective', description text not null default '',
 is_core boolean not null default false, is_active boolean not null default true,
 display_order integer not null default 100, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.wassce_topics (
 id uuid primary key default gen_random_uuid(), subject_id uuid not null references public.wassce_subjects(id) on delete cascade,
 topic_code text, title text not null check(length(trim(title)) between 2 and 180),
 description text not null default '', display_order integer not null default 100, is_published boolean not null default false,
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), unique(subject_id,topic_code)
);
create table if not exists public.wassce_lessons (
 id uuid primary key default gen_random_uuid(), topic_id uuid not null references public.wassce_topics(id) on delete cascade,
 title text not null check(length(trim(title)) between 2 and 180), summary text not null default '', content text not null default '',
 video_url text, resource_url text, estimated_minutes integer not null default 20 check(estimated_minutes between 1 and 600),
 lesson_order integer not null default 1 check(lesson_order>0), is_published boolean not null default false,
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.wassce_questions (
 id uuid primary key default gen_random_uuid(), topic_id uuid not null references public.wassce_topics(id) on delete cascade,
 question_text text not null check(length(trim(question_text)) between 5 and 3000),
 options jsonb not null check(jsonb_typeof(options)='array' and jsonb_array_length(options)=4),
 difficulty text not null default 'standard' check(difficulty in ('foundation','standard','challenging')),
 question_order integer not null default 1, is_published boolean not null default false,
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.wassce_answer_keys (
 question_id uuid primary key references public.wassce_questions(id) on delete cascade,
 correct_option smallint not null check(correct_option between 0 and 3), explanation text not null default '',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.wassce_student_subjects (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 subject_id uuid not null references public.wassce_subjects(id) on delete cascade,
 student_name text not null check(length(trim(student_name)) between 2 and 160), school_name text,
 exam_year integer not null default 2027 check(exam_year between 2026 and 2035),
 created_at timestamptz not null default now(), unique(user_id,subject_id)
);
create table if not exists public.wassce_lesson_progress (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 lesson_id uuid not null references public.wassce_lessons(id) on delete cascade,
 completed_at timestamptz not null default now(), unique(user_id,lesson_id)
);
create table if not exists public.wassce_quiz_attempts (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 subject_id uuid not null references public.wassce_subjects(id) on delete cascade,
 attempt_type text not null default 'practice' check(attempt_type in ('practice','mock')),
 score integer not null check(score>=0), total_questions integer not null check(total_questions>0),
 score_percentage numeric(5,2) not null check(score_percentage between 0 and 100),
 answers jsonb not null default '{}'::jsonb, submitted_at timestamptz not null default now()
);

create index if not exists wassce_topics_subject_idx on public.wassce_topics(subject_id,is_published,display_order);
create index if not exists wassce_lessons_topic_idx on public.wassce_lessons(topic_id,is_published,lesson_order);
create index if not exists wassce_questions_topic_idx on public.wassce_questions(topic_id,is_published,question_order);
create index if not exists wassce_student_subjects_user_idx on public.wassce_student_subjects(user_id);
create index if not exists wassce_attempts_user_idx on public.wassce_quiz_attempts(user_id,submitted_at desc);

alter table public.wassce_subjects enable row level security;
alter table public.wassce_topics enable row level security;
alter table public.wassce_lessons enable row level security;
alter table public.wassce_questions enable row level security;
alter table public.wassce_answer_keys enable row level security;
alter table public.wassce_student_subjects enable row level security;
alter table public.wassce_lesson_progress enable row level security;
alter table public.wassce_quiz_attempts enable row level security;

create policy wassce_subjects_catalog_read on public.wassce_subjects for select to anon,authenticated using(is_active);
create policy wassce_subjects_owner_manage on public.wassce_subjects for all to authenticated using(public.is_platform_developer()) with check(public.is_platform_developer());
create policy wassce_topics_student_read on public.wassce_topics for select to authenticated using(is_published and exists(select 1 from public.wassce_student_subjects s where s.user_id=(select auth.uid()) and s.subject_id=wassce_topics.subject_id));
create policy wassce_topics_owner_manage on public.wassce_topics for all to authenticated using(public.is_platform_developer()) with check(public.is_platform_developer());
create policy wassce_lessons_student_read on public.wassce_lessons for select to authenticated using(is_published and exists(select 1 from public.wassce_topics t join public.wassce_student_subjects s on s.subject_id=t.subject_id where t.id=wassce_lessons.topic_id and t.is_published and s.user_id=(select auth.uid())));
create policy wassce_lessons_owner_manage on public.wassce_lessons for all to authenticated using(public.is_platform_developer()) with check(public.is_platform_developer());
create policy wassce_questions_student_read on public.wassce_questions for select to authenticated using(is_published and exists(select 1 from public.wassce_topics t join public.wassce_student_subjects s on s.subject_id=t.subject_id where t.id=wassce_questions.topic_id and t.is_published and s.user_id=(select auth.uid())));
create policy wassce_questions_owner_manage on public.wassce_questions for all to authenticated using(public.is_platform_developer()) with check(public.is_platform_developer());
create policy wassce_answer_keys_owner_only on public.wassce_answer_keys for all to authenticated using(public.is_platform_developer()) with check(public.is_platform_developer());
create policy wassce_student_subjects_student_read on public.wassce_student_subjects for select to authenticated using(user_id=(select auth.uid()));
create policy wassce_student_subjects_student_insert on public.wassce_student_subjects for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.wassce_subjects s where s.id=subject_id and s.is_active));
create policy wassce_student_subjects_owner_manage on public.wassce_student_subjects for all to authenticated using(public.is_platform_developer()) with check(public.is_platform_developer());
create policy wassce_progress_student_all on public.wassce_lesson_progress for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()) and exists(select 1 from public.wassce_lessons l join public.wassce_topics t on t.id=l.topic_id join public.wassce_student_subjects s on s.subject_id=t.subject_id where l.id=lesson_id and l.is_published and t.is_published and s.user_id=(select auth.uid())));
create policy wassce_progress_owner_read on public.wassce_lesson_progress for select to authenticated using(public.is_platform_developer());
create policy wassce_attempts_student_read on public.wassce_quiz_attempts for select to authenticated using(user_id=(select auth.uid()));
create policy wassce_attempts_owner_read on public.wassce_quiz_attempts for select to authenticated using(public.is_platform_developer());

grant select on public.wassce_subjects to anon,authenticated;
grant select,insert,update,delete on public.wassce_subjects to authenticated;
grant select,insert,update,delete on public.wassce_topics to authenticated;
grant select,insert,update,delete on public.wassce_lessons to authenticated;
grant select,insert,update,delete on public.wassce_questions to authenticated;
grant select,insert,update,delete on public.wassce_answer_keys to authenticated;
grant select,insert on public.wassce_student_subjects to authenticated;
grant select,insert,delete on public.wassce_lesson_progress to authenticated;
grant select on public.wassce_quiz_attempts to authenticated;
revoke insert,update,delete on public.wassce_quiz_attempts from authenticated;

create or replace function public.wassce_submit_practice(p_subject_id uuid,p_answers jsonb,p_attempt_type text default 'practice')
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_uid uuid:=auth.uid(); v_total integer; v_correct integer; v_attempt_id uuid; v_answer_count integer;
begin
 if v_uid is null then raise exception 'Please sign in before submitting practice answers.'; end if;
 if jsonb_typeof(p_answers)<>'object' then raise exception 'Answers must be a question-to-option map.'; end if;
 if p_attempt_type not in ('practice','mock') then raise exception 'Invalid attempt type.'; end if;
 if not exists(select 1 from public.wassce_student_subjects where user_id=v_uid and subject_id=p_subject_id) then raise exception 'Select this subject in your student profile before practising.'; end if;
 v_answer_count:=(select count(*) from jsonb_object_keys(p_answers));
 if v_answer_count=0 or v_answer_count>100 then raise exception 'Choose answers to at least one question (maximum 100 per practice).'; end if;
 with submitted as(select key::uuid question_id,(value #>> '{}')::integer selected_option from jsonb_each(p_answers)),
 valid as(select q.id,s.selected_option,k.correct_option from submitted s join public.wassce_questions q on q.id=s.question_id and q.is_published join public.wassce_topics t on t.id=q.topic_id and t.subject_id=p_subject_id and t.is_published join public.wassce_answer_keys k on k.question_id=q.id)
 select count(*),count(*) filter(where selected_option=correct_option) into v_total,v_correct from valid;
 if v_total<>v_answer_count then raise exception 'One or more questions are unavailable. Refresh the practice set and try again.'; end if;
 insert into public.wassce_quiz_attempts(user_id,subject_id,attempt_type,score,total_questions,score_percentage,answers)
 values(v_uid,p_subject_id,p_attempt_type,v_correct,v_total,round((v_correct::numeric/v_total)*100,2),p_answers) returning id into v_attempt_id;
 return jsonb_build_object('attempt_id',v_attempt_id,'score',v_correct,'total_questions',v_total,'score_percentage',round((v_correct::numeric/v_total)*100,2));
end $$;
revoke all on function public.wassce_submit_practice(uuid,jsonb,text) from public,anon;
grant execute on function public.wassce_submit_practice(uuid,jsonb,text) to authenticated;

insert into public.wassce_subjects(subject_code,title,pathway,subject_group,description,is_core,display_order) values
('ENG','English Language','Shared','Core','Language skills, comprehension, summary, grammar and composition for the Sierra Leone WASSCE.',true,1),
('MTH','Mathematics','Shared','Core','Core mathematical reasoning, number, algebra, geometry, statistics and problem solving.',true,2),
('BIO','Biology','Science','Science','Living organisms, life processes, ecology, genetics and practical biology.',false,10),
('CHE','Chemistry','Science','Science','Matter, atomic structure, bonding, reactions, acids and bases, organic and practical chemistry.',false,11),
('PHY','Physics','Science','Science','Mechanics, waves, electricity, heat, light and experimental methods.',false,12),
('FMA','Further Mathematics','Science','Science','Advanced algebra, functions, calculus, vectors and mathematical reasoning.',false,13),
('AGS','Agricultural Science','Science','Science','Crop and animal production, soil science, farm management and agricultural systems.',false,14),
('HSC','Health Science','Science','Science','Human health, hygiene, nutrition, disease prevention and community health.',false,15),
('GEO','Geography','Science','Elective','Physical and human geography, map work, fieldwork and environmental systems.',false,16),
('ICT','Information and Communication Technology (ICT)','Science','Elective','Digital systems, information processing, computer applications and responsible technology use.',false,17),
('BUS','Business Management','Commercial','Commercial','Business ownership, management functions, entrepreneurship and business environments.',false,20),
('COM','Commerce','Commercial','Commercial','Trade, business services, distribution, banking, insurance and commercial practice.',false,21),
('ECO','Economics','Commercial','Commercial','Scarcity, markets, production, national income, development and economic policy.',false,22),
('PCA','Principles of Cost Accounting','Commercial','Commercial','Cost classification, costing methods, budgets and management accounting fundamentals.',false,23),
('GOV','Government','Arts','Arts','Political institutions, constitutions, governance, citizenship and public administration.',false,30),
('HIS','History','Arts','Arts','Sierra Leone, West African and world history, historical evidence and interpretation.',false,31),
('LIT','Literature-in-English','Arts','Arts','Prose, drama, poetry, literary techniques and critical appreciation.',false,32),
('CRS','Christian Religious Studies','Arts','Arts','Biblical knowledge, Christian teaching, ethics and religious application.',false,33),
('IRS','Islamic Studies','Arts','Arts','Qur’anic studies, Hadith, Islamic beliefs, worship, ethics and society.',false,34),
('ARA','Arabic','Arts','Languages','Arabic reading, writing, grammar and communication.',false,35),
('FRE','French','Arts','Languages','French language comprehension, writing and communication.',false,36),
('CVE','Civic Education','Arts','General','Citizenship, rights, responsibilities, national identity and civic participation.',false,37),
('HOM','Home Management','Arts','Applied','Family resource management, food, textiles, housing and household decision-making.',false,38),
('PEH','Physical Education','Arts','Applied','Physical fitness, movement, sport, health and practical physical education.',false,39),
('VIA','Visual Arts','Arts','Arts','Visual communication, design principles, art history and creative practice.',false,40),
('TDR','Technical Drawing','Technical & Applied','Technical','Drawing conventions, geometrical construction, projections and technical communication.',false,50)
on conflict(subject_code) do update set title=excluded.title,pathway=excluded.pathway,subject_group=excluded.subject_group,description=excluded.description,is_core=excluded.is_core,display_order=excluded.display_order,updated_at=now();
