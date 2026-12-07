create table public.platform_support_tickets (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  reference text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  requester_email text not null default '',
  business_id uuid null references public.businesses(id) on delete set null,
  category text not null check (category in ('account_access','billing_payments','technical_issue','data_sync','training','other')),
  subject text not null check (pg_catalog.char_length(pg_catalog.btrim(subject)) between 4 and 160),
  description text not null check (pg_catalog.char_length(pg_catalog.btrim(description)) between 10 and 5000),
  attachment_path text null,
  status text not null default 'submitted' check (status in ('submitted','in_progress','resolved','closed')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);

create index platform_support_tickets_user_created_idx
  on public.platform_support_tickets(user_id, created_at desc);
create index platform_support_tickets_status_activity_idx
  on public.platform_support_tickets(status, last_activity_at desc);

create table public.platform_support_ticket_messages (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  ticket_id uuid not null references public.platform_support_tickets(id) on delete cascade,
  author_user_id uuid not null references auth.users(id) on delete restrict,
  author_role text not null check (author_role in ('customer','developer')),
  message text not null check (pg_catalog.char_length(pg_catalog.btrim(message)) between 2 and 5000),
  created_at timestamptz not null default now()
);

create index platform_support_ticket_messages_ticket_created_idx
  on public.platform_support_ticket_messages(ticket_id, created_at asc);

alter table public.platform_support_tickets enable row level security;
alter table public.platform_support_ticket_messages enable row level security;

revoke all on table public.platform_support_tickets from anon, authenticated;
revoke all on table public.platform_support_ticket_messages from anon, authenticated;
grant select on public.platform_support_tickets to authenticated;
grant update (status, priority) on public.platform_support_tickets to authenticated;
grant select on public.platform_support_ticket_messages to authenticated;

create policy "Customers and platform developer read support tickets"
on public.platform_support_tickets
for select
to authenticated
using (
  user_id = (select auth.uid())
  or (select public.is_platform_developer())
);

create policy "Only platform developer updates support ticket status"
on public.platform_support_tickets
for update
to authenticated
using ((select public.is_platform_developer()))
with check ((select public.is_platform_developer()));

create policy "Customers and platform developer read support ticket messages"
on public.platform_support_ticket_messages
for select
to authenticated
using (
  exists (
    select 1
    from public.platform_support_tickets t
    where t.id = ticket_id
      and (t.user_id = (select auth.uid()) or (select public.is_platform_developer()))
  )
);

create or replace function public.create_platform_support_ticket(
  p_business_id uuid,
  p_category text,
  p_subject text,
  p_message text,
  p_attachment_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_ticket_id uuid;
  v_reference text;
  v_author_role text;
begin
  if v_user_id is null then
    raise exception 'Sign in is required to submit a support request.';
  end if;
  if p_category not in ('account_access','billing_payments','technical_issue','data_sync','training','other') then
    raise exception 'Choose a valid support category.';
  end if;
  if pg_catalog.char_length(pg_catalog.btrim(pg_catalog.coalesce(p_subject,''))) not between 4 and 160 then
    raise exception 'The subject must contain between 4 and 160 characters.';
  end if;
  if pg_catalog.char_length(pg_catalog.btrim(pg_catalog.coalesce(p_message,''))) not between 10 and 5000 then
    raise exception 'The message must contain between 10 and 5,000 characters.';
  end if;
  if p_business_id is not null and not exists (
    select 1 from public.business_members m
    where m.business_id = p_business_id
      and m.user_id = v_user_id
      and m.is_active = true
  ) then
    raise exception 'The selected business workspace is not assigned to your account.';
  end if;
  if p_attachment_path is not null and
     pg_catalog.split_part(p_attachment_path, '/', 1) <> v_user_id::text then
    raise exception 'The attachment does not belong to your account.';
  end if;

  v_reference :=
    'KLT-' ||
    pg_catalog.to_char(pg_catalog.now() at time zone 'UTC', 'YYMMDD') ||
    '-' ||
    pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 6));
  v_author_role := case
    when public.is_platform_developer() then 'developer'
    else 'customer'
  end;

  insert into public.platform_support_tickets (
    reference, user_id, requester_email, business_id, category,
    subject, description, attachment_path
  )
  values (
    v_reference, v_user_id,
    pg_catalog.coalesce(auth.jwt() ->> 'email', ''),
    p_business_id, p_category,
    pg_catalog.btrim(p_subject), pg_catalog.btrim(p_message), p_attachment_path
  )
  returning id into v_ticket_id;

  insert into public.platform_support_ticket_messages (
    ticket_id, author_user_id, author_role, message
  )
  values (
    v_ticket_id, v_user_id, v_author_role, pg_catalog.btrim(p_message)
  );

  return v_ticket_id;
end;
$function$;

create or replace function public.post_platform_support_reply(
  p_ticket_id uuid,
  p_message text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
  v_status text;
  v_is_developer boolean;
  v_message_id uuid;
begin
  if v_user_id is null then
    raise exception 'Sign in is required to reply to a support request.';
  end if;
  if pg_catalog.char_length(pg_catalog.btrim(pg_catalog.coalesce(p_message,''))) not between 2 and 5000 then
    raise exception 'A reply must contain between 2 and 5,000 characters.';
  end if;

  v_is_developer := public.is_platform_developer();
  select t.user_id, t.status
    into v_owner_id, v_status
  from public.platform_support_tickets t
  where t.id = p_ticket_id;
  if not found then
    raise exception 'Support request not found.';
  end if;
  if not v_is_developer and v_owner_id <> v_user_id then
    raise exception 'You do not have access to this support request.';
  end if;
  if not v_is_developer and v_status = 'closed' then
    raise exception 'This support request is closed. Submit a new request for further help.';
  end if;

  insert into public.platform_support_ticket_messages (
    ticket_id, author_user_id, author_role, message
  )
  values (
    p_ticket_id, v_user_id,
    case when v_is_developer then 'developer' else 'customer' end,
    pg_catalog.btrim(p_message)
  )
  returning id into v_message_id;

  update public.platform_support_tickets
  set last_activity_at = pg_catalog.now(),
      updated_at = pg_catalog.now(),
      status = case
        when v_is_developer and v_status = 'submitted' then 'in_progress'
        when not v_is_developer and v_status = 'resolved' then 'submitted'
        else v_status
      end
  where id = p_ticket_id;

  return v_message_id;
end;
$function$;

create or replace function public.touch_platform_support_ticket_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$function$;

create trigger platform_support_ticket_updated_at
before update on public.platform_support_tickets
for each row execute function public.touch_platform_support_ticket_updated_at();

revoke all on function public.create_platform_support_ticket(uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.create_platform_support_ticket(uuid,text,text,text,text) to authenticated;
revoke all on function public.post_platform_support_reply(uuid,text) from public, anon, authenticated;
grant execute on function public.post_platform_support_reply(uuid,text) to authenticated;
revoke all on function public.touch_platform_support_ticket_updated_at() from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'platform-support-attachments',
  'platform-support-attachments',
  false,
  5242880,
  array['image/jpeg','image/png','image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Platform support attachments private read" on storage.objects;
create policy "Platform support attachments private read"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'platform-support-attachments'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (select public.is_platform_developer())
  )
);

drop policy if exists "Platform support attachments owner upload" on storage.objects;
create policy "Platform support attachments owner upload"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'platform-support-attachments'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Platform support attachments owner cleanup" on storage.objects;
create policy "Platform support attachments owner cleanup"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'platform-support-attachments'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (select public.is_platform_developer())
  )
);

comment on table public.platform_support_tickets is
  'Private customer support tickets for Koroma Leone Tech; customer rows are isolated by user_id and developer queue access is allowlisted.';
comment on table public.platform_support_ticket_messages is
  'Append-only customer and developer replies belonging to private platform support tickets.';
