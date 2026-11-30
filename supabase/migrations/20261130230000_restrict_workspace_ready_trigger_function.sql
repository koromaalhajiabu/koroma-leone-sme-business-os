-- Restrict direct API execution of a trigger-only SECURITY DEFINER function.
-- Existing trigger trg_notify_customer_business_workspace_ready remains installed.
REVOKE EXECUTE ON FUNCTION public.notify_customer_business_workspace_ready() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_customer_business_workspace_ready() TO postgres, service_role;
