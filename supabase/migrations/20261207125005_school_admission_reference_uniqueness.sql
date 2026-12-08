-- Prevent duplicate application references within an individual school.
-- Existing application rows are preserved.
create unique index if not exists school_admissions_business_application_number_uidx
on public.school_admissions (business_id, application_number);