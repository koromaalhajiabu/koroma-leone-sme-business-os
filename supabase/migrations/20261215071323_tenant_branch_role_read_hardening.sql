-- Enforce the existing branch model when reading operational and finance records.
-- Owners/admins/managers/accountants retain workspace-wide access.
-- Cashiers can read only sales for branches explicitly assigned to them.
-- Expense records remain visible only to the roles already permitted to read the general ledger.
begin;

drop policy if exists sales_member_read on public.sales;
drop policy if exists sales_finance_branch_read on public.sales;

create policy sales_finance_branch_read
on public.sales
for select
to authenticated
using (
  public.has_business_role(
    business_id,
    array['owner','admin','manager','accountant']::public.business_role[]
  )
  or (
    public.has_business_role(
      business_id,
      array['cashier']::public.business_role[]
    )
    and branch_id is not null
    and exists (
      select 1
      from public.branch_members bm
      where bm.business_id = sales.business_id
        and bm.branch_id = sales.branch_id
        and bm.user_id = (select auth.uid())
        and bm.is_active = true
    )
  )
);

drop policy if exists expenses_member_read on public.expenses;
drop policy if exists expenses_finance_read on public.expenses;

create policy expenses_finance_read
on public.expenses
for select
to authenticated
using (
  public.has_business_role(
    business_id,
    array['owner','admin','manager','accountant']::public.business_role[]
  )
);

commit;
