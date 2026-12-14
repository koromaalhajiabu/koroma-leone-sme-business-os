-- Day 1 / 3 / 7 onboarding reminders for new business workspaces.
-- In-app only: no outbound email, SMS, WhatsApp or payment processing is enabled.
begin;

create or replace function public.generate_business_onboarding_notifications()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_created integer := 0;
begin
  with targets as (
    select b.id as business_id, b.owner_user_id, b.name as business_name,
           b.created_at::date as created_on,
           (current_date - b.created_at::date) as days_since
    from public.businesses b
    where b.owner_user_id is not null
      and (current_date - b.created_at::date) in (1, 3, 7)
  ),
  messages as (
    select owner_user_id as recipient_user_id, business_id,
      case days_since
        when 1 then 'Your workspace setup: day 1'
        when 3 then 'Workspace check-in: day 3'
        else 'Your first-week workspace review'
      end as title,
      case days_since
        when 1 then business_name || ': complete your business profile, confirm your team access and open the main business tool your workspace uses.'
        when 3 then business_name || ': review team roles, branch access and the business tools your team needs. Complete any outstanding setup steps in the workspace.'
        else business_name || ': your workspace is one week old. Review your profile, team permissions, recent activity and plan capacity. Open Plans & Billing to review renewal dates; payments continue to require administrator verification.'
      end as body,
      case days_since when 1 then 'settings' when 3 then 'settings' else 'billing' end as action_page,
      'onboarding:' || business_id::text || ':' || created_on::text || ':' || days_since::text as dedupe_key
    from targets
  ),
  inserted as (
    insert into public.business_notifications
      (recipient_user_id,business_id,category,title,body,action_page,dedupe_key)
    select recipient_user_id,business_id,'system',title,body,action_page,dedupe_key
    from messages
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*) into v_created from inserted;

  return jsonb_build_object(
    'onboarding_notifications_created',v_created,
    'processed_at',now(),
    'channels',jsonb_build_array('in_app')
  );
end;
$function$;

revoke all on function public.generate_business_onboarding_notifications() from public,anon,authenticated;
grant execute on function public.generate_business_onboarding_notifications() to service_role;

do $cron$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname='koroma-business-onboarding-nudges';
    perform cron.schedule(
      'koroma-business-onboarding-nudges',
      '15 7 * * *',
      'select public.generate_business_onboarding_notifications()'
    );
  end if;
end;
$cron$;

commit;