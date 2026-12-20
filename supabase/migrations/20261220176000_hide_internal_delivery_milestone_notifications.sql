create or replace function public.notify_website_sales_event()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_order public.website_sales_orders%rowtype;
  v_title text;
  v_body text;
  v_category text:='service';
  v_page text:='customer-checkout';
begin
  select * into v_order from public.website_sales_orders where id=new.order_id;
  if not found then return new; end if;

  -- Internal milestones are not customer-facing and must not generate customer alerts.
  if new.event_type='delivery_milestone_updated'
     and coalesce((new.details->>'customer_visible')::boolean,false) is false then
    return new;
  end if;

  case new.event_type
    when 'customer_order_requested' then
      v_title:='New customer service order';
      v_body:='A customer submitted order '||v_order.order_number||' for '||v_order.product_name||'. Review the request and confirm a quotation.';
    when 'customer_payment_submitted' then
      v_title:='Customer payment submitted';
      v_body:='Payment evidence for order '||v_order.order_number||' has been submitted and is awaiting manual review.';
      v_category:='payment';
      v_page:='billing';
    when 'customer_quote_confirmed' then
      v_title:='Your quotation is ready';
      v_body:='Your quotation for order '||v_order.order_number||' is confirmed at '||v_order.currency_code||' '||to_char(v_order.amount_due,'FM999G999G990D00')||'. '||coalesce(nullif(v_order.quote_notes,''),'Sign in to view your order and payment instructions.');
      v_category:='payment';
    when 'payment_verified' then
      v_title:='Payment verified';
      v_body:='Your payment for order '||v_order.order_number||' has been verified. Your balance is '||v_order.currency_code||' '||to_char(greatest(v_order.amount_due-v_order.amount_paid,0),'FM999G999G990D00')||'.';
      v_category:='payment';
    when 'payment_rejected' then
      v_title:='Payment needs attention';
      v_body:='Your payment reference for order '||v_order.order_number||' was not accepted. Sign in to review the reason and contact Koroma Leone Tech if you need help.';
      v_category:='payment';
    when 'order_status_changed' then
      v_title:='Service order status updated';
      v_body:='Order '||v_order.order_number||' is now '||replace(v_order.order_status,'_',' ')||'. Sign in to view the latest service progress.';
    when 'delivery_milestone_updated' then
      v_title:='Service delivery progress updated';
      v_body:='A customer-visible delivery milestone for order '||v_order.order_number||' has been updated. Sign in to review your project progress.';
    when 'customer_delivery_confirmed' then
      v_title:='Customer confirmed service delivery';
      v_body:='The customer confirmed delivery for order '||v_order.order_number||'. Rating: '||coalesce(new.details->>'rating','not provided')||'.';
    else
      return new;
  end case;

  if new.event_type in ('customer_order_requested','customer_payment_submitted','customer_delivery_confirmed') then
    insert into public.business_notifications(
      recipient_user_id,business_id,category,title,body,action_page,dedupe_key
    )
    select u.id,null,v_category,v_title,v_body,v_page,'klt-sales-event:'||new.id::text||':'||u.id::text
    from public.platform_developer_emails d
    join auth.users u on lower(u.email)=lower(d.email)
    on conflict(dedupe_key) do nothing;
  else
    if v_order.customer_user_id is not null then
      insert into public.business_notifications(
        recipient_user_id,business_id,category,title,body,action_page,dedupe_key
      ) values(
        v_order.customer_user_id,null,v_category,v_title,v_body,v_page,
        'klt-sales-event:'||new.id::text||':'||v_order.customer_user_id::text
      ) on conflict(dedupe_key) do nothing;
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function public.notify_website_sales_event() from public,anon,authenticated;
