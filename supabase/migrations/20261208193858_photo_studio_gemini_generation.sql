alter table public.photo_studio_ai_usage
  drop constraint if exists photo_studio_ai_usage_operation_check;

alter table public.photo_studio_ai_usage
  add constraint photo_studio_ai_usage_operation_check
  check (operation = any (array[
    'generative_edit','background_replacement','object_removal',
    'photo_restoration','portrait_retouch','product_enhancement',
    'prompt_generation','image_generation','image_editing'
  ]::text[]);

create or replace function public.photo_studio_reserve_gemini_request(
  p_business_id uuid,
  p_operation text,
  p_model text,
  p_client_consent boolean default false,
  p_consent_notice_version text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user uuid := auth.uid();
  v_today_count integer;
  v_business_today integer;
  v_business_month integer;
  v_id uuid;
begin
  if v_user is null then raise exception 'Sign in is required for Gemini Photo Studio'; end if;
  if p_business_id is null then raise exception 'A valid Photo Studio workspace is required'; end if;
  if p_operation not in ('prompt_generation','image_generation','image_editing') then
    raise exception 'Unsupported Gemini Photo Studio operation';
  end if;

  if p_operation = 'prompt_generation' and p_model <> 'gemini-3.1-flash-lite' then
    raise exception 'Unsupported Gemini prompt model';
  end if;
  if p_operation in ('image_generation','image_editing')
     and p_model not in ('gemini-3.1-flash-lite-image','gemini-3.1-flash-image') then
    raise exception 'Unsupported Gemini image model';
  end if;

  if p_operation = 'image_editing' then
    if p_client_consent is not true then
      raise exception 'Client consent is required before sending a photograph to Gemini';
    end if;
    if coalesce(p_consent_notice_version,'') <> '2026-12-gemini-v1' then
      raise exception 'The Gemini photo consent notice is out of date. Refresh the application and try again';
    end if;
  end if;

  if not public.has_business_role(p_business_id,array['owner','admin','manager']::public.business_role[]) then
    raise exception 'Only an authorised studio manager can use Gemini in this workspace';
  end if;
  if not exists (
    select 1 from public.business_industry_modules m
    where m.business_id = p_business_id
      and m.module_key = 'photo_studio'
      and m.is_enabled
  ) then
    raise exception 'Photo Studio is not enabled for this workspace';
  end if;

  perform pg_advisory_xact_lock(hashtext('photo-studio-ai:'||p_business_id::text));

  select count(*) into v_today_count
  from public.photo_studio_ai_usage
  where business_id = p_business_id
    and user_id = v_user
    and created_at >= date_trunc('day',now() at time zone 'Africa/Freetown') at time zone 'Africa/Freetown';

  select count(*) into v_business_today
  from public.photo_studio_ai_usage
  where business_id = p_business_id
    and created_at >= date_trunc('day',now() at time zone 'Africa/Freetown') at time zone 'Africa/Freetown';

  select count(*) into v_business_month
  from public.photo_studio_ai_usage
  where business_id = p_business_id
    and created_at >= date_trunc('month',now() at time zone 'Africa/Freetown') at time zone 'Africa/Freetown';

  if v_today_count >= 10 then raise exception 'Daily AI limit reached for this user (10 requests). Try again tomorrow'; end if;
  if v_business_today >= 40 then raise exception 'Daily AI limit reached for this studio (40 requests)'; end if;
  if v_business_month >= 500 then raise exception 'Monthly AI limit reached for this studio (500 requests)'; end if;

  insert into public.photo_studio_ai_usage(
    business_id,user_id,operation,provider,model,job_status,
    client_consent,client_consent_at,consent_notice_version
  ) values (
    p_business_id,v_user,p_operation,'gemini',p_model,'reserved',
    coalesce(p_client_consent,false),
    case when p_client_consent then now() else null end,
    case when p_client_consent then p_consent_notice_version else null end
  ) returning id into v_id;

  return v_id;
end;
$function$;

revoke all on function public.photo_studio_reserve_gemini_request(uuid,text,text,boolean,text) from public, anon;
grant execute on function public.photo_studio_reserve_gemini_request(uuid,text,text,boolean,text) to authenticated;