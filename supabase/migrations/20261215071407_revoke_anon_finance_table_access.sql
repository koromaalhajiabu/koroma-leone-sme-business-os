-- Public clients have no legitimate direct-table workflow for these business-finance tables.
-- RLS remains the tenant/role boundary; this removes unnecessary anon table privileges as defence in depth.
begin;
revoke all privileges on table public.sales, public.expenses from anon;
commit;
