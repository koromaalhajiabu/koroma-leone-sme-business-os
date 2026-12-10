begin;
create table if not exists public.online_store_customer_notification_queue (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 order_id uuid not null,
 event_key text not null,
 destination_email text not null,
 message_title text not null,
 message_body text not null,
 status text not null default 'queued' check(status in ('queued','sending','sent','failed','blocked')),
 attempt_count integer not null default 0 check(attempt_count>=0),
 next_attempt_at timestamptz not null default now(),
 provider_message_id text,
 last_error text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 sent_at timestamptz,
 constraint online_store_customer_notification_order_fk foreign key(order_id,business_id)
 references public.online_store_orders(id,business_id) on delete cascade,
 constraint online_store_customer_notification_dedupe unique(order_id,event_key)
);
create index if not exists online_store_customer_notification_due_idx
 on public.online_store_customer_notification_queue(status,next_attempt_at,created_at)
 where status in ('queued','sending');
alter table public.online_store_customer_notification_queue enable row level security;
revoke all on public.online_store_customer_notification_queue from anon,authenticated,public;
grant all on public.online_store_customer_notification_queue to service_role;

create or replace function public.queue_online_store_customer_email()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_event text;v_title text;v_body text;v_status text;
begin
 if nullif(trim(coalesce(new.customer_email,'')),'') is null then return new; end if;
 if tg_op='INSERT' then
  v_event:='order_received';v_title:='We received your order '||new.order_number;
  v_body:='Thank you for your order. Order '||new.order_number||' has been received. Current order status: '||replace(new.order_status,'_',' ')||'. Payment status: '||replace(new.payment_status,'_',' ')||'. Total: '||new.currency_code||' '||to_char(new.total_amount,'FM999,999,990.00')||'. You can check your order using the order number and the phone number supplied at checkout on the store order-tracking page.';
 elsif new.payment_status is distinct from old.payment_status then
  v_event:='payment_'||new.payment_status;v_title:='Payment update for order '||new.order_number;
  v_body:='The payment status for order '||new.order_number||' is now '||replace(new.payment_status,'_',' ')||'. If you have questions, contact the store directly.';
 elsif new.order_status is distinct from old.order_status then
  v_event:='order_'||new.order_status;v_title:='Order update: '||new.order_number;
  v_body:='Your order '||new.order_number||' is now '||replace(new.order_status,'_',' ')||'. If you have questions, contact the store directly.';
 else return new;
 end if;
 insert into public.online_store_customer_notification_queue(
  business_id,order_id,event_key,destination_email,message_title,message_body
 ) values(new.business_id,new.id,v_event,left(v_title,180),left(v_body,2000))
 on conflict(order_id,event_key) do nothing;
 return new;
end;$function$;
revoke all on function public.queue_online_store_customer_email() from public,anon,authenticated;
drop trigger if exists online_store_customer_email_queue on public.online_store_orders;
create trigger online_store_customer_email_queue
after insert or update of order_status,payment_status on public.online_store_orders
for each row execute function public.queue_online_store_customer_email();

create or replace function public.claim_online_store_customer_email_batch(p_limit integer default 20)
returns table(id uuid,destination_email text,message_title text,message_body text,attempt_count integer)
language plpgsql security definer set search_path=''
as $function$
begin
 return query
 with picked as (
  select q.id from public.online_store_customer_notification_queue q
  where q.status='queued' and q.next_attempt_at<=now() and q.attempt_count<5
  order by q.created_at for update skip locked
  limit greatest(1,least(coalesce(p_limit,20),100))
 ), claimed as (
  update public.online_store_customer_notification_queue q
  set status='sending',attempt_count=q.attempt_count+1,updated_at=now()
  from picked where q.id=picked.id
  returning q.id,q.destination_email,q.message_title,q.message_body,q.attempt_count
 )
 select * from claimed;
end;$function$;
revoke all on function public.claim_online_store_customer_email_batch(integer) from public,anon,authenticated;
grant execute on function public.claim_online_store_customer_email_batch(integer) to service_role;
commit;