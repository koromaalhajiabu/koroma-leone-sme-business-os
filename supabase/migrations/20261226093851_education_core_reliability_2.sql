-- Education Core Reliability 2.0
-- Additive reliability, audit and tenant-boundary controls.
begin;

-- The unique constraint already owns this same key. Remove only the
-- redundant manually-created copy; the uniqueness guarantee remains.
drop index if exists public.school_admissions_business_application_number_uidx;

-- Extend the existing school audit trail to academic configuration and
-- scheduling records. The existing school audit function is already
-- trigger-written and manager-readable; avoid duplicating it.
do $school_audit$
declare v_table text;
begin
  foreach v_table in array array[
    'school_classes','school_subjects','school_academic_years','school_terms',
    'school_curriculum_subjects','school_teacher_assignments','school_timetables',
    'school_fee_structures','school_events'
  ]
  loop
    if to_regclass(format('public.%I',v_table)) is not null then
      execute format('drop trigger if exists school_audit_change on public.%I',v_table);
      execute format('create trigger school_audit_change after insert or update or delete on public.%I for each row execute function public.school_write_audit_event()',v_table);
    end if;
  end loop;
end
$school_audit$;

-- Make business ownership immutable for education records.
create or replace function public.education_prevent_business_reassignment()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.business_id is distinct from old.business_id then
    raise exception using
      errcode = '42501',
      message = 'Education records cannot be moved between business workspaces.';
  end if;
  return new;
end;
$function$;

-- Apply the tenant ownership guard to every School/Campus base table
-- containing business_id. Views and non-education tables are excluded.
do $scope_guard$
declare v_table text;
begin
  for v_table in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public'
      and c.relkind='r'
      and (c.relname like 'school\_%' escape '\' or c.relname like 'campus\_%' escape '\')
      and exists (
        select 1 from information_schema.columns col
        where col.table_schema='public'
          and col.table_name=c.relname
          and col.column_name='business_id'
      )
  loop
    execute format('drop trigger if exists education_business_scope_guard on public.%I',v_table);
    execute format('create trigger education_business_scope_guard before update of business_id on public.%I for each row execute function public.education_prevent_business_reassignment()',v_table);
  end loop;
end
$scope_guard$;

-- Dedicated Campus audit history. Snapshot fields containing direct personal
-- identifiers, free-text notes, or financial identifiers are redacted.
create table if not exists public.campus_audit_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check(action in ('insert','update','delete')),
  entity_type text not null,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now(),
  unique(id,business_id)
);

create index if not exists campus_audit_events_business_created_idx
  on public.campus_audit_events(business_id,created_at desc);
create index if not exists campus_audit_events_entity_timeline_idx
  on public.campus_audit_events(business_id,entity_type,entity_id,created_at desc);

alter table public.campus_audit_events enable row level security;
drop policy if exists campus_audit_events_management_read on public.campus_audit_events;
create policy campus_audit_events_management_read
  on public.campus_audit_events
  for select to authenticated
  using (
    public.has_business_role(
      business_id,
      array['owner','admin','manager']::public.business_role[]
    )
  );

revoke all on table public.campus_audit_events from public,anon,authenticated;
grant select on table public.campus_audit_events to authenticated;

create or replace function public.campus_write_audit_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_business_id uuid;
  v_entity_id uuid;
  v_action text;
  v_before jsonb;
  v_after jsonb;
  v_redact text[] := array[
    'first_name','last_name','student_number','staff_number','application_number',
    'email','phone','date_of_birth','address','previous_education','notes',
    'photo_path','national_id','passport_number','salary_amount','salary_currency',
    'account_number','bank_account','bank_account_number'
  ]::text[];
begin
  if tg_op='INSERT' then
    v_business_id:=new.business_id;
    v_entity_id:=new.id;
    v_action:='insert';
    v_after:=to_jsonb(new)-v_redact;
  elsif tg_op='UPDATE' then
    if new.business_id is distinct from old.business_id then
      raise exception using
        errcode='42501',
        message='Campus records cannot be moved between business workspaces.';
    end if;
    if to_jsonb(new)=to_jsonb(old) then return new; end if;
    v_business_id:=new.business_id;
    v_entity_id:=new.id;
    v_action:='update';
    v_before:=to_jsonb(old)-v_redact;
    v_after:=to_jsonb(new)-v_redact;
  else
    v_business_id:=old.business_id;
    v_entity_id:=old.id;
    v_action:='delete';
    v_before:=to_jsonb(old)-v_redact;
  end if;

  insert into public.campus_audit_events(
    business_id,actor_user_id,action,entity_type,entity_id,before_data,after_data
  )
  values(v_business_id,auth.uid(),v_action,tg_table_name,v_entity_id,v_before,v_after);

  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

revoke all on function public.campus_write_audit_event() from public,anon,authenticated;

-- Add audit triggers to the core university academic and finance tables.
do $campus_audit$
declare v_table text;
begin
  foreach v_table in array array[
    'campus_profiles','campus_terms','campus_departments','campus_programs',
    'campus_courses','campus_staff','campus_course_sections','campus_applications',
    'campus_students','campus_grade_scale','campus_enrollments',
    'campus_fee_structures','campus_invoices','campus_payments'
  ]
  loop
    if to_regclass(format('public.%I',v_table)) is not null then
      execute format('drop trigger if exists campus_audit_change on public.%I',v_table);
      execute format('create trigger campus_audit_change after insert or update or delete on public.%I for each row execute function public.campus_write_audit_event()',v_table);
    end if;
  end loop;
end
$campus_audit$;

comment on table public.campus_audit_events is
  'Campus change history. Trigger-written, manager-readable, with personal identifier and note fields redacted from snapshots.';
comment on function public.education_prevent_business_reassignment() is
  'Prevents school and campus records from being reassigned across business workspaces.';
comment on function public.campus_write_audit_event() is
  'Writes redacted campus record changes to manager-readable audit history.';

commit;
