-- Assignment submissions are written only through identity-checked RPCs.
REVOKE ALL PRIVILEGES ON TABLE public.school_assignment_submissions,
  public.campus_assignment_submissions FROM authenticated;
GRANT SELECT ON TABLE public.school_assignment_submissions,
  public.campus_assignment_submissions TO authenticated;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN
  ON TABLE public.school_assignment_submissions,
  public.campus_assignment_submissions FROM authenticated;
