-- Route new platform account registration alerts through the verified Gmail SMTP Edge Function.
-- The existing notification table trigger remains unchanged and calls this function on INSERT.
create or replace function public.notify_new_registration()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  webhook_secret text;
  alert_to text;
  alerts_on boolean;
begin
  select alert_email, alerts_enabled
    into alert_to, alerts_on
  from public.platform_alert_settings
  where id = true;

  if alert_to is null or coalesce(alerts_on, true) = false then
    return new;
  end if;

  select decrypted_secret
    into webhook_secret
  from vault.decrypted_secrets
  where name = 'enquiry_webhook_secret'
  limit 1;

  if webhook_secret is null or length(trim(webhook_secret)) = 0 then
    raise warning 'Registration email alert secret is missing';
    return new;
  end if;

  perform net.http_post(
    url := 'https://nclncqlgnxnijlumznnt.supabase.co/functions/v1/website-enquiry-alert',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-enquiry-webhook-secret', webhook_secret
    ),
    body := jsonb_build_object(
      'event_type', 'account_registration',
      'record', jsonb_build_object(
        'full_name', new.full_name,
        'email', new.email,
        'registered_at', new.registered_at,
        'recipient', alert_to
      )
    ),
    timeout_milliseconds := 10000
  );

  return new;
end;
$function$;

revoke all on function public.notify_new_registration() from public, anon, authenticated;
