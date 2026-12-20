begin;

revoke all on public.website_sales_orders,
              public.website_sales_payments,
              public.website_sales_events
from public,anon,authenticated;

grant select on public.website_sales_orders,
                public.website_sales_payments,
                public.website_sales_events
to authenticated;

-- All inserts and updates are performed through SECURITY DEFINER functions
-- that validate the authenticated customer or platform developer.
revoke insert,update,delete,truncate,references,trigger
on public.website_sales_orders,
   public.website_sales_payments,
   public.website_sales_events
from anon,authenticated;

commit;