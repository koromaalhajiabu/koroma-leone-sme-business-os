drop function if exists public.create_platform_support_ticket(uuid,text,text,text,text);
drop function if exists public.post_platform_support_reply(uuid,text);

drop policy if exists "Only platform developer updates support ticket status" on public.platform_support_tickets;
drop policy if exists "Customers can create own support tickets" on public.platform_support_tickets;
drop policy if exists "Owners and platform developer update support ticket activity" on public.platform_support_tickets;
drop policy if exists "Customers and developer add support ticket messages" on public.platform_support_ticket_messages;

grant insert (business_id, category, subject, description, attachment_path)
  on public.platform_support_tickets to authenticated;
grant update (last_activity_at) on public.platform_support_tickets to authenticated;
grant insert (ticket_id, message) on public.platform_support_ticket_messages to authenticated;

create policy "Customers can create own support tickets"
on public.platform_support_tickets
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and (business_id is null or (select public.is_business_member(business_id)))
);

create policy "Owners and platform developer update support ticket activity"
on public.platform_support_tickets
for update
to authenticated
using (
  user_id = (select auth.uid())
  or (select public.is_platform_developer())
)
with check (
  user_id = (select auth.uid())
  or (select public.is_platform_developer())
);

create policy "Customers and developer add support ticket messages"
on public.platform_support_ticket_messages
for insert
to authenticated
with check (
  exists (
    select 1
    from public.platform_support_tickets t
    where t.id = ticket_id
      and (
        t.user_id = (select auth.uid())
        or (select public.is_platform_developer())
      )
      and (
        t.status <> 'closed'
        or (select public.is_platform_developer())
      )
  )
);

create or replace function public.prepare_platform_support_ticket()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Sign in is required to submit a support request.';
  end if;

  new.user_id := auth.uid();
  new.requester_email := coalesce(auth.jwt() ->> 'email', '');
  new.reference := 'KLT-' ||
    pg_catalog.to_char(pg_catalog.now() at time zone 'UTC', 'YYMMDD') || '-' ||
    pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 6));
  new.status := 'submitted';
  new.priority := 'normal';

  if new.business_id is not null and not public.is_business_member(new.business_id) then
    raise exception 'The selected business workspace is not assigned to your account.';
  end if;

  if new.attachment_path is not null
     and pg_catalog.split_part(new.attachment_path, '/', 1) <> auth.uid()::text then
    raise exception 'The attachment does not belong to your account.';
  end if;

  return new;
end;
$function$;

create trigger platform_support_ticket_prepare
before insert on public.platform_support_tickets
for each row execute function public.prepare_platform_support_ticket();

create or replace function public.prepare_platform_support_ticket_message()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_ticket_status text;
  v_is_developer boolean;
begin
  if auth.uid() is null then
    raise exception 'Sign in is required to send a support message.';
  end if;

  v_is_developer := public.is_platform_developer();

  select t.status
    into v_ticket_status
  from public.platform_support_tickets t
  where t.id = new.ticket_id
    and (t.user_id = auth.uid() or v_is_developer);

  if not found then
    raise exception 'Support request not found or access is not permitted.';
  end if;

  if v_ticket_status = 'closed' and not v_is_developer then
    raise exception 'This support request is closed. Submit a new request for further help.';
  end if;

  new.author_user_id := auth.uid();
  new.author_role := case when v_is_developer then 'developer' else 'customer' end;
  return new;
end;
$function$;

create trigger platform_support_ticket_message_prepare
before insert on public.platform_support_ticket_messages
for each row execute function public.prepare_platform_support_ticket_message();

create or replace function public.touch_platform_support_ticket_activity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  update public.platform_support_tickets
  set last_activity_at = pg_catalog.now()
  where id = new.ticket_id;
  return new;
end;
$function$;

create trigger platform_support_ticket_message_activity
after insert on public.platform_support_ticket_messages
for each row execute function public.touch_platform_support_ticket_activity();

create or replace function public.guard_platform_support_ticket_updates()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if not public.is_platform_developer()
     and (
       new.status is distinct from old.status
       or new.priority is distinct from old.priority
     ) then
    raise exception 'Only the platform developer can change ticket status or priority.';
  end if;
  return new;
end;
$function$;

create trigger platform_support_ticket_update_guard
before update on public.platform_support_tickets
for each row execute function public.guard_platform_support_ticket_updates();

revoke all on function public.prepare_platform_support_ticket() from public, anon, authenticated;
revoke all on function public.prepare_platform_support_ticket_message() from public, anon, authenticated;
revoke all on function public.touch_platform_support_ticket_activity() from public, anon, authenticated;
revoke all on function public.guard_platform_support_ticket_updates() from public, anon, authenticated;

create or replace function public.create_initial_platform_support_message()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  insert into public.platform_support_ticket_messages (ticket_id, message)
  values (new.id, new.description);
  return new;
end;
$function$;

create trigger platform_support_ticket_initial_message
after insert on public.platform_support_tickets
for each row execute function public.create_initial_platform_support_message();

revoke all on function public.create_initial_platform_support_message() from public, anon, authenticated;
