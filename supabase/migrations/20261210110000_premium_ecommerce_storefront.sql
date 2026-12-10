-- Koroma Leone Tech SME Business OS: premium commerce upgrade.
-- Adds merchant-controlled storefront presentation, delivery/pickup, manual payments,
-- product imagery and richer public order capture. No payment gateway is implied.

alter table public.online_storefronts
  add column if not exists tagline text,
  add column if not exists announcement text,
  add column if not exists logo_url text,
  add column if not exists cover_image_url text,
  add column if not exists accent_color text not null default '#087a43',
  add column if not exists delivery_enabled boolean not null default true,
  add column if not exists pickup_enabled boolean not null default true,
  add column if not exists delivery_fee numeric(14,2) not null default 0,
  add column if not exists minimum_order_amount numeric(14,2) not null default 0,
  add column if not exists payment_methods text[] not null default array['cash_on_delivery','cash_on_pickup']::text[];
  add column if not exists payment_instructions text;

alter table public.online_storefronts alter column payment_methods set default array['cash_on_delivery','cash_on_pickup']::text[];

alter table public.online_store_products
  add column if not exists image_url text,
  add column if not exists image_alt text,
  add column if not exists is_featured boolean not null default false,
  add column if not exists sort_order integer not null default 100;

alter table public.online_store_orders
  add column if not exists fulfilment_method text not null default 'delivery',
  add column if not exists customer_payment_reference text,
  add column if not exists currency_code text not null default 'SLE';

alter table public.online_storefronts
  drop constraint if exists online_storefronts_delivery_fee_check,
  add constraint online_storefronts_delivery_fee_check check (delivery_fee >= 0),
  drop constraint if exists online_storefronts_minimum_order_check,
  add constraint online_storefronts_minimum_order_check check (minimum_order_amount >= 0),
  drop constraint if exists online_storefronts_payment_methods_check,
  add constraint online_storefronts_payment_methods_check check (
    cardinality(payment_methods) > 0
    and payment_methods <@ array['cash_on_delivery','cash_on_pickup','bank_transfer','mobile_money']::text[]
  ),
  drop constraint if exists online_storefronts_accent_color_check,
  add constraint online_storefronts_accent_color_check check (accent_color ~ '^#[0-9A-Fa-f]{6}$');

alter table public.online_store_orders
  drop constraint if exists online_store_orders_fulfilment_method_check,
  add constraint online_store_orders_fulfilment_method_check
    check (fulfilment_method in ('delivery','pickup'));

create index if not exists online_store_products_public_order_idx
  on public.online_store_products (business_id, is_published, is_featured desc, sort_order, created_at);

CREATE OR REPLACE FUNCTION public.get_public_storefront(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'storefront', jsonb_build_object(
      'slug', sf.slug,
      'display_name', sf.display_name,
      'description', sf.description,
      'tagline', sf.tagline,
      'announcement', sf.announcement,
      'logo_url', sf.logo_url,
      'cover_image_url', sf.cover_image_url,
      'accent_color', sf.accent_color,
      'contact_phone', sf.contact_phone,
      'contact_email', sf.contact_email,
      'is_published', sf.is_published,
      'accepts_orders', sf.accepts_orders,
      'delivery_enabled', sf.delivery_enabled,
      'pickup_enabled', sf.pickup_enabled,
      'delivery_fee', sf.delivery_fee,
      'minimum_order_amount', sf.minimum_order_amount,
      'payment_methods', to_jsonb(sf.payment_methods),
      'payment_instructions', sf.payment_instructions,
      'currency_code', coalesce(nullif(b.currency_code,''),'SLE')
    ),
    'products',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'product_id', p.id,
          'name', p.name,
          'sku', p.sku,
          'category', p.category,
          'unit', p.unit,
          'description', osp.description,
          'price', round(coalesce(osp.online_price,p.selling_price),2),
          'stock_available', coalesce((
            select sum(bi.quantity_on_hand)
            from public.branch_inventory bi
            join public.branches br
              on br.id=bi.branch_id and br.business_id=bi.business_id
            where bi.business_id=p.business_id
              and bi.product_id=p.id
              and br.is_active=true
          ),0),
          'image_url', osp.image_url,
          'image_alt', osp.image_alt,
          'is_featured', osp.is_featured,
          'sort_order', osp.sort_order
        )
        order by osp.is_featured desc, osp.sort_order asc, p.name asc
      )
      from public.online_store_products osp
      join public.products p
        on p.id=osp.product_id and p.business_id=osp.business_id
      where osp.business_id=sf.business_id
        and osp.is_published=true
        and p.is_active=true
        and p.deleted_at is null
    ),'[]'::jsonb)
  )
  into v_result
  from public.online_storefronts sf
  join public.businesses b on b.id=sf.business_id
  where sf.slug=lower(trim(p_slug))
    and sf.is_published=true;

  if v_result is null then
    return jsonb_build_object('status','not_found','message','This storefront is unavailable.');
  end if;

  return jsonb_build_object('status','success') || v_result;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.submit_public_store_order_v2(p_slug text, p_customer_name text, p_customer_phone text, p_delivery_address text, p_items jsonb, p_customer_email text DEFAULT NULL::text, p_customer_notes text DEFAULT NULL::text, p_fulfilment_method text DEFAULT 'delivery'::text, p_payment_method text DEFAULT 'cash_on_delivery'::text, p_payment_reference text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_store public.online_storefronts%rowtype;
  v_business_currency text;
  v_order_id uuid;
  v_order_number text;
  v_item jsonb;
  v_product_id uuid;
  v_product_name text;
  v_product_sku text;
  v_quantity numeric(14,3);
  v_unit_price numeric(14,2);
  v_line_total numeric(14,2);
  v_subtotal numeric(14,2):=0;
  v_delivery_fee numeric(14,2):=0;
  v_item_count integer:=0;
begin
  if coalesce(length(trim(p_customer_name)),0)<2 then
    raise exception 'Please provide your name.';
  end if;
  if coalesce(length(trim(p_customer_phone)),0)<5 then
    raise exception 'Please provide a valid contact number.';
  end if;
  if coalesce(p_fulfilment_method,'') not in ('delivery','pickup') then
    raise exception 'Choose delivery or store pickup.';
  end if;
  if coalesce(p_payment_method,'') not in ('cash_on_delivery','cash_on_pickup','bank_transfer','mobile_money') then
    raise exception 'Choose an available payment method.';
  end if;
  if p_fulfilment_method='delivery' and coalesce(length(trim(p_delivery_address)),0)<5 then
    raise exception 'Enter a delivery address or choose store pickup.';
  end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then
    raise exception 'Your shopping basket is empty.';
  end if;
  if jsonb_array_length(p_items)>100 then
    raise exception 'Too many items in one order.';
  end if;

  select *
    into v_store
  from public.online_storefronts sf
  where sf.slug=lower(trim(p_slug))
    and sf.is_published=true
    and sf.accepts_orders=true
  for share;

  if not found then raise exception 'This store is not currently accepting orders.'; end if;

  if not (p_payment_method = any(v_store.payment_methods)) then
    raise exception 'That payment method is not enabled by this store.';
  end if;
  if p_fulfilment_method='delivery' and not v_store.delivery_enabled then
    raise exception 'This store is not currently offering delivery.';
  end if;
  if p_fulfilment_method='pickup' and not v_store.pickup_enabled then
    raise exception 'This store is not currently offering pickup.';
  end if;
  if p_payment_method='cash_on_pickup' and p_fulfilment_method<>'pickup' then
    raise exception 'Cash on pickup is only available for store pickup.';
  end if;
  if p_payment_method='cash_on_delivery' and p_fulfilment_method<>'delivery' then
    raise exception 'Cash on delivery is only available for delivery orders.';
  end if;

  select coalesce(nullif(b.currency_code,''),'SLE')
    into v_business_currency
  from public.businesses b
  where b.id=v_store.business_id;

  v_delivery_fee:=case when p_fulfilment_method='delivery' then v_store.delivery_fee else 0 end;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    begin
      v_product_id:=(v_item->>'product_id')::uuid;
      v_quantity:=(v_item->>'quantity')::numeric;
    exception when others then
      raise exception 'An order item contains invalid product or quantity information.';
    end;

    if v_product_id is null or v_quantity is null or v_quantity<=0 or v_quantity>1000 then
      raise exception 'Every item must have a valid product and a quantity between 0 and 1000.';
    end if;

    select p.name,p.sku,round(coalesce(osp.online_price,p.selling_price),2)
      into v_product_name,v_product_sku,v_unit_price
    from public.online_store_products osp
    join public.products p on p.id=osp.product_id and p.business_id=osp.business_id
    where osp.business_id=v_store.business_id
      and osp.product_id=v_product_id
      and osp.is_published=true
      and p.is_active=true
      and p.deleted_at is null;

    if v_product_name is null then
      raise exception 'A product in your basket is no longer available.';
    end if;

    v_line_total:=round(v_quantity*v_unit_price,2);
    v_subtotal:=v_subtotal+v_line_total;
    v_item_count:=v_item_count+1;
  end loop;

  v_subtotal:=round(v_subtotal,2);
  if v_subtotal<v_store.minimum_order_amount then
    raise exception 'This store requires a minimum order of % %.',to_char(v_store.minimum_order_amount,'FM999,999,990.00'),v_business_currency;
  end if;

  v_order_number:='WEB-'||to_char(clock_timestamp(),'YYMMDDHH24MISS')||'-'||upper(substr(gen_random_uuid()::text,1,6));

  insert into public.online_store_orders(
    business_id,customer_name,customer_email,customer_phone,delivery_address,
    order_number,order_status,payment_status,payment_method,subtotal,
    delivery_fee,discount,total_amount,customer_notes,fulfilment_method,
    customer_payment_reference,currency_code
  )
  values(
    v_store.business_id,trim(p_customer_name),
    nullif(trim(coalesce(p_customer_email,'')),''),
    trim(p_customer_phone),
    case when p_fulfilment_method='delivery' then nullif(trim(coalesce(p_delivery_address,'')),'') else null end,
    v_order_number,'pending',
    case when nullif(trim(coalesce(p_payment_reference,'')),'') is not null then 'pending' else 'unpaid' end,
    p_payment_method,v_subtotal,v_delivery_fee,0,v_subtotal+v_delivery_fee,
    nullif(trim(coalesce(p_customer_notes,'')),''),
    p_fulfilment_method,
    nullif(left(trim(coalesce(p_payment_reference,'')),160),''),
    v_business_currency
  )
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_product_id:=(v_item->>'product_id')::uuid;
    v_quantity:=(v_item->>'quantity')::numeric;
    select p.name,p.sku,round(coalesce(osp.online_price,p.selling_price),2)
      into v_product_name,v_product_sku,v_unit_price
    from public.online_store_products osp
    join public.products p on p.id=osp.product_id and p.business_id=osp.business_id
    where osp.business_id=v_store.business_id
      and osp.product_id=v_product_id
      and osp.is_published=true
      and p.is_active=true
      and p.deleted_at is null;
    v_line_total:=round(v_quantity*v_unit_price,2);
    insert into public.online_store_order_items(
      order_id,business_id,product_id,product_name,product_sku,quantity,unit_price,discount,line_total
    )
    values(
      v_order_id,v_store.business_id,v_product_id,v_product_name,v_product_sku,
      v_quantity,v_unit_price,0,v_line_total
    );
  end loop;

  return jsonb_build_object(
    'status','success',
    'message','Your order has been received.',
    'order_id',v_order_id,
    'order_number',v_order_number,
    'subtotal',v_subtotal,
    'delivery_fee',v_delivery_fee,
    'total_amount',v_subtotal+v_delivery_fee,
    'currency_code',v_business_currency,
    'payment_status',case when nullif(trim(coalesce(p_payment_reference,'')),'') is not null then 'pending' else 'unpaid' end
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.update_online_store_order_payment(p_order_id uuid, p_new_status text, p_payment_reference text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_business_id uuid;
  v_current_status text;
begin
  if auth.uid() is null then raise exception 'Authentication required.'; end if;
  if p_new_status not in ('unpaid','pending','paid','failed') then
    raise exception 'Invalid payment status.';
  end if;

  select business_id,payment_status
    into v_business_id,v_current_status
  from public.online_store_orders
  where id=p_order_id
  for update;

  if not found then raise exception 'Order not found.'; end if;
  if not public.has_business_role(v_business_id,array['owner','admin','manager']::public.business_role[]) then
    raise exception 'Only a business owner, administrator or manager can update order payment status.';
  end if;
  if v_current_status in ('refunded','partially_refunded') then
    raise exception 'Refunded orders must be handled in the refund workflow.';
  end if;

  update public.online_store_orders
  set payment_status=p_new_status,
      customer_payment_reference=coalesce(nullif(left(trim(coalesce(p_payment_reference,'')),160),''),customer_payment_reference),
      updated_at=now()
  where id=p_order_id;

  return jsonb_build_object('status','success','order_id',p_order_id,'payment_status',p_new_status);
end;
$function$
;

revoke all on function public.get_public_storefront(text) from public;
grant execute on function public.get_public_storefront(text) to anon,authenticated,service_role;

revoke all on function public.submit_public_store_order_v2(text,text,text,text,jsonb,text,text,text,text,text) from public;
grant execute on function public.submit_public_store_order_v2(text,text,text,text,jsonb,text,text,text,text,text) to anon,authenticated;

revoke all on function public.update_online_store_order_payment(uuid,text,text) from public,anon;
grant execute on function public.update_online_store_order_payment(uuid,text,text) to authenticated;
