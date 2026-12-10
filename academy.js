/* Standalone Koroma Leone Tech Digital Academy — student experience */
(function(){
'use strict';
const SUPABASE_URL='https://nclncqlgnxnijlumznnt.supabase.co';
const SUPABASE_KEY='sb_publishable_iPIsAysPnlvPCAoqntoNRg_dKcSZxKX';
const BUSINESS_ID='50b69fb6-688c-4f28-8755-12cb5c34dc77';
const db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const $=id=>document.getElementById(id),esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let session=null,registerMode=false,courses=[],myEnrollments=[];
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
 $('studentStats').innerHTML='<div class="stat"><small>My enrolments</small><b>'+myEnrollments.length+'</b></div><div class="stat"><small>Active learning</small><b>'+active+'</b></div><div class="stat"><small>Payment verified</small><b>'+paid+'</b></div>';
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
async function loadMyLearning(){
 if(!session)return;
 const {data,error}=await db.from('academy_course_enrollments').select('*').eq('business_id',BUSINESS_ID).eq('student_user_id',session.user.id).order('requested_at',{ascending:false});
 if(error)throw error;renderLearning(data||[]);
 await Promise.all(myEnrollments.filter(x=>x.enrollment_status==='active'&&['paid','waived'].includes(x.payment_status)).map(loadCourseLearning));
}
async function loadCourseLearning(enrolment){
 const host=document.querySelector('.courseLearning[data-course="'+enrolment.course_id+'"]');if(!host)return;
 const [lessons,sessions,assignments]=await Promise.all([
  db.from('academy_lessons').select('*').eq('business_id',BUSINESS_ID).eq('course_id',enrolment.course_id).eq('is_published',true).order('lesson_order'),
  db.from('academy_live_sessions').select('*').eq('business_id',BUSINESS_ID).eq('course_id',enrolment.course_id).eq('is_published',true).eq('session_status','scheduled').order('starts_at'),
  db.from('academy_assignments').select('*').eq('business_id',BUSINESS_ID).eq('course_id',enrolment.course_id).eq('is_published',true).order('due_at')
 ]);
 if(lessons.error||sessions.error||assignments.error){host.textContent=(lessons.error||sessions.error||assignments.error).message;return;}
 let progress=await db.from('academy_lesson_progress').select('lesson_id').eq('business_id',BUSINESS_ID).eq('student_user_id',session.user.id);
 const completed=new Set((progress.data||[]).map(x=>x.lesson_id));
 let html='<h4 style="font-size:12px;margin:12px 0 6px">Course lessons</h4>';
 html+=(lessons.data||[]).length?(lessons.data||[]).map(l=>{
 const video=url(l.video_url),resource=url(l.resource_url);
 return '<div class="lesson"><div class="row"><h4>'+esc(l.lesson_order)+'. '+esc(l.title)+'</h4><span class="tag">'+(completed.has(l.id)?'Completed':'Lesson')+'</span></div><p>'+esc(l.content)+'</p>'+(video?'<p><a href="'+esc(video)+'" target="_blank" rel="noopener">Open video lesson ↗</a></p>':'')+(resource?'<p><a href="'+esc(resource)+'" target="_blank" rel="noopener">Open learning resource ↗</a></p>':'')+(completed.has(l.id)?'':'<button class="btn" data-complete="'+esc(l.id)+'">Mark lesson complete</button>')+'</div>';
 }).join(''):'<p class="muted">Your instructor has not published lessons for this course yet.</p>';
 html+='<h4 style="font-size:12px;margin:15px 0 6px">Live online classes</h4>';
 html+=(sessions.data||[]).length?(sessions.data||[]).map(s=>'<div class="session"><h4>'+esc(s.title)+'</h4><p class="muted">'+esc(new Date(s.starts_at).toLocaleString())+' – '+esc(new Date(s.ends_at).toLocaleTimeString())+'</p><p>'+esc(s.description)+'</p>'+(url(s.meeting_url)?'<a class="btn primary" href="'+esc(url(s.meeting_url))+'" target="_blank" rel="noopener">Join live class ↗</a>':'<span class="muted">Meeting link will be provided by the instructor.</span>')+'</div>').join(''):'<p class="muted">No upcoming live classes have been scheduled.</p>';
 html+='<h4 style="font-size:12px;margin:15px 0 6px">Assignments</h4>';
 html+=(assignments.data||[]).length?(assignments.data||[]).map(a=>'<div class="assignment"><h4>'+esc(a.title)+'</h4><p>'+esc(a.instructions)+'</p><p class="muted">Due: '+(a.due_at?esc(new Date(a.due_at).toLocaleString()):'No deadline')+' · Maximum score '+esc(a.max_score)+'</p><form class="assignmentForm" data-assignment="'+esc(a.id)+'"><div class="field"><label>Your submission</label><textarea name="response" required maxlength="20000" placeholder="Write your response here."></textarea></div><button class="btn" type="submit">Submit assignment</button></form></div>').join(''):'<p class="muted">No assignments have been published.</p>';
 host.innerHTML=html;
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
 const enrol=ev.target.closest('[data-enrol]');if(enrol){await applyCourse(enrol.getAttribute('data-enrol'));return;}
 const complete=ev.target.closest('[data-complete]');if(complete){
  if(!session)return;
  complete.disabled=true;const id=complete.getAttribute('data-complete');
  const {error}=await db.from('academy_lesson_progress').insert({business_id:BUSINESS_ID,lesson_id:id,student_user_id:session.user.id});
  if(error&&error.code!=='23505'){window.alert(error.message);complete.disabled=false;return;}
  await loadMyLearning();return;
 }
});
document.addEventListener('submit',async ev=>{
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