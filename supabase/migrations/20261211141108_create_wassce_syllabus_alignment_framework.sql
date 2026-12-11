
-- WASSCE syllabus alignment: source register and topic-level evidence.
-- All seeded records remain pending until a human verifies the official source.

create table if not exists public.wassce_syllabus_references (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.wassce_subjects(id) on delete cascade,
  curriculum_body text not null default 'MBSSE',
  syllabus_title text not null,
  source_url text,
  source_year integer,
  match_type text not null default 'not_checked'
    check (match_type in ('direct_candidate','related_candidate','no_direct_match','not_checked')),
  review_status text not null default 'pending'
    check (review_status in ('pending','verified','rejected')),
  review_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(subject_id)
);

create table if not exists public.wassce_topic_syllabus_mappings (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.wassce_topics(id) on delete cascade,
  reference_id uuid references public.wassce_syllabus_references(id) on delete set null,
  syllabus_unit text not null default '',
  page_reference text not null default '',
  official_learning_outcomes text not null default '',
  alignment_level text not null default 'not_assessed'
    check (alignment_level in ('not_assessed','full','partial','missing')),
  review_status text not null default 'pending'
    check (review_status in ('pending','teacher_approved','needs_revision')),
  review_notes text not null default '',
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(topic_id)
);

create index if not exists idx_wassce_syllabus_refs_status
  on public.wassce_syllabus_references(review_status, match_type);
create index if not exists idx_wassce_topic_syllabus_status
  on public.wassce_topic_syllabus_mappings(review_status, alignment_level);

alter table public.wassce_syllabus_references enable row level security;
alter table public.wassce_topic_syllabus_mappings enable row level security;

drop policy if exists "WASSCE syllabus references visible when verified" on public.wassce_syllabus_references;
create policy "WASSCE syllabus references visible when verified"
  on public.wassce_syllabus_references for select to authenticated
  using (review_status = 'verified' or public.is_platform_developer());

drop policy if exists "WASSCE developers manage syllabus references" on public.wassce_syllabus_references;
create policy "WASSCE developers manage syllabus references"
  on public.wassce_syllabus_references for all to authenticated
  using (public.is_platform_developer())
  with check (public.is_platform_developer());

drop policy if exists "WASSCE approved topic mappings visible" on public.wassce_topic_syllabus_mappings;
create policy "WASSCE approved topic mappings visible"
  on public.wassce_topic_syllabus_mappings for select to authenticated
  using (review_status = 'teacher_approved' or public.is_platform_developer());

drop policy if exists "WASSCE developers manage topic mappings" on public.wassce_topic_syllabus_mappings;
create policy "WASSCE developers manage topic mappings"
  on public.wassce_topic_syllabus_mappings for all to authenticated
  using (public.is_platform_developer())
  with check (public.is_platform_developer());

grant select, insert, update, delete on public.wassce_syllabus_references to authenticated;
grant select, insert, update, delete on public.wassce_topic_syllabus_mappings to authenticated;

insert into public.wassce_syllabus_references
(subject_id,curriculum_body,syllabus_title,source_url,source_year,match_type,review_status,review_notes)
select s.id,'MBSSE',v.syllabus_title,v.source_url,2023,v.match_type,'pending',v.review_notes
from (values
('AGS','Agricultural Science','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Agricultural-Science.pdf','direct_candidate','Same subject title in the MBSSE SSS catalogue; detailed topic-by-topic alignment remains unreviewed.'),
('ARA','Arabic Language','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Subject-Syllabus-Arabic-Language.pdf','direct_candidate','Same subject title; detailed alignment with the WAEC subject specification remains unreviewed.'),
('BIO','Biology','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Biology.pdf','direct_candidate','Same subject title; verify every topic, practical outcome and sequence against the syllabus.'),
('BUS','Business Management Studies','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Business-Management-Studies-.pdf','related_candidate','Related MBSSE subject; do not assume it is identical to WAEC Business Management.'),
('CHE','Chemistry','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Chemistry.pdf','direct_candidate','Same subject title; detailed topic and practical alignment remains to be reviewed.'),
('CRS','Religious and Moral Education','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Religious-and-Moral-Education.pdf','related_candidate','MBSSE RME spans religious traditions and moral education; not an assumed one-to-one replacement for Christian Religious Studies.'),
('CVE','Social Studies and Civics','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Social-Studies-and-Civics.pdf','related_candidate','Related curriculum reference; verify the exact Civic Education scope before mapping topics.'),
('COM','Principles of Commerce','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Principles-of-Commerce.pdf','related_candidate','MBSSE Principles of Commerce is a related subject reference. Verify the WASSCE Commerce scope and any differences before declaring equivalence.'),
('ECO','Principles of Economics','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Principles-of-Economics.pdf','related_candidate','MBSSE Principles of Economics is a related subject reference. Verify the WASSCE Economics scope and any differences before declaring equivalence.'),
('ENG','English Language','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-English-Language.pdf','direct_candidate','Same subject title; assess reading, writing, oral and language outcomes against WAEC scope.'),
('FRE','French as a Foreign Language','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-French-as-a-Foreign-Language-1.pdf','direct_candidate','Candidate language syllabus; verify exam-specific skill and text requirements.'),
('FMA','Further Mathematics','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Further-Mathematics-Sylabus-Template-v3.pdf','direct_candidate','MBSSE catalogue file is labelled a syllabus template; verify it is the final approved version before approving.'),
('GEO','Geography','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Geography.pdf','direct_candidate','Same subject title; confirm the WASSCE scope, fieldwork and assessment requirements.'),
('GOV','Politics and Governance','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Politics-and-Governance.pdf','related_candidate','Related civic/political studies reference, not assumed identical to WAEC Government.'),
('HSC','Health Sciences','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Health-Sciences.pdf','direct_candidate','Candidate health-science reference; verify the mapping to WAEC Health Science.'),
('HIS','Sierra Leone History','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Sierra-Leone-History.pdf','related_candidate','The identified syllabus is focused on Sierra Leone history; WAEC History may have broader regional and world coverage.'),
('HOM','No direct equivalent identified in initial catalogue check',null,'no_direct_match','No direct Home Management syllabus title identified in the reviewed MBSSE catalogue. Check applied/home-economics curriculum sources before mapping.'),
('ICT','Information Communication Technologies (ICT)','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Information-Communication-Technologies-ICT.pdf','direct_candidate','Same discipline and close title; compare ICT theory, practical and assessment outcomes.'),
('IRS','Religious and Moral Education','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Religious-and-Moral-Education.pdf','related_candidate','MBSSE RME covers multiple faith traditions; do not treat as a one-to-one Islamic Studies syllabus.'),
('LIT','English Literature, Drama and Poetry','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Eng-Literature_Drama_Poetry.pdf','direct_candidate','Close subject title; verify prescribed texts, genres and assessment requirements with WAEC guidance.'),
('MTH','Fundamentals of Mathematics','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Fundamentals-of-Mathematics-Sylabus.pdf','related_candidate','MBSSE Fundamentals of Mathematics is a candidate general mathematics curriculum. Confirm every WASSCE Mathematics content area and exam requirement before declaring equivalence.'),
('PEH','Physical Health Education','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Subject-Syllabus-Physical-Health-Education.pdf','related_candidate','Related applied subject; confirm whether all WAEC Physical Education theory and practical requirements are covered.'),
('PHY','Physics','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Physics.pdf','direct_candidate','Same subject title; verify practical competencies and all WAEC content areas.'),
('PCA','Principles of Accounting','https://mbsseknowledgeplatform.gov.sl/wp-content/uploads/2023/04/SSS-Syllabus-Principles-of-Accounting.pdf','related_candidate','Related accounting syllabus; not assumed to cover all Principles of Cost Accounting content.'),
('TDR','No direct equivalent identified in initial catalogue check',null,'no_direct_match','No direct Technical Drawing syllabus title identified in the reviewed MBSSE catalogue; check technical/applied subject documentation.'),
('VIA','No direct equivalent identified in initial catalogue check',null,'no_direct_match','No direct Visual Arts syllabus title identified in the reviewed MBSSE catalogue; search further arts curriculum sources.')
) as v(subject_code,syllabus_title,source_url,match_type,review_notes)
join public.wassce_subjects s on s.subject_code=v.subject_code
on conflict(subject_id) do update set
  curriculum_body=excluded.curriculum_body,
  syllabus_title=excluded.syllabus_title,
  source_url=excluded.source_url,
  source_year=excluded.source_year,
  match_type=excluded.match_type,
  review_notes=excluded.review_notes,
  updated_at=now();

insert into public.wassce_topic_syllabus_mappings(topic_id,reference_id)
select t.id,r.id
from public.wassce_topics t
join public.wassce_subjects s on s.id=t.subject_id
left join public.wassce_syllabus_references r on r.subject_id=s.id
on conflict(topic_id) do nothing;
