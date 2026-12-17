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
