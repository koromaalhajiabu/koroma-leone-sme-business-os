-- Queue customer emails for delivery creation, rider assignment and delivery progress.
begin;

create or replace function public.queue_online_store_delivery_customer_email()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_order public.online_store_orders%rowtype;
  v_event_key text;
  v_title text;
  v_body text;
  v_tracking_url text;
begin
  if tg_op='INSERT' then
    v_event_key:='dispatch_created';
    v_title:='Your order is ready for delivery';
    v_body:='Delivery arrangements have been created for order '||
      (select o.order_number from public.online_store_orders o where o.id=new.order_id and o.business_id=new.business_id)||
      '. Tracking reference: '||new.tracking_code||'.';
  elsif new.rider_id is distinct from old.rider_id and new.rider_id is not null then
    v_event_key:='rider_assigned';
    v_title:='A delivery rider has been assigned';
    v_body:='A delivery rider has been assigned to your order. Tracking reference: '||new.tracking_code||'.';
  elsif new.delivery_status is distinct from old.delivery_status then
    if new.delivery_status='delivered' then
      -- The online-order status trigger sends the final delivered notification.
      return new;
    end if;
    v_event_key:='delivery_'||new.delivery_status;
    v_title:='Delivery update for your order';
    v_body:='Your delivery is now '||replace(new.delivery_status,'_',' ')||
      '. Tracking reference: '||new.tracking_code||'.';
  else
    return new;
  end if;

  select * into v_order
  from public.online_store_orders o
  where o.id=new.order_id and o.business_id=new.business_id;

  if not found or nullif(trim(coalesce(v_order.customer_email,'')),'') is null then
    return new;
  end if;

  v_tracking_url:='https://koromaalhajiabu.github.io/koroma-leone-sme-business-os/delivery-tracking.html?code='||new.tracking_code;
  v_body:=v_body||E'\n\nTrack your delivery: '||v_tracking_url;

  insert into public.online_store_customer_notification_queue(
    business_id,order_id,event_key,destination_email,message_title,message_body
  ) values (
    new.business_id,new.order_id,
    'delivery_'||new.id::text||'_'||v_event_key,
    v_order.customer_email,left(v_title,180),left(v_body,2000)
  )
  on conflict(order_id,event_key) do nothing;

  return new;
end;
$function$;

revoke all on function public.queue_online_store_delivery_customer_email() from public,anon,authenticated;
drop trigger if exists online_store_delivery_customer_email on public.delivery_jobs;
create trigger online_store_delivery_customer_email
after insert or update of delivery_status,rider_id on public.delivery_jobs
for each row execute function public.queue_online_store_delivery_customer_email();

commit;
