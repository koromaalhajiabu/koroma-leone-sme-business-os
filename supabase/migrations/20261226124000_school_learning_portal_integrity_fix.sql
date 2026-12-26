-- Keep school learner learning data aligned with the actual submissions schema.
DO $$
DECLARE
  v_definition text;
  v_old text := '''is_late'',sub.is_late,''score'',sub.score,''feedback'',sub.feedback,''graded_at'',sub.graded_at';
  v_new text := '''is_late'',sub.is_late,''score'',sub.score,''feedback'',sub.feedback,''graded_by'',sub.graded_by';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_definition
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='school_student_learning_data';

  IF v_definition IS NULL OR position(v_old in v_definition)=0 THEN
    RAISE EXCEPTION 'Expected school learning response mapping was not found';
  END IF;
  EXECUTE replace(v_definition,v_old,v_new);
END $$;

-- Do not expose every student's response and marks to all business members.
-- Managers retain school_manager_write; assigned teachers retain their scoped
-- read/update policies. Learners receive only their own submission via RPC.
DROP POLICY IF EXISTS school_member_read ON public.school_assignment_submissions;
