alter table public.municipal_revenue_taxpayers add column if not exists created_by uuid;

create or replace function public.klt_municipal_audit_row_change()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare
  v_row jsonb; v_old jsonb; v_business_id uuid; v_entity_id uuid; v_actor uuid;
  v_event text; v_changed jsonb:='[]'::jsonb;
begin
  if tg_op='DELETE' then v_row:=to_jsonb(old); v_event:='record_deleted';
  elsif tg_op='UPDATE' then
    v_row:=to_jsonb(new); v_old:=to_jsonb(old); v_event:='record_updated';
    select coalesce(jsonb_agg(k.key order by k.key),'[]'::jsonb) into v_changed
    from jsonb_each(v_row) k
    where v_old->k.key is distinct from k.value and k.key not in ('updated_at');
  else v_row:=to_jsonb(new); v_event:='record_created';
  end if;
  v_business_id:=nullif(v_row->>'business_id','')::uuid;
  v_entity_id:=nullif(v_row->>'id','')::uuid;
  v_actor:=coalesce(auth.uid(),
    nullif(v_row->>'created_by','')::uuid,
    nullif(v_row->>'linked_by','')::uuid,
    nullif(v_row->>'assigned_by','')::uuid,
    nullif(v_row->>'inspector_user_id','')::uuid,
    nullif(v_row->>'collector_user_id','')::uuid);
  if v_business_id is not null then
    insert into public.municipal_revenue_audit_events(
      business_id,actor_user_id,event_type,entity_table,entity_id,details
    ) values(v_business_id,v_actor,v_event,tg_table_name,v_entity_id,
      jsonb_build_object('changed_fields',v_changed,'operation',tg_op));
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

revoke all on function public.klt_municipal_audit_row_change() from public, anon, authenticated;
