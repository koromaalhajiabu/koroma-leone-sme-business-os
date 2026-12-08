create or replace function public.municipal_set_member_role(p_business_id uuid,p_user_id uuid,p_role text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_old_role text; v_updated integer;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if p_role not in ('revenue_manager','collector_supervisor','revenue_collector','cashier','accountant','internal_auditor','read_only_officer','viewer') then
    raise exception 'Role is not permitted for municipal staff';
  end if;
  if not exists(select 1 from public.business_members m where m.business_id=p_business_id
    and m.user_id=v_actor and m.is_active and m.role in ('owner','admin')) then
    raise exception 'Only an active workspace owner or administrator can manage council roles';
  end if;
  select m.role::text into v_old_role from public.business_members m
  where m.business_id=p_business_id and m.user_id=p_user_id and m.is_active for update;
  if v_old_role is null then raise exception 'Active staff membership was not found'; end if;
  update public.business_members set role=p_role::public.business_role
  where business_id=p_business_id and user_id=p_user_id and is_active;
  get diagnostics v_updated=row_count;
  if v_updated=0 then raise exception 'Active staff membership was not found'; end if;
  insert into public.municipal_revenue_audit_events(
    business_id,actor_user_id,event_type,entity_table,entity_id,details
  ) values(p_business_id,v_actor,'staff_role_changed','business_members',p_user_id,
    jsonb_build_object('previous_role',v_old_role,'new_role',p_role));
  return jsonb_build_object('success',true,'business_id',p_business_id,'user_id',p_user_id,
    'previous_role',v_old_role,'role',p_role);
end;
$function$;
revoke all on function public.municipal_set_member_role(uuid,uuid,text) from public, anon;
grant execute on function public.municipal_set_member_role(uuid,uuid,text) to authenticated;
