
-- Koroma Leone Tech Education Teaching & Learning 3.0
-- Extends existing school assignments/resources and adds campus-section learning records.
-- All learner reads/writes are scoped through authenticated identity RPCs.

ALTER TABLE public.school_assignments
  ADD COLUMN IF NOT EXISTS lesson_plan_id uuid,
  ADD COLUMN IF NOT EXISTS learning_outcomes text NOT NULL DEFAULT '';

ALTER TABLE public.school_learning_resources
  ADD COLUMN IF NOT EXISTS lesson_plan_id uuid;

CREATE TABLE IF NOT EXISTS public.school_lesson_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.school_classes(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.school_subjects(id) ON DELETE CASCADE,
  lesson_title text NOT NULL CHECK (length(trim(lesson_title)) BETWEEN 3 AND 140),
  learning_objectives text NOT NULL DEFAULT '',
  lesson_content text NOT NULL DEFAULT '',
  planned_date date,
  duration_minutes integer NOT NULL DEFAULT 45 CHECK (duration_minutes BETWEEN 5 AND 240),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','completed')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.school_lesson_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  lesson_plan_id uuid NOT NULL REFERENCES public.school_lesson_plans(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.school_students(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  completed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  UNIQUE (lesson_plan_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.campus_lesson_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES public.campus_course_sections(id) ON DELETE CASCADE,
  lesson_title text NOT NULL CHECK (length(trim(lesson_title)) BETWEEN 3 AND 140),
  learning_objectives text NOT NULL DEFAULT '',
  lesson_content text NOT NULL DEFAULT '',
  planned_date date,
  duration_minutes integer NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 5 AND 300),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','completed')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.campus_learning_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES public.campus_course_sections(id) ON DELETE CASCADE,
  lesson_plan_id uuid REFERENCES public.campus_lesson_plans(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 140),
  description text NOT NULL DEFAULT '',
  resource_type text NOT NULL DEFAULT 'link' CHECK (resource_type IN ('document','video','link','audio','slides','worksheet')),
  external_url text,
  storage_path text,
  published boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (nullif(trim(coalesce(external_url,'')),'') IS NOT NULL OR nullif(trim(coalesce(storage_path,'')),'') IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.campus_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES public.campus_course_sections(id) ON DELETE CASCADE,
  lesson_plan_id uuid REFERENCES public.campus_lesson_plans(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 3 AND 140),
  instructions text NOT NULL DEFAULT '',
  learning_outcomes text NOT NULL DEFAULT '',
  assignment_type text NOT NULL DEFAULT 'assignment' CHECK (assignment_type IN ('assignment','quiz','project','practical','reading','other')),
  due_at timestamptz,
  max_score numeric NOT NULL DEFAULT 100 CHECK (max_score > 0 AND max_score <= 10000),
  published boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.campus_assignment_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  assignment_id uuid NOT NULL REFERENCES public.campus_assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.campus_students(id) ON DELETE CASCADE,
  submission_text text NOT NULL DEFAULT '',
  submitted_at timestamptz NOT NULL DEFAULT now(),
  is_late boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','late','returned','resubmitted')),
  score numeric,
  feedback text,
  graded_at timestamptz,
  graded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, student_id),
  CHECK (score IS NULL OR score >= 0)
);

CREATE TABLE IF NOT EXISTS public.campus_lesson_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  lesson_plan_id uuid NOT NULL REFERENCES public.campus_lesson_plans(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.campus_students(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  completed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  UNIQUE (lesson_plan_id, student_id)
);

-- Workspace and academic relationship guards.
CREATE OR REPLACE FUNCTION public.school_learning_plan_scope_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.school_classes c
    WHERE c.id=NEW.class_id AND c.business_id=NEW.business_id
  ) THEN RAISE EXCEPTION 'Choose a class in this school workspace'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.school_subjects s
    WHERE s.id=NEW.subject_id AND s.business_id=NEW.business_id
      AND (s.class_id IS NULL OR s.class_id=NEW.class_id)
  ) THEN RAISE EXCEPTION 'Choose a subject assigned to the selected class'; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.school_learning_assignment_scope_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
BEGIN
  IF NEW.lesson_plan_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.school_lesson_plans l
    WHERE l.id=NEW.lesson_plan_id AND l.business_id=NEW.business_id
      AND l.class_id=NEW.class_id AND l.subject_id=NEW.subject_id
  ) THEN RAISE EXCEPTION 'The linked lesson must belong to this class and subject'; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.school_learning_resource_scope_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
BEGIN
  IF NEW.class_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.school_classes c WHERE c.id=NEW.class_id AND c.business_id=NEW.business_id
  ) THEN RAISE EXCEPTION 'Choose a class in this school workspace'; END IF;
  IF NEW.subject_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.school_subjects s
    WHERE s.id=NEW.subject_id AND s.business_id=NEW.business_id
      AND (NEW.class_id IS NULL OR s.class_id IS NULL OR s.class_id=NEW.class_id)
  ) THEN RAISE EXCEPTION 'Choose a subject in this school workspace'; END IF;
  IF NEW.lesson_plan_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.school_lesson_plans l
    WHERE l.id=NEW.lesson_plan_id AND l.business_id=NEW.business_id
      AND (NEW.class_id IS NULL OR l.class_id=NEW.class_id)
      AND (NEW.subject_id IS NULL OR l.subject_id=NEW.subject_id)
  ) THEN RAISE EXCEPTION 'The linked lesson does not match this resource'; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.campus_learning_plan_scope_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.campus_course_sections s
    WHERE s.id=NEW.section_id AND s.business_id=NEW.business_id
  ) THEN RAISE EXCEPTION 'Choose a course section in this university workspace'; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.campus_learning_item_scope_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.campus_course_sections s
    WHERE s.id=NEW.section_id AND s.business_id=NEW.business_id
  ) THEN RAISE EXCEPTION 'Choose a course section in this university workspace'; END IF;
  IF NEW.lesson_plan_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.campus_lesson_plans l
    WHERE l.id=NEW.lesson_plan_id AND l.business_id=NEW.business_id AND l.section_id=NEW.section_id
  ) THEN RAISE EXCEPTION 'The linked lesson must belong to the selected course section'; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.campus_learning_submission_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
DECLARE v_max numeric;
BEGIN
  SELECT a.max_score INTO v_max
  FROM public.campus_assignments a
  WHERE a.id=NEW.assignment_id AND a.business_id=NEW.business_id;
  IF v_max IS NULL THEN RAISE EXCEPTION 'Assignment not found in this university workspace'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.campus_students s
    WHERE s.id=NEW.student_id AND s.business_id=NEW.business_id
  ) THEN RAISE EXCEPTION 'Student does not belong to this university workspace'; END IF;
  IF NEW.score IS NOT NULL AND (NEW.score<0 OR NEW.score>v_max) THEN
    RAISE EXCEPTION 'Score must be between 0 and the assignment maximum (%)',v_max;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS school_learning_plan_scope_guard ON public.school_lesson_plans;
CREATE TRIGGER school_learning_plan_scope_guard
BEFORE INSERT OR UPDATE ON public.school_lesson_plans
FOR EACH ROW EXECUTE FUNCTION public.school_learning_plan_scope_guard();

DROP TRIGGER IF EXISTS school_learning_assignment_scope_guard ON public.school_assignments;
CREATE TRIGGER school_learning_assignment_scope_guard
BEFORE INSERT OR UPDATE OF business_id,class_id,subject_id,lesson_plan_id ON public.school_assignments
FOR EACH ROW EXECUTE FUNCTION public.school_learning_assignment_scope_guard();

DROP TRIGGER IF EXISTS school_learning_resource_scope_guard ON public.school_learning_resources;
CREATE TRIGGER school_learning_resource_scope_guard
BEFORE INSERT OR UPDATE OF business_id,class_id,subject_id,lesson_plan_id ON public.school_learning_resources
FOR EACH ROW EXECUTE FUNCTION public.school_learning_resource_scope_guard();

DROP TRIGGER IF EXISTS campus_learning_plan_scope_guard ON public.campus_lesson_plans;
CREATE TRIGGER campus_learning_plan_scope_guard
BEFORE INSERT OR UPDATE ON public.campus_lesson_plans
FOR EACH ROW EXECUTE FUNCTION public.campus_learning_plan_scope_guard();

DROP TRIGGER IF EXISTS campus_learning_resource_scope_guard ON public.campus_learning_resources;
CREATE TRIGGER campus_learning_resource_scope_guard
BEFORE INSERT OR UPDATE OF business_id,section_id,lesson_plan_id ON public.campus_learning_resources
FOR EACH ROW EXECUTE FUNCTION public.campus_learning_item_scope_guard();

DROP TRIGGER IF EXISTS campus_learning_assignment_scope_guard ON public.campus_assignments;
CREATE TRIGGER campus_learning_assignment_scope_guard
BEFORE INSERT OR UPDATE OF business_id,section_id,lesson_plan_id ON public.campus_assignments
FOR EACH ROW EXECUTE FUNCTION public.campus_learning_item_scope_guard();

DROP TRIGGER IF EXISTS campus_learning_submission_guard ON public.campus_assignment_submissions;
CREATE TRIGGER campus_learning_submission_guard
BEFORE INSERT OR UPDATE ON public.campus_assignment_submissions
FOR EACH ROW EXECUTE FUNCTION public.campus_learning_submission_guard();

-- Audit updates on newly introduced institutional learning records.
DROP TRIGGER IF EXISTS school_lesson_plan_audit ON public.school_lesson_plans;
CREATE TRIGGER school_lesson_plan_audit AFTER INSERT OR UPDATE OR DELETE ON public.school_lesson_plans
FOR EACH ROW EXECUTE FUNCTION public.school_write_audit_event();
DROP TRIGGER IF EXISTS school_lesson_progress_audit ON public.school_lesson_progress;
CREATE TRIGGER school_lesson_progress_audit AFTER INSERT OR UPDATE OR DELETE ON public.school_lesson_progress
FOR EACH ROW EXECUTE FUNCTION public.school_write_audit_event();
DROP TRIGGER IF EXISTS campus_lesson_plan_audit ON public.campus_lesson_plans;
CREATE TRIGGER campus_lesson_plan_audit AFTER INSERT OR UPDATE OR DELETE ON public.campus_lesson_plans
FOR EACH ROW EXECUTE FUNCTION public.campus_write_audit_event();
DROP TRIGGER IF EXISTS campus_lesson_progress_audit ON public.campus_lesson_progress;
CREATE TRIGGER campus_lesson_progress_audit AFTER INSERT OR UPDATE OR DELETE ON public.campus_lesson_progress
FOR EACH ROW EXECUTE FUNCTION public.campus_write_audit_event();
DROP TRIGGER IF EXISTS campus_learning_resource_audit ON public.campus_learning_resources;
CREATE TRIGGER campus_learning_resource_audit AFTER INSERT OR UPDATE OR DELETE ON public.campus_learning_resources
FOR EACH ROW EXECUTE FUNCTION public.campus_write_audit_event();
DROP TRIGGER IF EXISTS campus_learning_assignment_audit ON public.campus_assignments;
CREATE TRIGGER campus_learning_assignment_audit AFTER INSERT OR UPDATE OR DELETE ON public.campus_assignments
FOR EACH ROW EXECUTE FUNCTION public.campus_write_audit_event();
DROP TRIGGER IF EXISTS campus_learning_submission_audit ON public.campus_assignment_submissions;
CREATE TRIGGER campus_learning_submission_audit AFTER INSERT OR UPDATE OR DELETE ON public.campus_assignment_submissions
FOR EACH ROW EXECUTE FUNCTION public.campus_write_audit_event();

-- RLS: class teachers and assigned lecturers can author content only for their assigned teaching scope.
ALTER TABLE public.school_lesson_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_lesson_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_lesson_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_learning_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_assignment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_lesson_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS school_lesson_plans_member_read ON public.school_lesson_plans;
CREATE POLICY school_lesson_plans_member_read ON public.school_lesson_plans
FOR SELECT TO authenticated USING (public.is_business_member(business_id));
DROP POLICY IF EXISTS school_lesson_plans_author_insert ON public.school_lesson_plans;
CREATE POLICY school_lesson_plans_author_insert ON public.school_lesson_plans
FOR INSERT TO authenticated WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_staff st
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE st.business_id=school_lesson_plans.business_id AND st.user_id=(SELECT auth.uid())
      AND st.employment_status='active' AND sm.is_active=true AND sm.school_role='teacher'
      AND ta.class_id=school_lesson_plans.class_id AND ta.subject_id=school_lesson_plans.subject_id
  )
);
DROP POLICY IF EXISTS school_lesson_plans_author_update ON public.school_lesson_plans;
CREATE POLICY school_lesson_plans_author_update ON public.school_lesson_plans
FOR UPDATE TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_staff st
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE st.business_id=school_lesson_plans.business_id AND st.user_id=(SELECT auth.uid())
      AND st.employment_status='active' AND sm.is_active=true AND sm.school_role='teacher'
      AND ta.class_id=school_lesson_plans.class_id AND ta.subject_id=school_lesson_plans.subject_id
  )
) WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_staff st
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE st.business_id=school_lesson_plans.business_id AND st.user_id=(SELECT auth.uid())
      AND st.employment_status='active' AND sm.is_active=true AND sm.school_role='teacher'
      AND ta.class_id=school_lesson_plans.class_id AND ta.subject_id=school_lesson_plans.subject_id
  )
);
DROP POLICY IF EXISTS school_lesson_plans_manager_delete ON public.school_lesson_plans;
CREATE POLICY school_lesson_plans_manager_delete ON public.school_lesson_plans
FOR DELETE TO authenticated USING (public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[]));

DROP POLICY IF EXISTS school_lesson_progress_manager_teacher_read ON public.school_lesson_progress;
CREATE POLICY school_lesson_progress_manager_teacher_read ON public.school_lesson_progress
FOR SELECT TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_lesson_plans lp
    JOIN public.school_teacher_assignments ta ON ta.business_id=lp.business_id AND ta.class_id=lp.class_id AND ta.subject_id=lp.subject_id
    JOIN public.school_staff st ON st.id=ta.staff_id AND st.business_id=ta.business_id
    JOIN public.school_memberships sm ON sm.user_id=st.user_id AND sm.business_id=st.business_id
    WHERE lp.id=school_lesson_progress.lesson_plan_id
      AND st.user_id=(SELECT auth.uid()) AND st.employment_status='active'
      AND sm.is_active=true AND sm.school_role='teacher'
  )
);

DROP POLICY IF EXISTS school_assignments_teacher_insert ON public.school_assignments;
CREATE POLICY school_assignments_teacher_insert ON public.school_assignments
FOR INSERT TO authenticated WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_staff st
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE st.business_id=school_assignments.business_id AND st.user_id=(SELECT auth.uid())
      AND st.employment_status='active' AND sm.is_active=true AND sm.school_role='teacher'
      AND ta.class_id=school_assignments.class_id AND ta.subject_id=school_assignments.subject_id
  )
);
DROP POLICY IF EXISTS school_assignments_teacher_update ON public.school_assignments;
CREATE POLICY school_assignments_teacher_update ON public.school_assignments
FOR UPDATE TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_staff st
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE st.business_id=school_assignments.business_id AND st.user_id=(SELECT auth.uid())
      AND st.employment_status='active' AND sm.is_active=true AND sm.school_role='teacher'
      AND ta.class_id=school_assignments.class_id AND ta.subject_id=school_assignments.subject_id
  )
) WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_staff st
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE st.business_id=school_assignments.business_id AND st.user_id=(SELECT auth.uid())
      AND st.employment_status='active' AND sm.is_active=true AND sm.school_role='teacher'
      AND ta.class_id=school_assignments.class_id AND ta.subject_id=school_assignments.subject_id
  )
);

DROP POLICY IF EXISTS school_resources_teacher_insert ON public.school_learning_resources;
CREATE POLICY school_resources_teacher_insert ON public.school_learning_resources
FOR INSERT TO authenticated WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_staff st
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE st.business_id=school_learning_resources.business_id AND st.user_id=(SELECT auth.uid())
      AND st.employment_status='active' AND sm.is_active=true AND sm.school_role='teacher'
      AND (school_learning_resources.class_id IS NULL OR ta.class_id=school_learning_resources.class_id)
      AND (school_learning_resources.subject_id IS NULL OR ta.subject_id=school_learning_resources.subject_id)
  )
);
DROP POLICY IF EXISTS school_resources_teacher_update ON public.school_learning_resources;
CREATE POLICY school_resources_teacher_update ON public.school_learning_resources
FOR UPDATE TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_staff st
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE st.business_id=school_learning_resources.business_id AND st.user_id=(SELECT auth.uid())
      AND st.employment_status='active' AND sm.is_active=true AND sm.school_role='teacher'
      AND (school_learning_resources.class_id IS NULL OR ta.class_id=school_learning_resources.class_id)
      AND (school_learning_resources.subject_id IS NULL OR ta.subject_id=school_learning_resources.subject_id)
  )
) WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_staff st
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE st.business_id=school_learning_resources.business_id AND st.user_id=(SELECT auth.uid())
      AND st.employment_status='active' AND sm.is_active=true AND sm.school_role='teacher'
      AND (school_learning_resources.class_id IS NULL OR ta.class_id=school_learning_resources.class_id)
      AND (school_learning_resources.subject_id IS NULL OR ta.subject_id=school_learning_resources.subject_id)
  )
);

DROP POLICY IF EXISTS school_assignment_submissions_teacher_read ON public.school_assignment_submissions;
CREATE POLICY school_assignment_submissions_teacher_read ON public.school_assignment_submissions
FOR SELECT TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_assignments a
    JOIN public.school_staff st ON st.business_id=a.business_id
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE a.id=school_assignment_submissions.assignment_id
      AND a.business_id=school_assignment_submissions.business_id
      AND st.user_id=(SELECT auth.uid()) AND st.employment_status='active'
      AND sm.is_active=true AND sm.school_role='teacher'
      AND ta.class_id=a.class_id AND ta.subject_id=a.subject_id
  )
);
DROP POLICY IF EXISTS school_assignment_submissions_teacher_update ON public.school_assignment_submissions;
CREATE POLICY school_assignment_submissions_teacher_update ON public.school_assignment_submissions
FOR UPDATE TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_assignments a
    JOIN public.school_staff st ON st.business_id=a.business_id
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE a.id=school_assignment_submissions.assignment_id
      AND a.business_id=school_assignment_submissions.business_id
      AND st.user_id=(SELECT auth.uid()) AND st.employment_status='active'
      AND sm.is_active=true AND sm.school_role='teacher'
      AND ta.class_id=a.class_id AND ta.subject_id=a.subject_id
  )
) WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.school_assignments a
    JOIN public.school_staff st ON st.business_id=a.business_id
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE a.id=school_assignment_submissions.assignment_id
      AND a.business_id=school_assignment_submissions.business_id
      AND st.user_id=(SELECT auth.uid()) AND st.employment_status='active'
      AND sm.is_active=true AND sm.school_role='teacher'
      AND ta.class_id=a.class_id AND ta.subject_id=a.subject_id
  )
);

DROP POLICY IF EXISTS campus_lesson_plans_member_read ON public.campus_lesson_plans;
CREATE POLICY campus_lesson_plans_member_read ON public.campus_lesson_plans
FOR SELECT TO authenticated USING (public.is_business_member(business_id));
DROP POLICY IF EXISTS campus_lesson_plans_lecturer_insert ON public.campus_lesson_plans;
CREATE POLICY campus_lesson_plans_lecturer_insert ON public.campus_lesson_plans
FOR INSERT TO authenticated WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_staff st
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE st.business_id=campus_lesson_plans.business_id AND st.user_id=(SELECT auth.uid())
      AND st.staff_role='lecturer' AND st.employment_status='active'
      AND sec.id=campus_lesson_plans.section_id
  )
);
DROP POLICY IF EXISTS campus_lesson_plans_lecturer_update ON public.campus_lesson_plans;
CREATE POLICY campus_lesson_plans_lecturer_update ON public.campus_lesson_plans
FOR UPDATE TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_staff st
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE st.business_id=campus_lesson_plans.business_id AND st.user_id=(SELECT auth.uid())
      AND st.staff_role='lecturer' AND st.employment_status='active'
      AND sec.id=campus_lesson_plans.section_id
  )
) WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_staff st
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE st.business_id=campus_lesson_plans.business_id AND st.user_id=(SELECT auth.uid())
      AND st.staff_role='lecturer' AND st.employment_status='active'
      AND sec.id=campus_lesson_plans.section_id
  )
);
DROP POLICY IF EXISTS campus_lesson_plans_manager_delete ON public.campus_lesson_plans;
CREATE POLICY campus_lesson_plans_manager_delete ON public.campus_lesson_plans
FOR DELETE TO authenticated USING (public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[]));

DROP POLICY IF EXISTS campus_learning_resources_member_read ON public.campus_learning_resources;
CREATE POLICY campus_learning_resources_member_read ON public.campus_learning_resources
FOR SELECT TO authenticated USING (public.is_business_member(business_id));
DROP POLICY IF EXISTS campus_learning_resources_lecturer_insert ON public.campus_learning_resources;
CREATE POLICY campus_learning_resources_lecturer_insert ON public.campus_learning_resources
FOR INSERT TO authenticated WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_staff st
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE st.business_id=campus_learning_resources.business_id AND st.user_id=(SELECT auth.uid())
      AND st.staff_role='lecturer' AND st.employment_status='active' AND sec.id=campus_learning_resources.section_id
  )
);
DROP POLICY IF EXISTS campus_learning_resources_lecturer_update ON public.campus_learning_resources;
CREATE POLICY campus_learning_resources_lecturer_update ON public.campus_learning_resources
FOR UPDATE TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_staff st
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE st.business_id=campus_learning_resources.business_id AND st.user_id=(SELECT auth.uid())
      AND st.staff_role='lecturer' AND st.employment_status='active' AND sec.id=campus_learning_resources.section_id
  )
) WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_staff st
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE st.business_id=campus_learning_resources.business_id AND st.user_id=(SELECT auth.uid())
      AND st.staff_role='lecturer' AND st.employment_status='active' AND sec.id=campus_learning_resources.section_id
  )
);

DROP POLICY IF EXISTS campus_assignments_member_read ON public.campus_assignments;
CREATE POLICY campus_assignments_member_read ON public.campus_assignments
FOR SELECT TO authenticated USING (public.is_business_member(business_id));
DROP POLICY IF EXISTS campus_assignments_lecturer_insert ON public.campus_assignments;
CREATE POLICY campus_assignments_lecturer_insert ON public.campus_assignments
FOR INSERT TO authenticated WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_staff st
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE st.business_id=campus_assignments.business_id AND st.user_id=(SELECT auth.uid())
      AND st.staff_role='lecturer' AND st.employment_status='active' AND sec.id=campus_assignments.section_id
  )
);
DROP POLICY IF EXISTS campus_assignments_lecturer_update ON public.campus_assignments;
CREATE POLICY campus_assignments_lecturer_update ON public.campus_assignments
FOR UPDATE TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_staff st
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE st.business_id=campus_assignments.business_id AND st.user_id=(SELECT auth.uid())
      AND st.staff_role='lecturer' AND st.employment_status='active' AND sec.id=campus_assignments.section_id
  )
) WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_staff st
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE st.business_id=campus_assignments.business_id AND st.user_id=(SELECT auth.uid())
      AND st.staff_role='lecturer' AND st.employment_status='active' AND sec.id=campus_assignments.section_id
  )
);

DROP POLICY IF EXISTS campus_assignment_submissions_staff_read ON public.campus_assignment_submissions;
CREATE POLICY campus_assignment_submissions_staff_read ON public.campus_assignment_submissions
FOR SELECT TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_assignments a
    JOIN public.campus_staff st ON st.business_id=a.business_id
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE a.id=campus_assignment_submissions.assignment_id
      AND a.business_id=campus_assignment_submissions.business_id
      AND st.user_id=(SELECT auth.uid()) AND st.staff_role='lecturer'
      AND st.employment_status='active' AND sec.id=a.section_id
  )
);
DROP POLICY IF EXISTS campus_assignment_submissions_staff_update ON public.campus_assignment_submissions;
CREATE POLICY campus_assignment_submissions_staff_update ON public.campus_assignment_submissions
FOR UPDATE TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_assignments a
    JOIN public.campus_staff st ON st.business_id=a.business_id
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE a.id=campus_assignment_submissions.assignment_id
      AND a.business_id=campus_assignment_submissions.business_id
      AND st.user_id=(SELECT auth.uid()) AND st.staff_role='lecturer'
      AND st.employment_status='active' AND sec.id=a.section_id
  )
) WITH CHECK (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_assignments a
    JOIN public.campus_staff st ON st.business_id=a.business_id
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE a.id=campus_assignment_submissions.assignment_id
      AND a.business_id=campus_assignment_submissions.business_id
      AND st.user_id=(SELECT auth.uid()) AND st.staff_role='lecturer'
      AND st.employment_status='active' AND sec.id=a.section_id
  )
);
DROP POLICY IF EXISTS campus_lesson_progress_staff_read ON public.campus_lesson_progress;
CREATE POLICY campus_lesson_progress_staff_read ON public.campus_lesson_progress
FOR SELECT TO authenticated USING (
  public.has_business_role(business_id,ARRAY['owner','admin','manager']::public.business_role[])
  OR EXISTS (
    SELECT 1 FROM public.campus_lesson_plans lp
    JOIN public.campus_staff st ON st.business_id=lp.business_id
    JOIN public.campus_course_sections sec ON sec.id=lp.section_id AND sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE lp.id=campus_lesson_progress.lesson_plan_id AND st.user_id=(SELECT auth.uid())
      AND st.staff_role='lecturer' AND st.employment_status='active'
  )
);

-- Remove anonymous access inherited from the project's default public-table grants.
REVOKE ALL PRIVILEGES ON TABLE public.school_assignments,public.school_assignment_submissions,public.school_learning_resources
  FROM anon,PUBLIC;
REVOKE TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.school_assignments,public.school_assignment_submissions,public.school_learning_resources
  FROM authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.school_lesson_plans,public.school_lesson_progress,
  public.campus_lesson_plans,public.campus_lesson_progress,public.campus_learning_resources,
  public.campus_assignments,public.campus_assignment_submissions FROM anon,PUBLIC;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.school_lesson_plans,public.campus_lesson_plans,
  public.campus_learning_resources,public.campus_assignments TO authenticated;
GRANT SELECT ON TABLE public.school_lesson_progress,public.campus_lesson_progress TO authenticated;
GRANT SELECT,UPDATE(score,feedback,status,graded_at,graded_by,updated_at)
  ON TABLE public.campus_assignment_submissions TO authenticated;
REVOKE TRUNCATE,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.school_lesson_plans,public.school_lesson_progress,
  public.campus_lesson_plans,public.campus_lesson_progress,public.campus_learning_resources,
  public.campus_assignments,public.campus_assignment_submissions FROM authenticated;

-- Learner portals call these identity-checked RPCs. They never select another learner's records.
CREATE OR REPLACE FUNCTION public.school_student_learning_data()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_student public.school_students%rowtype; v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_student FROM public.school_students
    WHERE user_id=auth.uid() AND status='active' ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active student profile is linked to this account'; END IF;

  SELECT jsonb_build_object(
    'lessons',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',lp.id,'title',lp.lesson_title,'objectives',lp.learning_objectives,
        'content',lp.lesson_content,'planned_date',lp.planned_date,
        'duration_minutes',lp.duration_minutes,'subject',su.name,
        'completed',EXISTS(SELECT 1 FROM public.school_lesson_progress p
          WHERE p.lesson_plan_id=lp.id AND p.student_id=v_student.id)
      ) ORDER BY lp.planned_date NULLS LAST,lp.created_at DESC)
      FROM public.school_lesson_plans lp
      JOIN public.school_subjects su ON su.id=lp.subject_id AND su.business_id=lp.business_id
      WHERE lp.business_id=v_student.business_id AND lp.class_id=v_student.class_id AND lp.status='published'
    ),'[]'::jsonb),
    'resources',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',r.id,'title',r.title,'description',r.description,'type',r.resource_type,
        'url',r.external_url,'lesson_plan_id',r.lesson_plan_id,'subject',su.name
      ) ORDER BY r.created_at DESC)
      FROM public.school_learning_resources r
      LEFT JOIN public.school_subjects su ON su.id=r.subject_id AND su.business_id=r.business_id
      WHERE r.business_id=v_student.business_id AND r.published=true
        AND (r.class_id IS NULL OR r.class_id=v_student.class_id)
        AND (r.subject_id IS NULL OR EXISTS (
          SELECT 1 FROM public.school_teacher_assignments ta
          WHERE ta.business_id=r.business_id AND ta.class_id=v_student.class_id AND ta.subject_id=r.subject_id
        ))
    ),'[]'::jsonb),
    'assignments',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',a.id,'title',a.title,'instructions',a.instructions,'learning_outcomes',a.learning_outcomes,
        'due_at',a.due_at,'max_score',a.max_score,'subject',su.name,
        'submission_id',sub.id,'submission_status',sub.status,'submitted_at',sub.submitted_at,
        'is_late',sub.is_late,'score',sub.score,'feedback',sub.feedback,'graded_at',sub.graded_at
      ) ORDER BY a.due_at NULLS LAST,a.created_at DESC)
      FROM public.school_assignments a
      JOIN public.school_subjects su ON su.id=a.subject_id AND su.business_id=a.business_id
      LEFT JOIN public.school_assignment_submissions sub
        ON sub.assignment_id=a.id AND sub.business_id=a.business_id AND sub.student_id=v_student.id
      WHERE a.business_id=v_student.business_id AND a.class_id=v_student.class_id AND a.published=true
    ),'[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.school_student_submit_assignment(p_assignment_id uuid,p_submission_text text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_student public.school_students%rowtype; v_assignment public.school_assignments%rowtype;
  v_existing public.school_assignment_submissions%rowtype; v_id uuid; v_late boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF length(trim(coalesce(p_submission_text,'')))=0 OR length(p_submission_text)>12000 THEN
    RAISE EXCEPTION 'Enter an assignment response (maximum 12,000 characters)';
  END IF;
  SELECT * INTO v_student FROM public.school_students
    WHERE user_id=auth.uid() AND status='active' ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active student profile is linked to this account'; END IF;
  SELECT * INTO v_assignment FROM public.school_assignments
    WHERE id=p_assignment_id AND business_id=v_student.business_id
      AND class_id=v_student.class_id AND published=true;
  IF NOT FOUND THEN RAISE EXCEPTION 'This assignment is not available to your class'; END IF;
  SELECT * INTO v_existing FROM public.school_assignment_submissions
    WHERE assignment_id=v_assignment.id AND student_id=v_student.id FOR UPDATE;
  IF FOUND AND v_existing.graded_by IS NOT NULL AND v_existing.status<>'returned' THEN
    RAISE EXCEPTION 'This assignment has already been graded. Contact your teacher for a correction.';
  END IF;
  v_late:=v_assignment.due_at IS NOT NULL AND v_assignment.due_at<now();
  INSERT INTO public.school_assignment_submissions
    (business_id,assignment_id,student_id,submission_text,submitted_at,status,is_late,score,feedback,graded_by)
  VALUES (v_student.business_id,v_assignment.id,v_student.id,trim(p_submission_text),now(),
    CASE WHEN v_existing.id IS NOT NULL THEN 'resubmitted' ELSE CASE WHEN v_late THEN 'late' ELSE 'submitted' END END,
    v_late,NULL,NULL,NULL)
  ON CONFLICT (assignment_id,student_id) DO UPDATE SET
    submission_text=excluded.submission_text,submitted_at=now(),status=excluded.status,
    is_late=excluded.is_late,score=NULL,feedback=NULL,graded_by=NULL
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.school_student_complete_lesson(p_lesson_plan_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_student public.school_students%rowtype; v_lesson public.school_lesson_plans%rowtype; v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_student FROM public.school_students
    WHERE user_id=auth.uid() AND status='active' ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active student profile is linked to this account'; END IF;
  SELECT * INTO v_lesson FROM public.school_lesson_plans
    WHERE id=p_lesson_plan_id AND business_id=v_student.business_id
      AND class_id=v_student.class_id AND status='published';
  IF NOT FOUND THEN RAISE EXCEPTION 'This lesson is not available to your class'; END IF;
  INSERT INTO public.school_lesson_progress(business_id,lesson_plan_id,student_id,completed_by)
  VALUES(v_student.business_id,v_lesson.id,v_student.id,auth.uid())
  ON CONFLICT(lesson_plan_id,student_id) DO UPDATE SET completed_at=now(),completed_by=auth.uid()
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.school_teacher_grade_assignment_submission(
  p_submission_id uuid,p_score numeric,p_feedback text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_staff public.school_staff%rowtype; v_sub public.school_assignment_submissions%rowtype;
  v_assignment public.school_assignments%rowtype;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_sub FROM public.school_assignment_submissions WHERE id=p_submission_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Submission not found'; END IF;
  SELECT * INTO v_assignment FROM public.school_assignments
    WHERE id=v_sub.assignment_id AND business_id=v_sub.business_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assignment not found'; END IF;
  IF NOT public.has_business_role(v_sub.business_id,ARRAY['owner','admin','manager']::public.business_role[]) THEN
    SELECT st.* INTO v_staff FROM public.school_staff st
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE st.business_id=v_sub.business_id AND st.user_id=auth.uid() AND st.employment_status='active'
      AND sm.is_active=true AND sm.school_role='teacher'
      AND ta.class_id=v_assignment.class_id AND ta.subject_id=v_assignment.subject_id
    LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'You are not assigned to this class and subject'; END IF;
  END IF;
  IF p_score IS NULL OR p_score<0 OR p_score>v_assignment.max_score THEN
    RAISE EXCEPTION 'Score must be between 0 and the assignment maximum (%)',v_assignment.max_score;
  END IF;
  UPDATE public.school_assignment_submissions
    SET score=p_score,feedback=nullif(trim(p_feedback),''),graded_by=auth.uid(),updated_at=now()
    WHERE id=p_submission_id AND business_id=v_sub.business_id;
  RETURN p_submission_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.campus_student_learning_data()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_student public.campus_students%rowtype; v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_student FROM public.campus_students
    WHERE user_id=auth.uid() AND status='active' ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active university student profile is linked to this account'; END IF;

  SELECT jsonb_build_object(
    'lessons',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',lp.id,'title',lp.lesson_title,'objectives',lp.learning_objectives,
        'content',lp.lesson_content,'planned_date',lp.planned_date,
        'duration_minutes',lp.duration_minutes,'course_code',c.course_code,'course_title',c.title,
        'section_code',sec.section_code,
        'completed',EXISTS(SELECT 1 FROM public.campus_lesson_progress p
          WHERE p.lesson_plan_id=lp.id AND p.student_id=v_student.id)
      ) ORDER BY lp.planned_date NULLS LAST,lp.created_at DESC)
      FROM public.campus_lesson_plans lp
      JOIN public.campus_course_sections sec ON sec.id=lp.section_id AND sec.business_id=lp.business_id
      JOIN public.campus_courses c ON c.id=sec.course_id AND c.business_id=sec.business_id
      JOIN public.campus_enrollments e ON e.section_id=sec.id AND e.business_id=sec.business_id
        AND e.student_id=v_student.id AND e.status='enrolled'
      WHERE lp.business_id=v_student.business_id AND lp.status='published'
    ),'[]'::jsonb),
    'resources',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',r.id,'title',r.title,'description',r.description,'type',r.resource_type,
        'url',r.external_url,'course_code',c.course_code,'course_title',c.title
      ) ORDER BY r.created_at DESC)
      FROM public.campus_learning_resources r
      JOIN public.campus_course_sections sec ON sec.id=r.section_id AND sec.business_id=r.business_id
      JOIN public.campus_courses c ON c.id=sec.course_id AND c.business_id=sec.business_id
      JOIN public.campus_enrollments e ON e.section_id=sec.id AND e.business_id=sec.business_id
        AND e.student_id=v_student.id AND e.status='enrolled'
      WHERE r.business_id=v_student.business_id AND r.published=true
    ),'[]'::jsonb),
    'assignments',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',a.id,'title',a.title,'instructions',a.instructions,'learning_outcomes',a.learning_outcomes,
        'due_at',a.due_at,'max_score',a.max_score,'assignment_type',a.assignment_type,
        'course_code',c.course_code,'course_title',c.title,'section_code',sec.section_code,
        'submission_id',sub.id,'submission_status',sub.status,'submitted_at',sub.submitted_at,
        'is_late',sub.is_late,'score',sub.score,'feedback',sub.feedback,'graded_at',sub.graded_at
      ) ORDER BY a.due_at NULLS LAST,a.created_at DESC)
      FROM public.campus_assignments a
      JOIN public.campus_course_sections sec ON sec.id=a.section_id AND sec.business_id=a.business_id
      JOIN public.campus_courses c ON c.id=sec.course_id AND c.business_id=sec.business_id
      JOIN public.campus_enrollments e ON e.section_id=sec.id AND e.business_id=sec.business_id
        AND e.student_id=v_student.id AND e.status='enrolled'
      LEFT JOIN public.campus_assignment_submissions sub
        ON sub.assignment_id=a.id AND sub.business_id=a.business_id AND sub.student_id=v_student.id
      WHERE a.business_id=v_student.business_id AND a.published=true
    ),'[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.campus_student_submit_assignment(p_assignment_id uuid,p_submission_text text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_student public.campus_students%rowtype; v_assignment public.campus_assignments%rowtype;
  v_existing public.campus_assignment_submissions%rowtype; v_id uuid; v_late boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF length(trim(coalesce(p_submission_text,'')))=0 OR length(p_submission_text)>12000 THEN
    RAISE EXCEPTION 'Enter an assignment response (maximum 12,000 characters)';
  END IF;
  SELECT * INTO v_student FROM public.campus_students
    WHERE user_id=auth.uid() AND status='active' ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active university student profile is linked to this account'; END IF;
  SELECT a.* INTO v_assignment
  FROM public.campus_assignments a
  JOIN public.campus_enrollments e ON e.section_id=a.section_id AND e.business_id=a.business_id
    AND e.student_id=v_student.id AND e.status='enrolled'
  WHERE a.id=p_assignment_id AND a.business_id=v_student.business_id AND a.published=true;
  IF NOT FOUND THEN RAISE EXCEPTION 'This assignment is not available to your enrolled course sections'; END IF;
  SELECT * INTO v_existing FROM public.campus_assignment_submissions
    WHERE assignment_id=v_assignment.id AND student_id=v_student.id FOR UPDATE;
  IF FOUND AND v_existing.graded_by IS NOT NULL AND v_existing.status<>'returned' THEN
    RAISE EXCEPTION 'This assignment has already been graded. Contact your lecturer for a correction.';
  END IF;
  v_late:=v_assignment.due_at IS NOT NULL AND v_assignment.due_at<now();
  INSERT INTO public.campus_assignment_submissions
    (business_id,assignment_id,student_id,submission_text,submitted_at,status,is_late,score,feedback,graded_by)
  VALUES (v_student.business_id,v_assignment.id,v_student.id,trim(p_submission_text),now(),
    CASE WHEN v_existing.id IS NOT NULL THEN 'resubmitted' ELSE CASE WHEN v_late THEN 'late' ELSE 'submitted' END END,
    v_late,NULL,NULL,NULL)
  ON CONFLICT (assignment_id,student_id) DO UPDATE SET
    submission_text=excluded.submission_text,submitted_at=now(),status=excluded.status,
    is_late=excluded.is_late,score=NULL,feedback=NULL,graded_by=NULL
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.campus_student_complete_lesson(p_lesson_plan_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_student public.campus_students%rowtype; v_lesson public.campus_lesson_plans%rowtype; v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_student FROM public.campus_students
    WHERE user_id=auth.uid() AND status='active' ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active university student profile is linked to this account'; END IF;
  SELECT lp.* INTO v_lesson
  FROM public.campus_lesson_plans lp
  JOIN public.campus_enrollments e ON e.section_id=lp.section_id AND e.business_id=lp.business_id
    AND e.student_id=v_student.id AND e.status='enrolled'
  WHERE lp.id=p_lesson_plan_id AND lp.business_id=v_student.business_id AND lp.status='published';
  IF NOT FOUND THEN RAISE EXCEPTION 'This lesson is not available to your enrolled course sections'; END IF;
  INSERT INTO public.campus_lesson_progress(business_id,lesson_plan_id,student_id,completed_by)
  VALUES(v_student.business_id,v_lesson.id,v_student.id,auth.uid())
  ON CONFLICT(lesson_plan_id,student_id) DO UPDATE SET completed_at=now(),completed_by=auth.uid()
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.campus_lecturer_grade_assignment_submission(
  p_submission_id uuid,p_score numeric,p_feedback text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_staff public.campus_staff%rowtype; v_sub public.campus_assignment_submissions%rowtype;
  v_assignment public.campus_assignments%rowtype;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_sub FROM public.campus_assignment_submissions WHERE id=p_submission_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Submission not found'; END IF;
  SELECT * INTO v_assignment FROM public.campus_assignments
    WHERE id=v_sub.assignment_id AND business_id=v_sub.business_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assignment not found'; END IF;
  IF NOT public.has_business_role(v_sub.business_id,ARRAY['owner','admin','manager']::public.business_role[]) THEN
    SELECT st.* INTO v_staff FROM public.campus_staff st
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE st.business_id=v_sub.business_id AND st.user_id=auth.uid()
      AND st.staff_role='lecturer' AND st.employment_status='active'
      AND sec.id=v_assignment.section_id LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'You are not assigned to this course section'; END IF;
  END IF;
  IF p_score IS NULL OR p_score<0 OR p_score>v_assignment.max_score THEN
    RAISE EXCEPTION 'Score must be between 0 and the assignment maximum (%)',v_assignment.max_score;
  END IF;
  UPDATE public.campus_assignment_submissions
    SET score=p_score,feedback=nullif(trim(p_feedback),''),graded_by=auth.uid(),graded_at=now(),updated_at=now()
    WHERE id=p_submission_id AND business_id=v_sub.business_id;
  RETURN p_submission_id;
END;
$function$;

-- Campus assignment creation/marking triggers keep records within their section.
CREATE INDEX IF NOT EXISTS school_lesson_plans_scope_idx
  ON public.school_lesson_plans(business_id,class_id,subject_id,status,planned_date);
CREATE INDEX IF NOT EXISTS school_lesson_progress_scope_idx
  ON public.school_lesson_progress(business_id,lesson_plan_id,student_id);
CREATE INDEX IF NOT EXISTS campus_lesson_plans_scope_idx
  ON public.campus_lesson_plans(business_id,section_id,status,planned_date);
CREATE INDEX IF NOT EXISTS campus_learning_resources_scope_idx
  ON public.campus_learning_resources(business_id,section_id,published,created_at DESC);
CREATE INDEX IF NOT EXISTS campus_assignments_scope_idx
  ON public.campus_assignments(business_id,section_id,published,due_at);
CREATE INDEX IF NOT EXISTS campus_assignment_submissions_review_idx
  ON public.campus_assignment_submissions(business_id,assignment_id,status,submitted_at);
CREATE INDEX IF NOT EXISTS campus_lesson_progress_scope_idx
  ON public.campus_lesson_progress(business_id,lesson_plan_id,student_id);

-- Lock private RPCs to authenticated sessions only.
REVOKE ALL ON FUNCTION public.school_student_learning_data() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.school_student_submit_assignment(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.school_student_complete_lesson(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.school_teacher_grade_assignment_submission(uuid,numeric,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.campus_student_learning_data() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.campus_student_submit_assignment(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.campus_student_complete_lesson(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.campus_lecturer_grade_assignment_submission(uuid,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.school_student_learning_data() TO authenticated;
GRANT EXECUTE ON FUNCTION public.school_student_submit_assignment(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.school_student_complete_lesson(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.school_teacher_grade_assignment_submission(uuid,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.campus_student_learning_data() TO authenticated;
GRANT EXECUTE ON FUNCTION public.campus_student_submit_assignment(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.campus_student_complete_lesson(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.campus_lecturer_grade_assignment_submission(uuid,numeric,text) TO authenticated;
