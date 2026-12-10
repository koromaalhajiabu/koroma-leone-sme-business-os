-- Commerce operations: stock reservations, delivery lifecycle controls and customer returns.
begin;

create table if not exists public.online_store_stock_reservations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  order_id uuid not null,
  product_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  status text not null default 'reserved' check (status in ('reserved','released','consumed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  released_at timestamptz,
  constraint online_store_stock_reservations_order_fk
    foreign key (order_id,business_id)
    references public.online_store_orders(id,business_id) on delete cascade,
  constraint online_store_stock_reservations_product_fk
    foreign key (product_id,business_id)
    references public.products(id,business_id) on delete restrict,
  constraint online_store_stock_reservations_order_product_key unique(order_id,product_id)
);
create index if not exists online_store_stock_reservations_available_idx
  on public.online_store_stock_reservations(business_id,product_id,status);
alter table public.online_store_stock_reservations enable row level security;
revoke all on public.online_store_stock_reservations from anon,authenticated;
grant select on public.online_store_stock_reservations to authenticated;
drop policy if exists online_store_stock_reservations_staff_read on public.online_store_stock_reservations;
create policy online_store_stock_reservations_staff_read
  on public.online_store_stock_reservations for select to authenticated
  using (public.has_business_role(business_id,array['owner','admin','manager','storekeeper']::public.business_role[]));

create or replace function public.reserve_online_store_order_item_stock()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_order_qty numeric(14,3);
  v_on_hand numeric(14,3);
  v_other_reserved numeric(14,3);
  v_product_id uuid;
begin
  if new.product_id is null then
    raise exception 'An online order contains a product that cannot be reserved.';
  end if;

  select p.id into v_product_id
  from public.products p
  where p.id=new.product_id
    and p.business_id=new.business_id
    and p.is_active=true
    and p.deleted_at is null
  for update;

  if not found then
    raise exception 'A product in this order is no longer available.';
  end if;

  select coalesce(sum(oi.quantity),0)
    into v_order_qty
  from public.online_store_order_items oi
  where oi.order_id=new.order_id
    and oi.business_id=new.business_id
    and oi.product_id=new.product_id;

  select coalesce(sum(bi.quantity_on_hand),0)
    into v_on_hand
  from public.branch_inventory bi
  join public.branches br
    on br.id=bi.branch_id and br.business_id=bi.business_id
  where bi.business_id=new.business_id
    and bi.product_id=new.product_id
    and br.is_active=true;

  select coalesce(sum(sr.quantity),0)
    into v_other_reserved
  from public.online_store_stock_reservations sr
  where sr.business_id=new.business_id
    and sr.product_id=new.product_id
    and sr.status='reserved'
    and sr.order_id<>new.order_id;

  if v_on_hand-v_other_reserved < v_order_qty then
    raise exception 'Insufficient available stock for %. Available after existing reservations: %.',
      (select p.name from public.products p where p.id=new.product_id and p.business_id=new.business_id),
      greatest(0,v_on_hand-v_other_reserved);
  end if;

  insert into public.online_store_stock_reservations(
    business_id,order_id,product_id,quantity,status,updated_at
  ) values (
    new.business_id,new.order_id,new.product_id,v_order_qty,'reserved',now()
  )
  on conflict(order_id,product_id) do update
    set quantity=excluded.quantity,status='reserved',updated_at=now(),released_at=null;

  return new;
end;
$function$;

revoke all on function public.reserve_online_store_order_item_stock() from public,anon,authenticated;
drop trigger if exists online_store_reserve_item_stock on public.online_store_order_items;
create trigger online_store_reserve_item_stock
after insert on public.online_store_order_items
for each row execute function public.reserve_online_store_order_item_stock();

create or replace function public.guard_reserved_online_store_stock()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_product_id uuid;
  v_total_after numeric(14,3);
  v_reserved numeric(14,3);
begin
  if tg_op='UPDATE' and new.quantity_on_hand>=old.quantity_on_hand then return new; end if;

  v_product_id:=case when tg_op='DELETE' then old.product_id else new.product_id end;

  perform 1
  from public.products p
  where p.id=v_product_id
    and p.business_id=case when tg_op='DELETE' then old.business_id else new.business_id end
  for update;

  if tg_op='DELETE' then
    select coalesce(sum(bi.quantity_on_hand),0)-old.quantity_on_hand
      into v_total_after
    from public.branch_inventory bi
    where bi.business_id=old.business_id and bi.product_id=old.product_id;
    select coalesce(sum(sr.quantity),0) into v_reserved
    from public.online_store_stock_reservations sr
    where sr.business_id=old.business_id and sr.product_id=old.product_id and sr.status='reserved';
  else
    select coalesce(sum(bi.quantity_on_hand),0)-old.quantity_on_hand+new.quantity_on_hand
      into v_total_after
    from public.branch_inventory bi
    where bi.business_id=old.business_id and bi.product_id=old.product_id;
    select coalesce(sum(sr.quantity),0) into v_reserved
    from public.online_store_stock_reservations sr
    where sr.business_id=old.business_id and sr.product_id=old.product_id and sr.status='reserved';
  end if;

  if v_total_after<v_reserved then
    raise exception 'Stock is committed to online customer orders. Fulfil or cancel those orders before reducing this quantity.';
  end if;

  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

revoke all on function public.guard_reserved_online_store_stock() from public,anon,authenticated;
drop trigger if exists branch_inventory_reservation_guard on public.branch_inventory;
create trigger branch_inventory_reservation_guard
before update of quantity_on_hand or delete on public.branch_inventory
for each row execute function public.guard_reserved_online_store_stock();

create or replace function public.release_cancelled_online_store_reservations()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
begin
  if new.fulfilled_sale_id is null
     and new.order_status in ('cancelled','refunded')
     and old.order_status is distinct from new.order_status then
    update public.online_store_stock_reservations
    set status='released',released_at=now(),updated_at=now()
    where order_id=new.id and business_id=new.business_id and status='reserved';
  end if;
  return new;
end;
$function$;
revoke all on function public.release_cancelled_online_store_reservations() from public,anon,authenticated;
drop trigger if exists online_store_release_cancelled_reservations on public.online_store_orders;
create trigger online_store_release_cancelled_reservations
after update of order_status on public.online_store_orders
for each row execute function public.release_cancelled_online_store_reservations();

-- The existing fulfilment routine remains the source of truth for sale posting.
-- This wrapper releases only this order's reservation inside the same transaction,
-- immediately before the original stock deduction. Any fulfilment error rolls it back.
alter function public.fulfil_online_store_order(uuid,uuid)
  rename to fulfil_online_store_order_legacy;
revoke all on function public.fulfil_online_store_order_legacy(uuid,uuid) from public,anon,authenticated;

create or replace function public.fulfil_online_store_order(p_order_id uuid,p_branch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_business_id uuid;
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  select o.business_id into v_business_id
  from public.online_store_orders o where o.id=p_order_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if not public.has_business_role(v_business_id,array['owner','admin','manager','cashier']::public.business_role[]) then
    raise exception 'You are not authorised to fulfil this order.';
  end if;

  update public.online_store_stock_reservations
  set status='consumed',updated_at=now()
  where order_id=p_order_id and business_id=v_business_id and status='reserved';

  v_result:=public.fulfil_online_store_order_legacy(p_order_id,p_branch_id);
  return v_result;
end;
$function$;
revoke all on function public.fulfil_online_store_order(uuid,uuid) from public,anon;
grant execute on function public.fulfil_online_store_order(uuid,uuid) to authenticated;

-- Keep the public product availability number aligned with units committed to orders.
do $migration$
declare
  v_definition text;
  v_old text := $old$
          'stock_available', coalesce((
            select sum(bi.quantity_on_hand)
            from public.branch_inventory bi
            join public.branches br
              on br.id=bi.branch_id and br.business_id=bi.business_id
            where bi.business_id=p.business_id
              and bi.product_id=p.id
              and br.is_active=true
          ),0),
$old$;
  v_new text := $new$
          'stock_available', greatest(0::numeric,
            coalesce((
              select sum(bi.quantity_on_hand)
              from public.branch_inventory bi
              join public.branches br
                on br.id=bi.branch_id and br.business_id=bi.business_id
              where bi.business_id=p.business_id
                and bi.product_id=p.id
                and br.is_active=true
            ),0)
            - coalesce((
              select sum(sr.quantity)
              from public.online_store_stock_reservations sr
              where sr.business_id=p.business_id
                and sr.product_id=p.id
                and sr.status='reserved'
            ),0)
          ),
$new$;
begin
  v_definition:=pg_get_functiondef('public.get_public_storefront(text)'::regprocedure);
  if position(v_old in v_definition)=0 then
    raise exception 'Could not safely locate the storefront stock calculation. No storefront function was changed.';
  end if;
  execute replace(v_definition,v_old,v_new);
end;
$migration$;

create table if not exists public.online_store_return_cases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  order_id uuid not null,
  case_number text not null unique,
  reason text not null check (reason in ('damaged','wrong_item','not_as_described','missing_item','quality_issue','other')),
  customer_description text not null,
  status text not null default 'submitted'
    check (status in ('submitted','reviewing','approved','rejected','received','resolved','closed')),
  resolution_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint online_store_return_cases_order_fk
    foreign key (order_id,business_id)
    references public.online_store_orders(id,business_id) on delete cascade
);
create index if not exists online_store_return_cases_business_created_idx
  on public.online_store_return_cases(business_id,created_at desc);
create unique index if not exists online_store_return_cases_one_open_per_order_idx
  on public.online_store_return_cases(order_id)
  where status in ('submitted','reviewing','approved','received');
alter table public.online_store_return_cases enable row level security;
revoke all on public.online_store_return_cases from anon,authenticated;
grant select on public.online_store_return_cases to authenticated;
drop policy if exists online_store_return_cases_staff_read on public.online_store_return_cases;
create policy online_store_return_cases_staff_read
  on public.online_store_return_cases for select to authenticated
  using (public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[]));

create table if not exists public.online_store_return_case_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  case_id uuid not null references public.online_store_return_cases(id) on delete cascade,
  event_type text not null,
  previous_status text,
  new_status text not null,
  event_note text,
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint online_store_return_case_events_business_fk
    foreign key (business_id) references public.businesses(id) on delete cascade
);
create index if not exists online_store_return_case_events_case_time_idx
  on public.online_store_return_case_events(case_id,created_at);
alter table public.online_store_return_case_events enable row level security;
revoke all on public.online_store_return_case_events from anon,authenticated;
grant select on public.online_store_return_case_events to authenticated;
drop policy if exists online_store_return_case_events_staff_read on public.online_store_return_case_events;
create policy online_store_return_case_events_staff_read
  on public.online_store_return_case_events for select to authenticated
  using (public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[]));

create or replace function public.record_online_store_return_case_event()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_order_number text;
  v_customer_email text;
  v_title text;
  v_body text;
  v_status text;
begin
  v_status:=new.status;
  if tg_op='INSERT' then
    insert into public.online_store_return_case_events(
      business_id,case_id,event_type,previous_status,new_status,event_note,actor_user_id
    ) values(new.business_id,new.id,'case_submitted',null,new.status,new.customer_description,auth.uid());
    v_title:='New online store return request';
    v_body:='Return case '||new.case_number||' has been submitted.';
  elsif new.status is distinct from old.status or new.resolution_note is distinct from old.resolution_note then
    insert into public.online_store_return_case_events(
      business_id,case_id,event_type,previous_status,new_status,event_note,actor_user_id
    ) values(new.business_id,new.id,'case_updated',old.status,new.status,new.resolution_note,auth.uid());
    v_title:='Online store return case updated';
    v_body:='Return case '||new.case_number||' is now '||replace(new.status,'_',' ')||'.';
  else
    return new;
  end if;

  select o.order_number,o.customer_email into v_order_number,v_customer_email
  from public.online_store_orders o where o.id=new.order_id and o.business_id=new.business_id;

  perform public.kl_notify_business_roles(
    new.business_id,'commerce',v_title,v_body,'storefront','return-case:'||new.id::text||':'||new.status,
    array['owner','admin','manager']::text[],auth.uid()
  );

  if nullif(trim(coalesce(v_customer_email,'')),'') is not null then
    insert into public.online_store_customer_notification_queue(
      business_id,order_id,event_key,destination_email,message_title,message_body
    ) values (
      new.business_id,new.order_id,'return_case_'||new.status,
      v_customer_email,left(v_title||' · '||new.case_number,180),left(v_body,2000)
    ) on conflict(order_id,event_key) do nothing;
  end if;
  return new;
end;
$function$;
revoke all on function public.record_online_store_return_case_event() from public,anon,authenticated;
drop trigger if exists online_store_return_case_event_log on public.online_store_return_cases;
create trigger online_store_return_case_event_log
after insert or update of status,resolution_note on public.online_store_return_cases
for each row execute function public.record_online_store_return_case_event();

create or replace function public.request_public_store_return(
  p_slug text,p_order_number text,p_customer_phone text,p_reason text,p_description text
) returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_business_id uuid;
  v_order public.online_store_orders%rowtype;
  v_case public.online_store_return_cases%rowtype;
  v_delivered_at timestamptz;
  v_reason text:=lower(trim(coalesce(p_reason,'')));
begin
  if length(regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g'))<5 then
    return jsonb_build_object('status','not_found','message','Enter the phone number used at checkout.');
  end if;
  if length(trim(coalesce(p_description,'')))<5 then
    raise exception 'Please describe the item and the issue in at least five characters.';
  end if;
  if v_reason not in ('damaged','wrong_item','not_as_described','missing_item','quality_issue','other') then
    raise exception 'Choose a valid return reason.';
  end if;

  select sf.business_id into v_business_id
  from public.online_storefronts sf
  where sf.slug=lower(trim(p_slug)) and sf.is_published=true;
  if v_business_id is null then
    return jsonb_build_object('status','not_found','message','Store not found.');
  end if;

  select * into v_order
  from public.online_store_orders o
  where o.business_id=v_business_id
    and upper(o.order_number)=upper(trim(p_order_number))
    and regexp_replace(coalesce(o.customer_phone,''),'[^0-9]','','g')
      =regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')
  limit 1;

  if not found then
    return jsonb_build_object('status','not_found','message','We could not match that order number and phone number.');
  end if;
  if v_order.fulfilled_sale_id is null then
    return jsonb_build_object('status','not_eligible','message','Return requests are available after the order has been fulfilled.');
  end if;

  if v_order.fulfilment_method='delivery' then
    select dj.delivered_at into v_delivered_at
    from public.delivery_jobs dj
    where dj.order_id=v_order.id and dj.business_id=v_order.business_id
      and dj.delivery_status='delivered';
    if v_delivered_at is null then
      return jsonb_build_object('status','not_eligible','message','The delivery must be marked delivered before a return request can be submitted.');
    end if;
  else
    v_delivered_at:=v_order.fulfilled_at;
  end if;

  if v_delivered_at is null or v_delivered_at < now()-interval '14 days' then
    return jsonb_build_object('status','window_closed','message','The 14-day return request window has closed.');
  end if;

  select * into v_case
  from public.online_store_return_cases c
  where c.order_id=v_order.id
    and c.status in ('submitted','reviewing','approved','received')
  order by c.created_at desc limit 1;
  if found then
    return jsonb_build_object('status','already_open','case_number',v_case.case_number,'case_status',v_case.status);
  end if;

  insert into public.online_store_return_cases(
    business_id,order_id,case_number,reason,customer_description,status
  ) values(
    v_order.business_id,v_order.id,
    'RMA-'||to_char(clock_timestamp(),'YYMMDD')||'-'||upper(substr(gen_random_uuid()::text,1,6)),
    v_reason,left(trim(p_description),1500),'submitted'
  ) returning * into v_case;

  return jsonb_build_object('status','success','case_number',v_case.case_number,'case_status',v_case.status,
    'message','Your return request has been sent to the business for review.');
end;
$function$;
revoke all on function public.request_public_store_return(text,text,text,text,text) from public;
grant execute on function public.request_public_store_return(text,text,text,text,text) to anon,authenticated;

create or replace function public.manage_online_store_return_case(
  p_case_id uuid,p_new_status text,p_resolution_note text default null
) returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_case public.online_store_return_cases%rowtype;
  v_next text:=lower(trim(coalesce(p_new_status,'')));
  v_note text:=nullif(left(trim(coalesce(p_resolution_note,'')),1500),'');
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  select * into v_case from public.online_store_return_cases where id=p_case_id for update;
  if not found then raise exception 'Return case not found.'; end if;
  if not public.has_business_role(v_case.business_id,array['owner','admin','manager']::public.business_role[]) then
    raise exception 'Only a business owner, administrator or manager can review return cases.';
  end if;
  if v_next not in ('reviewing','approved','rejected','received','resolved','closed') then
    raise exception 'Choose a valid return case status.';
  end if;
  if v_next='reviewing' and v_case.status<>'submitted'
    or v_next='approved' and v_case.status not in ('submitted','reviewing')
    or v_next='rejected' and v_case.status not in ('submitted','reviewing','approved')
    or v_next='received' and v_case.status<>'approved'
    or v_next='resolved' and v_case.status<>'received'
    or v_next='closed' and v_case.status not in ('rejected','resolved') then
    raise exception 'That return case status transition is not allowed.';
  end if;
  if v_next in ('rejected','resolved','closed') and length(coalesce(v_note,''))<5 then
    raise exception 'Add a resolution note of at least five characters for this decision.';
  end if;
  update public.online_store_return_cases
  set status=v_next,resolution_note=coalesce(v_note,resolution_note),reviewed_by=auth.uid(),updated_at=now()
  where id=p_case_id;
  return jsonb_build_object('status','success','case_id',p_case_id,'case_status',v_next);
end;
$function$;
revoke all on function public.manage_online_store_return_case(uuid,text,text) from public,anon;
grant execute on function public.manage_online_store_return_case(uuid,text,text) to authenticated;

-- Public order lookup now returns delivery progress and the 14-day return eligibility flag.
create or replace function public.get_public_store_order_status(
  p_slug text,p_order_number text,p_customer_phone text
) returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_business_id uuid;
  v_order public.online_store_orders%rowtype;
  v_delivery jsonb;
  v_return_eligible boolean:=false;
  v_delivered_at timestamptz;
begin
  select sf.business_id into v_business_id
  from public.online_storefronts sf
  where sf.slug=lower(trim(p_slug)) and sf.is_published=true;
  if v_business_id is null then
    return jsonb_build_object('status','not_found','message','Store not found.');
  end if;

  select * into v_order
  from public.online_store_orders o
  where o.business_id=v_business_id
    and upper(o.order_number)=upper(trim(p_order_number))
    and regexp_replace(coalesce(o.customer_phone,''),'[^0-9]','','g')
      =regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')
  limit 1;
  if not found or length(regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g'))<5 then
    return jsonb_build_object('status','not_found','message','We could not match that order number and phone number.');
  end if;

  select jsonb_build_object(
    'tracking_code',dj.tracking_code,
    'delivery_status',dj.delivery_status,
    'updated_at',dj.updated_at,
    'delivered_at',dj.delivered_at
  ),dj.delivered_at
  into v_delivery,v_delivered_at
  from public.delivery_jobs dj
  where dj.order_id=v_order.id and dj.business_id=v_order.business_id;

  if v_order.fulfilment_method='delivery' then
    v_return_eligible:=v_delivered_at is not null and v_delivered_at>=now()-interval '14 days';
  else
    v_delivered_at:=v_order.fulfilled_at;
    v_return_eligible:=v_order.fulfilled_sale_id is not null
      and v_delivered_at is not null and v_delivered_at>=now()-interval '14 days';
  end if;

  return jsonb_build_object(
    'status','success',
    'order',jsonb_build_object(
      'order_number',v_order.order_number,
      'order_status',v_order.order_status,
      'payment_status',v_order.payment_status,
      'fulfilment_method',v_order.fulfilment_method,
      'payment_method',v_order.payment_method,
      'subtotal',v_order.subtotal,
      'delivery_fee',v_order.delivery_fee,
      'discount',v_order.discount,
      'total_amount',v_order.total_amount,
      'currency_code',v_order.currency_code,
      'created_at',v_order.created_at,
      'updated_at',v_order.updated_at,
      'return_eligible',coalesce(v_return_eligible,false)
    ),
    'delivery',v_delivery,
    'items',coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_name',oi.product_name,
        'quantity',oi.quantity,
        'unit_price',oi.unit_price,
        'line_total',oi.line_total
      ) order by oi.created_at)
      from public.online_store_order_items oi where oi.order_id=v_order.id
    ),'[]'::jsonb)
  );
end;
$function$;
revoke all on function public.get_public_store_order_status(text,text,text) from public;
grant execute on function public.get_public_store_order_status(text,text,text) to anon,authenticated;

-- Delivery jobs cannot alter the price customers saw at checkout. They are only
-- created for orders already posted to the business sales ledger.
create or replace function public.create_delivery_job(
  p_order_id uuid,p_delivery_fee numeric default 0,p_delivery_address text default null,
  p_cash_on_delivery numeric default 0,p_notes text default null
) returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_order public.online_store_orders%rowtype;
  v_job public.delivery_jobs%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  select * into v_order from public.online_store_orders where id=p_order_id for update;
  if not found then raise exception 'Online order not found.'; end if;
  if not public.has_business_role(v_order.business_id,array['owner','admin','manager']::public.business_role[]) then
    raise exception 'You do not have permission to create deliveries for this business.';
  end if;
  if v_order.fulfilment_method<>'delivery' then raise exception 'This order is for store pickup, not delivery.'; end if;
  if v_order.fulfilled_sale_id is null or v_order.order_status not in ('shipped','delivered') then
    raise exception 'Fulfil the order and post its sale before creating a delivery job.';
  end if;
  if v_order.payment_status not in ('paid','partially_refunded')
     and v_order.payment_method<>'cash_on_delivery' then
    raise exception 'Verify bank or mobile-money payment before dispatch. Only cash-on-delivery orders may be dispatched unpaid.';
  end if;
  if coalesce(nullif(trim(p_delivery_address),''),nullif(trim(v_order.delivery_address),'')) is null then
    raise exception 'A delivery address is required.';
  end if;

  insert into public.delivery_jobs(
    business_id,order_id,delivery_address,delivery_fee,cash_on_delivery,delivery_notes
  ) values (
    v_order.business_id,v_order.id,
    coalesce(nullif(trim(p_delivery_address),''),v_order.delivery_address),
    v_order.delivery_fee,
    case when v_order.payment_status='paid' then 0
         when v_order.payment_method='cash_on_delivery' then v_order.total_amount else 0 end,
    left(trim(coalesce(p_notes,'')),1000)
  )
  on conflict(order_id) do nothing
  returning * into v_job;

  if not found then
    select * into v_job from public.delivery_jobs dj
    where dj.order_id=v_order.id and dj.business_id=v_order.business_id;
    return jsonb_build_object('status','already_exists','delivery_id',v_job.id,
      'tracking_code',v_job.tracking_code,'delivery_pin',v_job.delivery_pin,
      'delivery_status',v_job.delivery_status);
  end if;

  insert into public.delivery_events(business_id,delivery_job_id,event_status,event_note)
  values(v_job.business_id,v_job.id,'awaiting_collection','Delivery job created for fulfilled online order.');

  return jsonb_build_object('status','success','delivery_id',v_job.id,
    'tracking_code',v_job.tracking_code,'delivery_pin',v_job.delivery_pin,
    'cash_on_delivery',v_job.cash_on_delivery,'delivery_fee',v_job.delivery_fee);
end;
$function$;
revoke all on function public.create_delivery_job(uuid,numeric,text,numeric,text) from public,anon;
grant execute on function public.create_delivery_job(uuid,numeric,text,numeric,text) to authenticated;

create or replace function public.assign_delivery_rider(p_delivery_id uuid,p_rider_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_job public.delivery_jobs%rowtype;
  v_rider public.delivery_riders%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  select * into v_job from public.delivery_jobs where id=p_delivery_id for update;
  if not found then raise exception 'Delivery job not found.'; end if;
  if not public.has_business_role(v_job.business_id,array['owner','admin','manager']::public.business_role[]) then
    raise exception 'Permission denied.';
  end if;
  if v_job.delivery_status in ('delivered','returned','cancelled') then
    raise exception 'A completed or closed delivery cannot be reassigned.';
  end if;
  select * into v_rider from public.delivery_riders
  where id=p_rider_id and business_id=v_job.business_id and is_active=true;
  if not found then raise exception 'Active rider not found for this business.'; end if;
  if v_job.rider_id=v_rider.id then
    return jsonb_build_object('status','unchanged');
  end if;
  update public.delivery_jobs set rider_id=v_rider.id,assigned_at=now(),updated_at=now()
  where id=v_job.id;
  insert into public.delivery_events(business_id,delivery_job_id,event_status,event_note)
  values(v_job.business_id,v_job.id,v_job.delivery_status,'Assigned to '||v_rider.full_name||'.');
  return jsonb_build_object('status','success','rider_name',v_rider.full_name);
end;
$function$;
revoke all on function public.assign_delivery_rider(uuid,uuid) from public,anon;
grant execute on function public.assign_delivery_rider(uuid,uuid) to authenticated;

create or replace function public.update_delivery_status(
 p_delivery_id uuid,p_new_status text,p_event_note text default null,
 p_cash_collected numeric default null,p_delivery_pin text default null
) returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_job public.delivery_jobs%rowtype;
  v_next text:=lower(trim(coalesce(p_new_status,'')));
  v_order_status text;
  v_cash numeric(14,2);
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  select * into v_job from public.delivery_jobs where id=p_delivery_id for update;
  if not found then raise exception 'Delivery job not found.'; end if;
  if not public.has_business_role(v_job.business_id,array['owner','admin','manager','cashier']::public.business_role[]) then
    raise exception 'Permission denied.';
  end if;
  if v_next not in ('awaiting_collection','collected','in_transit','delivered','failed','returned','cancelled') then
    raise exception 'Invalid delivery status.';
  end if;
  if v_next=v_job.delivery_status then
    return jsonb_build_object('status','unchanged','delivery_status',v_next);
  end if;
  if not (
    (v_job.delivery_status='awaiting_collection' and v_next in ('collected','failed','cancelled'))
    or (v_job.delivery_status='collected' and v_next in ('in_transit','failed','returned'))
    or (v_job.delivery_status='in_transit' and v_next in ('delivered','failed','returned'))
    or (v_job.delivery_status='failed' and v_next in ('awaiting_collection','cancelled'))
  ) then
    raise exception 'Invalid delivery transition from % to %.',v_job.delivery_status,v_next;
  end if;
  if v_next='delivered' and (p_delivery_pin is null or p_delivery_pin<>v_job.delivery_pin) then
    raise exception 'A valid customer delivery PIN is required.';
  end if;

  v_cash:=coalesce(p_cash_collected,v_job.cash_collected);
  if v_cash<0 or v_cash>v_job.cash_on_delivery then
    raise exception 'Cash collected must be between zero and the confirmed cash-on-delivery amount.';
  end if;
  if v_next='delivered' and v_job.cash_on_delivery>0 and p_cash_collected is null then
    raise exception 'Record the cash actually collected before completing this cash-on-delivery order.';
  end if;

  update public.delivery_jobs
  set delivery_status=v_next,
      updated_at=now(),
      collected_at=case when v_next='collected' then coalesce(collected_at,now()) else collected_at end,
      delivered_at=case when v_next='delivered' then now() else delivered_at end,
      cash_collected=v_cash
  where id=v_job.id;

  insert into public.delivery_events(business_id,delivery_job_id,event_status,event_note)
  values(v_job.business_id,v_job.id,v_next,left(trim(coalesce(p_event_note,'')),500));

  if v_next='in_transit' then v_order_status:='shipped';
  elsif v_next='delivered' then v_order_status:='delivered';
  end if;

  if v_order_status is not null then
    update public.online_store_orders
    set order_status=v_order_status,updated_at=now()
    where id=v_job.order_id and business_id=v_job.business_id
      and order_status not in ('cancelled','refunded');
  end if;

  return jsonb_build_object('status','success','delivery_status',v_next,'order_status',v_order_status);
end;
$function$;
revoke all on function public.update_delivery_status(uuid,text,text,numeric,text) from public,anon;
grant execute on function public.update_delivery_status(uuid,text,text,numeric,text) to authenticated;

commit;
