begin;

alter table public.photo_studio_ai_usage
  drop constraint if exists photo_studio_ai_usage_operation_check,
  add column if not exists provider_job_id text,
  add column if not exists job_status text not null default 'reserved'
    check(job_status in ('reserved','queued','in_progress','completed','failed')),
  add column if not exists job_expires_at timestamptz;
alter table public.photo_studio_ai_usage
  add constraint photo_studio_ai_usage_operation_check
  check(operation in (
    'generative_edit','background_replacement','object_removal',
    'photo_restoration','portrait_retouch','product_enhancement','photo_animation'
  ));

create or replace function public.photo_studio_reserve_ai_edit(p_business_id uuid,p_operation text)
returns uuid language plpgsql security definer set search_path=public,pg_temp
as $function$
declare v_user uuid:=auth.uid();v_today_count integer;v_business_today integer;v_business_month integer;v_id uuid;
begin
 if v_user is null then raise exception 'Sign in is required for AI photo editing';end if;
 if p_business_id is null then raise exception 'A valid Photo Studio workspace is required';end if;
 if p_operation not in ('generative_edit','background_replacement','object_removal','photo_restoration','portrait_retouch','product_enhancement','photo_animation') then raise exception 'Unsupported Photo Studio AI operation';end if;
 if not public.has_business_role(p_business_id,array['owner','admin','manager']::public.business_role[]) then raise exception 'Only an authorised studio manager can use AI editing';end if;
 if not exists(select 1 from public.business_industry_modules m where m.business_id=p_business_id and m.module_key='photo_studio' and m.is_enabled) then raise exception 'Photo Studio is not enabled for this workspace';end if;
 perform pg_advisory_xact_lock(hashtext('photo-studio-ai:'||p_business_id::text));
 select count(*) into v_today_count from public.photo_studio_ai_usage where business_id=p_business_id and user_id=v_user
  and created_at>=date_trunc('day',now() at time zone 'Africa/Freetown') at time zone 'Africa/Freetown';
 select count(*) into v_business_today from public.photo_studio_ai_usage where business_id=p_business_id
  and created_at>=date_trunc('day',now() at time zone 'Africa/Freetown') at time zone 'Africa/Freetown';
 select count(*) into v_business_month from public.photo_studio_ai_usage where business_id=p_business_id
  and created_at>=date_trunc('month',now() at time zone 'Africa/Freetown') at time zone 'Africa/Freetown';
 if v_today_count>=10 then raise exception 'Daily AI limit reached for this user (10 edits). Try again tomorrow.';end if;
 if v_business_today>=40 then raise exception 'Daily AI limit reached for this studio (40 edits).';end if;
 if v_business_month>=500 then raise exception 'Monthly AI limit reached for this studio (500 edits).';end if;
 insert into public.photo_studio_ai_usage(business_id,user_id,operation,model,job_status)
 values(p_business_id,v_user,p_operation,case when p_operation='photo_animation' then 'sora-2' else 'gpt-image-2.6-sunburst' end,'reserved')
 returning id into v_id;
 return v_id;
end;
$function$;

create or replace function public.photo_studio_attach_ai_video_job(
 p_usage_id uuid,p_business_id uuid,p_provider_job_id text,p_job_status text default 'queued',p_expires_at bigint default null
)
returns boolean language plpgsql security definer set search_path=public,pg_temp
as $function$
begin
 if auth.uid() is null then raise exception 'Sign in is required';end if;
 if p_provider_job_id is null or length(p_provider_job_id)>200 then raise exception 'Invalid video job reference';end if;
 if p_job_status not in ('queued','in_progress','completed','failed') then raise exception 'Invalid video job status';end if;
 if not public.has_business_role(p_business_id,array['owner','admin','manager']::public.business_role[]) then raise exception 'Only an authorised studio manager can attach a video job';end if;
 update public.photo_studio_ai_usage
 set provider_job_id=p_provider_job_id,job_status=p_job_status,
     job_expires_at=case when p_expires_at is null then null else to_timestamp(p_expires_at) end
 where id=p_usage_id and business_id=p_business_id and user_id=auth.uid() and operation='photo_animation';
 if not found then raise exception 'The reserved animation job could not be found';end if;
 return true;
end;
$function$;
revoke all on function public.photo_studio_reserve_ai_edit(uuid,text) from public,anon;
grant execute on function public.photo_studio_reserve_ai_edit(uuid,text) to authenticated;
revoke all on function public.photo_studio_attach_ai_video_job(uuid,uuid,text,text,bigint) from public,anon;
grant execute on function public.photo_studio_attach_ai_video_job(uuid,uuid,text,text,bigint) to authenticated;
commit;