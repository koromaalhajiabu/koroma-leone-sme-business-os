begin;
alter table public.online_store_payment_events drop constraint if exists online_store_payment_events_payment_status_check;
alter table public.online_store_payment_events add constraint online_store_payment_events_payment_status_check
 check(payment_status in ('unpaid','pending','paid','failed'));
drop policy if exists online_store_refunds_staff_read on public.online_store_refunds;
create policy online_store_refunds_staff_read on public.online_store_refunds for select to authenticated
using(public.has_business_role(business_id,array['owner','admin','manager']::public.business_role[]));
commit;