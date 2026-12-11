grant update,delete on table public.wassce_student_subjects to authenticated;
drop policy if exists wassce_student_subjects_student_update on public.wassce_student_subjects;
create policy wassce_student_subjects_student_update on public.wassce_student_subjects for update to authenticated
using(user_id=(select auth.uid()))
with check(user_id=(select auth.uid()) and exists(select 1 from public.wassce_subjects s where s.id=subject_id and s.is_active));
drop policy if exists wassce_student_subjects_student_delete on public.wassce_student_subjects;
create policy wassce_student_subjects_student_delete on public.wassce_student_subjects for delete to authenticated
using(user_id=(select auth.uid()));