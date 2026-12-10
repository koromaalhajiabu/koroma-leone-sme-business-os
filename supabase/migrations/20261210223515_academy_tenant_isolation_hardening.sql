-- Restrict this single-tenant academy to Koroma Leone Tech's own SME workspace.
do $$
declare p record;
begin
 for p in select tablename,policyname from pg_policies where schemaname='public' and tablename like 'academy_%'
 loop execute format('drop policy if exists %I on public.%I',p.policyname,p.tablename); end loop;
end $$;

create policy academy_courses_public_catalog on public.academy_courses for select to anon,authenticated
using(status='published' and business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid);
create policy academy_courses_staff_manage on public.academy_courses for all to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));

create policy academy_lessons_enrolled_read on public.academy_lessons for select to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and is_published and exists(
 select 1 from public.academy_course_enrollments e where e.business_id=academy_lessons.business_id and e.course_id=academy_lessons.course_id
 and e.student_user_id=(select auth.uid()) and e.enrollment_status='active' and e.payment_status in('paid','waived')));
create policy academy_lessons_staff_manage on public.academy_lessons for all to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));

create policy academy_sessions_enrolled_read on public.academy_live_sessions for select to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and is_published and exists(
 select 1 from public.academy_course_enrollments e where e.business_id=academy_live_sessions.business_id and e.course_id=academy_live_sessions.course_id
 and e.student_user_id=(select auth.uid()) and e.enrollment_status='active' and e.payment_status in('paid','waived')));
create policy academy_sessions_staff_manage on public.academy_live_sessions for all to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));

create policy academy_assignments_enrolled_read on public.academy_assignments for select to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and is_published and exists(
 select 1 from public.academy_course_enrollments e where e.business_id=academy_assignments.business_id and e.course_id=academy_assignments.course_id
 and e.student_user_id=(select auth.uid()) and e.enrollment_status='active' and e.payment_status in('paid','waived')));
create policy academy_assignments_staff_manage on public.academy_assignments for all to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));

create policy academy_enrollments_student_read on public.academy_course_enrollments for select to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and student_user_id=(select auth.uid()));
create policy academy_enrollments_staff_manage on public.academy_course_enrollments for all to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));
create policy academy_enrollments_student_insert on public.academy_course_enrollments for insert to authenticated
with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and student_user_id=(select auth.uid()) and amount_paid=0 and verified_at is null and verified_by is null
 and ((amount_due=0 and payment_status='paid' and enrollment_status='active') or (amount_due>0 and payment_status='unpaid' and enrollment_status='pending'))
 and exists(select 1 from public.academy_courses c where c.id=academy_course_enrollments.course_id and c.business_id=academy_course_enrollments.business_id
 and c.status='published' and c.price=academy_course_enrollments.amount_due and c.currency='SLE'));
create policy academy_enrollments_student_submit_payment on public.academy_course_enrollments for update to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and student_user_id=(select auth.uid()) and payment_status in('unpaid','submitted')
 and enrollment_status='pending' and amount_paid=0 and verified_at is null and verified_by is null)
with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and student_user_id=(select auth.uid()) and payment_status='submitted'
 and enrollment_status='pending' and amount_paid=0 and verified_at is null and verified_by is null
 and exists(select 1 from public.academy_courses c where c.id=academy_course_enrollments.course_id and c.business_id=academy_course_enrollments.business_id
 and c.status='published' and c.price=academy_course_enrollments.amount_due and c.currency='SLE'));

create policy academy_submissions_student_read on public.academy_assignment_submissions for select to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and student_user_id=(select auth.uid()));
create policy academy_submissions_student_insert on public.academy_assignment_submissions for insert to authenticated
with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and student_user_id=(select auth.uid()) and exists(
 select 1 from public.academy_assignments a join public.academy_course_enrollments e on e.business_id=a.business_id and e.course_id=a.course_id
 where a.id=academy_assignment_submissions.assignment_id and a.business_id=academy_assignment_submissions.business_id and a.is_published
 and (a.due_at is null or a.due_at>=now()) and e.student_user_id=(select auth.uid()) and e.enrollment_status='active' and e.payment_status in('paid','waived')));
create policy academy_submissions_staff_manage on public.academy_assignment_submissions for all to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));

create policy academy_progress_student_read on public.academy_lesson_progress for select to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and student_user_id=(select auth.uid()));
create policy academy_progress_student_insert on public.academy_lesson_progress for insert to authenticated
with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and student_user_id=(select auth.uid()) and exists(
 select 1 from public.academy_lessons l join public.academy_course_enrollments e on e.business_id=l.business_id and e.course_id=l.course_id
 where l.id=academy_lesson_progress.lesson_id and l.business_id=academy_lesson_progress.business_id and l.is_published
 and e.student_user_id=(select auth.uid()) and e.enrollment_status='active' and e.payment_status in('paid','waived')));
create policy academy_progress_staff_manage on public.academy_lesson_progress for all to authenticated
using(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]))
with check(business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and has_business_role(business_id,array['owner'::business_role,'admin'::business_role,'manager'::business_role]));

create or replace function public.academy_request_enrollment(p_course_id uuid,p_student_name text,p_student_phone text default null)
returns uuid language plpgsql security invoker set search_path=public,auth as $$
declare v_user uuid:=auth.uid(); v_course public.academy_courses%rowtype; v_enrollment uuid; v_email text:=coalesce(auth.jwt()->>'email','');
begin
 if v_user is null then raise exception 'Please sign in before enrolling.'; end if;
 if length(trim(coalesce(p_student_name,'')))<2 then raise exception 'Enter your full name.'; end if;
 select * into v_course from public.academy_courses where id=p_course_id and business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid and status='published';
 if not found then raise exception 'This course is not currently available.'; end if;
 insert into public.academy_course_enrollments(business_id,course_id,student_user_id,student_name,student_email,student_phone,amount_due,amount_paid,payment_status,enrollment_status)
 values(v_course.business_id,v_course.id,v_user,trim(p_student_name),v_email,nullif(trim(coalesce(p_student_phone,'')),''),v_course.price,0,
 case when v_course.price=0 then 'paid' else 'unpaid' end,case when v_course.price=0 then 'active' else 'pending' end)
 on conflict(course_id,student_user_id) do nothing returning id into v_enrollment;
 if v_enrollment is null then select id into v_enrollment from public.academy_course_enrollments where course_id=p_course_id and student_user_id=v_user and business_id=v_course.business_id; end if;
 return v_enrollment;
end $$;
