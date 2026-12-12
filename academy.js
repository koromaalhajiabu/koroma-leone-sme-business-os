/* Standalone Koroma Leone Tech Digital Academy — student experience */
(function(){
'use strict';
const SUPABASE_URL='https://nclncqlgnxnijlumznnt.supabase.co';
const SUPABASE_KEY='sb_publishable_iPIsAysPnlvPCAoqntoNRg_dKcSZxKX';
const BUSINESS_ID='50b69fb6-688c-4f28-8755-12cb5c34dc77';
const db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const $=id=>document.getElementById(id),esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let session=null,registerMode=false,courses=[],myEnrollments=[],quizTimers=new Map(),learningSnapshots=[];
const levelLabel=v=>({diploma_support:'Diploma support',bachelors_support:"Bachelor's support",masters_support:"Master's support",professional:'Professional skills'})[v]||v;
const fmt=n=>{try{return new Intl.NumberFormat('en-SL',{style:'currency',currency:'SLE',maximumFractionDigits:2}).format(Number(n||0))}catch(_){return 'Le '+Number(n||0).toFixed(2)}};
function notice(id,text,error){const el=$(id);el.textContent=text;el.classList.remove('hidden','error');if(error)el.classList.add('error')}
function url(raw){if(!raw)return '';try{const u=new URL(raw);return u.protocol==='https:'?u.href:''}catch(_){return ''}}
function showAuth(open,reg){$('loginPanel').classList.toggle('hidden',!open);if(open){registerMode=!!reg;renderAuthMode();$('loginPanel').scrollIntoView({behavior:'smooth',block:'center'})}}
function renderAuthMode(){$('authTitle').textContent=registerMode?'Create your student account':'Student sign in';$('nameField').classList.toggle('hidden',!registerMode);$('nameField').querySelector('input').required=registerMode;$('authSubmit').textContent=registerMode?'Create account':'Sign in';$('toggleRegister').textContent=registerMode?'I already have an account':'Create student account';}
function renderCourses(){
 const search=$('searchCourses').value.trim().toLowerCase(),level=$('levelFilter').value;
 const found=courses.filter(c=>(!level||c.study_level===level)&&(!search||(c.title+' '+c.category+' '+c.description).toLowerCase().includes(search)));
 $('courseCatalogue').innerHTML=found.length?found.map(c=>'<article class="course"><div class="course-top"><span class="tag">'+esc(levelLabel(c.study_level))+'</span><span class="price">'+(Number(c.price)>0?fmt(c.price):'Free')+'</span></div><h3>'+esc(c.title)+'</h3><p>'+esc(c.description||'Structured online learning with instructor-led support.')+'</p>'+(c.learning_outcomes?'<p class="muted"><b>Learning outcomes:</b> '+esc(c.learning_outcomes)+'</p>':'')+'<div class="meta"><span>◷ '+esc(c.duration_weeks)+' weeks</span><span>▣ '+esc(c.delivery_mode.replace('_',' '))+'</span><span>◆ '+esc(c.category)+'</span></div><button class="btn primary" data-enrol="'+esc(c.id)+'">Apply / enrol</button></article>').join(''):'<div class="panel">No published courses match these filters yet. Please check again later.</div>';
}
async function loadCourses(){
 const {data,error}=await db.from('academy_courses').select('id,title,slug,category,study_level,delivery_mode,description,learning_outcomes,duration_weeks,price,currency,is_featured').eq('business_id',BUSINESS_ID).eq('status','published').order('is_featured',{ascending:false}).order('created_at',{ascending:false});
 if(error)throw error;courses=data||[];renderCourses();
}
async function applyCourse(courseId){
 const c=courses.find(x=>x.id===courseId);if(!c)return;
 if(!session){notice('authMessage','Sign in or create a student account before enrolling.');showAuth(true,false);return;}
 const name=window.prompt('Enter your full name for this enrolment:');if(!name||name.trim().length<2)return;
 const phone=window.prompt('Phone number (optional):')||'';
 const {data,error}=await db.rpc('academy_request_enrollment',{p_course_id:courseId,p_student_name:name.trim(),p_student_phone:phone.trim()||null});
 if(error){window.alert(error.message);return;}
 window.alert(Number(c.price)>0?'Your course request has been recorded. Submit your payment reference in My Learning, then wait for manual verification.':'Your free course enrolment is active. Open My Learning to begin.');
 await loadMyLearning();
}
function renderLearning(data){
 myEnrollments=data||[];
 const active=myEnrollments.filter(x=>x.enrollment_status==='active').length;
 const paid=myEnrollments.filter(x=>['paid','waived'].includes(x.payment_status)).length;
 $('studentStats').innerHTML='<div class="stat"><small>My enrolments</small><b>'+myEnrollments.length+'</b></div><div class="stat"><small>Active learning</small><b>'+active+'</b></div><div class="stat"><small>Payment verified</small><b>'+paid+'</b></div><div class="stat"><small>Lesson completion</small><b>Loading</b></div>';
 $('learningSummary').innerHTML='<div class="student-learning-summary muted">Your course progress and assessment summary will appear here after your active courses load.</div>';
 $('myCourses').innerHTML=myEnrollments.length?myEnrollments.map(e=>{
 const c=courses.find(x=>x.id===e.course_id)||{};
 let html='<section class="learning-course"><div class="row"><div><span class="tag">'+esc(levelLabel(c.study_level||''))+'</span><h3>'+esc(c.title||'Course enrolment')+'</h3></div><span class="tag">'+esc(e.enrollment_status)+' · '+esc(e.payment_status)+'</span></div><p class="muted">Course fee: '+fmt(e.amount_due)+' · Paid: '+fmt(e.amount_paid)+'</p>';
 if(e.payment_status==='unpaid'||e.payment_status==='submitted'){
   html+='<form class="paymentForm" data-enrolment="'+esc(e.id)+'"><div class="field"><label>Payment method</label><select name="method"><option value="mobile_money">Mobile Money</option><option value="bank_transfer">Bank transfer</option><option value="cash_at_office">Cash at academy office</option></select></div><div class="field"><label>Transaction reference (not needed for cash)</label><input name="reference" maxlength="120" placeholder="Enter your transaction reference"></div><div class="field"><label>Note (optional)</label><input name="note" maxlength="240" placeholder="Any payment details for the finance team"></div><button class="btn primary" type="submit">Submit payment details</button></form><p class="muted">Payment is verified manually. Confirm current payment instructions with the academy before making a transfer. Never enter a PIN or password here.</p>';
 } else if(e.enrollment_status==='active'){
   html+='<div class="courseLearning" data-course="'+esc(e.course_id)+'"><p class="muted">Loading your learning materials…</p></div>';
 } else {
   html+='<p class="muted">Your request is awaiting academy review.</p>';
 }
 return html+'</section>';
 }).join(''):'<div class="panel">You do not have any course enrolments yet. Explore the course catalogue above.</div>';
}
function renderStudentLearningOverview(snapshots){
 const rows=(snapshots||[]).filter(Boolean);
 const totalLessons=rows.reduce((n,x)=>n+x.lessonTotal,0);
 const completedLessons=rows.reduce((n,x)=>n+x.completedLessons,0);
 const overall=totalLessons?Math.round(completedLessons/totalLessons*100):0;
 const assignments=rows.reduce((n,x)=>n+x.assignmentTotal,0);
 const graded=rows.reduce((n,x)=>n+x.gradedAssignments,0);
 const quizzes=rows.reduce((n,x)=>n+x.quizTotal,0);
 const passed=rows.reduce((n,x)=>n+x.passedQuizzes,0);
 const pending=rows.reduce((n,x)=>n+x.pendingAssignments,0);
 $('studentStats').innerHTML='<div class="stat"><small>My enrolments</small><b>'+myEnrollments.length+'</b></div><div class="stat"><small>Active learning</small><b>'+rows.length+'</b></div><div class="stat"><small>Overall lesson completion</small><b>'+overall+'%</b></div><div class="stat"><small>Assignments awaiting grading</small><b>'+pending+'</b></div>';
 $('learningSummary').innerHTML=rows.length
  ?'<section class="student-learning-summary"><div class="row"><div><h3>Learning progress at a glance</h3><p class="muted">Your current progress across all active courses.</p></div><span class="tag">'+overall+'% overall</span></div><div class="learning-summary-grid"><div><small>Lessons completed</small><b>'+completedLessons+' / '+totalLessons+'</b></div><div><small>Assignments graded</small><b>'+graded+' / '+assignments+'</b></div><div><small>Quizzes passed</small><b>'+passed+' / '+quizzes+'</b></div><div><small>Courses in progress</small><b>'+rows.filter(x=>x.completionPct<100).length+'</b></div></div><div class="progressbar"><span style="width:'+overall+'%"></span></div></section>'
  :'<section class="student-learning-summary"><h3>Learning progress</h3><p class="muted">No active, paid or authorised-waived course is available yet. Your progress tracker will appear when course access is activated.</p></section>';
}

async function loadMyLearning(){
 if(!session)return;
 const {data,error}=await db.from('academy_course_enrollments').select('*').eq('business_id',BUSINESS_ID).eq('student_user_id',session.user.id).order('requested_at',{ascending:false});
 if(error)throw error;renderLearning(data||[]);
 const snapshots=await Promise.all(myEnrollments.filter(x=>x.enrollment_status==='active'&&['paid','waived'].includes(x.payment_status)).map(loadCourseLearning));
 learningSnapshots=snapshots.filter(Boolean);renderStudentLearningOverview(learningSnapshots);
}
async function loadCourseLearning(enrolment){
 const host=document.querySelector('.courseLearning[data-course="'+enrolment.course_id+'"]');if(!host)return;
 const [lessons,sessions,assignments,quizzes,submissions,resourceList,attempts,certificates]=await Promise.all([
  db.from('academy_lessons').select('*').eq('business_id',BUSINESS_ID).eq('course_id',enrolment.course_id).eq('is_published',true).order('lesson_order'),
  db.from('academy_live_sessions').select('*').eq('business_id',BUSINESS_ID).eq('course_id',enrolment.course_id).eq('is_published',true).eq('session_status','scheduled').order('starts_at'),
  db.from('academy_assignments').select('*').eq('business_id',BUSINESS_ID).eq('course_id',enrolment.course_id).eq('is_published',true).order('due_at'),
  db.from('academy_quizzes').select('id,title,instructions,time_limit_minutes,max_attempts').eq('business_id',BUSINESS_ID).eq('course_id',enrolment.course_id).eq('is_published',true).order('created_at'),
  db.from('academy_assignment_submissions').select('id,assignment_id,score,feedback,submitted_at,graded_at').eq('business_id',BUSINESS_ID).eq('student_user_id',session.user.id),
  db.from('academy_resources').select('id,title,description,file_name,file_size_bytes,created_at').eq('business_id',BUSINESS_ID).eq('course_id',enrolment.course_id).eq('is_published',true).order('created_at',{ascending:false}),
  db.from('academy_quiz_attempts').select('quiz_id,started_at,submitted_at,score,total_questions,score_percentage,passed').eq('business_id',BUSINESS_ID).eq('student_user_id',session.user.id).order('started_at',{ascending:false}),
  db.from('academy_certificates').select('certificate_number,score_percentage,status,issued_at').eq('business_id',BUSINESS_ID).eq('student_user_id',session.user.id).eq('enrollment_id',enrolment.id).order('issued_at',{ascending:false})
 ]);
 if(lessons.error||sessions.error||assignments.error||quizzes.error||submissions.error||resourceList.error||attempts.error||certificates.error){host.textContent=(lessons.error||sessions.error||assignments.error||quizzes.error||submissions.error||resourceList.error||attempts.error||certificates.error).message;return null;}
 const progress=await db.from('academy_lesson_progress').select('lesson_id').eq('business_id',BUSINESS_ID).eq('student_user_id',session.user.id);
 if(progress.error){host.textContent=progress.error.message;return null;}
 const completed=new Set((progress.data||[]).map(x=>x.lesson_id));
 const lessonList=lessons.data||[],completedLessons=lessonList.filter(l=>completed.has(l.id)).length,percent=lessonList.length?Math.round(completedLessons/lessonList.length*100):0;
 const assignmentList=assignments.data||[],quizList=quizzes.data||[],submissionList=(submissions.data||[]).filter(x=>assignmentList.some(a=>a.id===x.assignment_id));
 const latestSubmissions=new Map();submissionList.slice().sort((a,b)=>new Date(b.submitted_at||0)-new Date(a.submitted_at||0)).forEach(x=>{if(!latestSubmissions.has(x.assignment_id))latestSubmissions.set(x.assignment_id,x)});
 const gradedAssignments=assignmentList.filter(a=>{const x=latestSubmissions.get(a.id);return x&&x.score!==null&&x.score!==undefined}).length;
 const pendingAssignments=assignmentList.filter(a=>{const x=latestSubmissions.get(a.id);return !x||x.score===null||x.score===undefined||!x.graded_at}).length;
 const latestAttempts=new Map();(attempts.data||[]).filter(x=>quizList.some(q=>q.id===x.quiz_id)).forEach(x=>{if(!latestAttempts.has(x.quiz_id))latestAttempts.set(x.quiz_id,x)});
 const passedQuizzes=quizList.filter(q=>{const x=latestAttempts.get(q.id);return x&&x.submitted_at&&x.passed}).length;
 const unsubmittedAssignments=assignmentList.filter(a=>!latestSubmissions.has(a.id)).length;
 const overdueAssignments=assignmentList.filter(a=>a.due_at&&new Date(a.due_at).getTime()<Date.now()&&!latestSubmissions.has(a.id)).length;
 const quizzesToAttempt=quizList.filter(q=>{const x=latestAttempts.get(q.id);return !x||!x.passed}).length;
 const allLessonsDone=lessonList.length>0&&completedLessons===lessonList.length;
 const allAssignmentsGraded=assignmentList.length===0||gradedAssignments===assignmentList.length;
 const allQuizzesPassed=quizList.length===0||passedQuizzes===quizList.length;
 let assessmentScore=0,assessmentMax=0;
 assignmentList.forEach(a=>{const x=latestSubmissions.get(a.id);if(x&&x.score!==null&&x.score!==undefined){assessmentScore+=Number(x.score);assessmentMax+=Number(a.max_score||0)}});
 quizList.forEach(q=>{const x=latestAttempts.get(q.id);if(x&&x.submitted_at){assessmentScore+=Number(x.score||0);assessmentMax+=Number(x.total_questions||0)}});
 const assessmentPct=assessmentMax?Math.round(assessmentScore/assessmentMax*10000)/100:0;
 const certificate=(certificates.data||[]).find(x=>x.status==='valid');
 const certificateReady=allLessonsDone&&allAssignmentsGraded&&allQuizzesPassed&&assignmentList.length+quizList.length>0&&assessmentMax>0&&assessmentPct>=60;
 const certificateText=certificate?'Certificate issued':certificateReady?'Ready to request':'Requirements remaining';
 const nextLesson=lessonList.find(l=>!completed.has(l.id));
 let html='<div class="progressbox"><div class="row"><b>Learning progress</b><strong>'+percent+'%</strong></div><div class="progressbar"><span style="width:'+percent+'%"></span></div><p class="muted">'+completedLessons+' of '+lessonList.length+' published lessons completed.</p>'+(nextLesson?'<p class="muted"><b>Suggested next lesson:</b> '+esc(nextLesson.title)+'</p>':'<p class="muted">All published lessons are complete.</p>')+'</div>'+
 '<div class="learning-insights-grid"><div><small>Assignments graded</small><b>'+gradedAssignments+' / '+assignmentList.length+'</b></div><div><small>Quizzes passed</small><b>'+passedQuizzes+' / '+quizList.length+'</b></div><div><small>Assessment score so far</small><b>'+(assessmentMax?assessmentPct+'%':'Not yet available')+'</b></div><div><small>Certificate status</small><b>'+certificateText+'</b></div></div>'+
 '<div class="learning-next-actions"><b>Recommended next steps</b><ul>'+(nextLesson?'<li>Continue with: '+esc(nextLesson.title)+'</li>':'')+(unsubmittedAssignments?'<li>Submit '+unsubmittedAssignments+' outstanding assignment(s).</li>':'')+(overdueAssignments?'<li>Follow up on '+overdueAssignments+' overdue assignment(s).</li>':'')+(pendingAssignments>unsubmittedAssignments?'<li>Check instructor feedback on '+(pendingAssignments-unsubmittedAssignments)+' assignment(s).</li>':'')+(quizzesToAttempt?'<li>Complete or pass '+quizzesToAttempt+' remaining quiz/quiz attempt(s).</li>':'')+(certificateReady?'<li>Your course-completion requirements appear complete. You can request your certificate.</li>':'')+'</ul></div><h4 style="font-size:12px;margin:12px 0 6px">Course lessons</h4>';
 html+=lessonList.length?lessonList.map(l=>{const video=url(l.video_url),resource=url(l.resource_url);return '<div class="lesson"><div class="row"><h4>'+esc(l.lesson_order)+'. '+esc(l.title)+'</h4><span class="tag">'+(completed.has(l.id)?'Completed':'Lesson')+'</span></div><div class="lesson-content">'+esc(l.content)+'</div>'+(video?'<p><a href="'+esc(video)+'" target="_blank" rel="noopener">Open video lesson ↗</a></p>':'')+(resource?'<p><a href="'+esc(resource)+'" target="_blank" rel="noopener" download>Open / download learning resource ↗</a></p>':'')+(completed.has(l.id)?'':'<button class="btn" data-complete="'+esc(l.id)+'">Mark lesson complete</button>')+'</div>'}).join(''):'<p class="muted">Your instructor has not published lessons for this course yet.</p>';
 html+='<h4 style="font-size:12px;margin:15px 0 6px">Downloadable learning-resource library</h4>';
 html+=(resourceList.data||[]).length?'<div class="resourceLibrary">'+resourceList.data.map(r=>'<div class="assignment"><div class="row"><b>'+esc(r.title)+'</b><span class="tag">ZIP pack</span></div><p>'+esc(r.description||'Study notes, worksheets, instructor presentation and project files.')+'</p><p class="muted">'+esc(r.file_name)+' · '+(Number(r.file_size_bytes||0)/1048576).toFixed(2)+' MB</p><button class="btn primary" data-resource-download="'+esc(r.id)+'">Download course resource pack</button></div>').join('')+'</div>':'<p class="muted">No downloadable packs have been published for this course yet.</p>';
 html+='<h4 style="font-size:12px;margin:15px 0 6px">Live online classes</h4>';
 html+=(sessions.data||[]).length?sessions.data.map(s=>'<div class="session"><h4>'+esc(s.title)+'</h4><p class="muted">'+esc(new Date(s.starts_at).toLocaleString())+' – '+esc(new Date(s.ends_at).toLocaleTimeString())+'</p><p>'+esc(s.description)+'</p>'+(url(s.meeting_url)?'<a class="btn primary" href="'+esc(url(s.meeting_url))+'" target="_blank" rel="noopener">Join live class ↗</a>':'<span class="muted">Meeting link will be provided by the instructor.</span>')+'</div>').join(''):'<p class="muted">No upcoming live classes have been scheduled.</p>';
 html+='<h4 style="font-size:12px;margin:15px 0 6px">Online examinations</h4>';
 html+=(quizzes.data||[]).length?quizzes.data.map(q=>{const latest=latestAttempts.get(q.id);const status=latest?(latest.submitted_at?'Latest result: '+esc(latest.score_percentage)+'% · '+(latest.passed?'Passed':'Not passed'):'Attempt in progress'):'Not attempted';return '<div class="assignment"><h4>'+esc(q.title)+'</h4><p>'+esc(q.instructions||'Timed multiple-choice assessment')+'</p><p class="muted">Time limit: '+esc(q.time_limit_minutes)+' minutes · Attempts allowed: '+esc(q.max_attempts)+' · '+status+'</p><button class="btn primary" data-start-quiz="'+esc(q.id)+'">Start timed examination</button><div class="quizHost" data-quiz-host="'+esc(q.id)+'"></div></div>'}).join(''):'<p class="muted">No online examinations have been published for this course yet.</p>';
 html+='<h4 style="font-size:12px;margin:15px 0 6px">Assignments</h4>';
 html+=(assignments.data||[]).length?assignments.data.map(a=>{const latest=latestSubmissions.get(a.id);return '<div class="assignment"><h4>'+esc(a.title)+'</h4><p>'+esc(a.instructions)+'</p><p class="muted">Due: '+(a.due_at?esc(new Date(a.due_at).toLocaleString()):'No deadline')+' · Maximum score '+esc(a.max_score)+'</p>'+(latest?'<p class="muted">'+(latest.graded_at?'Graded · '+esc(latest.score)+' / '+esc(a.max_score):'Submitted · awaiting review')+'</p>'+(latest.feedback?'<p><b>Instructor feedback:</b> '+esc(latest.feedback)+'</p>':''):'')+'<form class="assignmentForm" data-assignment="'+esc(a.id)+'"><div class="field"><label>Your submission</label><textarea name="response" required maxlength="20000" placeholder="Write your response here."></textarea></div><button class="btn" type="submit">Submit assignment</button></form></div>'}).join(''):'<p class="muted">No assignments have been published.</p>';
 html+='<div class="certificateAction"><button class="btn" data-certificate="'+esc(enrolment.id)+'" '+(certificate?'disabled':'')+'>'+(certificate?'Certificate already issued':'Check eligibility and issue completion certificate')+'</button><p class="muted">Requires all published lessons completed, all published assignments graded, every published quiz passed and an overall score of at least 60%. Readiness shown above is an estimate; the secure certificate process makes the final check.</p><div class="certificateResult">'+(certificate?'<p class="message">Issued '+esc(new Date(certificate.issued_at).toLocaleDateString())+' · '+esc(certificate.certificate_number)+' · '+esc(certificate.score_percentage)+'%</p><a class="btn primary" href="./academy-certificate.html?code='+encodeURIComponent(certificate.certificate_number)+'" target="_blank" rel="noopener">Open / print certificate</a>':'')+'</div></div>';
 host.innerHTML=html;
 return {courseId:enrolment.course_id,courseTitle:host.closest('.learning-course')?.querySelector('h3')?.textContent||'',lessonTotal:lessonList.length,completedLessons,completionPct:percent,assignmentTotal:assignmentList.length,gradedAssignments,pendingAssignments,quizTotal:quizList.length,passedQuizzes,assessmentPct,certificateIssued:!!certificate,certificateReady};
}

async function onAuthSubmit(ev){
 ev.preventDefault();const f=ev.currentTarget,fd=new FormData(f),email=String(fd.get('email')||'').trim(),password=String(fd.get('password')||'');
 const btn=$('authSubmit');btn.disabled=true;
 try{
  if(registerMode){
   const {data,error}=await db.auth.signUp({email,password,options:{data:{full_name:String(fd.get('full_name')||'').trim()},emailRedirectTo:location.href}});
   if(error)throw error;
   notice('authMessage',data.session?'Account created. Your student account is ready.':'Account created. Check your email for the verification link, then sign in.');
   if(data.session){session=data.session;await signedIn();}
  }else{
   const {data,error}=await db.auth.signInWithPassword({email,password});if(error)throw error;
   session=data.session;await signedIn();
  }
 }catch(e){notice('authMessage',e.message||'Unable to complete sign-in.',true)}finally{btn.disabled=false;}
}
async function signedIn(){
 $('loginPanel').classList.add('hidden');$('studentPanel').classList.remove('hidden');$('studentHeading').textContent='My learning space';$('studentEmail').textContent=session.user.email||'Signed in';
 await loadMyLearning();$('studentPanel').scrollIntoView({behavior:'smooth',block:'start'});
}
document.addEventListener('click',async ev=>{
 const resourceButton=ev.target.closest('[data-resource-download]');
 if(resourceButton){
  resourceButton.disabled=true;
  try{
   const {data:resource,error:resourceError}=await db.from('academy_resources').select('bucket_path,file_name').eq('id',resourceButton.dataset.resourceDownload).maybeSingle();
   if(resourceError)throw resourceError;
   if(!resource)throw new Error('This resource is no longer available to this account.');
   const {data:signed,error:signedError}=await db.storage.from('academy-course-resources').createSignedUrl(resource.bucket_path,300,{download:resource.file_name});
   if(signedError)throw signedError;
   const link=document.createElement('a');link.href=signed.signedUrl;link.download=resource.file_name;link.rel='noopener';document.body.appendChild(link);link.click();link.remove();
  }catch(err){window.alert(err.message||'Could not create a secure download link.');}
  finally{resourceButton.disabled=false;}
  return;
 }
 const startQuiz=ev.target.closest('[data-start-quiz]');
 if(startQuiz){
  startQuiz.disabled=true;const quizId=startQuiz.dataset.startQuiz,host=startQuiz.parentElement.querySelector('.quizHost');
  try{
   const {data:attempt,error}=await db.rpc('academy_start_quiz',{p_quiz_id:quizId});if(error)throw error;
   const {data:questions,error:qError}=await db.from('academy_quiz_questions').select('id,question_text,options,question_order').eq('business_id',BUSINESS_ID).eq('quiz_id',quizId).order('question_order');if(qError)throw qError;
   if(!questions?.length)throw new Error('This examination has no questions yet.');
   const fields=questions.map((q,index)=>'<fieldset class="quizQuestion" data-qid="'+esc(q.id)+'"><legend>'+(index+1)+'. '+esc(q.question_text)+'</legend>'+(q.options||[]).map((option,i)=>'<label class="quizOption"><input type="radio" name="q_'+esc(q.id)+'" value="'+i+'" required><span>'+esc(option)+'</span></label>').join('')+'</fieldset>').join('');
   host.innerHTML='<div class="quizPanel"><div class="row"><b>'+esc(attempt.title)+'</b><strong class="quizClock" data-expires="'+esc(attempt.expires_at)+'"></strong></div><p class="muted">This attempt is timed. Submit before the countdown expires. Starting an examination uses one attempt.</p><form class="quizAttemptForm" data-attempt="'+esc(attempt.attempt_id)+'">'+fields+'<button class="btn primary" type="submit">Submit examination</button></form></div>';
   startQuiz.classList.add('hidden');startQuiz.disabled=false;
   const clock=host.querySelector('.quizClock'),tick=()=>{const left=Math.max(0,new Date(attempt.expires_at).getTime()-Date.now()),mins=Math.floor(left/60000),secs=Math.floor((left%60000)/1000);clock.textContent=mins+':'+String(secs).padStart(2,'0');if(left<=0){clearInterval(quizTimers.get(attempt.attempt_id));clock.textContent='Time expired';const form=host.querySelector('.quizAttemptForm');if(form){form.dataset.expired='true';form.querySelectorAll('input[type=radio]').forEach(input=>input.required=false);form.requestSubmit();}}};
   tick();quizTimers.set(attempt.attempt_id,setInterval(tick,1000));
  }catch(err){host.textContent=err.message||'Unable to start examination.';startQuiz.disabled=false;}
 }
 const certificate=ev.target.closest('[data-certificate]');
 if(certificate){certificate.disabled=true;const result=certificate.parentElement.querySelector('.certificateResult');try{const {data,error}=await db.rpc('academy_issue_certificate',{p_enrollment_id:certificate.dataset.certificate});if(error)throw error;result.innerHTML='<p class="message">Certificate issued: '+esc(data.certificate_number)+'</p><a class="btn primary" href="./academy-certificate.html?code='+encodeURIComponent(data.certificate_number)+'" target="_blank" rel="noopener">Open / print certificate</a>';}catch(err){result.innerHTML='<p class="message error">'+esc(err.message||'Certificate requirements are not yet complete.')+'</p>';}finally{certificate.disabled=false;}}
 const enrol=ev.target.closest('[data-enrol]');if(enrol){await applyCourse(enrol.getAttribute('data-enrol'));return;}
 const complete=ev.target.closest('[data-complete]');if(complete){
  if(!session)return;complete.disabled=true;const id=complete.getAttribute('data-complete');
  const {error}=await db.from('academy_lesson_progress').insert({business_id:BUSINESS_ID,lesson_id:id,student_user_id:session.user.id});
  if(error&&error.code!=='23505'){window.alert(error.message);complete.disabled=false;return;}
  await loadMyLearning();return;
 }
});

document.addEventListener('submit',async ev=>{
 if(ev.target.matches('.quizAttemptForm')){
  ev.preventDefault();const form=ev.target,fd=new FormData(form),answers=[];
  const expired=form.dataset.expired==='true';
  for(const q of form.querySelectorAll('[data-qid]')){const selected=fd.get('q_'+q.dataset.qid);if(selected===null){if(expired)continue;window.alert('Answer every question before submitting.');return;}answers.push({question_id:q.dataset.qid,selected_option:Number(selected)});}
  const button=form.querySelector('button[type="submit"]');button.disabled=true;
  try{const {data,error}=await db.rpc('academy_submit_quiz',{p_attempt_id:form.dataset.attempt,p_answers:answers});if(error)throw error;clearInterval(quizTimers.get(form.dataset.attempt));quizTimers.delete(form.dataset.attempt);const review=(data.results||[]).map((r,i)=>'<p class="muted">Question '+(i+1)+': '+(r.correct?'Correct':'Incorrect')+(r.explanation?' · '+esc(r.explanation):'')+'</p>').join('');form.outerHTML='<div class="message '+(data.passed?'':'error')+'">'+(data.expired?'Time expired. The attempt was recorded with no score.':'Result: '+esc(data.score)+' / '+esc(data.total_questions)+' ('+esc(data.score_percentage)+'%). '+(data.passed?'Passed.':'Not passed; review the feedback and remaining attempts.'))+'</div>'+review;}catch(err){window.alert(err.message||'Could not submit examination.');button.disabled=false;}
 }
 if(ev.target.matches('.paymentForm')){
  ev.preventDefault();const f=ev.target,fd=new FormData(f);
  const {error}=await db.rpc('academy_submit_payment_reference',{p_enrollment_id:f.dataset.enrolment,p_payment_method:fd.get('method'),p_payment_reference:fd.get('reference')||'',p_payment_note:fd.get('note')||null});
  if(error){window.alert(error.message);return;}window.alert('Payment details submitted. Your access will be activated after the academy verifies receipt.');await loadMyLearning();
 }
 if(ev.target.matches('.assignmentForm')){
  ev.preventDefault();const f=ev.target,fd=new FormData(f);
  const {error}=await db.from('academy_assignment_submissions').insert({business_id:BUSINESS_ID,assignment_id:f.dataset.assignment,student_user_id:session.user.id,response_text:String(fd.get('response')||'').trim()});
  if(error){window.alert(error.message);return;}window.alert('Assignment submitted. Your instructor will review it.');f.reset();
 }
});

$('searchCourses').addEventListener('input',renderCourses);$('levelFilter').addEventListener('change',renderCourses);
$('accountButton').onclick=()=>showAuth(true,false);$('heroAccountButton').onclick=()=>showAuth(true,false);$('closeLogin').onclick=()=>showAuth(false);
$('toggleRegister').onclick=()=>{registerMode=!registerMode;renderAuthMode();};
$('authForm').addEventListener('submit',onAuthSubmit);
$('refreshStudent').onclick=()=>loadMyLearning().catch(e=>notice('studentMessage',e.message,true));
$('signOut').onclick=async()=>{await db.auth.signOut();session=null;$('studentPanel').classList.add('hidden');showAuth(true,false)};
$('year').textContent=new Date().getFullYear();
(async()=>{
 try{await loadCourses();}catch(e){$('courseCatalogue').innerHTML='<div class="panel">The course catalogue could not load: '+esc(e.message)+'</div>';}
 const {data}=await db.auth.getSession();session=data.session;
 if(session){try{await signedIn()}catch(e){notice('studentMessage',e.message,true)}}else renderAuthMode();
})();
db.auth.onAuthStateChange((event,s)=>{session=s;if(event==='SIGNED_OUT'){$('studentPanel').classList.add('hidden');showAuth(false)}});
})();