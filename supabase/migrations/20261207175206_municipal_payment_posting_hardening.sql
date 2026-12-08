create or replace function public.municipal_record_collector_payment(
  p_business_id uuid,
  p_bill_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_external_reference text default null
)
returns table(payment_id uuid, receipt_number text, new_amount_paid numeric, new_balance numeric)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_role public.business_role;
  v_bill public.municipal_revenue_bills%rowtype;
  v_receipt text;
  v_payment_id uuid;
  v_paid numeric;
  v_balance numeric;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_bill_id is null then raise exception 'Select a valid council bill'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then raise exception 'Enter a valid payment amount'; end if;
  if p_payment_method not in ('cash','mobile_money','bank_transfer') then raise exception 'Unsupported collection method'; end if;
  if p_payment_method <> 'cash' and coalesce(trim(p_external_reference),'') = '' then
    raise exception 'A verified transaction reference is required for non-cash payments';
  end if;

  select m.role into v_role
  from public.business_members m
  where m.business_id=p_business_id and m.user_id=v_uid and m.is_active=true;

  if v_role is null then raise exception 'Active council workspace membership required'; end if;
  if v_role not in (
    'owner'::public.business_role,'admin'::public.business_role,
    'manager'::public.business_role,'revenue_manager'::public.business_role,
    'accountant'::public.business_role,'cashier'::public.business_role,
    'revenue_collector'::public.business_role
  ) then
    raise exception 'Your council role is not authorised to record collections';
  end if;

  select b.* into v_bill
  from public.municipal_revenue_bills b
  where b.id=p_bill_id and b.business_id=p_business_id
  for update;

  if not found then raise exception 'Bill not found in this council workspace'; end if;
  if v_bill.status='cancelled' then raise exception 'Cancelled bills cannot receive payments'; end if;
  if v_bill.taxpayer_id is null then raise exception 'Link this bill to a registered taxpayer before recording payment'; end if;

  if v_role='revenue_collector'::public.business_role and not exists (
    select 1
    from public.municipal_revenue_taxpayers t
    join public.municipal_revenue_collector_assignments a
      on a.business_id=t.business_id and a.user_id=v_uid and a.is_active
      and a.starts_on<=current_date and (a.ends_on is null or a.ends_on>=current_date)
      and ((a.ward_id is not null and a.ward_id=t.ward_id) or (a.zone_id is not null and a.zone_id=t.zone_id))
    where t.business_id=p_business_id and t.id=v_bill.taxpayer_id
  ) then
    raise exception 'This bill is outside your active assigned collection area';
  end if;

  v_balance := greatest(0,v_bill.amount_due-v_bill.amount_paid);
  if v_balance <= 0 then raise exception 'This bill has no outstanding balance'; end if;
  if p_amount > v_balance then raise exception 'Payment exceeds the outstanding bill balance'; end if;

  v_receipt := 'FCC-' || to_char(clock_timestamp(),'YYMMDD-HH24MISS') || '-' ||
    upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,12));

  insert into public.municipal_revenue_payments(
    business_id,receipt_number,bill_id,taxpayer_id,collector_user_id,
    amount,payment_method,external_reference,status
  ) values (
    p_business_id,v_receipt,p_bill_id,v_bill.taxpayer_id,v_uid,
    p_amount,p_payment_method,nullif(trim(p_external_reference),''),'recorded'
  ) returning id into v_payment_id;

  select b.amount_paid,greatest(0,b.amount_due-b.amount_paid)
    into v_paid,v_balance
  from public.municipal_revenue_bills b
  where b.id=p_bill_id and b.business_id=p_business_id;

  return query select v_payment_id,v_receipt,v_paid,v_balance;
end;
$function$;

revoke insert, update, delete on table public.municipal_revenue_payments from public, anon, authenticated;
grant select on table public.municipal_revenue_payments to authenticated;
revoke all on function public.municipal_record_collector_payment(uuid,uuid,numeric,text,text) from public, anon;
grant execute on function public.municipal_record_collector_payment(uuid,uuid,numeric,text,text) to authenticated;
