-- Commerce controls: payment verification audit, controlled refunds and staff alerts.
begin;

create table if not exists public.online_store_payment_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  order_id uuid not null,
  payment_status text not null check (payment_status in ('pending','paid','failed')),
  amount numeric(14,2) not null check (amount >= 0),
  currency_code text not null,
  payment_method text,
  payment_reference text,
  verification_note text,
  verified_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint online_store_payment_events_order_fk
    foreign key (order_id,business_id)
    references public.online_store_orders(id,business_id) on delete cascade
);
create index if not exists online_store_payment_events_order_time_idx
  on public.online_store_payment_events(order_id,created_at desc);
alter table public.online_store_payment_events enable row level security;
drop policy if exists online_store_payment_events_staff_read on public.online_store_payment_events;
create policy online_store_payment_events_staff_read
  on public.online_store_payment_events for select to authenticated
  using (public.has_business_role(business_id,array['owner','admin','manager','cashier']::public.business_role[]));
revoke all on public.online_store_payment_events from anon,authenticated;
grant select on public.online_store_payment_events to authenticated;

create table if not exists public.online_store_refunds (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  order_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  currency_code text not null,
  reason text not null,
  refund_reference text,
  status text not null default 'processed' check (status in ('processed','voided')),
  processed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint online_store_refunds_order_fk
    foreign key (order_id,business_id)
    references public.online_store_orders(id,business_id) on delete cascade
);
create index if not exists online_store_refunds_order_time_idx
  on public.online_store_refunds(order_id,created_at desc);
alter table public.online_store_refunds enable row level security;
drop policy if exists online_store_refunds_staff_read on public.online_store_refunds;
create policy online_store_refunds_staff_read
  on public.online_store_refunds for select to authenticated
  using (public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[]));
revoke all on public.online_store_refunds from anon,authenticated;
grant select on public.online_store_refunds to authenticated;

create or replace function public.update_online_store_order_payment(
  p_order_id uuid,p_new_status text,p_payment_reference text default null
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
  v_order public.online_store_orders%rowtype;
  v_reference text := nullif(left(trim(coalesce(p_payment_reference,'')),160),'');
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  if p_new_status not in ('unpaid','pending','paid','failed') then raise exception 'Invalid payment status.'; end if;
  select * into v_order from public.online_store_orders where id=p_order_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if not public.has_business_role(v_order.business_id,array['owner','admin','manager']::public.business_role[]) then
    raise exception 'Only a business owner, administrator or manager can verify payments.';
  end if;
  if v_order.payment_status in ('refunded','partially_refunded') then
    raise exception 'Refunded orders must be handled in the refund workflow.';
  end if;
  if v_order.order_status in ('cancelled','refunded') and p_new_status='paid' then
    raise exception 'A cancelled or refunded order cannot be marked paid.';
  end if;
  if p_new_status='paid' and v_order.payment_status='paid' then
    return jsonb_build_object('status','already_paid','order_id',p_order_id,'payment_status','paid');
  end if;
  update public.online_store_orders
  set payment_status=p_new_status,
      customer_payment_reference=coalesce(v_reference,customer_payment_reference),
      updated_at=now()
  where id=p_order_id;

  insert into public.online_store_payment_events(
    business_id,order_id,payment_status,amount,currency_code,payment_method,
    payment_reference,verification_note,verified_by
  ) values (
    v_order.business_id,p_order_id,p_new_status,v_order.total_amount,
    coalesce(nullif(v_order.currency_code,''),'SLE'),v_order.payment_method,
    coalesce(v_reference,v_order.customer_payment_reference),
    case when p_new_status='paid' then 'Manually verified by authorised business staff.' else 'Payment status updated by authorised business staff.' end,
    auth.uid()
  );
  return jsonb_build_object('status','success','order_id',p_order_id,'payment_status',p_new_status,'verification_mode','manual');
end;
$function$;
revoke all on function public.update_online_store_order_payment(uuid,text,text) from public,anon;
grant execute on function public.update_online_store_order_payment(uuid,text,text) to authenticated;

create or replace function public.record_online_store_refund(
  p_order_id uuid,p_amount numeric,p_reason text,p_refund_reference text default null
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
  v_order public.online_store_orders%rowtype;
  v_refunded numeric(14,2);
  v_remaining numeric(14,2);
  v_status text;
  v_refund_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'Refund amount must be greater than zero.'; end if;
  if length(trim(coalesce(p_reason,'')))<3 then raise exception 'Provide a reason for the refund.'; end if;
  select * into v_order from public.online_store_orders where id=p_order_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if not public.has_business_role(v_order.business_id,array['owner','admin']::public.business_role[]) then
    raise exception 'Only the business owner or administrator can record a refund.';
  end if;
  if v_order.payment_status not in ('paid','partially_refunded') then
    raise exception 'Only a paid order can be refunded. Verify payment first.';
  end if;
  select coalesce(sum(amount),0) into v_refunded
  from public.online_store_refunds where order_id=p_order_id and status='processed';
  v_remaining:=round(v_order.total_amount-v_refunded,2);
  if p_amount>v_remaining then
    raise exception 'Refund exceeds the remaining refundable balance of % %.',v_order.currency_code,v_remaining;
  end if;
  insert into public.online_store_refunds(
    business_id,order_id,amount,currency_code,reason,refund_reference,processed_by
  ) values (
    v_order.business_id,p_order_id,round(p_amount,2),coalesce(nullif(v_order.currency_code,''),'SLE'),
    left(trim(p_reason),500),nullif(left(trim(coalesce(p_refund_reference,'')),160),''),auth.uid()
  ) returning id into v_refund_id;
  v_status:=case when round(v_refunded+p_amount,2)>=round(v_order.total_amount,2) then 'refunded' else 'partially_refunded' end;
  update public.online_store_orders
  set payment_status=v_status,
      order_status=case when v_status='refunded' then 'refunded' else order_status end,
      updated_at=now()
  where id=p_order_id;
  perform public.kl_notify_business_roles(
    v_order.business_id,'commerce','Online order refund recorded',
    'A refund of '||v_order.currency_code||' '||to_char(p_amount,'FM999,999,990.00')||
    ' was recorded for order '||v_order.order_number||'.',
    'storefront','store-refund:'||v_refund_id::text,
    array['owner','admin','manager']::text[],auth.uid()
  );
  return jsonb_build_object('status','success','refund_id',v_refund_id,'payment_status',v_status,
    'refunded_total',round(v_refunded+p_amount,2),'remaining_refundable',greatest(0,round(v_remaining-p_amount,2)));
end;
$function$;
revoke all on function public.record_online_store_refund(uuid,numeric,text,text) from public,anon;
grant execute on function public.record_online_store_refund(uuid,numeric,text,text) to authenticated;

create or replace function public.notify_online_store_order_change()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare
  v_title text;
  v_body text;
  v_key text;
begin
  if tg_op='INSERT' then
    v_title:='New online order received';
    v_body:='Order '||new.order_number||' was received from '||new.customer_name||'.';
    v_key:='store-order-created:'||new.id::text;
  elsif new.payment_status is distinct from old.payment_status then
    v_title:='Online order payment updated';
    v_body:='Payment for order '||new.order_number||' is now '||replace(new.payment_status,'_',' ')||'.';
    v_key:='store-payment:'||new.id::text||':'||new.payment_status;
  elsif new.order_status is distinct from old.order_status then
    v_title:='Online order status updated';
    v_body:='Order '||new.order_number||' is now '||replace(new.order_status,'_',' ')||'.';
    v_key:='store-order-status:'||new.id::text||':'||new.order_status;
  else
    return new;
  end if;
  perform public.kl_notify_business_roles(
    new.business_id,'commerce',v_title,v_body,'storefront',v_key,
    array['owner','admin','manager','cashier']::text[],null
  );
  return new;
end;
$function$;
revoke all on function public.notify_online_store_order_change() from public,anon,authenticated;
drop trigger if exists online_store_order_notify_staff on public.online_store_orders;
create trigger online_store_order_notify_staff
after insert or update of order_status,payment_status on public.online_store_orders
for each row execute function public.notify_online_store_order_change();

commit;