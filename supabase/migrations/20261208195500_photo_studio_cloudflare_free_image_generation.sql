create or replace function public.photo_studio_reserve_cloudflare_image(p_business_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp
as $function$
declare
  v_user uuid:=auth.uid();
  v_global integer;
  v_user_count integer;
  v_business integer;
  v_id uuid;
  v_limit constant integer:=10;
  v_start timestamptz:=date_trunc('day',now() at time zone 'Africa/Freetown') at time zone 'Africa/Freetown';
begin
  if v_user is null then raise exception 'Sign in is required to generate an AI image'; end if;
  if p_business_id is null then raise exception 'Select a valid Photo Studio workspace'; end if;
  if not public.has_business_role(p_business_id,array['owner','admin','manager']::public.business_role[]) then
    raise exception 'Only the studio owner or an authorised manager can generate AI images';
  end if;
  if not exists(select 1 from public.business_industry_modules m where m.business_id=p_business_id and m.module_key='photo_studio' and m.is_enabled) then
    raise exception 'Photo Studio is not enabled for this workspace';
  end if;
  perform pg_advisory_xact_lock(hashtext('photo-studio-cloudflare-free-image-global'));
  select count(*) into v_global from public.photo_studio_ai_usage where provider='cloudflare' and operation='image_generation' and created_at>=v_start;
  select count(*) into v_user_count from public.photo_studio_ai_usage where provider='cloudflare' and operation='image_generation' and user_id=v_user and created_at>=v_start;
  select count(*) into v_business from public.photo_studio_ai_usage where provider='cloudflare' and operation='image_generation' and business_id=p_business_id and created_at>=v_start;
  if v_global>=v_limit then raise exception 'The free Photo Studio image allowance is used up for today. It resets at midnight Sierra Leone time.'; end if;
  if v_user_count>=5 then raise exception 'You have used your 5 free image generations for today. Try again tomorrow.'; end if;
  if v_business>=5 then raise exception 'This workspace has used its 5 free image generations for today.'; end if;
  insert into public.photo_studio_ai_usage(business_id,user_id,operation,provider,model,job_status,client_consent)
  values(p_business_id,v_user,'image_generation','cloudflare','@cf/black-forest-labs/flux-1-schnell','reserved',false)
  returning id into v_id;
  return jsonb_build_object('usage_id',v_id,'remaining_today',greatest(0,v_limit-v_global-1),'daily_platform_limit',v_limit);
end;
$function$;

revoke all on function public.photo_studio_reserve_cloudflare_image(uuid) from public,anon;
grant execute on function public.photo_studio_reserve_cloudflare_image(uuid) to authenticated;