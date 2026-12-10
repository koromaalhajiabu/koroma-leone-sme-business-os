-- Add an immutable, tenant-scoped activity timeline for online store orders.
-- Existing orders and workflows are preserved; new events are recorded from this migration onward.

create table if not exists public.online_store_order_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  order_id uuid not null,
  event_type text not null check (
    event_type in ('order_created','order_status_changed','payment_status_changed')
  ),
  previous_value text,
  new_value text,
  actor_user_id uuid,
  created_at timestamptz not null default now(),
  constraint online_store_order_events_order_business_fk
    foreign key (order_id, business_id)
    references public.online_store_orders(id, business_id)
    on delete cascade,
  constraint online_store_order_events_actor_fk
    foreign key (actor_user_id) references auth.users(id) on delete set null
);

create index if not exists online_store_order_events_business_time_idx
  on public.online_store_order_events (business_id, created_at desc);

create index if not exists online_store_order_events_order_time_idx
  on public.online_store_order_events (order_id, created_at desc);

alter table public.online_store_order_events enable row level security;

drop policy if exists online_store_order_events_staff_read
  on public.online_store_order_events;

create policy online_store_order_events_staff_read
  on public.online_store_order_events
  for select
  to authenticated
  using (
    public.has_business_role(
      business_id,
      array['owner','admin','manager','cashier']::public.business_role[]
    )
  );

revoke all on public.online_store_order_events from anon, authenticated;
grant select on public.online_store_order_events to authenticated;

create or replace function public.capture_online_store_order_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    insert into public.online_store_order_events (
      business_id, order_id, event_type, previous_value, new_value, actor_user_id
    ) values (
      new.business_id, new.id, 'order_created', null, new.order_status, v_actor
    );

    if new.payment_status is distinct from 'unpaid' then
      insert into public.online_store_order_events (
        business_id, order_id, event_type, previous_value, new_value, actor_user_id
      ) values (
        new.business_id, new.id, 'payment_status_changed', null, new.payment_status, v_actor
      );
    end if;

    return new;
  end if;

  if new.order_status is distinct from old.order_status then
    insert into public.online_store_order_events (
      business_id, order_id, event_type, previous_value, new_value, actor_user_id
    ) values (
      new.business_id, new.id, 'order_status_changed', old.order_status, new.order_status, v_actor
    );
  end if;

  if new.payment_status is distinct from old.payment_status then
    insert into public.online_store_order_events (
      business_id, order_id, event_type, previous_value, new_value, actor_user_id
    ) values (
      new.business_id, new.id, 'payment_status_changed', old.payment_status, new.payment_status, v_actor
    );
  end if;

  return new;
end;
$function$;

revoke all on function public.capture_online_store_order_event() from public, anon, authenticated;

drop trigger if exists online_store_order_event_capture
  on public.online_store_orders;

create trigger online_store_order_event_capture
after insert or update of order_status, payment_status
on public.online_store_orders
for each row
execute function public.capture_online_store_order_event();
