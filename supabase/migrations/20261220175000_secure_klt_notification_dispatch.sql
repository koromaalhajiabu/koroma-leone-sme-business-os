begin;

do $block$
begin
  if not exists(select 1 from vault.decrypted_secrets where name='notification_dispatch_key') then
    perform vault.create_secret(
      gen_random_uuid()::text || gen_random_uuid()::text,
      'notification_dispatch_key',
      'Private bearer key for the scheduled notification dispatcher. Do not expose to clients.'
    );
  end if;
end;
$block$;

create or replace function public.verify_notification_dispatch_key(p_secret text)
returns boolean
language sql
stable
security definer
set search_path=''
as $function$
  select coalesce((
    select decrypted_secret = coalesce(p_secret,'')
    from vault.decrypted_secrets
    where name='notification_dispatch_key'
    limit 1
  ),false);
$function$;

create or replace function public.get_klt_notification_runtime_config()
returns jsonb
language sql
stable
security definer
set search_path=''
as $function$
  select jsonb_build_object(
    'resend_api_key',coalesce((select decrypted_secret from vault.decrypted_secrets where name='resend_api_key' limit 1),''),
    'resend_from_email',coalesce((select decrypted_secret from vault.decrypted_secrets where name='resend_from_email' limit 1),'')
  );
$function$;

revoke all on function public.verify_notification_dispatch_key(text) from public,anon,authenticated;
revoke all on function public.get_klt_notification_runtime_config() from public,anon,authenticated;
grant execute on function public.verify_notification_dispatch_key(text) to service_role;
grant execute on function public.get_klt_notification_runtime_config() to service_role;

select cron.unschedule(jobid) from cron.job where jobname='koroma-notification-dispatch';
select cron.schedule(
  'koroma-notification-dispatch',
  '*/5 * * * *',
  $job$
    select case
      when exists(select 1 from vault.decrypted_secrets where name='notification_project_url')
       and exists(select 1 from vault.decrypted_secrets where name='notification_dispatch_key')
      then net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name='notification_project_url' limit 1)
               || '/functions/v1/dispatch-notifications',
        headers := jsonb_build_object(
          'Content-Type','application/json',
          'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='notification_dispatch_key' limit 1),
          'apikey','sb_publishable_iPIsAysPnlvPCAoqntoNRg_dKcSZxKX'
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 10000
      )
      else null
    end;
  $job$
);

commit;