-- Send one transactional confirmation-complete email to each customer.
-- Developer registration alerts remain a separate, private notification.
begin;

create or replace function public.notify_verified_account_email()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  webhook_secret text;
begin
  if old.email_confirmed_at is not null
     or new.email_confirmed_at is null
     or nullif(trim(coalesce(new.email, '')), '') is null then
    return new;
  end if;

  select decrypted_secret
    into webhook_secret
  from vault.decrypted_secrets
  where name = 'enquiry_webhook_secret'
  limit 1;

  if webhook_secret is null or length(trim(webhook_secret)) = 0 then
    raise warning 'Verified-account email secret is missing';
    return new;
  end if;

  perform net.http_post(
    url := 'https://nclncqlgnxnijlumznnt.supabase.co/functions/v1/website-enquiry-alert',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-enquiry-webhook-secret', webhook_secret
    ),
    body := jsonb_build_object(
      'event_type', 'email_verified',
      'record', jsonb_build_object(
        'full_name', coalesce(new.raw_user_meta_data ->> 'full_name', ''),
        'email', lower(new.email),
        'recipient', lower(new.email),
        'registered_at', new.created_at,
        'verified_at', new.email_confirmed_at
      )
    ),
    timeout_milliseconds := 10000
  );

  return new;
exception when others then
  raise warning 'Verified-account notification could not be queued: %', sqlerrm;
  return new;
end;
$function$;

revoke all on function public.notify_verified_account_email() from public, anon, authenticated;

drop trigger if exists notify_verified_account_email on auth.users;
create trigger notify_verified_account_email
after update of email_confirmed_at on auth.users
for each row
when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
execute function public.notify_verified_account_email();

commit;
