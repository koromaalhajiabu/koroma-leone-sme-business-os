-- Extend billing read-only enforcement to branch and storefront configuration writes.
-- Do not gate delivery jobs/riders, customer review moderation, order history,
-- order line reads, return/refund records or delivery completion: these are retained
-- as support/service-continuity actions for already accepted customer activity.

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.branches
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.online_store_coupons
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.online_store_products
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.online_storefronts
for each row execute function app_private.enforce_business_subscription_write_gate();
