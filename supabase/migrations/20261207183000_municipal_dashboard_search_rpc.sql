revoke all on function public.klt_municipal_audit_row_change() from public, anon, authenticated;

create or replace function public.municipal_revenue_dashboard_summary(p_business_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_role text;
begin
  select m.role::text into v_role
  from public.business_members m
  where m.business_id=p_business_id and m.user_id=(select auth.uid()) and m.is_active;
  if v_role is null or v_role not in ('owner','admin','manager','revenue_manager','accountant','internal_auditor','read_only_officer') then
    raise exception 'Authorised council management access required';
  end if;
  return jsonb_build_object(
    'collections_total',coalesce((select sum(p.amount) from public.municipal_revenue_payments p where p.business_id=p_business_id and p.status='recorded'),0),
    'outstanding_total',coalesce((select sum(greatest(b.amount_due-b.amount_paid,0)) from public.municipal_revenue_bills b where b.business_id=p_business_id and b.status not in ('paid','cancelled')),0),
    'taxpayer_count',(select count(*) from public.municipal_revenue_taxpayers t where t.business_id=p_business_id),
    'active_collector_count',(select count(*) from public.municipal_revenue_collectors c where c.business_id=p_business_id and c.employment_status='active'),
    'bill_count',(select count(*) from public.municipal_revenue_bills b where b.business_id=p_business_id),
    'payment_count',(select count(*) from public.municipal_revenue_payments p where p.business_id=p_business_id and p.status='recorded')
  );
end;
$function$;

create or replace function public.municipal_revenue_admin_search(
  p_business_id uuid,p_query text,p_record_type text default 'all',
  p_limit integer default 50,p_offset integer default 0
)
returns table(record_type text,full_name text,identifier text,phone text,email text,status text,ward_name text,zone_name text)
language plpgsql
security invoker
set search_path = ''
as $function$
declare v_role text; v_query text:=trim(coalesce(p_query,'')); v_type text:=coalesce(p_record_type,'all');
begin
  select m.role::text into v_role from public.business_members m
  where m.business_id=p_business_id and m.user_id=(select auth.uid()) and m.is_active;
  if v_role is null or v_role not in ('owner','admin','manager','revenue_manager') then
    raise exception 'Authorised council administrator access required';
  end if;
  if v_type not in ('all','taxpayers','collectors') then raise exception 'Invalid search type'; end if;
  if length(v_query)<2 then raise exception 'Enter at least two characters to search'; end if;
  if length(v_query)>120 then raise exception 'Search term is too long'; end if;

  return query
  select x.record_type,x.full_name,x.identifier,x.phone,x.email,x.status,x.ward_name,x.zone_name
  from (
    select 'Taxpayer'::text record_type,t.full_name::text full_name,t.taxpayer_number::text identifier,
      t.phone::text phone,t.email::text email,t.taxpayer_type::text status,
      w.name::text ward_name,z.name::text zone_name
    from public.municipal_revenue_taxpayers t
    left join public.municipal_revenue_wards w on w.id=t.ward_id and w.business_id=t.business_id
    left join public.municipal_revenue_zones z on z.id=t.zone_id and z.business_id=t.business_id
    where t.business_id=p_business_id and v_type in ('all','taxpayers')
      and (t.full_name ilike '%'||v_query||'%' or t.taxpayer_number ilike '%'||v_query||'%' or
        coalesce(t.phone,'') ilike '%'||v_query||'%' or coalesce(t.email,'') ilike '%'||v_query||'%')
    union all
    select 'Collector'::text,c.full_name::text,c.employee_number::text,c.phone::text,c.email::text,
      c.employment_status::text,a.ward_name::text,a.zone_name::text
    from public.municipal_revenue_collectors c
    left join lateral (
      select string_agg(distinct w.name,', ' order by w.name) ward_name,
        string_agg(distinct z.name,', ' order by z.name) zone_name
      from public.municipal_revenue_collector_assignments ca
      left join public.municipal_revenue_wards w on w.id=ca.ward_id and w.business_id=ca.business_id
      left join public.municipal_revenue_zones z on z.id=ca.zone_id and z.business_id=ca.business_id
      where ca.business_id=c.business_id and ca.user_id=c.user_id and ca.is_active
        and ca.starts_on<=current_date and (ca.ends_on is null or ca.ends_on>=current_date)
    ) a on true
    where c.business_id=p_business_id and v_type in ('all','collectors')
      and (c.full_name ilike '%'||v_query||'%' or c.employee_number ilike '%'||v_query||'%' or
        coalesce(c.phone,'') ilike '%'||v_query||'%' or coalesce(c.email,'') ilike '%'||v_query||'%')
  ) x
  order by x.record_type,x.full_name
  limit least(greatest(coalesce(p_limit,50),1),100)
  offset greatest(coalesce(p_offset,0),0);
end;
$function$;

revoke all on function public.municipal_revenue_dashboard_summary(uuid) from public, anon;
grant execute on function public.municipal_revenue_dashboard_summary(uuid) to authenticated;
revoke all on function public.municipal_revenue_admin_search(uuid,text,text,integer,integer) from public, anon;
grant execute on function public.municipal_revenue_admin_search(uuid,text,text,integer,integer) to authenticated;
