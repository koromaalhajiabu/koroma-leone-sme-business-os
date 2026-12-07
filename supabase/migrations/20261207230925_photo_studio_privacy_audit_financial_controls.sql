begin;

alter table public.photo_studio_bookings
  add column if not exists client_image_consent text not null default 'not_requested'
    check(client_image_consent in ('not_requested','pending','granted','declined','withdrawn')),
  add column if not exists consent_recorded_at timestamptz,
  add column if not exists consent_method text,
  add column if not exists consent_notes text;

create or replace function public.photo_studio_record_payment(
 p_business_id uuid,p_booking_id uuid,p_amount numeric,p_payment_method text,
 p_transaction_reference text default null,p_notes text default null,p_idempotency_key text default null
)
returns jsonb language plpgsql security definer set search_path=public,pg_temp
as $function$
declare
 v_booking public.photo_studio_bookings%rowtype;
 v_existing public.photo_studio_payments%rowtype;
 v_payment public.photo_studio_payments%rowtype;
 v_paid numeric(14,2);
 v_net_total numeric(14,2);
begin
 if auth.uid() is null then raise exception 'Sign in is required to record a studio payment'; end if;
 if p_business_id is null or p_booking_id is null then raise exception 'Select a valid studio booking'; end if;
 if not public.has_business_role(p_business_id,array['owner','admin','manager']::public.business_role[]) then
  raise exception 'Only the studio owner or an authorised manager can record payments';
 end if;
 if not exists(select 1 from public.business_industry_modules m where m.business_id=p_business_id and m.module_key='photo_studio' and m.is_enabled) then
  raise exception 'The Photo Studio module is not enabled for this workspace';
 end if;
 if p_amount is null or p_amount<=0 then raise exception 'Enter a payment amount greater than zero'; end if;
 if p_payment_method is null or p_payment_method not in ('cash','mobile_money','bank_transfer','card','other') then
  raise exception 'Select a valid payment method';
 end if;
 if p_idempotency_key is not null then
  select * into v_existing from public.photo_studio_payments where business_id=p_business_id and idempotency_key=p_idempotency_key;
  if found then
   if v_existing.booking_id<>p_booking_id then raise exception 'This payment request key has already been used'; end if;
   return jsonb_build_object('id',v_existing.id,'receipt_number',v_existing.receipt_number,'amount',v_existing.amount,'paid_at',v_existing.paid_at,'reused',true);
  end if;
 end if;
 select * into v_booking from public.photo_studio_bookings where business_id=p_business_id and id=p_booking_id for update;
 if not found then raise exception 'The selected studio booking could not be found'; end if;
 if v_booking.booking_status='cancelled' then raise exception 'Payments cannot be added to a cancelled booking'; end if;
 v_net_total:=greatest(0,coalesce(v_booking.quoted_total,0)-coalesce(v_booking.discount_amount,0));
 select coalesce(sum(amount),0)::numeric(14,2) into v_paid from public.photo_studio_payments where business_id=p_business_id and booking_id=p_booking_id;
 if v_paid+p_amount>v_net_total then raise exception 'Payment exceeds the remaining booking balance'; end if;
 insert into public.photo_studio_payments(business_id,booking_id,receipt_number,idempotency_key,amount,payment_method,transaction_reference,notes,received_by)
 values(p_business_id,p_booking_id,'KLT-PS-'||to_char(now() at time zone 'Africa/Freetown','YYYYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  p_idempotency_key,round(p_amount,2),p_payment_method,nullif(btrim(p_transaction_reference),''),nullif(btrim(p_notes),''),auth.uid())
 returning * into v_payment;
 return jsonb_build_object('id',v_payment.id,'receipt_number',v_payment.receipt_number,'amount',v_payment.amount,'paid_at',v_payment.paid_at,'reused',false);
end;
$function$;

drop policy if exists photo_studio_payments_member_read on public.photo_studio_payments;
drop policy if exists photo_studio_payments_finance_read on public.photo_studio_payments;
create policy photo_studio_payments_finance_read on public.photo_studio_payments
for select to authenticated using (
 public.has_business_role(business_id,array['owner','admin','manager','accountant']::public.business_role[])
 and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_payments.business_id and m.module_key='photo_studio' and m.is_enabled)
);

create table if not exists public.photo_studio_audit_events(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 entity_table text not null check(entity_table in ('photo_studio_packages','photo_studio_bookings','photo_studio_payments','photo_studio_equipment','photo_studio_gallery_items')),
 entity_id uuid not null,
 action text not null check(action in ('INSERT','UPDATE','DELETE')),
 changed_fields text[] not null default '{}',
 actor_user_id uuid references auth.users(id) on delete set null,
 happened_at timestamptz not null default now()
);
create index if not exists photo_studio_audit_business_time_idx on public.photo_studio_audit_events(business_id,happened_at desc);
alter table public.photo_studio_audit_events enable row level security;
drop policy if exists photo_studio_audit_manager_read on public.photo_studio_audit_events;
create policy photo_studio_audit_manager_read on public.photo_studio_audit_events
for select to authenticated using (
 public.has_business_role(business_id,array['owner','admin','manager','accountant']::public.business_role[])
 and exists(select 1 from public.business_industry_modules m where m.business_id=photo_studio_audit_events.business_id and m.module_key='photo_studio' and m.is_enabled)
);
grant select on public.photo_studio_audit_events to authenticated;
revoke insert,update,delete on public.photo_studio_audit_events from anon,authenticated;

create or replace function public.photo_studio_capture_audit()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $function$
declare
 v_row jsonb;v_old jsonb;v_new jsonb;v_business_id uuid;v_entity_id uuid;v_changed text[]:='{}';
begin
 if tg_op='DELETE' then
  v_row:=to_jsonb(old);v_business_id:=(v_row->>'business_id')::uuid;v_entity_id:=(v_row->>'id')::uuid;v_old:=v_row;
 elsif tg_op='INSERT' then
  v_row:=to_jsonb(new);v_business_id:=(v_row->>'business_id')::uuid;v_entity_id:=(v_row->>'id')::uuid;v_new:=v_row;
 else
  v_old:=to_jsonb(old);v_new:=to_jsonb(new);v_business_id:=(v_new->>'business_id')::uuid;v_entity_id:=(v_new->>'id')::uuid;
  select coalesce(array_agg(k order by k),'{}'::text[]) into v_changed from jsonb_object_keys(v_new) as keys(k)
  where k not in ('updated_at') and v_old->k is distinct from v_new->k;
 end if;
 insert into public.photo_studio_audit_events(business_id,entity_table,entity_id,action,changed_fields,actor_user_id)
 values(v_business_id,tg_table_name,v_entity_id,tg_op,v_changed,auth.uid());
 if tg_op='DELETE' then return old;end if;return new;
end;
$function$;

drop trigger if exists photo_studio_packages_audit on public.photo_studio_packages;
create trigger photo_studio_packages_audit after insert or update or delete on public.photo_studio_packages for each row execute function public.photo_studio_capture_audit();
drop trigger if exists photo_studio_bookings_audit on public.photo_studio_bookings;
create trigger photo_studio_bookings_audit after insert or update or delete on public.photo_studio_bookings for each row execute function public.photo_studio_capture_audit();
drop trigger if exists photo_studio_payments_audit on public.photo_studio_payments;
create trigger photo_studio_payments_audit after insert or update or delete on public.photo_studio_payments for each row execute function public.photo_studio_capture_audit();
drop trigger if exists photo_studio_equipment_audit on public.photo_studio_equipment;
create trigger photo_studio_equipment_audit after insert or update or delete on public.photo_studio_equipment for each row execute function public.photo_studio_capture_audit();
drop trigger if exists photo_studio_gallery_audit on public.photo_studio_gallery_items;
create trigger photo_studio_gallery_audit after insert or update or delete on public.photo_studio_gallery_items for each row execute function public.photo_studio_capture_audit();

revoke all on function public.photo_studio_capture_audit() from public,anon,authenticated;
revoke all on function public.photo_studio_set_updated_at() from public,anon,authenticated;
revoke all on function public.seed_photo_studio_module() from public,anon,authenticated;
commit;