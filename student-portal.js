(function(){
'use strict';
const URL='https://nclncqlgnxnijlumznnt.supabase.co';
const KEY='sb_publishable_iPIsAysPnlvPCAoqntoNRg_dKcSZxKX';
const $=id=>document.getElementById(id);
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const params=new URLSearchParams(location.search),portalCode=params.get('school');
const client=window.supabase.createClient(URL,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
let profile=null;
function msg(id,s){$(id).textContent=s}
function table(headers,rows){return '<table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+(rows.length?rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v??'—')+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+headers.length+'">No records available yet.</td></tr>')+'</tbody></table>'}
function renderLearningContent(ld){
 const host=$('learningContent');if(!host)return;
 const lessons=(ld.lessons||[]).map(x=>'<div class="status"><b>'+esc(x.title)+'</b> · '+esc(x.subject||'Subject')+'<br>'+esc(x.objectives||'')+'<br>'+esc(x.content||'')+'<br><small>'+esc(x.planned_date||'')+' · '+esc(x.duration_minutes)+' minutes</small>'+(x.completed?'<p><span class="pill">Completed</span></p>':'<button type="button" class="secondary" data-school-complete="'+esc(x.id)+'">Mark lesson complete</button>')+'</div>').join('');
 const resources=(ld.resources||[]).map(x=>{let u='';try{const z=new URL(x.url);if(z.protocol==='https:')u=z.href}catch(e){}return '<div class="status"><b>'+esc(x.title)+'</b> · '+esc(x.type)+'<br>'+esc(x.description||'')+(u?'<br><a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">Open resource</a>':'')+'</div>';}).join('');
 const assignments=(ld.assignments||[]).map(x=>{
  const returned=!!x.submission_id&&x.submission_status==='returned';
  const submitted=!!x.submission_id&&!returned;
  const status=x.submission_id?'<p><span class="pill">'+esc(x.submission_status||'Submitted')+(x.is_late?' · Late':'')+'</span>'+(x.graded_by?'<br>Score: '+esc(x.score==null?'Pending':x.score)+' / '+esc(x.max_score):'<br>Awaiting teacher marking')+(x.feedback?'<br>'+esc(x.feedback):'')+'</p>':'';
  const previous=x.submission_id?'<details><summary>My previous response</summary><p>'+esc(x.submission_text||'')+'</p></details>':'';
  const form=(!x.submission_id||returned)?'<form data-school-submit="'+esc(x.id)+'"><label>'+(returned?'Revise and resubmit':'Your response')+'</label><textarea name="submission_text" required maxlength="12000" rows="4" style="width:100%">'+esc(x.submission_text||'')+'</textarea><button type="submit" class="secondary">Submit assignment</button></form>':'';
  return '<div class="status"><b>'+esc(x.title)+'</b> · '+esc(x.subject||'')+'<br>'+esc(x.instructions||'')+'<br><small>Due: '+esc(x.due_at||'Not specified')+' · Maximum: '+esc(x.max_score)+'</small>'+status+previous+form+'</div>';
 }).join('');
 host.innerHTML='<div><h4>Published lessons</h4>'+(lessons||'<p class="muted">No published lesson plans yet.</p>')+'</div><div><h4>Class learning resources</h4>'+(resources||'<p class="muted">No published learning resources yet.</p>')+'</div><div><h4>Assignments and submissions</h4>'+(assignments||'<p class="muted">No published assignments yet.</p>')+'</div>';
 host.querySelectorAll('[data-school-complete]').forEach(btn=>btn.onclick=async()=>{btn.disabled=true;const {error}=await client.rpc('school_student_complete_lesson',{p_lesson_plan_id:btn.dataset.schoolComplete});if(error){btn.disabled=false;msg('loginStatus',error.message);return}await load()});
 host.querySelectorAll('[data-school-submit]').forEach(form=>form.onsubmit=async e=>{e.preventDefault();const btn=form.querySelector('button');btn.disabled=true;const textValue=new FormData(form).get('submission_text');const {error}=await client.rpc('school_student_submit_assignment',{p_assignment_id:form.dataset.schoolSubmit,p_submission_text:textValue});if(error){btn.disabled=false;msg('loginStatus',error.message);return}await load()});
}
async function load(){
 const {data,error}=await client.rpc('school_student_portal_data');if(error)throw error;
 const d=data||{},s=d.student||{};
 $('schoolName').textContent=d.school_name||'Student Portal';
 $('studentName').textContent=(s.first_name||'')+' '+(s.last_name||'');
 $('studentMeta').textContent='Student ID: '+(s.admission_number||'—')+' · Class: '+(s.class_name||'Not assigned')+' · '+(s.academic_year||'');
 const a=d.attendance||{};
 $('metrics').innerHTML=[['Attendance records',a.total||0],['Present',a.present||0],['Absent',a.absent||0],['Late',a.late||0],['Assignments',(d.assignments||[]).length],['Library books',(d.library_loans||[]).filter(x=>['issued','overdue'].includes(x.status)).length]].map(x=>'<div class="metric"><b>'+esc(x[1])+'</b><span>'+esc(x[0])+'</span></div>').join('');
 const days=['','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
 $('timetable').innerHTML=table(['Day','Time','Subject','Teacher','Room'],(d.timetable||[]).map(x=>[days[x.day_of_week]||'',String(x.starts_at||'').slice(0,5)+'–'+String(x.ends_at||'').slice(0,5),x.subject,x.teacher,x.room]));
 $('results').innerHTML=table(['Examination','Date','Score','Maximum','Percentage','Remarks'],(d.results||[]).map(x=>[x.exam,x.date,x.score,x.maximum,(x.percentage??'')+'%',x.remarks]));
 $('reports').innerHTML=(d.report_cards||[]).length?(d.report_cards||[]).map(x=>'<div class="status"><b>'+esc(x.title)+'</b> · '+esc(x.score??'—')+' · Grade '+esc(x.grade||'—')+'<br>Class position: '+esc(x.position||'—')+'<br>'+esc(x.teacher_comment||'')+' '+esc(x.principal_comment||'')+'</div>').join(''):'<p class="muted">No published report cards yet.</p>';
 $('assignments').innerHTML=(d.assignments||[]).length?(d.assignments||[]).map(x=>'<div class="status"><b>'+esc(x.title)+'</b> · '+esc(x.subject)+'<br>'+esc(x.instructions||'')+'<br>Due: '+esc(x.due_at||'Not specified')+'</div>').join(''):'<p class="muted">No published assignments yet.</p>';
 $('library').innerHTML=table(['Book','Issued','Due','Returned','Status'],(d.library_loans||[]).map(x=>[x.book,x.issued_on,x.due_on,x.returned_on,x.status]));
 $('fees').innerHTML=table(['Invoice','Description','Term','Amount','Due date','Status'],(d.fees||[]).map(x=>[x.invoice,x.description,x.term,x.amount,x.due_date,x.status]));
 const learning={data:null,error:null};const learningResult=await client.rpc('school_student_learning_data');if(learningResult.error)throw learningResult.error;renderLearningContent(learningResult.data||{});
 $('loginCard').classList.add('hidden');$('dashboard').classList.remove('hidden');
 const user=(await client.auth.getUser()).data.user;
 if(user?.user_metadata?.must_change_password){$('dashboard').classList.add('hidden');$('passwordCard').classList.remove('hidden')}
}
async function activateStudent(admissionNumber){
 if(!admissionNumber)throw new Error('Enter your Student ID to link your verified account.');
 const {data,error}=await client.rpc('school_activate_student_account',{p_portal_code:portalCode,p_admission_number:admissionNumber.trim()});
 if(error)throw error;
 return data;
}
async function init(){
 if(!portalCode){msg('loginStatus','Your school portal link is incomplete. Ask the school for its official Student Portal link.');$('loginForm').querySelector('button').disabled=true;$('signUpBtn').disabled=true;return}
 const p=await client.rpc('school_get_public_portal_profile',{p_portal_code:portalCode});
 if(p.error||!p.data?.length){msg('loginStatus','This school portal could not be found or is disabled.');$('loginForm').querySelector('button').disabled=true;$('signUpBtn').disabled=true;return}
 profile=p.data[0];$('schoolName').textContent=profile.school_name||'Student Portal';
 const enabled=await client.rpc('school_student_portal_enabled',{p_portal_code:portalCode});
 if(enabled.error||enabled.data!==true){$('loginCard').classList.add('hidden');$('portalDisabled').classList.remove('hidden');msg('portalDisabledMessage','This school does not offer a Student Portal for nursery or primary students. Please use the Parent/Guardian Portal provided by your school.');return}
 const session=await client.auth.getSession();
 if(session.data.session){
   const admission=params.get('student');
   if(admission){await activateStudent(admission);params.delete('student');history.replaceState({},'',location.pathname+'?'+params.toString())}
   try{await load()}catch(e){msg('loginStatus','Your account is not linked to an active student record. Sign in with your school Student ID and registered email, or contact the school administration. Details: '+e.message)}
 }
}
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault();const b=$('loginBtn');b.disabled=true;msg('loginStatus','Signing in securely…');
 try{
  const admission=$('studentId').value.trim(),email=$('email').value.trim(),password=$('password').value;
  if(!admission)throw new Error('Enter your Student ID.');
  const r=await client.auth.signInWithPassword({email,password});if(r.error)throw r.error;
  await activateStudent(admission);await load();msg('loginStatus','Signed in successfully.');
 }catch(err){msg('loginStatus',err.message||'Sign-in failed.')}
 finally{b.disabled=false}
});
$('signUpBtn').addEventListener('click',async()=>{
 const admission=$('studentId').value.trim(),email=$('email').value.trim(),password=$('password').value;
 if(!admission||!email||password.length<8){msg('loginStatus','Enter your Student ID, your own email address, and a password of at least 8 characters.');return}
 const b=$('signUpBtn');b.disabled=true;msg('loginStatus','Creating your student account…');
 try{
  const callback=new URL(location.href);callback.searchParams.set('student',admission);
  const r=await client.auth.signUp({email,password,options:{emailRedirectTo:callback.href}});
  if(r.error)throw r.error;
  if(r.data.session){await activateStudent(admission);await load();msg('loginStatus','Your student account is active.')}
  else msg('loginStatus','Account created. Open the verification email sent to your own email address. When you tap its link, your Student ID will be linked automatically. If the verification link opens on another device, sign in there using your Student ID, email and password.');
 }catch(err){msg('loginStatus',err.message||'Account creation failed.')}
 finally{b.disabled=false}
});
$('passwordForm').addEventListener('submit',async e=>{
 e.preventDefault();const a=$('newPassword').value,b=$('confirmPassword').value;
 if(a.length<8||a!==b){msg('passwordStatus','Passwords must match and contain at least 8 characters.');return}
 const {error}=await client.auth.updateUser({password:a,data:{must_change_password:false}});
 if(error){msg('passwordStatus',error.message);return}
 $('passwordCard').classList.add('hidden');try{await load()}catch(err){msg('passwordStatus',err.message)}
});
$('signOut').addEventListener('click',async()=>{await client.auth.signOut();location.reload()});
init().catch(e=>msg('loginStatus',e.message||'Student portal failed to load.'));
})();