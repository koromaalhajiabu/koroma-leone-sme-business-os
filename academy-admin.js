/* Standalone Koroma Leone Tech Digital Academy — owner-only administration */
(function(){
'use strict';
const SUPABASE_URL='https://nclncqlgnxnijlumznnt.supabase.co';
const KEY='sb_publishable_iPIsAysPnlvPCAoqntoNRg_dKcSZxKX';
const BUSINESS_ID='50b69fb6-688c-4f28-8755-12cb5c34dc77';
const db=window.supabase.createClient(SUPABASE_URL,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const $=id=>document.getElementById(id),esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let session=null,user=null,tab='overview',isInstructor=false,courses=[],lessons=[],sessions=[],assignments=[],enrolments=[],submissions=[],courseInstructors=[],quizzes=[],quizQuestions=[],quizAnswerKeys=[],quizAttempts=[],certificates=[],resources=[],lessonProgress=[];
const tabs=[['overview','Overview'],['analytics','Learning analytics'],['content-audit','Content quality audit'],['courses','Courses & fees'],['lessons','Lessons'],['sessions','Live classes'],['assignments','Assignments'],['enrolments','Student enrolments'],['submissions','Assignment review'],['quizzes','Online exams'],['instructors','Instructors'],['certificates','Certificates'],['resources','Resource library']];
const fmt=n=>{try{return new Intl.NumberFormat('en-SL',{style:'currency',currency:'SLE',maximumFractionDigits:2}).format(Number(n||0))}catch(_){return 'Le '+Number(n||0).toFixed(2)}};
const slug=s=>String(s||'course').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,65)||'course';
function notice(text,error){const e=$('adminMessage');e.textContent=text;e.classList.remove('hidden','error');if(error)e.classList.add('error')}
function hideNotice(){$('adminMessage').classList.add('hidden')}
function safeUrl(raw){if(!raw)return null;try{const u=new URL(raw);return u.protocol==='https:'?u.href:null}catch(_){return null}}
function courseOptions(){return '<option value="">Select course</option>'+courses.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.title)+'</option>').join('')}
async function authorised(){
 const {data,error}=await db.from('business_members').select('role,is_active').eq('business_id',BUSINESS_ID).eq('user_id',user.id).maybeSingle();
 if(error)throw error;
 if(data&&data.is_active&&['owner','admin','manager'].includes(String(data.role).toLowerCase())){isInstructor=false;return;}
 const assigned=await db.from('academy_course_instructors').select('id,course_id').eq('business_id',BUSINESS_ID).eq('instructor_user_id',user.id);
 if(assigned.error)throw assigned.error;
 if(!(assigned.data||[]).length)throw new Error('This account has not been assigned to manage any Academy courses.');
 isInstructor=true;
}
async function loadData(){
 const [a,b,c,d,e,f,g,h,i,j,k,l,m,n]=await Promise.all([
  db.from('academy_courses').select('*').eq('business_id',BUSINESS_ID).order('created_at',{ascending:false}),
  db.from('academy_lessons').select('*').eq('business_id',BUSINESS_ID).order('created_at',{ascending:false}),
  db.from('academy_live_sessions').select('*').eq('business_id',BUSINESS_ID).order('starts_at',{ascending:false}),
  db.from('academy_assignments').select('*').eq('business_id',BUSINESS_ID).order('created_at',{ascending:false}),
  db.from('academy_course_enrollments').select('*').eq('business_id',BUSINESS_ID).order('requested_at',{ascending:false}),
  db.from('academy_assignment_submissions').select('*').eq('business_id',BUSINESS_ID).order('submitted_at',{ascending:false}),
  db.from('academy_course_instructors').select('*').eq('business_id',BUSINESS_ID).order('created_at',{ascending:false}),
  db.from('academy_quizzes').select('*').eq('business_id',BUSINESS_ID).order('created_at',{ascending:false}),
  db.from('academy_quiz_questions').select('*').eq('business_id',BUSINESS_ID).order('question_order'),
  db.from('academy_quiz_answer_keys').select('*').eq('business_id',BUSINESS_ID),
  db.from('academy_certificates').select('*').eq('business_id',BUSINESS_ID).order('issued_at',{ascending:false}),
  db.from('academy_quiz_attempts').select('id,quiz_id,student_user_id,started_at,submitted_at,score,total_questions,score_percentage,passed').eq('business_id',BUSINESS_ID).order('started_at',{ascending:false}),
  db.from('academy_resources').select('*').eq('business_id',BUSINESS_ID).order('created_at',{ascending:false}),
  db.from('academy_lesson_progress').select('lesson_id,student_user_id,completed_at').eq('business_id',BUSINESS_ID).order('completed_at',{ascending:false})
 ]);
 for(const x of [a,b,c,d,e,f,g,h,i,j,k,l,m,n])if(x.error)throw x.error;
 courses=a.data||[];lessons=b.data||[];sessions=c.data||[];assignments=d.data||[];enrolments=e.data||[];submissions=f.data||[];
 courseInstructors=g.data||[];quizzes=h.data||[];quizQuestions=i.data||[];quizAnswerKeys=j.data||[];certificates=k.data||[];quizAttempts=l.data||[];resources=m.data||[];lessonProgress=n.data||[];
}
function table(headers,rows){return '<div class="tablewrap"><table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+(rows||'<tr><td colspan="'+headers.length+'">No records yet.</td></tr>')+'</tbody></table></div>'}
function courseName(id){const c=courses.find(x=>x.id===id);return c?c.title:'Course'}
function pill(value){const v=String(value||'');return '<span class="pill '+(['submitted','pending','unpaid','draft'].includes(v)?'pending':['rejected','cancelled','refunded'].includes(v)?'bad':'')+'">'+esc(v)+'</span>'}
function overview(){
 if(isInstructor)return '<div class="stats"><div class="stat"><small>Assigned courses</small><b>'+courses.length+'</b></div><div class="stat"><small>Lessons</small><b>'+lessons.length+'</b></div><div class="stat"><small>Assignments</small><b>'+assignments.length+'</b></div><div class="stat"><small>Quizzes</small><b>'+quizzes.length+'</b></div></div><section class="panel"><h3>Instructor workspace</h3><p class="sub">Manage learning materials, assignments, timed quizzes, live classes and assignment feedback for the courses assigned to you. Student payment and business administration controls are not available here.</p><div class="actions"><button class="btn primary" data-tab="lessons">Build a lesson</button><button class="btn" data-tab="quizzes">Manage examinations</button><button class="btn" data-tab="submissions">Review submissions</button></div></section>';
 const paid=enrolments.reduce((n,x)=>n+Number(x.amount_paid||0),0),due=enrolments.reduce((n,x)=>n+Math.max(0,Number(x.amount_due||0)-Number(x.amount_paid||0)),0);
 return '<div class="stats"><div class="stat"><small>Published courses</small><b>'+courses.filter(x=>x.status==='published').length+'</b></div><div class="stat"><small>Active learners</small><b>'+enrolments.filter(x=>x.enrollment_status==='active').length+'</b></div><div class="stat"><small>Verified receipts recorded</small><b>'+fmt(paid)+'</b></div><div class="stat"><small>Outstanding course fees</small><b>'+fmt(due)+'</b></div></div><section class="panel"><h3>Academy control centre</h3><p class="sub">Publish courses, build lessons, schedule online classes, issue assignments and manage enrolments. Payment totals include only amounts manually verified and recorded by authorised academy staff.</p><div class="actions"><button class="btn primary" data-tab="analytics">Open learning analytics</button><button class="btn" data-tab="courses">Create a course</button><button class="btn" data-tab="enrolments">Review student payments</button></div></section>'+table(['Latest student','Course','Amount due','Payment','Enrolment'],enrolments.slice(0,8).map(x=>'<tr><td><b>'+esc(x.student_name)+'</b><br><small>'+esc(x.student_email)+'</small></td><td>'+esc(courseName(x.course_id))+'</td><td>'+fmt(x.amount_due)+'</td><td>'+pill(x.payment_status)+'</td><td>'+pill(x.enrollment_status)+'</td></tr>').join(''));
}
function learningAnalyticsView(){
 if(isInstructor)return '<section class="panel"><h3>Learning analytics</h3><p class="sub">This dashboard is available to Academy administrators. Instructors continue to see the submissions and quiz results for their assigned courses.</p></section>';
 const active=enrolments.filter(e=>e.enrollment_status==='active'&&['paid','waived'].includes(e.payment_status));
 const day=86400000,now=Date.now();
 const progressRows=lessonProgress||[];
 const submittedRows=submissions||[];
 const attemptRows=quizAttempts||[];
 const publishedLessons=lessons.filter(l=>l.is_published);
 const publishedAssignments=assignments.filter(a=>a.is_published);
 const publishedQuizzes=quizzes.filter(q=>q.is_published);
 const latestFor=(rows,key,dateField)=>{
  const sorted=rows.slice().sort((a,b)=>new Date(b[dateField]||0)-new Date(a[dateField]||0));
  const map=new Map();
  sorted.forEach(row=>{if(!map.has(row[key]))map.set(row[key],row)});
  return map;
 };
 const activeMetrics=active.map(e=>{
  const courseLessons=publishedLessons.filter(l=>l.course_id===e.course_id);
  const lessonIds=new Set(courseLessons.map(l=>l.id));
  const done=new Set(progressRows.filter(p=>p.student_user_id===e.student_user_id&&lessonIds.has(p.lesson_id)).map(p=>p.lesson_id));
  const completed=done.size,lessonTotal=courseLessons.length;
  const pct=lessonTotal?Math.round(completed/lessonTotal*100):0;
  const courseAssignments=publishedAssignments.filter(a=>a.course_id===e.course_id);
  const courseAssignmentIds=new Set(courseAssignments.map(a=>a.id));
  const latestSubs=latestFor(submittedRows.filter(s=>s.student_user_id===e.student_user_id&&courseAssignmentIds.has(s.assignment_id)),'assignment_id','submitted_at');
  const graded=courseAssignments.filter(a=>{const x=latestSubs.get(a.id);return x&&x.score!==null&&x.score!==undefined}).length;
  const pendingGrade=courseAssignments.filter(a=>{const x=latestSubs.get(a.id);return x&&((x.score===null||x.score===undefined)||!x.graded_at)}).length;
  const courseQuizzes=publishedQuizzes.filter(q=>q.course_id===e.course_id);
  const courseQuizIds=new Set(courseQuizzes.map(q=>q.id));
  const latestAttempts=latestFor(attemptRows.filter(a=>a.student_user_id===e.student_user_id&&courseQuizIds.has(a.quiz_id)),'quiz_id','started_at');
  const passed=courseQuizzes.filter(q=>{const x=latestAttempts.get(q.id);return x&&x.submitted_at&&x.passed}).length;
  const submittedQuizCount=courseQuizzes.filter(q=>{const x=latestAttempts.get(q.id);return x&&x.submitted_at}).length;
  let assessmentScore=0,assessmentMax=0;
  courseAssignments.forEach(a=>{const x=latestSubs.get(a.id);if(x&&x.score!==null&&x.score!==undefined){assessmentScore+=Number(x.score);assessmentMax+=Number(a.max_score||0)}});
  courseQuizzes.forEach(q=>{const x=latestAttempts.get(q.id);if(x&&x.submitted_at){assessmentScore+=Number(x.score||0);assessmentMax+=Number(x.total_questions||0)}});
  const assessmentPct=assessmentMax?Math.round(assessmentScore/assessmentMax*10000)/100:0;
  const allLessonsDone=lessonTotal>0&&completed===lessonTotal;
  const allAssignmentsDone=courseAssignments.length===0||graded===courseAssignments.length;
  const allQuizzesPassed=courseQuizzes.length===0||passed===courseQuizzes.length;
  const certificateReady=allLessonsDone&&allAssignmentsDone&&allQuizzesPassed&&courseAssignments.length+courseQuizzes.length>0&&assessmentMax>0&&assessmentPct>=60;
  const certificateIssued=certificates.some(c=>c.enrollment_id===e.id&&c.status==='valid');
  const activityDates=[
   ...progressRows.filter(p=>p.student_user_id===e.student_user_id&&lessonIds.has(p.lesson_id)).map(p=>p.completed_at),
   ...submittedRows.filter(s=>s.student_user_id===e.student_user_id&&courseAssignmentIds.has(s.assignment_id)).map(s=>s.submitted_at),
   ...attemptRows.filter(a=>a.student_user_id===e.student_user_id&&courseQuizIds.has(a.quiz_id)).map(a=>a.started_at)
  ].filter(Boolean).map(v=>new Date(v).getTime()).filter(Number.isFinite);
  const lastActivity=activityDates.length?Math.max(...activityDates):null;
  const enrolledAt=new Date(e.requested_at||e.created_at||now).getTime();
  const daysEnrolled=Math.max(0,Math.floor((now-enrolledAt)/day));
  let issue='';
  if(daysEnrolled>=7&&!lastActivity)issue='No learning activity for 7+ days';
  else if(daysEnrolled>=14&&pct<35)issue='Course progress is below 35%';
  else if(pendingGrade>0)issue='Instructor feedback is pending';
  return {enrolment:e,course:courseName(e.course_id),completed,lessonTotal,pct,graded,assignmentTotal:courseAssignments.length,pendingGrade,passed,quizTotal:courseQuizzes.length,submittedQuizCount,assessmentPct,certificateReady,certificateIssued,lastActivity,daysEnrolled,issue};
 });
 const avgCompletion=activeMetrics.length?Math.round(activeMetrics.reduce((n,x)=>n+x.pct,0)/activeMetrics.length):null;
 const markingQueue=submittedRows.filter(s=>s.score===null||s.score===undefined||!s.graded_at).length;
 const latestQuizAttempts=[];
 const attemptKey=new Map();
 attemptRows.slice().sort((a,b)=>new Date(b.started_at||0)-new Date(a.started_at||0)).forEach(a=>{
  const key=a.student_user_id+'|'+a.quiz_id;
  if(!attemptKey.has(key))attemptKey.set(key,a);
 });
 attemptKey.forEach(a=>{if(a.submitted_at)latestQuizAttempts.push(a)});
 const passRate=latestQuizAttempts.length?Math.round(latestQuizAttempts.filter(a=>a.passed).length/latestQuizAttempts.length*100):null;
 const metrics='<div class="stats">'+
  '<div class="stat"><small>Active learners</small><b>'+active.length+'</b></div>'+
  '<div class="stat"><small>Average lesson completion</small><b>'+(avgCompletion===null?'—':avgCompletion+'%')+'</b></div>'+
  '<div class="stat"><small>Submissions awaiting grading</small><b>'+markingQueue+'</b></div>'+
  '<div class="stat"><small>Latest-attempt quiz pass rate</small><b>'+(passRate===null?'—':passRate+'%')+'</b></div></div>'+(active.length?'':'<section class="panel"><h3>Waiting for the first learner</h3><p class="sub">There are no active, paid or authorised-waived enrolments yet. Student progress, course completion and quiz pass-rate indicators will populate as learners enrol and begin studying.</p></section>');
 const courseRows=courses.filter(c=>c.status==='published').map(c=>{
  const group=activeMetrics.filter(x=>x.enrolment.course_id===c.id);
  const average=group.length?Math.round(group.reduce((n,x)=>n+x.pct,0)/group.length):null;
  const todo=group.reduce((n,x)=>n+x.pendingGrade,0);
  const lessonCount=publishedLessons.filter(l=>l.course_id===c.id).length;
  const assignmentCount=publishedAssignments.filter(a=>a.course_id===c.id).length;
  const quizCount=publishedQuizzes.filter(q=>q.course_id===c.id).length;
  const publishedResourceCount=resources.filter(r=>r.course_id===c.id&&r.is_published).length;
  return '<tr><td><b>'+esc(c.title)+'</b><br><small>'+esc(c.study_level||'')+'</small></td><td>'+group.length+'</td><td>'+lessonCount+'</td><td><div class="analytics-track"><span style="width:'+average+'%"></span></div><b>'+average+'%</b></td><td>'+todo+'</td><td>'+publishedResourceCount+'</td><td>'+assignmentCount+' / '+quizCount+'</td></tr>';
 }).join('');
 const watch=activeMetrics.filter(x=>x.issue).sort((a,b)=>a.pct-b.pct||b.daysEnrolled-a.daysEnrolled).slice(0,20);
 const watchRows=watch.map(x=>'<tr><td><b>'+esc(x.enrolment.student_name)+'</b><br><small>'+esc(x.enrolment.student_email)+'</small></td><td>'+esc(x.course)+'</td><td>'+x.pct+'%</td><td>'+x.completed+' / '+x.lessonTotal+'</td><td>'+esc(x.issue)+'</td><td>'+(x.lastActivity?esc(new Date(x.lastActivity).toLocaleDateString()):'No activity recorded')+'</td></tr>').join('');
 const recentSubmissions=submittedRows.slice().sort((a,b)=>new Date(b.submitted_at||0)-new Date(a.submitted_at||0)).slice(0,12).map(s=>{
  const a=assignments.find(x=>x.id===s.assignment_id)||{};
  const e=enrolments.find(x=>x.student_user_id===s.student_user_id&&x.course_id===a.course_id);
  return '<tr><td>'+esc(e?.student_name||s.student_user_id.slice(0,8))+'</td><td>'+esc(a.title||'Assignment')+'</td><td>'+esc(courseName(a.course_id))+'</td><td>'+esc(new Date(s.submitted_at).toLocaleDateString())+'</td><td>'+(s.score===null||s.score===undefined?'Awaiting grade':esc(s.score)+' / '+esc(a.max_score||''))+'</td></tr>';
 }).join('');
 return metrics+
  '<section class="panel"><div class="row"><div><h3>Course performance</h3><p class="sub">Progress is calculated from published lessons completed by active, paid or authorised-waived learners. Resource count includes published packs only.</p></div><span class="pill">'+courses.filter(c=>c.status==='published').length+' published courses</span></div>'+
  '<div class="tablewrap"><table><thead><tr><th>Course</th><th>Active learners</th><th>Lessons</th><th>Average progress</th><th>Feedback pending</th><th>Certificate-ready</th><th>Published packs</th><th>Assessments</th></tr></thead><tbody>'+(courseRows||'<tr><td colspan="8">No published courses.</td></tr>')+'</tbody></table></div></section>'+
  '<section class="panel"><h3>Learners needing attention</h3><p class="sub">Follow-up indicators are based on recorded learning activity. Newly enrolled learners are not flagged simply for having no progress yet.</p>'+
  '<div class="tablewrap"><table><thead><tr><th>Student</th><th>Course</th><th>Progress</th><th>Lessons</th><th>Follow-up reason</th><th>Last activity</th></tr></thead><tbody>'+(watchRows||'<tr><td colspan="6">No learners currently meet the follow-up thresholds.</td></tr>')+'</tbody></table></div></section>'+
  '<section class="panel"><h3>Recent assignment submissions</h3><p class="sub">The latest student submissions and grading status.</p>'+
  '<div class="tablewrap"><table><thead><tr><th>Student</th><th>Assignment</th><th>Course</th><th>Submitted</th><th>Result</th></tr></thead><tbody>'+(recentSubmissions||'<tr><td colspan="5">No assignment submissions recorded yet.</td></tr>')+'</tbody></table></div></section>'+
  '<section class="panel"><h3>Analytics definitions</h3><p class="sub">Average progress is the arithmetic mean of active learners’ completed published lessons divided by each learner’s published lesson total. Quiz pass rate uses each student’s latest submitted attempt per quiz. Certificate-ready counts exclude already-issued certificates and require all published lessons, graded assignments, passed quizzes and an overall assessment score of at least 60%. Feedback pending counts submitted work that has not yet been graded. Learner follow-up flags use 7 days without activity or at least 14 days enrolled with progress below 35%.</p></section>';
}

function coursesView(){
 const rows=courses.map(c=>'<tr><td><b>'+esc(c.title)+'</b><br><small>'+esc(c.category)+' · '+c.duration_weeks+' weeks</small><p class="sub">'+esc(c.description)+'</p><small><b>Outcomes:</b> '+esc(c.learning_outcomes)+'</small></td><td>'+esc(c.study_level.replace('_support','').replace('bachelors',"Bachelor's").replace('masters',"Master's"))+'</td><td>'+fmt(c.price)+'</td><td>'+pill(c.status)+'</td><td><div class="actions"><button class="btn" data-edit-course="'+esc(c.id)+'">Edit details & fee</button><button class="btn" data-course="'+esc(c.id)+'" data-next="'+(c.status==='published'?'archived':'published')+'">'+(c.status==='published'?'Archive':'Publish')+'</button></div></td></tr>').join('');
 return '<section class="panel"><h3 id="courseFormHeading">Create course</h3><p class="sub">Offer academic support, tutoring, exam preparation and professional skills courses. These are supplementary learning services, not awarded degrees or diplomas. Course fee changes apply to new enrolments; existing enrolment balances remain unchanged. Publish only after pricing and lesson content have been reviewed.</p><form id="courseForm"><input type="hidden" name="course_id"><div class="formgrid"><div class="field"><label>Course name</label><input name="title" required minlength="3" maxlength="160"></div><div class="field"><label>Category</label><input name="category" value="Academic support" required></div><div class="field"><label>Learning level</label><select name="study_level"><option value="diploma_support">Diploma-level support</option><option value="bachelors_support">Bachelor&#39;s-level support</option><option value="masters_support">Master&#39;s-level support</option><option value="professional">Professional skills</option></select></div><div class="field"><label>Delivery mode</label><select name="delivery_mode"><option value="blended">Blended</option><option value="live">Live classes</option><option value="self_paced">Self-paced</option></select></div><div class="field"><label>Course fee (SLE)</label><input name="price" type="number" min="0" step=".01" value="0" required></div><div class="field"><label>Duration in weeks</label><input name="duration_weeks" type="number" min="1" max="104" value="4" required></div><div class="field full"><label>Description</label><textarea name="description" required></textarea></div><div class="field full"><label>Learning outcomes</label><textarea name="learning_outcomes"></textarea></div></div><label class="check"><input type="checkbox" name="publish"> Publish immediately</label><div class="actions"><button class="btn primary" id="courseSaveButton" type="submit">Save course</button><button class="btn" type="button" id="resetCourseForm">Clear form</button></div></form></section><section class="panel"><h3>Course catalogue and programme outlines</h3>'+table(['Course','Level','Fee','Status','Action'],rows)+'</section>';
}
function lessonsView(){
 const rows=lessons.map(x=>'<tr><td><b>'+esc(x.title)+'</b><br><small>Lesson '+x.lesson_order+' · '+esc(x.content_type)+'</small></td><td>'+esc(courseName(x.course_id))+'</td><td>'+pill(x.is_published?'published':'draft')+'</td><td><div class="actions"><button class="btn" data-edit-lesson="'+esc(x.id)+'">Edit content</button><button class="btn" data-lesson="'+esc(x.id)+'" data-next="'+(!x.is_published)+'">'+(x.is_published?'Unpublish':'Publish')+'</button></div></td></tr>').join('');
 return '<section class="panel"><h3 id="lessonFormHeading">Build or edit a lesson</h3><p class="sub">Create detailed written learning material, link hosted lesson videos and attach downloadable PDFs or other HTTPS resources. Return to edit published content at any time.</p><form id="lessonForm"><input type="hidden" name="lesson_id"><div class="formgrid"><div class="field"><label>Course</label><select name="course_id" required>'+courseOptions()+'</select></div><div class="field"><label>Lesson title</label><input name="title" required maxlength="180"></div><div class="field"><label>Content type</label><select name="content_type"><option value="text">Written lesson</option><option value="video">Video lesson</option><option value="resource">Reading / resource</option></select></div><div class="field"><label>Lesson order</label><input name="lesson_order" type="number" min="1" value="1"></div><div class="field full"><label>Lesson content / instructor notes</label><textarea name="content" maxlength="50000" placeholder="Add the lesson text, examples, explanations, exercises and learning activities."></textarea></div><div class="field"><label>Video URL (HTTPS)</label><input name="video_url" type="url" placeholder="https://..."></div><div class="field"><label>Downloadable PDF / resource URL (HTTPS)</label><input name="resource_url" type="url" placeholder="Link to PDF, worksheet or other material"></div></div><label class="check"><input type="checkbox" name="publish"> Publish lesson to enrolled learners</label><div class="actions"><button class="btn primary" id="lessonSaveButton" type="submit">Save lesson</button><button class="btn" id="clearLessonForm" type="button">Clear form</button></div></form></section><section class="panel"><h3>Course lesson library</h3>'+table(['Lesson','Course','Status','Actions'],rows)+'</section>';
}
function sessionsView(){
 const rows=sessions.map(s=>'<tr><td>'+esc(s.title)+'<br><small>'+esc(new Date(s.starts_at).toLocaleString())+'</small></td><td>'+esc(courseName(s.course_id))+'</td><td>'+pill(s.session_status)+'</td><td>'+(safeUrl(s.meeting_url)?'<a href="'+esc(safeUrl(s.meeting_url))+'" target="_blank" rel="noopener">Meeting link ↗</a>':'Not set')+'</td></tr>').join('');
 return '<section class="panel"><h3>Schedule an online class</h3><p class="sub">Create a class schedule and supply the meeting URL from a video service you control. Only paid/waived active students see it.</p><form id="sessionForm"><div class="formgrid"><div class="field"><label>Course</label><select name="course_id" required>'+courseOptions()+'</select></div><div class="field"><label>Class title</label><input name="title" required></div><div class="field"><label>Start time</label><input type="datetime-local" name="starts_at" required></div><div class="field"><label>End time</label><input type="datetime-local" name="ends_at" required></div><div class="field full"><label>Meeting URL</label><input type="url" name="meeting_url" placeholder="https://..." required></div><div class="field full"><label>Class notes</label><textarea name="description"></textarea></div></div><label class="check"><input type="checkbox" name="publish" checked> Publish to active students</label><button class="btn primary" type="submit">Schedule class</button></form></section><section class="panel"><h3>Scheduled classes</h3>'+table(['Class','Course','Status','Meeting'],rows)+'</section>';
}
function assignmentsView(){
 const rows=assignments.map(a=>'<tr><td>'+esc(a.title)+'</td><td>'+esc(courseName(a.course_id))+'</td><td>'+(a.due_at?esc(new Date(a.due_at).toLocaleString()):'No deadline')+'</td><td>'+pill(a.is_published?'published':'draft')+'</td></tr>').join('');
 return '<section class="panel"><h3>Create assignment</h3><form id="assignmentForm"><div class="formgrid"><div class="field"><label>Course</label><select name="course_id" required>'+courseOptions()+'</select></div><div class="field"><label>Assignment title</label><input name="title" required></div><div class="field"><label>Due date</label><input name="due_at" type="datetime-local"></div><div class="field"><label>Maximum score</label><input name="max_score" type="number" min="1" value="100"></div><div class="field full"><label>Instructions</label><textarea name="instructions" required></textarea></div></div><label class="check"><input type="checkbox" name="publish"> Publish to students</label><button class="btn primary" type="submit">Save assignment</button></form></section><section class="panel"><h3>Assignments</h3>'+table(['Assignment','Course','Deadline','Status'],rows)+'</section>';
}
function enrolmentsView(){
 const rows=enrolments.map(e=>{
 let action='—';if(e.payment_status==='submitted')action='<button class="btn primary" data-verify="'+esc(e.id)+'">Verify and activate</button>';else if(e.payment_status==='unpaid'&&e.enrollment_status==='pending')action='<button class="btn" data-waive="'+esc(e.id)+'">Approve as waived</button>';
 return '<tr><td><b>'+esc(e.student_name)+'</b><br><small>'+esc(e.student_email)+' · '+esc(e.student_phone||'')+'</small></td><td>'+esc(courseName(e.course_id))+'</td><td>'+fmt(e.amount_due)+'</td><td>'+pill(e.payment_status)+'<br><small>'+esc(e.payment_method||'')+' '+esc(e.payment_reference||'')+'</small></td><td>'+pill(e.enrollment_status)+'</td><td>'+action+'</td></tr>';
 }).join('');
 return '<section class="panel"><h3>Student payment verification</h3><p class="sub">Check the actual Mobile Money or bank account statement before clicking verify. Verification sets the amount as received and activates course access. Waived enrolments must be genuinely authorised and documented. This portal does not collect or automatically confirm money.</p>'+table(['Student','Course','Fee','Payment reference','Access','Action'],rows)+'</section>';
}
function submissionsView(){
 const rows=submissions.map(s=>'<tr><td>'+esc(s.student_user_id.slice(0,8))+'</td><td>'+esc((assignments.find(a=>a.id===s.assignment_id)||{}).title||'Assignment')+'</td><td>'+esc(new Date(s.submitted_at).toLocaleString())+'</td><td>'+(s.score==null?'Not graded':esc(s.score))+'</td><td><button class="btn" data-grade="'+esc(s.id)+'">Review / grade</button></td></tr>').join('');
 return '<section class="panel"><h3>Assignment submissions</h3><p class="sub">Review the submitted work and record feedback and a score.</p>'+table(['Student ID','Assignment','Submitted','Score','Action'],rows)+'</section>';
}
function quizzesView(){
 const rows=quizzes.map(q=>{const count=quizQuestions.filter(x=>x.quiz_id===q.id).length,keyCount=quizAnswerKeys.filter(k=>quizQuestions.some(x=>x.id===k.question_id&&x.quiz_id===q.id)).length;return '<tr><td><b>'+esc(q.title)+'</b><br><small>'+esc(q.instructions)+'</small></td><td>'+esc(courseName(q.course_id))+'</td><td>'+count+' questions · '+q.time_limit_minutes+' min · '+q.max_attempts+' attempts</td><td>'+pill(q.is_published?'published':'draft')+'</td><td><button class="btn" data-quiz-state="'+esc(q.id)+'" data-next="'+(!q.is_published)+'">'+(q.is_published?'Unpublish':'Publish')+'</button></td></tr>'}).join('');
 const questionRows=quizQuestions.map(q=>{const key=quizAnswerKeys.find(k=>k.question_id===q.id);const quiz=quizzes.find(x=>x.id===q.quiz_id);const canEdit=quiz&&!quiz.is_published&&!quizAttempts.some(a=>a.quiz_id===quiz.id);return '<tr><td>'+esc(quiz?.title||'Quiz')+'</td><td>'+esc(q.question_text)+'</td><td>'+(key?Number(key.correct_option)+1:'Missing')+'</td><td>'+(canEdit?'<button class="btn" data-delete-question="'+esc(q.id)+'">Remove</button>':'Locked')+'</td></tr>'}).join('');
 const attemptRows=quizAttempts.slice(0,100).map(a=>{const quiz=quizzes.find(q=>q.id===a.quiz_id)||{};return '<tr><td>'+esc(quiz.title||'Quiz')+'</td><td>'+esc(courseName(quiz.course_id))+'</td><td>'+esc(a.student_user_id.slice(0,8))+'</td><td>'+esc(new Date(a.started_at).toLocaleString())+'</td><td>'+(a.submitted_at?esc(a.score)+' / '+esc(a.total_questions)+' ('+esc(a.score_percentage)+'%)':'In progress')+'</td><td>'+(a.submitted_at?pill(a.passed?'passed':'not passed'):pill('pending'))+'</td></tr>'}).join('');
 return '<section class="panel"><h3>Create an online examination</h3><p class="sub">Create a draft quiz, add at least three multiple-choice questions and answer keys, then publish. Students receive a timed attempt, maximum-attempt controls and automatic marking. Correct answers stay hidden until submission.</p><form id="quizForm"><div class="formgrid"><div class="field"><label>Course</label><select name="course_id" required>'+courseOptions()+'</select></div><div class="field"><label>Quiz title</label><input name="title" required maxlength="180"></div><div class="field"><label>Time limit (minutes)</label><input name="time_limit_minutes" type="number" min="1" max="240" value="20" required></div><div class="field"><label>Maximum attempts</label><input name="max_attempts" type="number" min="1" max="10" value="2" required></div><div class="field full"><label>Instructions</label><textarea name="instructions"></textarea></div></div><button class="btn primary" type="submit">Create quiz draft</button></form></section><section class="panel"><h3>Add a multiple-choice question</h3><form id="questionForm"><div class="formgrid"><div class="field"><label>Quiz</label><select name="quiz_id" required>'+quizzes.filter(q=>!q.is_published).map(q=>'<option value="'+esc(q.id)+'">'+esc(q.title)+'</option>').join('')+'</select></div><div class="field"><label>Correct option number (1–6)</label><input name="correct_option" type="number" min="1" max="6" value="1" required></div><div class="field full"><label>Question</label><textarea name="question_text" required minlength="5" maxlength="2000"></textarea></div><div class="field full"><label>Answer options (one per line; 2–6 options)</label><textarea name="options" required placeholder="Option A&#10;Option B&#10;Option C&#10;Option D"></textarea></div><div class="field full"><label>Explanation shown after submission (optional)</label><textarea name="explanation"></textarea></div></div><button class="btn primary" type="submit">Save question and answer key</button></form></section><section class="panel"><h3>Quiz publication</h3>'+table(['Quiz','Course','Configuration','Status','Action'],rows)+'</section><section class="panel"><h3>Question bank</h3>'+table(['Quiz','Question','Correct option (admin only)','Action'],questionRows)+'</section><section class="panel"><h3>Student examination attempts</h3><p class="sub">Results are limited to Academy staff and instructors assigned to the corresponding course. Student identifiers are abbreviated in this list.</p>'+table(['Quiz','Course','Student UID','Started','Result','Status'],attemptRows)+'</section>';
}
function instructorsView(){
 const rows=courseInstructors.map(i=>'<tr><td><b>'+esc(i.instructor_name)+'</b><br><small>'+esc(i.instructor_email)+'</small></td><td>'+esc(courseName(i.course_id))+'</td><td>'+esc(i.instructor_user_id)+'</td><td><button class="btn warn" data-remove-instructor="'+esc(i.id)+'">Remove access</button></td></tr>').join('');
 return '<section class="panel"><h3>Assign a course instructor</h3><p class="sub">Instructors must already have a Digital Academy account. Copy their Auth User UID from Supabase → Authentication → Users. Access is limited to the selected course. Instructors cannot view payment details or manage other workspaces.</p><form id="instructorForm"><div class="formgrid"><div class="field"><label>Course</label><select name="course_id" required>'+courseOptions()+'</select></div><div class="field"><label>Instructor full name</label><input name="instructor_name" required maxlength="160"></div><div class="field"><label>Instructor email</label><input name="instructor_email" type="email" required maxlength="254"></div><div class="field"><label>Supabase Auth User UID</label><input name="instructor_user_id" required pattern="[0-9a-fA-F-]{36}" placeholder="UUID from Authentication → Users"></div></div><button class="btn primary" type="submit">Assign instructor</button></form></section><section class="panel"><h3>Instructor access register</h3>'+table(['Instructor','Assigned course','Auth User UID','Action'],rows)+'</section><section class="panel"><h3>Instructor workspace</h3><a class="btn primary" href="./academy-instructor.html">Open instructor workspace ↗</a></section>';
}
function certificatesView(){
 const rows=certificates.map(c=>'<tr><td><b>'+esc(c.student_name)+'</b></td><td>'+esc(c.course_title)+'</td><td>'+esc(c.certificate_number)+'</td><td>'+esc(Number(c.score_percentage).toFixed(2))+'%</td><td>'+pill(c.status)+'</td><td><a class="btn" href="./academy-certificate.html?code='+encodeURIComponent(c.certificate_number)+'" target="_blank" rel="noopener">Verify / print</a></td></tr>').join('');
 return '<section class="panel"><h3>Completion certificates</h3><p class="sub">Issued only after every published lesson is completed, all published assignments are graded, every published quiz is passed, and the overall assessment score is at least 60%. These are Koroma Leone Tech course-completion certificates, not accredited academic degrees or diplomas.</p>'+table(['Student','Course','Certificate number','Score','Status','Document'],rows)+'</section>';
}
function contentQualityAuditView(){
 if(isInstructor)return '<section class="panel"><h3>Content quality audit</h3><p class="sub">This audit is available to Academy administrators.</p></section>';
 const published=courses.filter(c=>c.status==='published');
 const checks=published.map(c=>{
  const ls=lessons.filter(x=>x.course_id===c.id&&x.is_published);
  const as=assignments.filter(x=>x.course_id===c.id&&x.is_published);
  const qs=quizzes.filter(x=>x.course_id===c.id&&x.is_published);
  const rs=resources.filter(x=>x.course_id===c.id&&x.is_published);
  const courseIssues=[];
  if(String(c.description||'').trim().length<80)courseIssues.push('Course description is too short or missing.');
  if(String(c.learning_outcomes||'').trim().length<80)courseIssues.push('Learning outcomes are too short or missing.');
  if(ls.length<6)courseIssues.push('Fewer than 6 published lessons; review course coverage.');
  const thinLessons=ls.filter(x=>String(x.content||'').trim().length<120&&!safeUrl(x.video_url)&&!safeUrl(x.resource_url));
  if(thinLessons.length)courseIssues.push(thinLessons.length+' published lesson(s) have little or no text and no valid HTTPS media/resource link.');
  if(!as.length)courseIssues.push('No published assignment.');
  const weakAssignments=as.filter(x=>String(x.instructions||'').trim().length<40||Number(x.max_score||0)<=0);
  if(weakAssignments.length)courseIssues.push(weakAssignments.length+' published assignment(s) need clearer instructions or a positive maximum score.');
  if(!qs.length)courseIssues.push('No published quiz.');
  const quizIssues=[];
  qs.forEach(q=>{
   const qItems=quizQuestions.filter(x=>x.quiz_id===q.id);
   const keyed=qItems.filter(x=>quizAnswerKeys.some(k=>k.question_id===x.id));
   if(qItems.length<5)quizIssues.push(q.title+': only '+qItems.length+' question(s); review whether this is enough assessment coverage.');
   if(qItems.length===0||keyed.length!==qItems.length)quizIssues.push(q.title+': '+(qItems.length-keyed.length)+' question(s) missing answer keys.');
  });
  courseIssues.push(...quizIssues);
  if(!rs.length)courseIssues.push('No published downloadable resource pack.');
  const weakResources=rs.filter(x=>!String(x.title||'').trim()||String(x.description||'').trim().length<30||!String(x.file_name||'').trim()||!String(x.bucket_path||'').trim()||Number(x.file_size_bytes||0)<=0||String(x.mime_type||'')!=='application/zip');
  if(weakResources.length)courseIssues.push(weakResources.length+' resource record(s) have incomplete metadata or unexpected file type.');
  const passed=6-(courseIssues.length?1:0);
  return {course:c,lessons:ls,assignments:as,quizzes:qs,resources:rs,issues:courseIssues,thinLessons:thinLessons.length,questionCount:qs.reduce((n,q)=>n+quizQuestions.filter(x=>x.quiz_id===q.id).length,0),answerKeyCount:qs.reduce((n,q)=>n+quizQuestions.filter(x=>x.quiz_id===q.id&&quizAnswerKeys.some(k=>k.question_id===x.id)).length,0)};
 });
 const issueCourses=checks.filter(x=>x.issues.length);
 const lessonCount=checks.reduce((n,x)=>n+x.lessons.length,0);
 const questionCount=checks.reduce((n,x)=>n+x.questionCount,0);
 const answerKeyCount=checks.reduce((n,x)=>n+x.answerKeyCount,0);
 const totalQuizzes=checks.reduce((n,x)=>n+x.quizzes.length,0);
 const packCount=checks.reduce((n,x)=>n+x.resources.length,0);
 const rows=checks.map(x=>'<tr><td><b>'+esc(x.course.title)+'</b><br><small>'+esc(x.course.study_level||'')+'</small></td><td>'+x.lessons.length+'</td><td>'+x.assignments.length+'</td><td>'+x.quizzes.length+'</td><td>'+x.questionCount+' / '+x.answerKeyCount+'</td><td>'+x.resources.length+'</td><td><span class="pill '+(x.issues.length?'pending':'')+'">'+(x.issues.length?x.issues.length+' review item(s)':'Structural checks passed')+'</span><ul style="margin:7px 0 0;padding-left:16px">'+(x.issues.length?x.issues.map(i=>'<li>'+esc(i)+'</li>').join(''):'<li>No structural gaps detected by these checks.</li>')+'</ul></td></tr>').join('');
 return '<div class="stats"><div class="stat"><small>Published courses audited</small><b>'+published.length+'</b></div><div class="stat"><small>Published lessons</small><b>'+lessonCount+'</b></div><div class="stat"><small>Quiz questions / answer keys</small><b>'+questionCount+' / '+answerKeyCount+'</b></div><div class="stat"><small>Courses needing review</small><b>'+issueCourses.length+'</b></div></div>'+
 '<section class="panel"><div class="row"><div><h3>Automated course-content audit</h3><p class="sub">Checks course descriptions and outcomes, published lesson coverage, assignment instructions and scoring, quiz question/answer-key coverage, and resource-pack metadata. This is a structural completeness check, not an academic accreditation or subject-matter review.</p></div><span class="pill">'+(published.length?'Audit generated':'No published courses')+'</span></div>'+
 '<div class="actions"><button class="btn" id="refreshContentAudit">Refresh audit</button></div>'+
 (published.length?'<div class="tablewrap"><table><thead><tr><th>Course</th><th>Lessons</th><th>Assignments</th><th>Quizzes</th><th>Questions / keys</th><th>Resource packs</th><th>Findings</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="sub">There are no published courses to audit.</p>')+'</section>'+
 '<section class="panel"><h3>Interpretation and review limits</h3><p class="sub">The audit can detect missing records and weak metadata. It cannot determine whether explanations are factually correct, whether the teaching sequence is pedagogically sound, whether a quiz question is valid, or whether a ZIP actually contains every promised PDF, worksheet, presentation and project file. Those require instructor review of the actual materials.</p><p class="sub">A quiz with fewer than five questions is flagged for review, not automatically failed; the appropriate number depends on the learning objective and assessment design. No course is automatically unpublished or changed by this audit.</p><p class="sub">Current totals: '+totalQuizzes+' published quizzes, '+questionCount+' questions, '+answerKeyCount+' answer keys and '+packCount+' published resource-pack records.</p></section>';
}
function resourcesView(){
 const rows=resources.map(r=>{
  const course=courses.find(c=>c.id===r.course_id);
  const size=Number(r.file_size_bytes||0)<1048576?(Number(r.file_size_bytes||0)/1024).toFixed(1)+' KB':(Number(r.file_size_bytes||0)/1048576).toFixed(2)+' MB';
  return '<tr><td><b>'+esc(course?.title||'Course')+'</b><br><small>'+esc(r.file_name)+'</small></td><td>'+esc(r.resource_type.replace('_',' '))+'</td><td>'+size+'</td><td>'+pill(r.is_published?'published':'draft')+'</td><td><div class="actions"><button class="btn" data-resource-state="'+esc(r.id)+'" data-next="'+(!r.is_published)+'">'+(r.is_published?'Unpublish':'Publish')+'</button><button class="btn warn" data-delete-resource="'+esc(r.id)+'">Delete</button></div></td></tr>';
 }).join('');
 return '<section class="panel"><h3>Upload course resource packs</h3><p class="sub">Select the eight ZIP packs downloaded from the Academy resource release. Each ZIP must be named with its exact course slug (for example, diploma-academic-writing-referencing.zip). Files are uploaded to a private bucket and remain unpublished until you review and publish them. Maximum file size: 25 MB each.</p><form id="resourceUploadForm"><div class="field"><label>Course ZIP packages</label><input type="file" name="packages" accept=".zip,application/zip,application/x-zip-compressed" multiple required></div><div class="field"><label>Resource description</label><input name="description" maxlength="240" value="Complete course pack: study notes, weekly practical worksheets, instructor presentation, editable project tracker and project starter files."></div><button class="btn primary" type="submit">Upload selected course packs</button></form></section><section class="panel"><h3>Private course resource register</h3><p class="sub">Publish only after checking the course pack. Students can download published files only while their course enrolment is active and their payment is verified or waived.</p>'+table(['Course and file','Type','Size','Status','Actions'],rows)+'</section>';
}
function render(){
 const visibleTabs=isInstructor?tabs.filter(t=>['overview','lessons','sessions','assignments','submissions','quizzes','resources'].includes(t[0])):tabs;
 if(!visibleTabs.some(t=>t[0]===tab))tab='overview';
 $('tabs').innerHTML=visibleTabs.map(t=>'<button class="tab '+(tab===t[0]?'active':'')+'" data-tab="'+t[0]+'">'+t[1]+'</button>').join('');
 const views={overview:overview,analytics:learningAnalyticsView,'content-audit':contentQualityAuditView,courses:coursesView,lessons:lessonsView,sessions:sessionsView,assignments:assignmentsView,enrolments:enrolmentsView,submissions:submissionsView,quizzes:quizzesView,instructors:instructorsView,certificates:certificatesView,resources:resourcesView};
 $('view').innerHTML=views[tab]();
}
async function refresh(){await loadData();render();hideNotice()}
async function saveRow(tableName,row){const {error}=await db.from(tableName).insert(row);if(error)throw error;await refresh();notice('Saved successfully.')}
async function publishFirstReadyLesson(courseId){
 const alreadyPublished=lessons.some(x=>x.course_id===courseId&&x.is_published);
 if(alreadyPublished)return null;
 const firstReady=lessons.filter(x=>x.course_id===courseId&&(String(x.content||'').trim().length>=300||safeUrl(x.video_url)||safeUrl(x.resource_url))).sort((a,b)=>Number(a.lesson_order||0)-Number(b.lesson_order||0))[0];
 if(!firstReady)throw new Error('This course has no completed lesson yet. Add the lesson content or a valid video/resource link; the system will publish the first ready lesson automatically when you publish the course.');
 const {error}=await db.from('academy_lessons').update({is_published:true,updated_at:new Date().toISOString()}).eq('id',firstReady.id).eq('business_id',BUSINESS_ID);
 if(error)throw error;
 firstReady.is_published=true;
 return firstReady.title;
}
function resetCourseEditor(){const f=$('courseForm');if(!f)return;f.reset();f.elements.course_id.value='';$('courseFormHeading').textContent='Create course';$('courseSaveButton').textContent='Save course';}
$('tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b){tab=b.dataset.tab;render()}});
$('view').addEventListener('click',e=>{if(e.target.closest('#resetCourseForm'))resetCourseEditor();if(e.target.closest('#refreshContentAudit')){refresh().then(()=>{tab='content-audit';render();notice('Course quality audit refreshed. No course content or publication status was changed.');}).catch(err=>notice(err.message,true));}});
$('view').addEventListener('click',async e=>{
 try{
  const lessonEdit=e.target.closest('[data-edit-lesson]');if(lessonEdit){const row=lessons.find(x=>x.id===lessonEdit.dataset.editLesson);if(!row)return;tab='lessons';render();const form=$('lessonForm');form.elements.lesson_id.value=row.id;form.elements.course_id.value=row.course_id;form.elements.title.value=row.title;form.elements.content_type.value=row.content_type;form.elements.lesson_order.value=row.lesson_order;form.elements.content.value=row.content||'';form.elements.video_url.value=row.video_url||'';form.elements.resource_url.value=row.resource_url||'';form.elements.publish.checked=!!row.is_published;$('lessonFormHeading').textContent='Edit lesson content';$('lessonSaveButton').textContent='Update lesson';form.scrollIntoView({behavior:'smooth',block:'start'});return;}
  const edit=e.target.closest('[data-edit-course]');if(edit){const row=courses.find(x=>x.id===edit.dataset.editCourse);if(!row)return;tab='courses';render();const f=$('courseForm');f.elements.course_id.value=row.id;f.elements.title.value=row.title;f.elements.category.value=row.category;f.elements.study_level.value=row.study_level;f.elements.delivery_mode.value=row.delivery_mode;f.elements.price.value=Number(row.price||0);f.elements.duration_weeks.value=row.duration_weeks;f.elements.description.value=row.description||'';f.elements.learning_outcomes.value=row.learning_outcomes||'';f.elements.publish.checked=row.status==='published';$('courseFormHeading').textContent='Edit course and pricing';$('courseSaveButton').textContent='Update course';f.scrollIntoView({behavior:'smooth',block:'start'});return;}
  const c=e.target.closest('[data-course]');if(c){const id=c.dataset.course,next=c.dataset.next;const row=courses.find(x=>x.id===id);if(next==='published'&&Number(row?.price||0)===0&&!window.confirm('This course fee is SLE 0.00. Publish it as a free course?'))return;const autoPublishedLesson=next==='published'?await publishFirstReadyLesson(id):null;const {error}=await db.from('academy_courses').update({status:next,published_at:next==='published'?(row?.published_at||new Date().toISOString()):null,updated_at:new Date().toISOString()}).eq('id',id).eq('business_id',BUSINESS_ID);if(error)throw error;await refresh();if(autoPublishedLesson)notice('Course published. The first lesson, “'+autoPublishedLesson+'”, was published automatically.');return;}
  const removeInstructor=e.target.closest('[data-remove-instructor]');if(removeInstructor){if(!window.confirm('Remove this instructor\'s course access?'))return;const {error}=await db.from('academy_course_instructors').delete().eq('id',removeInstructor.dataset.removeInstructor).eq('business_id',BUSINESS_ID);if(error)throw error;await refresh();notice('Instructor access removed.');return;}
  const deleteQuestion=e.target.closest('[data-delete-question]');if(deleteQuestion){if(!window.confirm('Remove this question and its answer key?'))return;const {error}=await db.from('academy_quiz_questions').delete().eq('id',deleteQuestion.dataset.deleteQuestion).eq('business_id',BUSINESS_ID);if(error)throw error;await refresh();notice('Question removed.');return;}
  const quizState=e.target.closest('[data-quiz-state]');if(quizState){const row=quizzes.find(q=>q.id===quizState.dataset.quizState);const next=quizState.dataset.next==='true';if(next){const count=quizQuestions.filter(q=>q.quiz_id===row.id).length;const keys=quizAnswerKeys.filter(k=>quizQuestions.some(q=>q.quiz_id===row.id&&q.id===k.question_id)).length;if(count<3||keys!==count){notice('Add at least three questions and a correct answer key for every question before publishing.',true);return;}if(!window.confirm('Publish this timed quiz to enrolled students?'))return;}const {error}=await db.from('academy_quizzes').update({is_published:next,updated_at:new Date().toISOString()}).eq('id',row.id).eq('business_id',BUSINESS_ID);if(error)throw error;await refresh();notice(next?'Quiz published.':'Quiz unpublished.');return;}
  const l=e.target.closest('[data-lesson]');if(l){const {error}=await db.from('academy_lessons').update({is_published:l.dataset.next==='true',updated_at:new Date().toISOString()}).eq('id',l.dataset.lesson).eq('business_id',BUSINESS_ID);if(error)throw error;await refresh();return;}
  const v=e.target.closest('[data-verify]');if(v){const row=enrolments.find(x=>x.id===v.dataset.verify);if(!row||!window.confirm('Confirm that '+fmt(row.amount_due)+' has actually been received for '+row.student_name+'?'))return;const {error}=await db.from('academy_course_enrollments').update({amount_paid:row.amount_due,payment_status:'paid',enrollment_status:'active',verified_at:new Date().toISOString(),verified_by:user.id,updated_at:new Date().toISOString()}).eq('id',row.id).eq('business_id',BUSINESS_ID);if(error)throw error;await refresh();notice('Payment recorded as verified and learning access activated.');return;}
  const w=e.target.closest('[data-waive]');if(w){const row=enrolments.find(x=>x.id===w.dataset.waive);const note=window.prompt('Enter the reason for waiving this course fee:');if(!note||note.trim().length<4)return;const {error}=await db.from('academy_course_enrollments').update({payment_status:'waived',payment_note:'Waiver: '+note.trim(),enrollment_status:'active',verified_at:new Date().toISOString(),verified_by:user.id,updated_at:new Date().toISOString()}).eq('id',row.id).eq('business_id',BUSINESS_ID);if(error)throw error;await refresh();notice('Waived enrolment activated.');return;}
  const resourceState=e.target.closest('[data-resource-state]');
  if(resourceState){
   const row=resources.find(r=>r.id===resourceState.dataset.resourceState);
   if(!row)return;
   const next=resourceState.dataset.next==='true';
   if(next&&!window.confirm('Publish this course resource pack for active, paid or waived students?'))return;
   if(!next&&!window.confirm('Unpublish this course resource pack? Students will lose access to new downloads.'))return;
   const {error}=await db.from('academy_resources').update({is_published:next,updated_at:new Date().toISOString()}).eq('id',row.id).eq('business_id',BUSINESS_ID);
   if(error)throw error;await refresh();notice(next?'Resource pack published.':'Resource pack unpublished.');return;
  }
  const deleteResource=e.target.closest('[data-delete-resource]');
  if(deleteResource){
   const row=resources.find(r=>r.id===deleteResource.dataset.deleteResource);
   if(!row||!window.confirm('Permanently delete this resource pack and its stored file?'))return;
   const {error:storageError}=await db.storage.from('academy-course-resources').remove([row.bucket_path]);
   if(storageError)throw storageError;
   const {error}=await db.from('academy_resources').delete().eq('id',row.id).eq('business_id',BUSINESS_ID);
   if(error)throw error;await refresh();notice('Resource pack and stored file deleted.');return;
  }
  const g=e.target.closest('[data-grade]');if(g){const row=submissions.find(x=>x.id===g.dataset.grade);const response=window.prompt('Submitted response:\n\n'+row.response_text+'\n\nEnter score (blank to cancel):',row.score==null?'':String(row.score));if(response===null||response.trim()==='')return;const score=Number(response);const a=assignments.find(x=>x.id===row.assignment_id);if(!Number.isFinite(score)||score<0||score>Number(a.max_score)){window.alert('Score must be between 0 and '+a.max_score);return;}const feedback=window.prompt('Feedback for the student (optional):',row.feedback||'')||'';const {error}=await db.from('academy_assignment_submissions').update({score,feedback,graded_at:new Date().toISOString(),graded_by:user.id}).eq('id',row.id).eq('business_id',BUSINESS_ID);if(error)throw error;await refresh();notice('Assignment graded.');return;}
 }catch(err){notice(err.message||'Action failed.',true)}
});
$('view').addEventListener('submit',async ev=>{
 ev.preventDefault();const f=ev.target,fd=new FormData(f);
 try{
  if(f.id==='courseForm'){const courseId=String(fd.get('course_id')||''),title=String(fd.get('title')||'').trim(),price=Number(fd.get('price')),publish=!!fd.get('publish');if(publish&&!courseId)throw new Error('Save the course first. When you publish it later, the system will automatically publish its first completed lesson.');if(publish&&price===0&&!window.confirm('You are publishing this course with a fee of SLE 0.00. Students will be able to enrol for free. Continue?'))return;const autoPublishedLesson=publish?await publishFirstReadyLesson(courseId):null;const payload={title,category:String(fd.get('category')||'Academic support').trim(),study_level:fd.get('study_level'),delivery_mode:fd.get('delivery_mode'),description:String(fd.get('description')||'').trim(),learning_outcomes:String(fd.get('learning_outcomes')||'').trim(),price,currency:'SLE',duration_weeks:Number(fd.get('duration_weeks')),status:publish?'published':'draft',updated_at:new Date().toISOString()};if(courseId){const prior=courses.find(x=>x.id===courseId);if(!prior)throw new Error('This course could not be found. Refresh and try again.');payload.published_at=publish?(prior.published_at||new Date().toISOString()):null;const {error}=await db.from('academy_courses').update(payload).eq('id',courseId).eq('business_id',BUSINESS_ID);if(error)throw error;await refresh();notice(autoPublishedLesson?'Course details updated. The first lesson, “'+autoPublishedLesson+'”, was published automatically. Existing enrolment fees are unchanged.':'Course details and pricing updated. Existing enrolment fees are unchanged.');}else{payload.slug=slug(title)+'-'+Date.now().toString(36);payload.created_by=user.id;payload.published_at=publish?new Date().toISOString():null;await saveRow('academy_courses',{business_id:BUSINESS_ID,...payload});}resetCourseEditor();return;}
  if(f.id==='lessonForm'){const video=safeUrl(fd.get('video_url')),resource=safeUrl(fd.get('resource_url')),lessonId=String(fd.get('lesson_id')||'');if(fd.get('video_url')&&!video)throw new Error('Video link must be a valid HTTPS URL.');if(fd.get('resource_url')&&!resource)throw new Error('Resource link must be a valid HTTPS URL.');const payload={business_id:BUSINESS_ID,course_id:fd.get('course_id'),title:String(fd.get('title')||'').trim(),content_type:fd.get('content_type'),lesson_order:Number(fd.get('lesson_order')||1),content:String(fd.get('content')||''),video_url:video,resource_url:resource,is_published:!!fd.get('publish'),updated_at:new Date().toISOString()};if(lessonId){const {error}=await db.from('academy_lessons').update(payload).eq('id',lessonId).eq('business_id',BUSINESS_ID);if(error)throw error;await refresh();notice('Lesson updated.');}else{payload.created_by=user.id;await saveRow('academy_lessons',payload);}f.reset();f.elements.lesson_id.value='';$('lessonFormHeading').textContent='Build or edit a lesson';$('lessonSaveButton').textContent='Save lesson';return;}
  if(f.id==='sessionForm'){const start=new Date(fd.get('starts_at')),end=new Date(fd.get('ends_at')),meeting=safeUrl(fd.get('meeting_url'));if(!meeting)throw new Error('Use a valid HTTPS meeting URL.');if(!(end>start))throw new Error('Class end time must be after its start time.');await saveRow('academy_live_sessions',{business_id:BUSINESS_ID,course_id:fd.get('course_id'),title:String(fd.get('title')||'').trim(),description:String(fd.get('description')||''),starts_at:start.toISOString(),ends_at:end.toISOString(),meeting_url:meeting,is_published:!!fd.get('publish'),created_by:user.id});f.reset();return;}
  if(f.id==='quizForm'){const payload={business_id:BUSINESS_ID,course_id:fd.get('course_id'),title:String(fd.get('title')||'').trim(),instructions:String(fd.get('instructions')||''),time_limit_minutes:Number(fd.get('time_limit_minutes')||20),max_attempts:Number(fd.get('max_attempts')||2),is_published:false,created_by:user.id};await saveRow('academy_quizzes',payload);f.reset();return;}
  if(f.id==='questionForm'){const options=String(fd.get('options')||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);const correct=Number(fd.get('correct_option'))-1;if(options.length<2||options.length>6)throw new Error('Enter between two and six answer options, one per line.');if(!Number.isInteger(correct)||correct<0||correct>=options.length)throw new Error('Choose a correct option that matches the entered options.');const {data:q,error}=await db.from('academy_quiz_questions').insert({business_id:BUSINESS_ID,quiz_id:fd.get('quiz_id'),question_text:String(fd.get('question_text')||'').trim(),options,question_order:quizQuestions.filter(x=>x.quiz_id===fd.get('quiz_id')).length+1}).select('id').single();if(error)throw error;const {error:keyError}=await db.from('academy_quiz_answer_keys').insert({business_id:BUSINESS_ID,question_id:q.id,correct_option:correct,explanation:String(fd.get('explanation')||'').trim()});if(keyError)throw keyError;await refresh();notice('Question and protected answer key saved.');return;}
  if(f.id==='instructorForm'){const uid=String(fd.get('instructor_user_id')||'').trim();if(!/^[0-9a-f-]{36}$/i.test(uid))throw new Error('Enter a valid Supabase Auth user UUID.');const payload={business_id:BUSINESS_ID,course_id:fd.get('course_id'),instructor_user_id:uid,instructor_name:String(fd.get('instructor_name')||'').trim(),instructor_email:String(fd.get('instructor_email')||'').trim().toLowerCase(),assigned_by:user.id};const {error}=await db.from('academy_course_instructors').insert(payload);if(error)throw error;await refresh();notice('Instructor assigned to the selected course.');return;}
  if(f.id==='assignmentForm'){const due=fd.get('due_at');await saveRow('academy_assignments',{business_id:BUSINESS_ID,course_id:fd.get('course_id'),title:String(fd.get('title')||'').trim(),instructions:String(fd.get('instructions')||''),due_at:due?new Date(due).toISOString():null,max_score:Number(fd.get('max_score')||100),is_published:!!fd.get('publish'),created_by:user.id});f.reset();return;}
  if(f.id==='resourceUploadForm'){
   const files=Array.from(fd.getAll('packages')).filter(file=>file&&file.size>0);
   if(!files.length)throw new Error('Select at least one course ZIP package.');
   const description=String(fd.get('description')||'').trim();
   let uploaded=0,failed=[];
   for(const file of files){
    if(!/\.zip$/i.test(file.name)){failed.push(file.name+': not a ZIP file');continue;}
    if(file.size>25*1024*1024){failed.push(file.name+': exceeds the 25 MB limit');continue;}
    const fileSlug=file.name.replace(/\.zip$/i,'').toLowerCase();
    const course=courses.find(c=>String(c.slug).toLowerCase()===fileSlug);
    if(!course){failed.push(file.name+': filename does not match an assigned course slug');continue;}
    const bucketPath=course.id+'/pack-'+Date.now()+'-'+file.name.toLowerCase().replace(/[^a-z0-9._-]+/g,'-');
    const mime=file.type||'application/zip';
    const {error:uploadError}=await db.storage.from('academy-course-resources').upload(bucketPath,file,{contentType:mime,upsert:false});
    if(uploadError){failed.push(file.name+': '+uploadError.message);continue;}
    const {error:metadataError}=await db.from('academy_resources').insert({
     business_id:BUSINESS_ID,course_id:course.id,title:course.title+' - Complete Resource Pack',
     resource_type:'full_bundle',description,file_name:file.name,bucket_path:bucketPath,
     mime_type:mime,file_size_bytes:file.size,is_published:false,created_by:user.id
    });
    if(metadataError){await db.storage.from('academy-course-resources').remove([bucketPath]);failed.push(file.name+': '+metadataError.message);continue;}
    uploaded++;
   }
   await refresh();
   notice(uploaded+' course pack(s) uploaded privately as unpublished drafts.'+(failed.length?' Issues: '+failed.join(' | '):''));
   f.reset();return;
  }
 }catch(err){notice(err.message||'Could not save the record.',true)}
});
async function enter(s){session=s;user=s.user;await authorised();$('loginPanel').classList.add('hidden');$('dashboard').classList.remove('hidden');$('logout').classList.remove('hidden');$('dashboard').querySelector('.dashboardLabel')?.remove();const label=document.createElement('p');label.className='sub dashboardLabel';label.textContent=isInstructor?'Signed in as course instructor · access limited to assigned courses':'Owner / administrator workspace';$('dashboard').prepend(label);await refresh()}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,fd=new FormData(f),b=$('loginButton');b.disabled=true;try{const {data,error}=await db.auth.signInWithPassword({email:fd.get('email'),password:fd.get('password')});if(error)throw error;await enter(data.session)}catch(err){const el=$('loginMessage');el.textContent=err.message;el.classList.remove('hidden');el.classList.add('error')}finally{b.disabled=false}});
$('logout').onclick=async()=>{await db.auth.signOut();user=null;$('dashboard').classList.add('hidden');$('logout').classList.add('hidden');$('loginPanel').classList.remove('hidden')};
(async()=>{const {data}=await db.auth.getSession();if(data.session){try{await enter(data.session)}catch(err){await db.auth.signOut();const el=$('loginMessage');el.textContent=err.message;el.classList.remove('hidden');el.classList.add('error')}}})();
db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){$('dashboard').classList.add('hidden');$('loginPanel').classList.remove('hidden');$('logout').classList.add('hidden')}});
})();