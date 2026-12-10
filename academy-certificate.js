(function(){
'use strict';
const URL='https://nclncqlgnxnijlumznnt.supabase.co';
const KEY='sb_publishable_iPIsAysPnlvPCAoqntoNRg_dKcSZxKX';
const db=window.supabase.createClient(URL,KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const code=new URLSearchParams(location.search).get('code')||'';
const status=document.getElementById('status'),sheet=document.getElementById('certificate'),print=document.getElementById('printButton');
function niceDate(raw){const d=new Date(raw);return Number.isNaN(d.getTime())?'Date unavailable':d.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});}
(async()=>{
 if(!code){status.textContent='No certificate number was supplied.';status.classList.add('bad');return;}
 try{
  const {data,error}=await db.rpc('academy_verify_certificate',{p_certificate_number:code});
  if(error)throw error;
  if(!data){status.textContent='Certificate not found. The certificate number could not be verified.';status.classList.add('bad');return;}
  if(data.status!=='valid'){status.textContent='This certificate has been revoked.';status.classList.add('bad');return;}
  status.textContent='Certificate verified · Valid record in the Koroma Leone Tech Digital Academy register.';
  status.classList.remove('bad');status.classList.add('state');
  sheet.innerHTML='<img class="crest" src="./icons/koroma-leone-tech-crest.svg" alt="Koroma Leone Tech crest"><div class="eyebrow">Koroma Leone Tech</div><h1>Certificate of Completion</h1><div class="sub">Digital Academy · Sierra Leone</div><div class="present">This certificate is proudly presented to</div><div class="student">'+esc(data.student_name)+'</div><p class="copy">for successfully completing the learning programme</p><div class="course">'+esc(data.course_title)+'</div><p class="copy">at the '+esc(String(data.study_level||'').replaceAll('_',' '))+' learning level, having satisfied the Academy course-completion and assessment requirements.</p><div class="details"><div>DATE ISSUED<b>'+esc(niceDate(data.issued_at))+'</b></div><div>ASSESSMENT RESULT<b>'+esc(Number(data.score_percentage).toFixed(2))+'%</b></div><div>ISSUING BODY<b>Koroma Leone Tech Digital Academy</b></div></div><div class="serial">CERTIFICATE NO. · '+esc(data.certificate_number)+'</div><div class="state">VERIFIED DIGITAL RECORD · '+esc(data.status.toUpperCase())+'</div>';
  sheet.hidden=false;print.disabled=false;
 }catch(err){status.textContent=err.message||'Certificate verification is temporarily unavailable.';status.classList.add('bad');}
})();
print.addEventListener('click',()=>window.print());
})();