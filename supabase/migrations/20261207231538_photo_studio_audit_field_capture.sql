create or replace function public.photo_studio_capture_audit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_old jsonb;
  v_new jsonb;
  v_business_id uuid;
  v_entity_id uuid;
  v_changed text[] := '{}';
begin
  if tg_op = 'DELETE' then
    v_old := to_jsonb(old);
    v_business_id := (v_old->>'business_id')::uuid;
    v_entity_id := (v_old->>'id')::uuid;
    select coalesce(array_agg(k order by k),'{}'::text[]) into v_changed
    from jsonb_object_keys(v_old) as keys(k);
  elsif tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_business_id := (v_new->>'business_id')::uuid;
    v_entity_id := (v_new->>'id')::uuid;
    select coalesce(array_agg(k order by k),'{}'::text[]) into v_changed
    from jsonb_object_keys(v_new) as keys(k);
  else
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_business_id := (v_new->>'business_id')::uuid;
    v_entity_id := (v_new->>'id')::uuid;
    select coalesce(array_agg(k order by k),'{}'::text[]) into v_changed
    from jsonb_object_keys(v_new) as keys(k)
    where k not in ('updated_at')
      and v_old->k is distinct from v_new->k;
  end if;

  insert into public.photo_studio_audit_events(
    business_id,entity_table,entity_id,action,changed_fields,actor_user_id
  ) values (
    v_business_id,tg_table_name,v_entity_id,tg_op,v_changed,auth.uid()
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

revoke all on function public.photo_studio_capture_audit() from public, anon, authenticated;