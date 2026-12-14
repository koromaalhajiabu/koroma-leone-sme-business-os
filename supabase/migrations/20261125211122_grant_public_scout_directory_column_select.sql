-- The verified scout directory was originally created outside the migration history.
-- Keep its production definition reproducible for clean recovery/migration replays.
-- On the live project this table already exists; IF NOT EXISTS leaves existing rows and
-- constraints untouched. The source_account_id is intentionally never exposed to clients.
create table if not exists public.football_verified_scout_profiles (
  id uuid primary key default gen_random_uuid(),
  source_account_id uuid not null unique
    references public.football_scout_accounts(id) on delete cascade,
  full_name text not null,
  organisation text not null,
  job_title text,
  country text not null,
  website_url text,
  professional_profile_url text,
  scouting_specialties text[] not null default '{}'::text[],
  years_experience integer,
  public_contact_email text,
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.football_verified_scout_profiles enable row level security;

drop policy if exists football_verified_scout_profiles_public_read
  on public.football_verified_scout_profiles;
create policy football_verified_scout_profiles_public_read
  on public.football_verified_scout_profiles
  for select to anon, authenticated
  using (true);

-- Remove any table-wide client privileges, then grant only the directory projection.
revoke all on table public.football_verified_scout_profiles from public, anon, authenticated;

-- The private source_account_id remains unavailable to anon and authenticated roles.
grant select (
  id,
  full_name,
  organisation,
  job_title,
  country,
  website_url,
  professional_profile_url,
  scouting_specialties,
  years_experience,
  public_contact_email,
  published_at,
  updated_at
) on table public.football_verified_scout_profiles to anon, authenticated;
