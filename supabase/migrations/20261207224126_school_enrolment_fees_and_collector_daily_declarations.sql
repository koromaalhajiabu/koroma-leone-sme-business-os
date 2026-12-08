-- School enrolment fee invoicing and controlled daily municipal declarations.
-- Safe to re-run: index and function definitions are idempotent.

create unique index if not exists school_fee_invoices_student_fee_structure_uidx
  on public.school_fee_invoices (business_id, student_id, fee_structure_id)
  where fee_structure_id is not null;

create or replace function public.school_generate_enrolment_fee_invoices(
  p_business_id uuid,
  p_student_id uuid
)
returns table (created_count integer, existing_count integer, applied_academic_year text, applied_term text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_student record;
  v_year record;
  v_term record;
  v_fee record;
  v_created integer := 0;
  v_existing integer := 0;
  v_invoice_number text;
  v_invoice_id uuid;
begin
  if v_user_id is null then raise exception 'Sign-in required'; end if;
  select m.role::text into v_role
  from public.business_members m
  where m.business_id = p_business_id and m.user_id = v_user_id and m.is_active = true;
  if v_role is null or v_role not in ('owner','admin','manager') then
    raise exception 'Only an authorised school administrator can generate enrolment invoices';
  end if;

  select s.id, s.business_id, s.class_id, c.education_level into v_student
  from public.school_students s
  left join public.school_classes c on c.id = s.class_id and c.business_id = s.business_id
  where s.id = p_student_id and s.business_id = p_business_id and s.status = 'active';
  if not found then raise exception 'Active student record not found in this school'; end if;
  if v_student.class_id is null or v_student.education_level is null then
    raise exception 'Assign the student to an active class before generating fee invoices';
  end if;

  select y.id, y.name into v_year
  from public.school_academic_years y
  where y.business_id = p_business_id and y.is_current = true
  order by y.starts_on desc limit 1;
  if not found then raise exception 'Set the current academic year before generating enrolment invoices'; end if;

  select t.id, t.name into v_term
  from public.school_terms t
  where t.business_id = p_business_id and t.academic_year_id = v_year.id
    and current_date between t.starts_on and t.ends_on
  order by t.starts_on desc limit 1;

  for v_fee in
    select fs.id, fs.fee_name, fs.amount, fs.due_date, fs.term_id, t.name as term_name
    from public.school_fee_structures fs
    left join public.school_terms t on t.id = fs.term_id and t.business_id = fs.business_id
    where fs.business_id = p_business_id and fs.academic_year_id = v_year.id
      and fs.education_level = v_student.education_level
      and (fs.class_id is null or fs.class_id = v_student.class_id)
      and fs.is_active = true and fs.amount > 0
      and (fs.term_id is null or fs.term_id = v_term.id)
    order by fs.term_id nulls first, fs.fee_name
  loop
    v_invoice_number := 'INV-' ||
      regexp_replace(v_year.name, '[^A-Za-z0-9]+', '-', 'g') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    insert into public.school_fee_invoices (
      business_id, student_id, invoice_number, description, academic_term, amount,
      due_date, status, education_level, class_id, academic_year_id, fee_structure_id
    )
    values (
      p_business_id, p_student_id, v_invoice_number, v_fee.fee_name,
      case when v_fee.term_id is null then 'Annual / General'
           else coalesce(v_fee.term_name, 'Current term') end,
      v_fee.amount, v_fee.due_date, 'unpaid', v_student.education_level,
      v_student.class_id, v_year.id, v_fee.id
    )
    on conflict (business_id, student_id, fee_structure_id)
      where fee_structure_id is not null
    do nothing
    returning id into v_invoice_id;
    if v_invoice_id is null then
      v_existing := v_existing + 1;
    else
      v_created := v_created + 1;
      v_invoice_id := null;
    end if;
  end loop;
  return query select v_created, v_existing, v_year.name, coalesce(v_term.name, 'No current term');
end;
$$;

revoke all on function public.school_generate_enrolment_fee_invoices(uuid, uuid) from public, anon;
grant execute on function public.school_generate_enrolment_fee_invoices(uuid, uuid) to authenticated;

create or replace function public.klt_municipal_reconciliation_controls()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_role text;
begin
  if auth.uid() is null then raise exception 'Sign-in required'; end if;
  select m.role::text into v_role
  from public.business_members m
  where m.business_id = new.business_id and m.user_id = auth.uid() and m.is_active = true;
  if v_role is null then raise exception 'An active council workspace membership is required'; end if;

  if tg_op = 'INSERT' then
    if new.collector_user_id is null then new.collector_user_id := auth.uid(); end if;
    if new.collector_user_id = auth.uid() then
      if v_role not in ('revenue_collector','collector_supervisor','owner','admin','manager','accountant') then
        raise exception 'This role is not authorised to submit daily collection declarations';
      end if;
      if v_role in ('revenue_collector','collector_supervisor')
         and not exists (
           select 1 from public.municipal_revenue_collector_assignments a
           where a.business_id = new.business_id and a.user_id = auth.uid()
             and a.is_active = true and a.starts_on <= new.reconciliation_date
             and (a.ends_on is null or a.ends_on >= new.reconciliation_date)
         ) then
        raise exception 'An active ward or zone assignment is required for this reconciliation date';
      end if;
    elsif v_role not in ('owner','admin','manager','accountant') then
      raise exception 'You can only submit a reconciliation for your own collector account';
    end if;
    if new.reconciliation_date > current_date then raise exception 'A future date cannot be reconciled'; end if;
    new.status := 'submitted';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.review_note := null;
  else
    if old.status in ('approved','rejected') then raise exception 'A finalised reconciliation cannot be edited'; end if;
    if new.business_id <> old.business_id or new.collector_user_id <> old.collector_user_id
       or new.reconciliation_date <> old.reconciliation_date
       or new.declared_amount <> old.declared_amount then
      raise exception 'The workspace, collector, date and declared amount cannot be changed after submission';
    end if;
    if new.status not in ('submitted','approved','rejected') then raise exception 'Invalid reconciliation review status'; end if;
    if new.status in ('approved','rejected') then
      if v_role not in ('owner','admin','manager','accountant') then
        raise exception 'Only an authorised council supervisor can finalise a reconciliation';
      end if;
      if new.status = 'rejected' and length(trim(coalesce(new.review_note,''))) < 5 then
        raise exception 'A rejection note of at least five characters is required';
      end if;
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    else
      new.reviewed_by := null;
      new.reviewed_at := null;
      new.review_note := null;
    end if;
  end if;

  select coalesce(sum(p.amount),0) into new.expected_amount
  from public.municipal_revenue_payments p
  where p.business_id = new.business_id and p.collector_user_id = new.collector_user_id
    and p.status = 'recorded'
    and (p.paid_at at time zone 'Africa/Freetown')::date = new.reconciliation_date;
  new.variance := round(coalesce(new.declared_amount,0) - coalesce(new.expected_amount,0), 2);
  return new;
end;
$$;

drop policy if exists municipal_reconciliation_insert on public.municipal_revenue_reconciliations;
create policy municipal_reconciliation_insert
on public.municipal_revenue_reconciliations
for insert to authenticated
with check (
  (
    collector_user_id = (select auth.uid())
    and exists (
      select 1 from public.business_members m
      where m.business_id = municipal_revenue_reconciliations.business_id
        and m.user_id = (select auth.uid()) and m.is_active = true
        and m.role in ('revenue_collector','collector_supervisor')
    )
  )
  or exists (
    select 1 from public.business_members m
    where m.business_id = municipal_revenue_reconciliations.business_id
      and m.user_id = (select auth.uid()) and m.is_active = true
      and m.role in ('owner','admin','manager','accountant')
  )
);
