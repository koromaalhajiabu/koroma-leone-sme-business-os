begin;

create table if not exists public.photo_studio_ai_usage (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete restrict,
  operation text not null check (operation in (
    'generative_edit','background_replacement','object_removal',
    'photo_restoration','portrait_retouch','product_enhancement'
  )),
  provider text not null default 'openai',
  model text not null default 'gpt-image-2.6-sunburst',
  created_at timestamptz not null default now()
);
create index if not exists photo_studio_ai_usage_business_date_idx
  on public.photo_studio_ai_usage(business_id,created_at desc);
create index if not exists photo_studio_ai_usage_user_date_idx
  on public.photo_studio_ai_usage(business_id,user_id,created_at desc);
alter table public.photo_studio_ai_usage enable row level security;
drop policy if exists photo_studio_ai_usage_manager_read on public.photo_studio_ai_usage;
create policy photo_studio_ai_usage_manager_read on public.photo_studio_ai_usage
for select to authenticated using (
  public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[])
  and exists(select 1 from public.business_industry_modules m
    where m.business_id=photo_studio_ai_usage.business_id
      and m.module_key='photo_studio' and m.is_enabled)
);
grant select on public.photo_studio_ai_usage to authenticated;
revoke insert,update,delete on public.photo_studio_ai_usage from anon,authenticated;

create or replace function public.photo_studio_reserve_ai_edit(p_business_id uuid,p_operation text)
returns uuid language plpgsql security definer set search_path=public,pg_temp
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
  insert into public.photo_studio_ai_usage(business_id,user_id,operation)
    values(p_business_id,v_user,p_operation) returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.photo_studio_reserve_ai_edit(uuid,text) from public,anon;
grant execute on function public.photo_studio_reserve_ai_edit(uuid,text) to authenticated;
commit;