-- Section-specific school fee schedules and invoice classification.
create table if not exists public.school_fee_structures (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  education_level text not null check (education_level in ('nursery','primary','junior_secondary','senior_secondary')),
  class_id uuid null,
  academic_year_id uuid not null,
  term_id uuid null,
  fee_name text not null check (length(trim(fee_name)) between 1 and 120),
  amount numeric(18,2) not null check (amount >= 0),
  due_date date null,
  is_active boolean not null default true,
  created_by uuid null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint school_fee_structures_class_business_fk
    foreign key (class_id, business_id)
    references public.school_classes(id, business_id) on delete restrict,
  constraint school_fee_structures_academic_year_business_fk
    foreign key (academic_year_id, business_id)
    references public.school_academic_years(id, business_id) on delete restrict,
  constraint school_fee_structures_term_business_fk
    foreign key (term_id, business_id)
    references public.school_terms(id, business_id) on delete restrict
);

alter table public.school_fee_invoices
  add column if not exists education_level text null,
  add column if not exists class_id uuid null,
  add column if not exists academic_year_id uuid null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname='school_fee_invoices_education_level_check') then
    alter table public.school_fee_invoices add constraint school_fee_invoices_education_level_check
      check (education_level is null or education_level in ('nursery','primary','junior_secondary','senior_secondary'));
  end if;
  if not exists (select 1 from pg_constraint where conname='school_fee_invoices_class_business_fk') then
    alter table public.school_fee_invoices add constraint school_fee_invoices_class_business_fk
      foreign key (class_id,business_id) references public.school_classes(id,business_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname='school_fee_invoices_academic_year_business_fk') then
    alter table public.school_fee_invoices add constraint school_fee_invoices_academic_year_business_fk
      foreign key (academic_year_id,business_id) references public.school_academic_years(id,business_id) on delete restrict;
  end if;
end $$;

create index if not exists school_fee_structures_business_level_year_idx
  on public.school_fee_structures(business_id, education_level, academic_year_id, is_active);
create index if not exists school_fee_structures_class_idx
  on public.school_fee_structures(class_id) where class_id is not null;
create index if not exists school_fee_invoices_business_level_year_idx
  on public.school_fee_invoices(business_id, education_level, academic_year_id);

alter table public.school_fee_structures enable row level security;
drop policy if exists school_fee_structures_manager_write on public.school_fee_structures;
create policy school_fee_structures_manager_write on public.school_fee_structures
  for all to authenticated
  using (has_business_role(business_id, array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
  with check (has_business_role(business_id, array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
drop policy if exists school_fee_structures_member_read on public.school_fee_structures;
create policy school_fee_structures_member_read on public.school_fee_structures
  for select to authenticated using (is_business_member(business_id));
revoke all on public.school_fee_structures from anon, public;\ngrant select, insert, update, delete on public.school_fee_structures to authenticated;


-- Retain the originating fee schedule on each generated invoice.
alter table public.school_fee_structures
  add constraint school_fee_structures_id_business_id_key unique (id,business_id);
alter table public.school_fee_invoices
  add column if not exists fee_structure_id uuid null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname='school_fee_invoices_fee_structure_business_fk') then
    alter table public.school_fee_invoices
      add constraint school_fee_invoices_fee_structure_business_fk
      foreign key (fee_structure_id,business_id)
      references public.school_fee_structures(id,business_id) on delete restrict;
  end if;
end $$;
