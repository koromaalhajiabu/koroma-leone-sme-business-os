-- Storefront acceptance gap fix: duplicate checkout prevention.
-- Problem: submit_public_store_order_v3 has no idempotency protection. On an
-- unreliable mobile connection (common for Sierra Leone shoppers), a request
-- can succeed server-side while the success response is lost in transit. The
-- storefront JS then shows an error and re-enables the "Place order" button,
-- and a customer who retries creates a second, duplicate order and is billed
-- a second delivery fee.
--
-- Fix: add a client-supplied idempotency key, enforced with a partial unique
-- index per business, mirroring the existing pattern already used for
-- municipal_revenue_payments (see 20261207180149_municipal_payment_idempotency.sql).
-- A retried submission with the same key returns the original order instead
-- of creating a duplicate.

alter table public.online_store_orders
  add column if not exists idempotency_key text;

create unique index if not exists online_store_orders_idempotency_uidx
  on public.online_store_orders(business_id, idempotency_key)
  where idempotency_key is not null;

-- Replace v3 with a version that accepts an optional idempotency key.
-- Dropped and recreated (rather than CREATE OR REPLACE) because adding a
-- parameter changes the function's argument signature.
drop function if exists public.submit_public_store_order_v3(
  text,text,text,text,jsonb,text,text,text,text,text,text
);

create or replace function public.submit_public_store_order_v3(
  p_slug text,p_customer_name text,p_customer_phone text,p_delivery_address text,p_items jsonb,
  p_customer_email text default null,p_customer_notes text default null,
  p_fulfilment_method text default 'delivery',p_payment_method text default 'cash_on_delivery',
  p_payment_reference text default null,p_coupon_code text default null,
  p_idempotency_key text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_store public.online_storefronts%rowtype; v_coupon public.online_store_coupons%rowtype;
  v_business_currency text; v_order_id uuid; v_order_number text; v_item jsonb;
  v_product_id uuid; v_product_name text; v_product_sku text; v_quantity numeric(14,3);
  v_unit_price numeric(14,2); v_line_total numeric(14,2);
  v_subtotal numeric(14,2):=0; v_delivery_fee numeric(14,2):=0;
  v_discount numeric(14,2):=0; v_total numeric(14,2):=0; v_coupon_code text;
  v_idempotency_key text; v_existing public.online_store_orders%rowtype;
begin
  if coalesce(length(trim(p_customer_name)),0)<2 then raise exception 'Please provide your name.'; end if;
  if coalesce(length(trim(p_customer_phone)),0)<5 then raise exception 'Please provide a valid contact number.'; end if;
  if coalesce(p_fulfilment_method,'') not in ('delivery','pickup') then raise exception 'Choose delivery or store pickup.'; end if;
  if coalesce(p_payment_method,'') not in ('cash_on_delivery','cash_on_pickup','bank_transfer','mobile_money') then raise exception 'Choose an available payment method.'; end if;
  if p_fulfilment_method='delivery' and coalesce(length(trim(p_delivery_address)),0)<5 then raise exception 'Enter a delivery address or choose store pickup.'; end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Your shopping basket is empty.'; end if;
  if jsonb_array_length(p_items)>100 then raise exception 'Too many items in one order.'; end if;
  select * into v_store from public.online_storefronts sf
  where sf.slug=lower(trim(p_slug)) and sf.is_published=true and sf.accepts_orders=true for share;
  if not found then raise exception 'This store is not currently accepting orders.'; end if;

  v_idempotency_key:=nullif(left(trim(coalesce(p_idempotency_key,'')),100),'');
  if v_idempotency_key is not null then
    select * into v_existing from public.online_store_orders o
    where o.business_id=v_store.business_id and o.idempotency_key=v_idempotency_key limit 1;
    if found then
      return jsonb_build_object(
        'status','success','message','Your order has been received.','order_id',v_existing.id,
        'order_number',v_existing.order_number,'subtotal',v_existing.subtotal,'delivery_fee',v_existing.delivery_fee,
        'discount',v_existing.discount,'total_amount',v_existing.total_amount,'coupon_code',v_existing.coupon_code,
        'currency_code',v_existing.currency_code,'payment_status',v_existing.payment_status,'duplicate_suppressed',true
      );
    end if;
  end if;

  if not (p_payment_method=any(v_store.payment_methods)) then raise exception 'That payment method is not enabled by this store.'; end if;
  if p_fulfilment_method='delivery' and not v_store.delivery_enabled then raise exception 'This store is not currently offering delivery.'; end if;
  if p_fulfilment_method='pickup' and not v_store.pickup_enabled then raise exception 'This store is not currently offering pickup.'; end if;
  if p_payment_method='cash_on_pickup' and p_fulfilment_method<>'pickup' then raise exception 'Cash on pickup is only available for store pickup.'; end if;
  if p_payment_method='cash_on_delivery' and p_fulfilment_method<>'delivery' then raise exception 'Cash on delivery is only available for delivery orders.'; end if;
  select coalesce(nullif(b.currency_code,''),'SLE') into v_business_currency from public.businesses b where b.id=v_store.business_id;
  v_delivery_fee:=case when p_fulfilment_method='delivery' then v_store.delivery_fee else 0 end;
  for v_item in select value from jsonb_array_elements(p_items) loop
    begin
      v_product_id:=(v_item->>'product_id')::uuid; v_quantity:=(v_item->>'quantity')::numeric;
    exception when others then raise exception 'An order item contains invalid product or quantity information.'; end;
    if v_product_id is null or v_quantity is null or v_quantity<=0 or v_quantity>1000 then
      raise exception 'Every item must have a valid product and a quantity between 0 and 1000.';
    end if;
    select p.name,p.sku,round(coalesce(osp.online_price,p.selling_price),2) into v_product_name,v_product_sku,v_unit_price
    from public.online_store_products osp join public.products p on p.id=osp.product_id and p.business_id=osp.business_id
    where osp.business_id=v_store.business_id and osp.product_id=v_product_id
      and osp.is_published=true and p.is_active=true and p.deleted_at is null;
    if v_product_name is null then raise exception 'A product in your basket is no longer available.'; end if;
    v_line_total:=round(v_quantity*v_unit_price,2); v_subtotal:=v_subtotal+v_line_total;
  end loop;
  v_subtotal:=round(v_subtotal,2);
  if v_subtotal<v_store.minimum_order_amount then
    raise exception 'This store requires a minimum order of % %.',to_char(v_store.minimum_order_amount,'FM999,999,990.00'),v_business_currency;
  end if;
  v_coupon_code:=nullif(upper(trim(coalesce(p_coupon_code,''))),'');
  if v_coupon_code is not null then
    select * into v_coupon from public.online_store_coupons c
    where c.business_id=v_store.business_id and c.code=v_coupon_code and c.is_active=true
      and (c.starts_at is null or c.starts_at<=now()) and (c.ends_at is null or c.ends_at>now())
      and (c.usage_limit is null or c.usage_count<c.usage_limit) for update;
    if not found then raise exception 'This coupon is invalid, expired or no longer available.'; end if;
    if v_subtotal<v_coupon.minimum_order_amount then raise exception 'Your basket does not meet this coupon minimum order.'; end if;
    v_discount:=case when v_coupon.discount_type='percentage' then round(v_subtotal*v_coupon.discount_value/100,2) else least(v_subtotal,v_coupon.discount_value) end;
    v_discount:=least(v_subtotal,v_discount);
  end if;
  v_total:=greatest(0,v_subtotal+v_delivery_fee-v_discount);
  v_order_number:='WEB-'||to_char(clock_timestamp(),'YYMMDDHH24MISS')||'-'||upper(substr(gen_random_uuid()::text,1,6));
  begin
    insert into public.online_store_orders(
      business_id,customer_name,customer_email,customer_phone,delivery_address,order_number,
      order_status,payment_status,payment_method,subtotal,delivery_fee,discount,total_amount,
      customer_notes,fulfilment_method,customer_payment_reference,currency_code,coupon_code,coupon_id,
      idempotency_key
    ) values (
      v_store.business_id,trim(p_customer_name),nullif(trim(coalesce(p_customer_email,'')),''),
      trim(p_customer_phone),case when p_fulfilment_method='delivery' then nullif(trim(coalesce(p_delivery_address,'')),'') else null end,
      v_order_number,'pending',case when nullif(trim(coalesce(p_payment_reference,'')),'') is not null then 'pending' else 'unpaid' end,
      p_payment_method,v_subtotal,v_delivery_fee,v_discount,v_total,nullif(trim(coalesce(p_customer_notes,'')),''),
      p_fulfilment_method,nullif(left(trim(coalesce(p_payment_reference,'')),160),''),v_business_currency,v_coupon_code,v_coupon.id,
      v_idempotency_key
    ) returning id into v_order_id;
  exception when unique_violation then
    -- Lost a race with a concurrent retry of the same key: return the
    -- row the other request just inserted instead of erroring out.
    select * into v_existing from public.online_store_orders o
    where o.business_id=v_store.business_id and o.idempotency_key=v_idempotency_key limit 1;
    if found then
      return jsonb_build_object(
        'status','success','message','Your order has been received.','order_id',v_existing.id,
        'order_number',v_existing.order_number,'subtotal',v_existing.subtotal,'delivery_fee',v_existing.delivery_fee,
        'discount',v_existing.discount,'total_amount',v_existing.total_amount,'coupon_code',v_existing.coupon_code,
        'currency_code',v_existing.currency_code,'payment_status',v_existing.payment_status,'duplicate_suppressed',true
      );
    end if;
    raise;
  end;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_product_id:=(v_item->>'product_id')::uuid; v_quantity:=(v_item->>'quantity')::numeric;
    select p.name,p.sku,round(coalesce(osp.online_price,p.selling_price),2) into v_product_name,v_product_sku,v_unit_price
    from public.online_store_products osp join public.products p on p.id=osp.product_id and p.business_id=osp.business_id
    where osp.business_id=v_store.business_id and osp.product_id=v_product_id
      and osp.is_published=true and p.is_active=true and p.deleted_at is null;
    v_line_total:=round(v_quantity*v_unit_price,2);
    insert into public.online_store_order_items(order_id,business_id,product_id,product_name,product_sku,quantity,unit_price,discount,line_total)
    values(v_order_id,v_store.business_id,v_product_id,v_product_name,v_product_sku,v_quantity,v_unit_price,0,v_line_total);
  end loop;
  if v_coupon.id is not null then
    update public.online_store_coupons set usage_count=usage_count+1,updated_at=now() where id=v_coupon.id;
  end if;
  return jsonb_build_object(
    'status','success','message','Your order has been received.','order_id',v_order_id,
    'order_number',v_order_number,'subtotal',v_subtotal,'delivery_fee',v_delivery_fee,
    'discount',v_discount,'total_amount',v_total,'coupon_code',v_coupon_code,
    'currency_code',v_business_currency,
    'payment_status',case when nullif(trim(coalesce(p_payment_reference,'')),'') is not null then 'pending' else 'unpaid' end,
    'duplicate_suppressed',false
  );
end;
$function$;

revoke all on function public.submit_public_store_order_v3(
  text,text,text,text,jsonb,text,text,text,text,text,text,text
) from public;
grant execute on function public.submit_public_store_order_v3(
  text,text,text,text,jsonb,text,text,text,text,text,text,text
) to anon, authenticated;

notify pgrst, 'reload schema';
