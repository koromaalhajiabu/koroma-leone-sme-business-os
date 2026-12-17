-- Preserve delivery completion for already accepted orders when a business is in billing read-only mode.
-- Only the trusted delivery-status RPC may move an existing order to shipped/delivered.
-- New orders and all other order changes remain blocked after expiry.

create or replace function app_private.enforce_business_subscription_write_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_old_business_id uuid;
  v_new_business_id uuid;
begin
  if tg_op <> 'INSERT' then
    v_old_business_id := nullif(to_jsonb(old)->>'business_id','')::uuid;
  end if;
  if tg_op <> 'DELETE' then
    v_new_business_id := nullif(to_jsonb(new)->>'business_id','')::uuid;
  end if;

  -- Existing deliveries may still be marked shipped or delivered by the
  -- permission-checked update_delivery_status RPC. The transaction-local flag
  -- is set only inside that SECURITY DEFINER function after role, transition,
  -- customer PIN and cash-on-delivery validation have passed. No other order fields
  -- may change through this exception.
  if tg_table_name = 'online_store_orders'
     and tg_op = 'UPDATE'
     and current_setting('klt.allow_delivery_order_status_update', true) = 'on'
     and (to_jsonb(new) - 'order_status' - 'updated_at')
         = (to_jsonb(old) - 'order_status' - 'updated_at')
     and new.order_status in ('shipped','delivered') then
    return new;
  end if;

  if v_old_business_id is not null
     and not app_private.business_subscription_allows_writes(v_old_business_id) then
    raise exception using
      errcode='55000',
      message='This workspace is in billing read-only mode because its subscription is not active.',
      detail='Existing records remain available for viewing and export. Subscription payment submission, payment verification and completion of already accepted deliveries remain available.',
      hint='Open Plans & Billing to review the invoice, submit payment details, or contact the platform administrator.';
  end if;

  if v_new_business_id is not null
     and v_new_business_id is distinct from v_old_business_id
     and not app_private.business_subscription_allows_writes(v_new_business_id) then
    raise exception using
      errcode='55000',
      message='This workspace is in billing read-only mode because its subscription is not active.',
      detail='Existing records remain available for viewing and export. Subscription payment submission, payment verification and completion of already accepted deliveries remain available.',
      hint='Open Plans & Billing to review the invoice, submit payment details, or contact the platform administrator.';
  end if;

  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

create or replace function public.update_delivery_status(
  p_delivery_id uuid,
  p_new_status text,
  p_event_note text default null,
  p_cash_collected numeric default null,
  p_delivery_pin text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_job public.delivery_jobs%rowtype;
  v_next text := lower(trim(coalesce(p_new_status,'')));
  v_order_status text;
  v_cash numeric(14,2);
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;

  select * into v_job
  from public.delivery_jobs
  where id=p_delivery_id
  for update;

  if not found then
    raise exception 'Delivery job not found.';
  end if;

  if not public.has_business_role(
    v_job.business_id,
    array['owner','admin','manager','cashier']::public.business_role[]
  ) then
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

  if v_next='delivered'
     and (p_delivery_pin is null or p_delivery_pin<>v_job.delivery_pin) then
    raise exception 'A valid customer delivery PIN is required.';
  end if;

  v_cash:=coalesce(p_cash_collected,v_job.cash_collected);
  if v_cash<0 or v_cash>v_job.cash_on_delivery then
    raise exception 'Cash collected must be between zero and the confirmed cash-on-delivery amount.';
  end if;

  if v_next='delivered'
     and v_job.cash_on_delivery>0
     and p_cash_collected is null then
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

  if v_next='in_transit' then
    v_order_status:='shipped';
  elsif v_next='delivered' then
    v_order_status:='delivered';
  end if;

  if v_order_status is not null then
    perform set_config('klt.allow_delivery_order_status_update','on',true);
    update public.online_store_orders
    set order_status=v_order_status,updated_at=now()
    where id=v_job.order_id
      and business_id=v_job.business_id
      and order_status not in ('cancelled','refunded');
    perform set_config('klt.allow_delivery_order_status_update','off',true);
  end if;

  return jsonb_build_object(
    'status','success',
    'delivery_status',v_next,
    'order_status',v_order_status
  );
end;
$function$;

revoke all on function public.update_delivery_status(uuid,text,text,numeric,text) from public,anon;
grant execute on function public.update_delivery_status(uuid,text,text,numeric,text) to authenticated;
