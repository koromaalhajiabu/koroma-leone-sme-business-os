-- Prevent standalone loyalty redemption outside a completed POS transaction.
begin;
create or replace function public.apply_customer_loyalty_points(
  p_business_id uuid,
  p_customer_id uuid,
  p_points_delta bigint,
  p_entry_type text,
  p_note text default null,
  p_source_reference text default null
)
returns public.customer_loyalty_accounts
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_account public.customer_loyalty_accounts;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_points_delta=0 then raise exception 'Points change must not be zero'; end if;
  if p_entry_type not in ('earned','redeemed','adjustment','expired') then raise exception 'Invalid loyalty entry type'; end if;
  if p_entry_type='redeemed' then raise exception 'Loyalty rewards must be redeemed as part of a POS sale' using errcode='42501'; end if;
  if p_entry_type='earned' and p_points_delta<0 then raise exception 'Earned points must be positive'; end if;
  if p_entry_type in ('redeemed','expired') and p_points_delta>0 then raise exception 'Redeemed or expired points must be negative'; end if;
  if p_entry_type='adjustment' and not public.has_business_role(
    p_business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role]
  ) then raise exception 'Only an owner, admin or manager can adjust points' using errcode='42501'; end if;
  if not public.has_business_role(
    p_business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role,'cashier'::public.business_role]
  ) then raise exception 'Not authorised for this workspace' using errcode='42501'; end if;
  if not exists (
    select 1 from public.customers c
    where c.id=p_customer_id and c.business_id=p_business_id and c.deleted_at is null
  ) then raise exception 'Customer was not found in this workspace'; end if;
  insert into public.customer_loyalty_accounts(business_id,customer_id)
  values(p_business_id,p_customer_id)
  on conflict(business_id,customer_id) do nothing;
  select * into v_account from public.customer_loyalty_accounts
  where business_id=p_business_id and customer_id=p_customer_id for update;
  if v_account.points_balance+p_points_delta<0 then raise exception 'Insufficient loyalty points'; end if;
  insert into public.customer_loyalty_ledger
    (business_id,customer_id,points_delta,entry_type,source_reference,note,created_by)
  values(p_business_id,p_customer_id,p_points_delta,p_entry_type,p_source_reference,p_note,auth.uid());
  select * into v_account from public.customer_loyalty_accounts
  where business_id=p_business_id and customer_id=p_customer_id;
  return v_account;
end;
$$;
revoke all on function public.apply_customer_loyalty_points(uuid,uuid,bigint,text,text,text) from public,anon;
grant execute on function public.apply_customer_loyalty_points(uuid,uuid,bigint,text,text,text) to authenticated;
commit;
