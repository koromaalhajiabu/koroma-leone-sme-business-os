begin;

alter table public.photo_studio_ai_usage
  add column if not exists client_consent boolean not null default false,
  add column if not exists client_consent_at timestamptz,
  add column if not exists consent_notice_version text;

alter table public.photo_studio_ai_usage
  drop constraint if exists photo_studio_ai_usage_operation_check;
alter table public.photo_studio_ai_usage
  add constraint photo_studio_ai_usage_operation_check
  check(operation in (
    'generative_edit','background_replacement','object_removal',
    'photo_restoration','portrait_retouch','product_enhancement'
  ));

drop function if exists public.photo_studio_reserve_ai_edit(uuid,text);
create function public.photo_studio_reserve_ai_edit(
  p_business_id uuid,
  p_operation text,
  p_client_consent boolean,
  p_consent_notice_version text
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
  if v_user is null then raise exception 'Sign in is required for AI photo editing'; end if;
  if p_business_id is null then raise exception 'A valid Photo Studio workspace is required'; end if;
  if p_client_consent is not true then raise exception 'Client consent is required before sending a photograph to an AI provider'; end if;
  if p_consent_notice_version <> '2026-12-v1' then raise exception 'The AI photo consent notice is out of date. Refresh the application and try again.'; end if;
  if p_operation not in ('generative_edit','background_replacement','object_removal','photo_restoration','portrait_retouch','product_enhancement') then
    raise exception 'Unsupported Photo Studio AI operation';
  end if;
  if not public.has_business_role(p_business_id,array['owner','admin','manager']::public.business_role[]) then
    raise exception 'Only an authorised studio manager can use AI editing';
  end if;
  if not exists(select 1 from public.business_industry_modules m where m.business_id=p_business_id and m.module_key='photo_studio' and m.is_enabled) then
    raise exception 'Photo Studio is not enabled for this workspace';
  end if;
  perform pg_advisory_xact_lock(hashtext('photo-studio-ai:'||p_business_id::text));
  select count(*) into v_today_count from public.photo_studio_ai_usage
    where business_id=p_business_id and user_id=v_user
      and created_at >= date_trunc('day',now() at time zone 'Africa/Freetown') at time zone 'Africa/Freetown';
  select count(*) into v_business_today from public.photo_studio_ai_usage
    where business_id=p_business_id
      and created_at >= date_trunc('day',now() at time zone 'Africa/Freetown') at time zone 'Africa/Freetown';
  select count(*) into v_business_month from public.photo_studio_ai_usage
    where business_id=p_business_id
      and created_at >= date_trunc('month',now() at time zone 'Africa/Freetown') at time zone 'Africa/Freetown';
  if v_today_count >= 10 then raise exception 'Daily AI limit reached for this user (10 edits). Try again tomorrow.'; end if;
  if v_business_today >= 40 then raise exception 'Daily AI limit reached for this studio (40 edits).'; end if;
  if v_business_month >= 500 then raise exception 'Monthly AI limit reached for this studio (500 edits).'; end if;
  insert into public.photo_studio_ai_usage(
    business_id,user_id,operation,model,job_status,
    client_consent,client_consent_at,consent_notice_version
  ) values (
    p_business_id,v_user,p_operation,'gpt-image-2.6-sunburst','reserved',
    true,now(),p_consent_notice_version
  ) returning id into v_id;
  return v_id;
end;
$function$;

revoke all on function public.photo_studio_reserve_ai_edit(uuid,text,boolean,text) from public,anon;
grant execute on function public.photo_studio_reserve_ai_edit(uuid,text,boolean,text) to authenticated;

commit;