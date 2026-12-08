-- Keep enrolment invoice generation under the caller's existing RLS permissions.
alter function public.school_generate_enrolment_fee_invoices(uuid, uuid) security invoker;
revoke all on function public.school_generate_enrolment_fee_invoices(uuid, uuid) from public, anon;
grant execute on function public.school_generate_enrolment_fee_invoices(uuid, uuid) to authenticated;
