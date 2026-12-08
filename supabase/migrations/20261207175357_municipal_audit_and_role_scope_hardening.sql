create or replace function public.klt_municipal_audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row jsonb;
  v_old jsonb;
  v_business_id uuid;
  v_entity_id uuid;
  v_event text;
  v_changed jsonb := '[]'::jsonb;
begin
  if tg_op='DELETE' then
    v_row := to_jsonb(old);
    v_event := 'record_deleted';
  elsif tg_op='UPDATE' then
    v_row := to_jsonb(new);
    v_old := to_jsonb(old);
    v_event := 'record_updated';
    select coalesce(jsonb_agg(k.key order by k.key),'[]'::jsonb)
      into v_changed
    from jsonb_each(v_row) k
    where v_old -> k.key is distinct from k.value
      and k.key not in ('updated_at');
  else
    v_row := to_jsonb(new);
    v_event := 'record_created';
  end if;

  v_business_id := nullif(v_row ->> 'business_id','')::uuid;
  v_entity_id := nullif(v_row ->> 'id','')::uuid;

  if v_business_id is not null then
    insert into public.municipal_revenue_audit_events(
      business_id,actor_user_id,event_type,entity_table,entity_id,details
    ) values (
      v_business_id,auth.uid(),v_event,tg_table_name,v_entity_id,
      jsonb_build_object('changed_fields',v_changed,'operation',tg_op)
    );
  end if;

  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

do $block$
declare t text;
begin
  foreach t in array array[
    'municipal_revenue_taxpayers','municipal_revenue_properties',
    'municipal_revenue_licences','municipal_revenue_market_stalls',
    'municipal_revenue_charges','municipal_revenue_bills',
    'municipal_revenue_collector_assignments','municipal_revenue_collectors',
    'municipal_revenue_wards','municipal_revenue_zones',
    'municipal_revenue_inspections','municipal_revenue_enforcement_cases',
    'municipal_revenue_reconciliations','municipal_revenue_taxpayer_accounts',
    'municipal_revenue_epay_transactions'
  ] loop
    execute format('drop trigger if exists klt_municipal_audit_row_change on public.%I',t);
    execute format('create trigger klt_municipal_audit_row_change after insert or update or delete on public.%I for each row execute function public.klt_municipal_audit_row_change()',t);
  end loop;
end;
$block$;

drop policy if exists municipal_member_read on public.municipal_revenue_audit_events;
create policy municipal_audit_manager_read on public.municipal_revenue_audit_events
for select to authenticated
using (exists (
  select 1 from public.business_members m
  where m.business_id=municipal_revenue_audit_events.business_id
    and m.user_id=(select auth.uid()) and m.is_active
    and m.role in ('owner','admin','manager','revenue_manager','accountant','internal_auditor','read_only_officer')
));
revoke insert, update, delete on table public.municipal_revenue_audit_events from public, anon, authenticated;
grant select on table public.municipal_revenue_audit_events to authenticated;

drop policy if exists municipal_member_read on public.municipal_revenue_reconciliations;
create policy municipal_reconciliation_scope_read on public.municipal_revenue_reconciliations
for select to authenticated
using (collector_user_id=(select auth.uid()) or exists (
  select 1 from public.business_members m
  where m.business_id=municipal_revenue_reconciliations.business_id
    and m.user_id=(select auth.uid()) and m.is_active
    and m.role in ('owner','admin','manager','revenue_manager','accountant','internal_auditor','read_only_officer')
));

drop policy if exists municipal_revenue_epay_member_read on public.municipal_revenue_epay_transactions;
create policy municipal_revenue_epay_manager_read on public.municipal_revenue_epay_transactions
for select to authenticated
using (exists (
  select 1 from public.business_members m
  where m.business_id=municipal_revenue_epay_transactions.business_id
    and m.user_id=(select auth.uid()) and m.is_active
    and m.role in ('owner','admin','manager','revenue_manager','accountant','internal_auditor','read_only_officer')
));

drop policy if exists municipal_member_read on public.municipal_revenue_enforcement_cases;
create policy municipal_enforcement_manager_read on public.municipal_revenue_enforcement_cases
for select to authenticated
using (exists (
  select 1 from public.business_members m
  where m.business_id=municipal_revenue_enforcement_cases.business_id
    and m.user_id=(select auth.uid()) and m.is_active
    and m.role in ('owner','admin','manager','revenue_manager','accountant','internal_auditor','read_only_officer')
));

drop policy if exists municipal_member_read on public.municipal_revenue_inspections;
create policy municipal_inspection_scope_read on public.municipal_revenue_inspections
for select to authenticated
using (inspector_user_id=(select auth.uid()) or exists (
  select 1 from public.business_members m
  where m.business_id=municipal_revenue_inspections.business_id
    and m.user_id=(select auth.uid()) and m.is_active
    and m.role in ('owner','admin','manager','revenue_manager','accountant','internal_auditor','read_only_officer')
));
