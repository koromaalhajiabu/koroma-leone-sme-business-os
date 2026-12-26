-- Return the authenticated staff member's workspace ID to their scoped portal only.
DO $$
DECLARE v_def text; v_name text; v_old text; v_new text;
BEGIN
  v_name := 'school_teacher_learning_data';
  SELECT pg_get_functiondef(p.oid) INTO v_def
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname=v_name;
  v_old := 'SELECT jsonb_build_object(' || E'\n    ' || '''teacher''';
  v_new := 'SELECT jsonb_build_object(' || E'\n    ' || '''business_id'',v_staff.business_id,' || E'\n    ' || '''teacher''';
  IF v_def IS NULL OR position(v_old in v_def)=0 THEN RAISE EXCEPTION 'School teacher portal payload anchor missing'; END IF;
  EXECUTE replace(v_def,v_old,v_new);

  v_name := 'campus_lecturer_learning_data';
  SELECT pg_get_functiondef(p.oid) INTO v_def
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname=v_name;
  v_old := 'SELECT jsonb_build_object(' || E'\n    ' || '''lecturer''';
  v_new := 'SELECT jsonb_build_object(' || E'\n    ' || '''business_id'',v_staff.business_id,' || E'\n    ' || '''lecturer''';
  IF v_def IS NULL OR position(v_old in v_def)=0 THEN RAISE EXCEPTION 'Campus lecturer portal payload anchor missing'; END IF;
  EXECUTE replace(v_def,v_old,v_new);
END $$;
