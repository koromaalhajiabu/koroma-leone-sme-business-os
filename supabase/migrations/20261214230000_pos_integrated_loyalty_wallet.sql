-- POS-integrated customer loyalty wallet, rewards, and refund reconciliation.
-- Extends the existing branch-aware offline POS flow; no parallel checkout is introduced.
begin;

alter table public.offline_sales
  add column if not exists customer_id uuid references public.customers(id) on delete set null,
  add column if not exists loyalty_reward_id uuid references public.customer_loyalty_rewards(id) on delete set null,
  add column if not exists loyalty_points_redeemed integer not null default 0 check (loyalty_points_redeemed >= 0),
  add column if not exists loyalty_discount numeric(14,2) not null default 0 check (loyalty_discount >= 0);

create index if not exists offline_sales_customer_created_idx
  on public.offline_sales(business_id,customer_id,created_at desc);

create or replace function public.sync_branch_transaction(
  p_business_id uuid,
  p_branch_id uuid,
  p_event_id text,
  p_transaction_type text,
  p_transaction jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.business_role;
  v_sale uuid;
  v_purchase uuid;
  v_item jsonb;
  v_product uuid;
  v_qty numeric;
  v_price numeric;
  v_total numeric := 0;
  v_header_total numeric;
  v_subtotal numeric;
  v_discount numeric := 0;
  v_tax numeric := 0;
  v_expected_total numeric;
  v_count integer := 0;
  v_client_transaction_id text;
  v_receipt text;
  v_group record;
  v_customer_id uuid;
  v_customer_client_record_id text;
  v_customer_name text;
  v_reward_id uuid;
  v_reward_points integer := 0;
  v_reward_value numeric := 0;
  v_account public.customer_loyalty_accounts%rowtype;
  v_earn_amount numeric;
  v_points_per_earn integer;
  v_award_points bigint;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if coalesce(trim(p_event_id),'') = '' then raise exception 'Transaction event ID is required'; end if;
  if p_transaction_type not in ('sales','purchases') then raise exception 'Unsupported transaction type'; end if;
  if jsonb_typeof(p_transaction->'items') <> 'array'
     or jsonb_array_length(p_transaction->'items') = 0 then
    raise exception 'Transaction must contain at least one item';
  end if;

  select bm.role into v_role
  from public.business_members bm
  where bm.business_id = p_business_id
    and bm.user_id = auth.uid()
    and bm.is_active = true;
  if not found or v_role is null then raise exception 'Active business membership required'; end if;
  if not public.has_business_role(p_business_id,array['owner','admin','manager','cashier','storekeeper']::public.business_role[]) then
    raise exception 'Active business membership and platform access required';
  end if;

  if v_role not in ('owner','admin','manager','cashier','storekeeper') then
    raise exception 'Your role cannot post sales or purchases';
  end if;
  if v_role = 'cashier' and p_transaction_type <> 'sales' then
    raise exception 'Cashiers may post sales only';
  end if;
  if v_role = 'storekeeper' and p_transaction_type <> 'purchases' then
    raise exception 'Storekeepers may post purchases only';
  end if;

  if not exists (
    select 1 from public.branches b
    where b.id = p_branch_id and b.business_id = p_business_id and b.is_active = true
  ) then raise exception 'Select an active branch belonging to this business'; end if;

  if v_role in ('cashier','storekeeper') and not exists (
    select 1 from public.branch_members bm
    where bm.business_id = p_business_id
      and bm.branch_id = p_branch_id
      and bm.user_id = auth.uid()
      and bm.is_active = true
  ) then raise exception 'You are not assigned to the selected branch'; end if;

  if exists (
    select 1 from public.offline_sync_receipts r
    where r.business_id = p_business_id and r.event_id = p_event_id
  ) then
    return jsonb_build_object('status','already_synced','processed',0);
  end if;

  v_client_transaction_id := nullif(trim(p_transaction->>'client_transaction_id'),'');
  if v_client_transaction_id is null then raise exception 'Client transaction ID is required'; end if;
  v_header_total := (p_transaction->>'total')::numeric;
  if v_header_total is null or v_header_total < 0 then raise exception 'Transaction total must be zero or greater'; end if;

  -- Validate every line and calculate the authoritative rounded total before writes.
  for v_item in select value from jsonb_array_elements(p_transaction->'items') loop
    select p.id into v_product
    from public.products p
    where p.business_id = p_business_id
      and p.client_record_id = v_item->>'product_client_record_id'
      and p.is_active = true;
    if v_product is null then raise exception 'A product is missing, inactive, or not synced to this workspace'; end if;

    v_qty := (v_item->>'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then raise exception 'Every transaction quantity must be greater than zero'; end if;

    if p_transaction_type = 'sales' then
      v_price := (v_item->>'unit_price')::numeric;
    else
      v_price := (v_item->>'unit_cost')::numeric;
    end if;
    if v_price is null or v_price < 0 then raise exception 'Every transaction unit price must be zero or greater'; end if;

    v_total := v_total + round(v_qty * v_price, 2);
    v_count := v_count + 1;
  end loop;

  if p_transaction_type = 'sales' then
    v_customer_client_record_id := nullif(trim(p_transaction->>'customer_client_record_id'),'');
    if v_customer_client_record_id is not null then
      select c.id,c.name into v_customer_id,v_customer_name
      from public.customers c
      where c.business_id=p_business_id
        and c.client_record_id=v_customer_client_record_id
        and c.deleted_at is null;
      if not found then raise exception 'Selected customer is not available in this workspace'; end if;
    end if;

    v_reward_id := nullif(trim(p_transaction->>'loyalty_reward_id'),'')::uuid;
    if v_reward_id is not null then
      if v_customer_id is null then raise exception 'Choose a registered customer before applying a loyalty reward'; end if;
      select r.points_required,r.reward_value into v_reward_points,v_reward_value
      from public.customer_loyalty_rewards r
      where r.id=v_reward_id and r.business_id=p_business_id and r.is_active=true;
      if not found then raise exception 'This loyalty reward is no longer active'; end if;
      if v_reward_points<=0 or v_reward_value<=0 then raise exception 'This reward is not configured for POS redemption'; end if;
      insert into public.customer_loyalty_accounts(business_id,customer_id)
      values(p_business_id,v_customer_id) on conflict(business_id,customer_id) do nothing;
      select * into v_account from public.customer_loyalty_accounts
      where business_id=p_business_id and customer_id=v_customer_id for update;
      if v_account.points_balance<v_reward_points then raise exception 'Insufficient loyalty points. Refresh the customer balance and try again'; end if;
    end if;

    -- Older clients omit adjustment fields; treat those sales as full-price sales.
    v_subtotal := round(coalesce(nullif(p_transaction->>'subtotal','')::numeric,v_total),2);
    v_discount := round(coalesce(nullif(p_transaction->>'discount','')::numeric,0),2);
    if v_reward_id is not null then
      if v_reward_value > greatest(v_subtotal-v_discount,0) then
        raise exception 'The loyalty reward discount cannot exceed the remaining sale amount';
      end if;
      v_discount := round(v_discount+v_reward_value,2);
    end if;
    v_tax := round(coalesce(nullif(p_transaction->>'tax','')::numeric,0),2);
    if v_subtotal < 0 or v_discount < 0 or v_tax < 0 then
      raise exception 'Subtotal, discount and tax must be zero or greater';
    end if;
    if abs(v_subtotal-v_total) > 0.01 then
      raise exception 'Sale subtotal does not match its item totals (calculated %, supplied %)', v_total, v_subtotal;
    end if;
    if v_discount > v_subtotal then
      raise exception 'Sale discount cannot exceed subtotal';
    end if;
    v_expected_total := round(v_subtotal-v_discount+v_tax,2);
  else
    v_expected_total := v_total;
  end if;

  if abs(v_expected_total-v_header_total) > 0.01 then
    raise exception 'Transaction total does not match its calculated total (calculated %, supplied %)', v_expected_total, v_header_total;
  end if;

  -- Aggregate repeated product lines before checking/decrementing stock, preventing overselling.
  if p_transaction_type = 'sales' then
    for v_group in
      select p.id as product_id, sum((j.value->>'quantity')::numeric) as quantity,
             min(coalesce(nullif(j.value->>'product_name',''),p.name)) as product_name
      from jsonb_array_elements(p_transaction->'items') j(value)
      join public.products p
        on p.business_id = p_business_id
       and p.client_record_id = j.value->>'product_client_record_id'
       and p.is_active = true
      where coalesce((j.value->>'apply_stock')::boolean,true) = true
      group by p.id
      order by p.id
    loop
      update public.branch_inventory bi
      set quantity_on_hand = bi.quantity_on_hand - v_group.quantity,
          updated_at = now()
      where bi.business_id = p_business_id
        and bi.branch_id = p_branch_id
        and bi.product_id = v_group.product_id
        and bi.quantity_on_hand >= v_group.quantity;
      if not found then
        raise exception 'Insufficient stock at the selected branch for product %', v_group.product_name;
      end if;
      -- Keep tracked batch quantities aligned with POS stock consumption.
      perform public.consume_product_batches(
        p_business_id,p_branch_id,v_group.product_id,v_group.quantity
      );
    end loop;

    v_receipt := coalesce(nullif(p_transaction->>'receipt',''), 'WL-' || substr(p_event_id,1,12));
    insert into public.offline_sales(
      business_id,branch_id,client_transaction_id,receipt,transaction_date,
      customer_name,customer_id,loyalty_reward_id,loyalty_points_redeemed,loyalty_discount,
      payment_method,subtotal,discount,tax,total
    ) values (
      p_business_id,p_branch_id,v_client_transaction_id,v_receipt,
      coalesce(nullif(p_transaction->>'transaction_date','')::date,current_date),
      coalesce(nullif(p_transaction->>'customer_name',''),v_customer_name),
      v_customer_id,v_reward_id,v_reward_points,v_reward_value,
      coalesce(nullif(p_transaction->>'payment_method',''),'cash'),
      v_subtotal,v_discount,v_tax,v_header_total
    ) returning id into v_sale;

    if v_reward_id is not null then
      insert into public.customer_loyalty_ledger
        (business_id,customer_id,points_delta,entry_type,source_reference,note,created_by)
      values(p_business_id,v_customer_id,-v_reward_points,'redeemed',
        'sale-redeem:'||v_sale::text,'POS reward redeemed: '||v_reward_id::text,auth.uid());
    end if;

    if v_customer_id is not null then
      select s.earn_amount,s.points_per_earn into v_earn_amount,v_points_per_earn
      from public.customer_loyalty_settings s
      where s.business_id=p_business_id and s.is_enabled=true;
      if found and v_earn_amount>0 and v_points_per_earn>0 then
        v_award_points := floor(greatest(v_header_total,0)/v_earn_amount)::bigint*v_points_per_earn::bigint;
        if v_award_points>0 then
          insert into public.customer_loyalty_ledger
            (business_id,customer_id,points_delta,entry_type,source_reference,note,created_by)
          values(p_business_id,v_customer_id,v_award_points,'earned',
            'sale:'||v_sale::text,'Automatic points from POS sale '||v_receipt,auth.uid())
          on conflict (business_id,source_reference)
            where entry_type='earned' and source_reference like 'sale:%'
          do nothing;
        end if;
      end if;
    end if;

    for v_item in select value from jsonb_array_elements(p_transaction->'items') loop
      select p.id into v_product
      from public.products p
      where p.business_id = p_business_id
        and p.client_record_id = v_item->>'product_client_record_id'
        and p.is_active = true;
      v_qty := (v_item->>'quantity')::numeric;
      v_price := (v_item->>'unit_price')::numeric;
      insert into public.offline_sale_items(
        business_id,sale_id,product_id,product_name,quantity,unit_price,line_total
      ) values (
        p_business_id,v_sale,v_product,
        coalesce(nullif(v_item->>'product_name',''),'Product'),
        v_qty,v_price,round(v_qty*v_price,2)
      );
    end loop;
  else
    -- Purchases add stock at the selected branch. Repeated lines are safely additive.
    insert into public.offline_purchases(
      business_id,branch_id,client_transaction_id,transaction_date,supplier_name,total
    ) values (
      p_business_id,p_branch_id,v_client_transaction_id,
      coalesce(nullif(p_transaction->>'transaction_date','')::date,current_date),
      nullif(p_transaction->>'supplier_name',''),v_total
    ) returning id into v_purchase;

    for v_item in select value from jsonb_array_elements(p_transaction->'items') loop
      select p.id into v_product
      from public.products p
      where p.business_id = p_business_id
        and p.client_record_id = v_item->>'product_client_record_id'
        and p.is_active = true;
      v_qty := (v_item->>'quantity')::numeric;
      v_price := (v_item->>'unit_cost')::numeric;

      if coalesce((v_item->>'apply_stock')::boolean,true) then
        insert into public.branch_inventory(business_id,branch_id,product_id,quantity_on_hand)
        values(p_business_id,p_branch_id,v_product,v_qty)
        on conflict(branch_id,product_id) do update
          set quantity_on_hand = public.branch_inventory.quantity_on_hand + excluded.quantity_on_hand,
              updated_at = now();
      end if;

      insert into public.offline_purchase_items(
        business_id,purchase_id,product_id,product_name,quantity,unit_cost,line_total
      ) values (
        p_business_id,v_purchase,v_product,
        coalesce(nullif(v_item->>'product_name',''),'Product'),
        v_qty,v_price,round(v_qty*v_price,2)
      );
    end loop;
  end if;

  insert into public.offline_sync_receipts(business_id,event_id,record_type,record_count)
  values(p_business_id,p_event_id,p_transaction_type,v_count);

  insert into public.audit_logs(business_id,actor_user_id,action,entity_table,entity_id,details)
  values(
    p_business_id,auth.uid(),'branch_' || p_transaction_type || '_posted',
    case when p_transaction_type='sales' then 'offline_sales' else 'offline_purchases' end,
    coalesce(v_sale,v_purchase)::text,
    jsonb_build_object(
      'branch_id',p_branch_id,'item_count',v_count,
      'subtotal',case when p_transaction_type='sales' then v_subtotal else v_total end,
      'discount',case when p_transaction_type='sales' then v_discount else 0 end,
      'tax',case when p_transaction_type='sales' then v_tax else 0 end,
      'total',v_header_total
    )
  );

  return jsonb_build_object(
    'status','synced','processed',v_count,
    'transaction_id',coalesce(v_sale,v_purchase),'branch_id',p_branch_id,'total',v_header_total
  );
end;
$$;

create or replace function public.sync_sale_return(
  p_business_id uuid,
  p_branch_id uuid,
  p_client_return_id text,
  p_sale_client_transaction_id text,
  p_reason text,
  p_refund_method text,
  p_items jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.business_role;
  v_sale public.offline_sales%rowtype;
  v_return uuid;
  v_item jsonb;
  v_product uuid;
  v_name text;
  v_qty numeric;
  v_price numeric;
  v_sold numeric;
  v_already_returned numeric;
  v_refund numeric;
  v_total numeric := 0;
  v_restock boolean;
  v_batch text;
  v_earned_points bigint := 0;
  v_redeemed_points bigint := 0;
  v_refunded_amount numeric := 0;
  v_already_earned_reversed bigint := 0;
  v_already_redeemed_restored bigint := 0;
  v_target_points bigint := 0;
  v_delta_points bigint := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if coalesce(trim(p_client_return_id),'') = '' then raise exception 'Return reference is required'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'Return reason is required'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Select at least one item to return';
  end if;

  select bm.role into v_role
  from public.business_members bm
  where bm.business_id=p_business_id and bm.user_id=auth.uid() and bm.is_active=true;
  if not found or v_role is null or v_role not in ('owner','admin','manager','cashier') then
    raise exception 'Your role cannot process sales returns';
  end if;

  select * into v_sale
  from public.offline_sales s
  where s.business_id=p_business_id
    and s.client_transaction_id=p_sale_client_transaction_id
  for update;
  if not found then raise exception 'Original sale is not available in the cloud yet'; end if;
  if v_sale.branch_id is null or p_branch_id is null or v_sale.branch_id <> p_branch_id then
    raise exception 'Return must be processed at the original sale branch; legacy sales without a saved branch cannot be returned through this workflow';
  end if;

  if v_role='cashier' and not exists (
    select 1 from public.branch_members bm
    where bm.business_id=p_business_id and bm.branch_id=p_branch_id
      and bm.user_id=auth.uid() and bm.is_active=true
  ) then raise exception 'You are not assigned to the original sale branch'; end if;

  if exists(
    select 1 from jsonb_array_elements(p_items) x
    group by x.value->>'product_client_record_id'
    having count(*)>1
  ) then raise exception 'Submit each returned product only once per return'; end if;

  if exists(select 1 from public.offline_sale_returns r
    where r.business_id=p_business_id and r.client_return_id=p_client_return_id) then
    return jsonb_build_object('status','already_processed','return_id',
      (select r.id from public.offline_sale_returns r where r.business_id=p_business_id and r.client_return_id=p_client_return_id));
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select p.id,p.name into v_product,v_name
    from public.products p
    where p.business_id=p_business_id
      and p.client_record_id=v_item->>'product_client_record_id';
    if v_product is null then raise exception 'A returned product is not available in this business'; end if;

    v_qty := (v_item->>'quantity')::numeric;
    if v_qty is null or v_qty<=0 then raise exception 'Return quantity must be greater than zero'; end if;

    select coalesce(sum(si.quantity),0) into v_sold
    from public.offline_sale_items si
    where si.business_id=p_business_id and si.sale_id=v_sale.id and si.product_id=v_product;

    select coalesce(sum(ri.quantity),0) into v_already_returned
    from public.offline_sale_return_items ri
    join public.offline_sale_returns rr on rr.id=ri.return_id
    where ri.business_id=p_business_id and rr.sale_id=v_sale.id and ri.product_id=v_product;

    if v_qty > v_sold-v_already_returned then
      raise exception 'Return quantity exceeds the remaining quantity sold for % (remaining %)',coalesce(v_name,'product'),greatest(v_sold-v_already_returned,0);
    end if;

    select coalesce(sum(si.line_total),0)/nullif(sum(si.quantity),0)
      into v_price
    from public.offline_sale_items si
    where si.business_id=p_business_id and si.sale_id=v_sale.id and si.product_id=v_product;

    v_price := coalesce(v_price,0);
    v_refund := round(v_qty*v_price*case when coalesce(v_sale.subtotal,0)>0 then v_sale.total/v_sale.subtotal else 1 end,2);
    v_total := v_total+v_refund;
  end loop;

  insert into public.offline_sale_returns(
    business_id,sale_id,branch_id,client_return_id,reason,refund_method,refund_total
  ) values (
    p_business_id,v_sale.id,p_branch_id,p_client_return_id,trim(p_reason),
    coalesce(nullif(trim(p_refund_method),''),'cash'),round(v_total,2)
  ) returning id into v_return;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select p.id,p.name into v_product,v_name
    from public.products p
    where p.business_id=p_business_id
      and p.client_record_id=v_item->>'product_client_record_id';
    v_qty := (v_item->>'quantity')::numeric;
    select coalesce(sum(si.line_total),0)/nullif(sum(si.quantity),0)
      into v_price
    from public.offline_sale_items si
    where si.business_id=p_business_id and si.sale_id=v_sale.id and si.product_id=v_product;
    v_price := coalesce(v_price,0);
    v_refund := round(v_qty*v_price*case when coalesce(v_sale.subtotal,0)>0 then v_sale.total/v_sale.subtotal else 1 end,2);
    v_restock := coalesce((v_item->>'restock')::boolean,false);

    insert into public.offline_sale_return_items(
      business_id,return_id,product_id,product_name,quantity,unit_price,refund_amount,restocked
    ) values(p_business_id,v_return,v_product,coalesce(nullif(v_item->>'product_name',''),v_name),
      v_qty,v_price,v_refund,v_restock);

    if v_restock then
      insert into public.branch_inventory(business_id,branch_id,product_id,quantity_on_hand)
      values(p_business_id,p_branch_id,v_product,v_qty)
      on conflict(branch_id,product_id) do update
        set quantity_on_hand=public.branch_inventory.quantity_on_hand+excluded.quantity_on_hand,
            updated_at=now();

      -- Returned stock is recorded as a distinct, non-expiring return batch
      -- when the product uses batch tracking; original batch identity is not inferred.
      if exists(select 1 from public.product_batches pb
        where pb.business_id=p_business_id and pb.branch_id=p_branch_id and pb.product_id=v_product) then
        v_batch := 'RET-'||substr(replace(p_client_return_id,'-',''),1,20)||'-'||substr(replace(v_product::text,'-',''),1,8);
        insert into public.product_batches(
          business_id,branch_id,product_id,batch_number,expiry_date,quantity_on_hand,unit_cost
        )
        select p_business_id,p_branch_id,v_product,v_batch,null,v_qty,coalesce(p.cost_price,0)
        from public.products p where p.id=v_product
        on conflict(branch_id,product_id,batch_number) do update
          set quantity_on_hand=public.product_batches.quantity_on_hand+excluded.quantity_on_hand,
              updated_at=now();
      end if;
    end if;
  end loop;

  if lower(coalesce(nullif(trim(p_refund_method),''),'cash')) not in ('cash','mobile money','bank transfer','store credit') then
    raise exception 'Unsupported refund method';
  end if;

  -- Cash refunds are posted to the cashbook as an expense in the same transaction.
  -- Store credit is tracked on the return record without reducing cash.
  if v_total>0 and lower(coalesce(nullif(trim(p_refund_method),''),'cash')) <> 'store credit' then
    insert into public.cashbook_entries(
      business_id,branch_id,entry_type,category,description,amount,payment_method,entry_date,reference
    ) values(
      p_business_id,p_branch_id,'expense','Sales refund',
      'Refund for receipt '||coalesce(v_sale.receipt,'')||' — '||trim(p_reason),
      round(v_total,2),lower(coalesce(nullif(trim(p_refund_method),''),'cash')),current_date,p_client_return_id
    );
  end if;

  -- Reverse earned points and restore redeemed points in proportion to verified refunds.
  -- The cumulative targets make multiple partial returns safe and idempotent.
  if v_sale.customer_id is not null and v_sale.total>0 then
    select coalesce(l.points_delta,0) into v_earned_points
    from public.customer_loyalty_ledger l
    where l.business_id=p_business_id and l.customer_id=v_sale.customer_id
      and l.entry_type='earned' and l.source_reference='sale:'||v_sale.id::text;
    select coalesce(-l.points_delta,0) into v_redeemed_points
    from public.customer_loyalty_ledger l
    where l.business_id=p_business_id and l.customer_id=v_sale.customer_id
      and l.entry_type='redeemed' and l.source_reference='sale-redeem:'||v_sale.id::text;

    select coalesce(sum(r.refund_total),0) into v_refunded_amount
    from public.offline_sale_returns r
    where r.business_id=p_business_id and r.sale_id=v_sale.id;

    if v_earned_points>0 then
      select coalesce(sum(-l.points_delta),0) into v_already_earned_reversed
      from public.customer_loyalty_ledger l
      where l.business_id=p_business_id and l.customer_id=v_sale.customer_id
        and l.entry_type='adjustment' and l.source_reference like 'return-earned:%'
        and l.note='Refund reversal of earned points for POS sale '||v_sale.id::text;
      v_target_points := floor(v_earned_points*least(v_refunded_amount/v_sale.total,1))::bigint;
      v_delta_points := greatest(v_target_points-v_already_earned_reversed,0);
      if v_delta_points>0 then
        insert into public.customer_loyalty_ledger
          (business_id,customer_id,points_delta,entry_type,source_reference,note,created_by)
        values(p_business_id,v_sale.customer_id,-v_delta_points,'adjustment',
          'return-earned:'||v_return::text,
          'Refund reversal of earned points for POS sale '||v_sale.id::text,auth.uid());
      end if;
    end if;

    if v_redeemed_points>0 then
      select coalesce(sum(l.points_delta),0) into v_already_redeemed_restored
      from public.customer_loyalty_ledger l
      where l.business_id=p_business_id and l.customer_id=v_sale.customer_id
        and l.entry_type='adjustment' and l.points_delta>0 and l.source_reference like 'return-redeem:%'
        and l.note='Restoration of redeemed points for POS sale '||v_sale.id::text;
      v_target_points := floor(v_redeemed_points*least(v_refunded_amount/v_sale.total,1))::bigint;
      v_delta_points := greatest(v_target_points-v_already_redeemed_restored,0);
      if v_delta_points>0 then
        insert into public.customer_loyalty_ledger
          (business_id,customer_id,points_delta,entry_type,source_reference,note,created_by)
        values(p_business_id,v_sale.customer_id,v_delta_points,'adjustment',
          'return-redeem:'||v_return::text,
          'Restoration of redeemed points for POS sale '||v_sale.id::text,auth.uid());
      end if;
    end if;
  end if;

  insert into public.audit_logs(business_id,actor_user_id,action,entity_table,entity_id,details)
  values(p_business_id,auth.uid(),'sale_return_processed','offline_sale_returns',v_return::text,
    jsonb_build_object('sale_id',v_sale.id,'receipt',v_sale.receipt,'reason',trim(p_reason),
      'refund_method',coalesce(nullif(trim(p_refund_method),''),'cash'),
      'refund_total',round(v_total,2),'items',p_items));

  return jsonb_build_object('status','processed','return_id',v_return,'sale_receipt',v_sale.receipt,
    'refund_total',round(v_total,2));
end;
$$;

create or replace function public.backfill_customer_pos_loyalty_points(p_business_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_earn_amount numeric;
  v_points_per_earn integer;
  v_rows integer := 0;
begin
  if auth.uid() is null or not public.has_business_role(
    p_business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role]
  ) then
    raise exception 'Not authorised to backfill POS loyalty points' using errcode='42501';
  end if;
  select earn_amount,points_per_earn into v_earn_amount,v_points_per_earn
  from public.customer_loyalty_settings
  where business_id=p_business_id and is_enabled=true;
  if not found or v_earn_amount<=0 or v_points_per_earn<=0 then
    raise exception 'Enable a valid loyalty programme before backfilling POS sales';
  end if;

  insert into public.customer_loyalty_ledger
    (business_id,customer_id,points_delta,entry_type,source_reference,note,created_by)
  select s.business_id,s.customer_id,
    floor(greatest(s.total,0)/v_earn_amount)::bigint*v_points_per_earn::bigint,
    'earned','sale:'||s.id::text,'Points from previous POS sale '||s.receipt,auth.uid()
  from public.offline_sales s
  join public.customers c on c.id=s.customer_id and c.business_id=s.business_id and c.deleted_at is null
  where s.business_id=p_business_id and s.customer_id is not null and s.total>=v_earn_amount
  on conflict (business_id,source_reference)
    where entry_type='earned' and source_reference like 'sale:%'
  do nothing;
  get diagnostics v_rows=row_count;
  return v_rows;
end;
$$;

revoke all on function public.backfill_customer_pos_loyalty_points(uuid) from public,anon;
grant execute on function public.backfill_customer_pos_loyalty_points(uuid) to authenticated;

commit;
