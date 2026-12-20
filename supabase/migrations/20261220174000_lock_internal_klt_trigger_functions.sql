begin;

-- Trigger functions are internal implementation details and must not be callable
-- as public PostgREST RPCs. Trigger execution does not depend on caller EXECUTE grants.
revoke all on function public.notify_website_sales_event() from public,anon,authenticated;
revoke all on function public.capture_website_sales_delivery_timestamps() from public,anon,authenticated;

commit;