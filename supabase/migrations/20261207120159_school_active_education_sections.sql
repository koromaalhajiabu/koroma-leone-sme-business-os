-- Configure which education sections each school institution operates.
-- Existing school profiles default to all four sections; existing records are preserved.
begin;
alter table public.school_profiles
  add column if not exists active_education_levels text[] not null
  default array['nursery','primary','junior_secondary','senior_secondary']::text[];
alter table public.school_profiles
  drop constraint if exists school_profiles_active_education_levels_check;
alter table public.school_profiles
  add constraint school_profiles_active_education_levels_check
  check (
    cardinality(active_education_levels) > 0
    and active_education_levels <@ array['nursery','primary','junior_secondary','senior_secondary']::text[]
  );
commit;
