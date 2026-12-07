begin;
revoke all on public.photo_studio_ai_usage from anon;
revoke all on public.photo_studio_audit_events from anon;
grant select on public.photo_studio_ai_usage to authenticated;
grant select on public.photo_studio_audit_events to authenticated;
commit;