alter table public.municipal_revenue_payments
  add column if not exists reversal_reason text,
  add column if not exists reversed_by uuid,
  add column if not exists reversed_at timestamptz;

create or replace function public.klt_municipal_revenue_record_reversal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.status='recorded' and new.status='reversed' and old.bill_id is not null then
    update public.municipal_revenue_bills b
      set amount_paid=greatest(0,b.amount_paid-old.amount),
          status=case
            when greatest(0,b.amount_paid-old.amount)=0 then 'unpaid'
            when greatest(0,b.amount_paid-old.amount)>=b.amount_due then 'paid'
            else 'part_paid'
          end
    where b.id=old.bill_id and b.business_id=old.business_id;
  end if;
  if old.status='recorded' and new.status='reversed' then
    insert into public.municipal_revenue_audit_events(
      business_id,actor_user_id,event_type,entity_table,entity_id,details
    ) values (
      old.business_id,new.reversed_by,'payment_reversed','municipal_revenue_payments',old.id,
      jsonb_build_object('receipt_number',old.receipt_number,'amount',old.amount,
        'original_payment_reference',old.external_reference,'reason',coalesce(new.reversal_reason,''))
    );
  end if;
  return new;
end;
$function$;

create or replace function public.municipal_revenue_reverse_payment(p_payment_id uuid,p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_payment public.municipal_revenue_payments%rowtype; v_role text;
begin
  if auth.uid() is null then raise exception 'Sign-in required'; end if;
  if length(trim(coalesce(p_reason,'')))<5 or length(trim(coalesce(p_reason,'')))>500 then
    raise exception 'Provide a reversal reason between 5 and 500 characters';
  end if;
  select * into v_payment from public.municipal_revenue_payments where id=p_payment_id for update;
  if not found then raise exception 'Payment not found'; end if;
  select m.role::text into v_role from public.business_members m
  where m.business_id=v_payment.business_id and m.user_id=auth.uid() and m.is_active;
  if v_role is null or v_role not in ('owner','admin','manager','revenue_manager','accountant') then
    raise exception 'Authorised council supervisor access required';
  end if;
  if v_payment.status<>'recorded' then raise exception 'Only recorded payments can be reversed'; end if;
  update public.municipal_revenue_payments
  set status='reversed',reversal_reason=left(trim(p_reason),500),reversed_by=auth.uid(),reversed_at=now()
  where id=p_payment_id;
  return jsonb_build_object('status','reversed','receipt_number',v_payment.receipt_number,
    'original_payment_reference',v_payment.external_reference,'reason',left(trim(p_reason),500));
end;
$function$;

revoke all on function public.municipal_revenue_reverse_payment(uuid,text) from public, anon;
grant execute on function public.municipal_revenue_reverse_payment(uuid,text) to authenticated;

create or replace function public.klt_municipal_reconciliation_controls()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare v_role text;
begin
  if auth.uid() is null then raise exception 'Sign-in required'; end if;
  select m.role::text into v_role from public.business_members m
  where m.business_id=new.business_id and m.user_id=auth.uid() and m.is_active;
  if tg_op='INSERT' then
    if new.collector_user_id is null then new.collector_user_id:=auth.uid(); end if;
    if new.collector_user_id<>auth.uid() and
       (v_role is null or v_role not in ('owner','admin','manager','accountant')) then
      raise exception 'You can only submit a reconciliation for your own collector account';
    end if;
    new.status:='submitted'; new.reviewed_by:=null; new.reviewed_at:=null; new.review_note:=null;
  else
    if old.status in ('approved','rejected') then raise exception 'A finalised reconciliation cannot be edited'; end if;
    if new.business_id<>old.business_id or new.collector_user_id<>old.collector_user_id or
       new.reconciliation_date<>old.reconciliation_date then
      raise exception 'The workspace, collector and reconciliation date cannot be changed after submission';
    end if;
    if new.status not in ('submitted','approved','rejected') then raise exception 'Invalid reconciliation review status'; end if;
    if new.status in ('approved','rejected') and
       (v_role is null or v_role not in ('owner','admin','manager','accountant')) then
      raise exception 'Only an authorised council supervisor can finalise a reconciliation';
    end if;
    if new.status in ('approved','rejected') then
      if new.status='rejected' and length(trim(coalesce(new.review_note,'')))<5 then
        raise exception 'A rejection note of at least five characters is required';
      end if;
      new.reviewed_by:=auth.uid(); new.reviewed_at:=now();
    else
      new.reviewed_by:=null; new.reviewed_at:=null; new.review_note:=null;
    end if;
  end if;
  select coalesce(sum(p.amount),0) into new.expected_amount
  from public.municipal_revenue_payments p
  where p.business_id=new.business_id and p.collector_user_id=new.collector_user_id
    and p.status='recorded' and (p.paid_at at time zone 'UTC')::date=new.reconciliation_date;
  new.variance:=round(coalesce(new.declared_amount,0)-coalesce(new.expected_amount,0),2);
  return new;
end;
$function$;

drop trigger if exists klt_municipal_reconciliation_controls on public.municipal_revenue_reconciliations;
create trigger klt_municipal_reconciliation_controls
before insert or update on public.municipal_revenue_reconciliations
for each row execute function public.klt_municipal_reconciliation_controls();

create unique index if not exists municipal_revenue_reconciliation_daily_uidx
on public.municipal_revenue_reconciliations(business_id,collector_user_id,reconciliation_date);

revoke all on function public.klt_municipal_revenue_record_reversal() from public, anon, authenticated;
revoke all on function public.klt_municipal_reconciliation_controls() from public, anon, authenticated;
