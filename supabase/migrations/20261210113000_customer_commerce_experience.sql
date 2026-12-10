-- Koroma Leone Tech SME OS: customer commerce experience.
create table if not exists public.online_store_coupons (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  code text not null,
  description text,
  discount_type text not null check (discount_type in ('percentage','fixed')),
  discount_value numeric(14,2) not null check (discount_value > 0),
  minimum_order_amount numeric(14,2) not null default 0 check (minimum_order_amount >= 0),
  starts_at timestamptz,
  ends_at timestamptz,
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  usage_count integer not null default 0 check (usage_count >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint online_store_coupon_code_normalized check (code = upper(trim(code))),
  constraint online_store_coupon_dates_valid check (starts_at is null or ends_at is null or ends_at > starts_at),
  constraint online_store_coupon_percent_valid check (discount_type <> 'percentage' or discount_value <= 100)
);
create unique index if not exists online_store_coupons_business_code_uidx on public.online_store_coupons (business_id, code);
create index if not exists online_store_coupons_active_lookup_idx on public.online_store_coupons (business_id, is_active, code);
alter table public.online_store_orders add column if not exists coupon_code text, add column if not exists coupon_id uuid references public.online_store_coupons(id) on delete set null;

alter table public.online_store_coupons enable row level security;
drop policy if exists "online_store_coupons_business_managers" on public.online_store_coupons;
create policy "online_store_coupons_business_managers" on public.online_store_coupons for all to authenticated
using (public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[]))
with check (public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[]));
grant select, insert, update, delete on public.online_store_coupons to authenticated;
revoke all on public.online_store_coupons from anon;

create table if not exists public.online_store_reviews (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  order_id uuid not null references public.online_store_orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  customer_name text not null,
  rating smallint not null check (rating between 1 and 5),
  review_text text not null check (length(trim(review_text)) between 5 and 1200),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, product_id)
);
create index if not exists online_store_reviews_public_idx on public.online_store_reviews (business_id, product_id, status, created_at desc);
alter table public.online_store_reviews enable row level security;
drop policy if exists "online_store_reviews_manager_read" on public.online_store_reviews;
create policy "online_store_reviews_manager_read" on public.online_store_reviews for select to authenticated
using (public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[]));
drop policy if exists "online_store_reviews_manager_update" on public.online_store_reviews;
create policy "online_store_reviews_manager_update" on public.online_store_reviews for update to authenticated
using (public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[]))
with check (public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[]));
grant select, update on public.online_store_reviews to authenticated;
revoke all on public.online_store_reviews from anon;

create or replace function public.get_public_storefront(p_slug text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_result jsonb;
begin
  select jsonb_build_object(
    'storefront',jsonb_build_object(
      'slug',sf.slug,'display_name',sf.display_name,'description',sf.description,
      'tagline',sf.tagline,'announcement',sf.announcement,'logo_url',sf.logo_url,
      'cover_image_url',sf.cover_image_url,'accent_color',sf.accent_color,
      'contact_phone',sf.contact_phone,'contact_email',sf.contact_email,
      'is_published',sf.is_published,'accepts_orders',sf.accepts_orders,
      'delivery_enabled',sf.delivery_enabled,'pickup_enabled',sf.pickup_enabled,
      'delivery_fee',sf.delivery_fee,'minimum_order_amount',sf.minimum_order_amount,
      'payment_methods',to_jsonb(sf.payment_methods),'payment_instructions',sf.payment_instructions,
      'currency_code',coalesce(nullif(b.currency_code,''),'SLE')
    ),
    'products',coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_id',p.id,'name',p.name,'sku',p.sku,'barcode',p.barcode,
        'category',p.category,'unit',p.unit,'description',osp.description,
        'price',round(coalesce(osp.online_price,p.selling_price),2),
        'stock_available',coalesce((
          select sum(bi.quantity_on_hand) from public.branch_inventory bi
          join public.branches br on br.id=bi.branch_id and br.business_id=bi.business_id
          where bi.business_id=p.business_id and bi.product_id=p.id and br.is_active=true
        ),0),
        'image_url',osp.image_url,'image_alt',osp.image_alt,
        'is_featured',osp.is_featured,'sort_order',osp.sort_order,
        'rating_average',coalesce((
          select round(avg(r.rating)::numeric,1) from public.online_store_reviews r
          where r.business_id=p.business_id and r.product_id=p.id and r.status='approved'
        ),0),
        'review_count',(
          select count(*)::integer from public.online_store_reviews r
          where r.business_id=p.business_id and r.product_id=p.id and r.status='approved'
        )
      ) order by osp.is_featured desc,osp.sort_order asc,p.name asc)
      from public.online_store_products osp join public.products p
        on p.id=osp.product_id and p.business_id=osp.business_id
      where osp.business_id=sf.business_id and osp.is_published=true
        and p.is_active=true and p.deleted_at is null
    ),'[]'::jsonb)
  ) into v_result
  from public.online_storefronts sf join public.businesses b on b.id=sf.business_id
  where sf.slug=lower(trim(p_slug)) and sf.is_published=true;
  if v_result is null then return jsonb_build_object('status','not_found','message','This storefront is unavailable.'); end if;
  return jsonb_build_object('status','success') || v_result;
end;
$function$;
revoke all on function public.get_public_storefront(text) from public;
grant execute on function public.get_public_storefront(text) to anon, authenticated;

create or replace function public.get_public_store_coupon(p_slug text,p_code text,p_subtotal numeric)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_coupon public.online_store_coupons%rowtype; v_business_id uuid; v_discount numeric(14,2);
begin
  if coalesce(length(trim(p_code)),0)<3 or coalesce(p_subtotal,0)<=0 then
    return jsonb_build_object('status','invalid','message','Enter a valid coupon code and basket.');
  end if;
  select sf.business_id into v_business_id from public.online_storefronts sf
  where sf.slug=lower(trim(p_slug)) and sf.is_published=true and sf.accepts_orders=true;
  if v_business_id is null then return jsonb_build_object('status','invalid','message','This store is unavailable.'); end if;
  select * into v_coupon from public.online_store_coupons c
  where c.business_id=v_business_id and c.code=upper(trim(p_code)) and c.is_active=true
    and (c.starts_at is null or c.starts_at<=now()) and (c.ends_at is null or c.ends_at>now())
    and (c.usage_limit is null or c.usage_count<c.usage_limit);
  if not found then return jsonb_build_object('status','invalid','message','This coupon is invalid, expired or no longer available.'); end if;
  if p_subtotal<v_coupon.minimum_order_amount then
    return jsonb_build_object('status','invalid','message','This coupon requires a minimum basket of '||v_coupon.minimum_order_amount::text||'.');
  end if;
  v_discount:=case when v_coupon.discount_type='percentage' then round(p_subtotal*v_coupon.discount_value/100,2) else least(p_subtotal,v_coupon.discount_value) end;
  return jsonb_build_object('status','success','code',v_coupon.code,'description',v_coupon.description,'discount_amount',least(p_subtotal,v_discount));
end;
$function$;
revoke all on function public.get_public_store_coupon(text,text,numeric) from public;
grant execute on function public.get_public_store_coupon(text,text,numeric) to anon, authenticated;

create or replace function public.submit_public_store_order_v3(
  p_slug text,p_customer_name text,p_customer_phone text,p_delivery_address text,p_items jsonb,
  p_customer_email text default null,p_customer_notes text default null,
  p_fulfilment_method text default 'delivery',p_payment_method text default 'cash_on_delivery',
  p_payment_reference text default null,p_coupon_code text default null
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
  insert into public.online_store_orders(
    business_id,customer_name,customer_email,customer_phone,delivery_address,order_number,
    order_status,payment_status,payment_method,subtotal,delivery_fee,discount,total_amount,
    customer_notes,fulfilment_method,customer_payment_reference,currency_code,coupon_code,coupon_id
  ) values (
    v_store.business_id,trim(p_customer_name),nullif(trim(coalesce(p_customer_email,'')),''),
    trim(p_customer_phone),case when p_fulfilment_method='delivery' then nullif(trim(coalesce(p_delivery_address,'')),'') else null end,
    v_order_number,'pending',case when nullif(trim(coalesce(p_payment_reference,'')),'') is not null then 'pending' else 'unpaid' end,
    p_payment_method,v_subtotal,v_delivery_fee,v_discount,v_total,nullif(trim(coalesce(p_customer_notes,'')),''),
    p_fulfilment_method,nullif(left(trim(coalesce(p_payment_reference,'')),160),''),v_business_currency,v_coupon_code,v_coupon.id
  ) returning id into v_order_id;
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
    'payment_status',case when nullif(trim(coalesce(p_payment_reference,'')),'') is not null then 'pending' else 'unpaid' end
  );
end;
$function$;
revoke all on function public.submit_public_store_order_v3(text,text,text,text,jsonb,text,text,text,text,text,text) from public;
grant execute on function public.submit_public_store_order_v3(text,text,text,text,jsonb,text,text,text,text,text,text) to anon, authenticated;

create or replace function public.get_public_store_order_status(p_slug text,p_order_number text,p_customer_phone text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_business_id uuid; v_order public.online_store_orders%rowtype;
begin
  select sf.business_id into v_business_id from public.online_storefronts sf
  where sf.slug=lower(trim(p_slug)) and sf.is_published=true;
  if v_business_id is null then return jsonb_build_object('status','not_found','message','Store not found.'); end if;
  select * into v_order from public.online_store_orders o
  where o.business_id=v_business_id and upper(o.order_number)=upper(trim(p_order_number))
    and regexp_replace(coalesce(o.customer_phone,''),'[^0-9]','','g')=regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')
  limit 1;
  if not found or length(regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g'))<5 then
    return jsonb_build_object('status','not_found','message','We could not match that order number and phone number.');
  end if;
  return jsonb_build_object(
    'status','success',
    'order',jsonb_build_object('order_number',v_order.order_number,'order_status',v_order.order_status,
      'payment_status',v_order.payment_status,'fulfilment_method',v_order.fulfilment_method,
      'payment_method',v_order.payment_method,'subtotal',v_order.subtotal,'delivery_fee',v_order.delivery_fee,
      'discount',v_order.discount,'total_amount',v_order.total_amount,'currency_code',v_order.currency_code,
      'created_at',v_order.created_at,'updated_at',v_order.updated_at),
    'items',coalesce((select jsonb_agg(jsonb_build_object('product_name',oi.product_name,'quantity',oi.quantity,
      'unit_price',oi.unit_price,'line_total',oi.line_total) order by oi.created_at)
      from public.online_store_order_items oi where oi.order_id=v_order.id),'[]'::jsonb)
  );
end;
$function$;
revoke all on function public.get_public_store_order_status(text,text,text) from public;
grant execute on function public.get_public_store_order_status(text,text,text) to anon, authenticated;

create or replace function public.submit_public_store_review(
  p_slug text,p_order_number text,p_customer_phone text,p_product_id uuid,p_rating integer,p_review_text text
)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_order public.online_store_orders%rowtype; v_product_name text;
begin
  if p_rating is null or p_rating<1 or p_rating>5 then raise exception 'Choose a rating from 1 to 5 stars.'; end if;
  if coalesce(length(trim(p_review_text)),0)<5 or length(trim(p_review_text))>1200 then
    raise exception 'Write a review between 5 and 1,200 characters.';
  end if;
  select o.* into v_order from public.online_store_orders o
  join public.online_storefronts sf on sf.business_id=o.business_id
  where sf.slug=lower(trim(p_slug)) and sf.is_published=true
    and upper(o.order_number)=upper(trim(p_order_number))
    and regexp_replace(coalesce(o.customer_phone,''),'[^0-9]','','g')=regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')
    and (o.payment_status='paid' or o.fulfilled_sale_id is not null) limit 1;
  if not found then raise exception 'A verified paid or fulfilled order is required to submit a review.'; end if;
  select p.name into v_product_name from public.products p
  join public.online_store_order_items oi on oi.product_id=p.id and oi.order_id=v_order.id
  where p.id=p_product_id and p.business_id=v_order.business_id;
  if v_product_name is null then raise exception 'That product is not part of the verified order.'; end if;
  insert into public.online_store_reviews(business_id,order_id,product_id,customer_name,rating,review_text,status)
  values(v_order.business_id,v_order.id,p_product_id,trim(v_order.customer_name),p_rating,trim(p_review_text),'pending')
  on conflict(order_id,product_id) do update
  set customer_name=excluded.customer_name,rating=excluded.rating,review_text=excluded.review_text,status='pending',updated_at=now();
  return jsonb_build_object('status','success','message','Review submitted for store moderation.');
end;
$function$;
revoke all on function public.submit_public_store_review(text,text,text,uuid,integer,text) from public;
grant execute on function public.submit_public_store_review(text,text,text,uuid,integer,text) to anon, authenticated;

create or replace function public.get_public_store_reviews(p_slug text,p_product_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_business_id uuid; v_result jsonb;
begin
  select sf.business_id into v_business_id from public.online_storefronts sf
  join public.online_store_products osp on osp.business_id=sf.business_id
  join public.products p on p.id=osp.product_id and p.business_id=osp.business_id
  where sf.slug=lower(trim(p_slug)) and sf.is_published=true and osp.is_published=true
    and p.id=p_product_id and p.is_active=true and p.deleted_at is null;
  if v_business_id is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(jsonb_build_object('customer_name',split_part(r.customer_name,' ',1),
    'rating',r.rating,'review_text',r.review_text,'created_at',r.created_at) order by r.created_at desc),'[]'::jsonb)
  into v_result from public.online_store_reviews r
  where r.business_id=v_business_id and r.product_id=p_product_id and r.status='approved';
  return v_result;
end;
$function$;
revoke all on function public.get_public_store_reviews(text,uuid) from public;
grant execute on function public.get_public_store_reviews(text,uuid) to anon, authenticated;

notify pgrst, 'reload schema';
