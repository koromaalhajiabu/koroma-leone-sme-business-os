begin;

create table if not exists public.business_tax_profiles (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.businesses(id) on delete cascade,
  gst_registration_status text not null default 'not_configured'
    check (gst_registration_status in ('not_configured','not_registered','registered','review_required')),
  taxpayer_identification_number text,
  gst_registration_number text,
  gst_effective_date date,
  gst_rate_percent numeric(5,2) not null default 15.00
    check (gst_rate_percent >= 0 and gst_rate_percent <= 100),
  accounting_year_start_month smallint not null default 1
    check (accounting_year_start_month between 1 and 12),
  notes text not null default '' check (length(notes) <= 1200),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  updated_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_tax_periods (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  tax_type text not null default 'gst' check (tax_type = 'gst'),
  period_start date not null,
  period_end date not null,
  gst_rate_percent numeric(5,2) not null default 15.00
    check (gst_rate_percent >= 0 and gst_rate_percent <= 100),
  standard_rated_sales numeric(18,2) not null default 0 check (standard_rated_sales >= 0),
  zero_rated_sales numeric(18,2) not null default 0 check (zero_rated_sales >= 0),
  exempt_sales numeric(18,2) not null default 0 check (exempt_sales >= 0),
  outside_scope_sales numeric(18,2) not null default 0 check (outside_scope_sales >= 0),
  eligible_input_gst numeric(18,2) not null default 0 check (eligible_input_gst >= 0),
  adjustments numeric(18,2) not null default 0,
  output_gst numeric(18,2) generated always as
    (round(standard_rated_sales * gst_rate_percent / 100, 2)) stored,
  net_gst_due numeric(18,2) generated always as
    (round((standard_rated_sales * gst_rate_percent / 100) - eligible_input_gst + adjustments, 2)) stored,
  return_status text not null default 'draft'
    check (return_status in ('draft','reviewed','filed','paid')),
  filing_reference text,
  payment_reference text,
  filed_at timestamptz,
  paid_at timestamptz,
  notes text not null default '' check (length(notes) <= 2000),
  prepared_by uuid references auth.users(id) on delete set null default auth.uid(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_tax_period_dates_check check (period_end >= period_start),
  constraint business_tax_period_unique unique (business_id,tax_type,period_start,period_end),
  constraint business_tax_period_filing_reference_check
    check (return_status not in ('filed','paid') or nullif(trim(filing_reference),'') is not null),
  constraint business_tax_period_payment_reference_check
    check (return_status <> 'paid' or (nullif(trim(payment_reference),'') is not null and paid_at is not null))
);

create index if not exists business_tax_periods_business_end_idx
  on public.business_tax_periods(business_id,period_end desc,return_status);

create table if not exists public.business_tax_period_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  entity_type text not null check (entity_type in ('tax_profile','gst_period')),
  entity_id uuid not null,
  action text not null check (action in ('insert','update','delete')),
  changed_fields text[] not null default '{}'::text[],
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists business_tax_period_events_entity_idx
  on public.business_tax_period_events(business_id,entity_type,entity_id,created_at desc);

alter table public.business_tax_profiles enable row level security;
alter table public.business_tax_profiles force row level security;
alter table public.business_tax_periods enable row level security;
alter table public.business_tax_periods force row level security;
alter table public.business_tax_period_events enable row level security;
alter table public.business_tax_period_events force row level security;

revoke all on public.business_tax_profiles from public, anon, authenticated;
revoke all on public.business_tax_periods from public, anon, authenticated;
revoke all on public.business_tax_period_events from public, anon, authenticated;

grant select,insert,update on public.business_tax_profiles to authenticated;
grant select,insert,update on public.business_tax_periods to authenticated;

drop policy if exists business_tax_profiles_finance_read on public.business_tax_profiles;
create policy business_tax_profiles_finance_read
  on public.business_tax_profiles for select to authenticated
  using (public.has_business_role(
    business_id,array['owner','admin','accountant']::public.business_role[]
  ));

drop policy if exists business_tax_profiles_finance_insert on public.business_tax_profiles;
create policy business_tax_profiles_finance_insert
  on public.business_tax_profiles for insert to authenticated
  with check (
    created_by = auth.uid()
    and updated_by = auth.uid()
    and public.has_business_role(
      business_id,array['owner','admin','accountant']::public.business_role[]
    )
  );

drop policy if exists business_tax_profiles_finance_update on public.business_tax_profiles;
create policy business_tax_profiles_finance_update
  on public.business_tax_profiles for update to authenticated
  using (public.has_business_role(
    business_id,array['owner','admin','accountant']::public.business_role[]
  ))
  with check (
    updated_by = auth.uid()
    and public.has_business_role(
      business_id,array['owner','admin','accountant']::public.business_role[]
    )
  );

drop policy if exists business_tax_periods_finance_read on public.business_tax_periods;
create policy business_tax_periods_finance_read
  on public.business_tax_periods for select to authenticated
  using (public.has_business_role(
    business_id,array['owner','admin','accountant']::public.business_role[]
  ));

drop policy if exists business_tax_periods_finance_insert on public.business_tax_periods;
create policy business_tax_periods_finance_insert
  on public.business_tax_periods for insert to authenticated
  with check (
    prepared_by = auth.uid()
    and public.has_business_role(
      business_id,array['owner','admin','accountant']::public.business_role[]
    )
  );

drop policy if exists business_tax_periods_finance_update on public.business_tax_periods;
create policy business_tax_periods_finance_update
  on public.business_tax_periods for update to authenticated
  using (public.has_business_role(
    business_id,array['owner','admin','accountant']::public.business_role[]
  ))
  with check (
    public.has_business_role(
      business_id,array['owner','admin','accountant']::public.business_role[]
    )
  );

create or replace function public.record_business_tax_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_old jsonb := '{}'::jsonb;
  v_new jsonb := '{}'::jsonb;
  v_record jsonb;
  v_business_id uuid;
  v_entity_id uuid;
  v_entity_type text;
  v_changed_fields text[] := '{}'::text[];
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  v_record := case when tg_op = 'DELETE' then v_old else v_new end;
  v_business_id := (v_record->>'business_id')::uuid;
  v_entity_id := (v_record->>'id')::uuid;
  v_entity_type := case when tg_table_name = 'business_tax_profiles' then 'tax_profile' else 'gst_period' end;

  if tg_op = 'INSERT' then
    select coalesce(array_agg(k), '{}'::text[]) into v_changed_fields
    from jsonb_object_keys(v_new) as keys(k)
    where k not in ('created_at','updated_at','created_by','updated_by','prepared_by','reviewed_by','reviewed_at');
  elsif tg_op = 'UPDATE' then
    select coalesce(array_agg(k), '{}'::text[]) into v_changed_fields
    from jsonb_object_keys(v_new) as keys(k)
    where v_old->k is distinct from v_new->k
      and k not in ('updated_at','updated_by','reviewed_by','reviewed_at');
  else
    v_changed_fields := array['record_deleted'];
  end if;

  insert into public.business_tax_period_events(
    business_id,entity_type,entity_id,action,changed_fields,actor_user_id
  ) values (
    v_business_id,v_entity_type,v_entity_id,lower(tg_op),v_changed_fields,auth.uid()
  );

  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    if tg_table_name = 'business_tax_profiles' then
      new.updated_by := auth.uid();
    end if;
    return new;
  end if;
  return new;
end;
$function$;

revoke all on function public.record_business_tax_change() from public, anon, authenticated;

drop trigger if exists trg_business_tax_profile_audit on public.business_tax_profiles;
create trigger trg_business_tax_profile_audit
  before insert or update or delete on public.business_tax_profiles
  for each row execute function public.record_business_tax_change();

drop trigger if exists trg_business_tax_period_audit on public.business_tax_periods;
create trigger trg_business_tax_period_audit
  before insert or update or delete on public.business_tax_periods
  for each row execute function public.record_business_tax_change();

commit;
