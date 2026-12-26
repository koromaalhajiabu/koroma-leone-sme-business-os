-- Education Academic Accuracy & Security hardening.
-- Keeps authenticated CRUD subject to existing RLS while removing unnecessary
-- anonymous access and table-level privileges that bypass row policies.
DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'school_exams',
    'school_exam_results',
    'school_report_cards',
    'school_curriculum_settings',
    'school_students',
    'school_attendance',
    'campus_students',
    'campus_enrollments',
    'campus_course_prerequisites',
    'campus_program_course_requirements',
    'campus_exam_approvals',
    'campus_academic_standing_rules',
    'campus_audit_events'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM anon, PUBLIC', v_table);
    EXECUTE format('REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.%I FROM authenticated', v_table);
  END LOOP;
END $$;

-- This is an internal trigger function; it is not an RPC endpoint.
REVOKE ALL PRIVILEGES ON FUNCTION public.school_notify_guardians_exam_published()
  FROM PUBLIC, anon, authenticated;

-- Excused absences are not missed school sessions. Apply the same denominator
-- to the generated term report cards as the School Academic Intelligence view.
DO $$
DECLARE
  v_definition text;
  v_old text := 'case when count(*)=0 then null else round(100.0*count(*) filter(where a.status in (''present'',''late''))/count(*),2) end';
  v_new text := 'case when count(*) filter(where a.status <> ''excused'')=0 then null else round(100.0*count(*) filter(where a.status in (''present'',''late''))/nullif(count(*) filter(where a.status <> ''excused''),0),2) end';
BEGIN
  SELECT pg_get_functiondef(p.oid)
    INTO v_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public'
    AND p.proname='school_generate_weighted_term_report_cards';

  IF v_definition IS NULL THEN
    RAISE EXCEPTION 'Weighted report-card generator was not found';
  END IF;

  IF position(v_old in lower(v_definition))=0 THEN
    RAISE EXCEPTION 'Expected attendance calculation was not found; no report-card function was changed';
  END IF;

  EXECUTE replace(v_definition,v_old,v_new);
END $$;
