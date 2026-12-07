(()=>{'use strict';
const URL='https://nclncqlgnxnijlumznnt.supabase.co',KEY='sb_publishable_iPIsAysPnlvPCAoqntoNRg_dKcSZxKX';
const db=window.supabase.createClient(URL,KEY),$=id=>document.getElementById(id);
const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>new Intl.NumberFormat('en-SL',{style:'currency',currency:'SLE',maximumFractionDigits:2}).format(Number(n||0));
const qs=new URLSearchParams(location.search),workspace=qs.get('workspace');
function say(s){$('status').textContent=s}
function showPortal(role,title,sub,html){$('login').classList.add('hide');$('portal').classList.remove('hide');$('rolePill').textContent=role.toUpperCase();$('heading').textContent=title;$('subheading').textContent=sub;$('content').innerHTML=html}
async function taxpayerPortal(session){
 const {data:links,error}=await db.from('municipal_revenue_taxpayer_accounts').select('business_id,taxpayer_id').eq('user_id',session.user.id);
 if(error)throw error;
 if(!links?.length){
  const html='<div class="tile"><h3>Link your taxpayer account</h3><p class="muted">Enter the taxpayer ID printed on your council record. Your signed-in email must match the email registered with the council.</p><form id="linkForm"><div class="field"><label>Taxpayer ID</label><input id="taxpayerNo" required maxlength="80"></div><button class="btn">Link taxpayer account</button></form><p class="muted">If your email or taxpayer ID does not match, contact the council to update your taxpayer record.</p></div>';
  showPortal('Taxpayer','Taxpayer account setup','Your account will only be linked to a matching council taxpayer record.',html);
  $('linkForm').onsubmit=async e=>{e.preventDefault();if(!workspace){say('The council workspace has not yet been configured on this portal. Please contact the council.');return;}const {error}=await db.rpc('municipal_link_my_taxpayer_account',{p_business_id:workspace,p_taxpayer_number:$('taxpayerNo').value.trim()});if(error){say(error.message);return;}location.reload();};return;
 }
 const link=links[0],[{data:t,error:te},{data:b,error:be},{data:p,error:pe}]=await Promise.all([
  db.from('municipal_revenue_taxpayers').select('taxpayer_number,full_name,taxpayer_type').eq('id',link.taxpayer_id).eq('business_id',link.business_id).single(),
  db.from('municipal_revenue_bills').select('id,bill_number,description,revenue_category,amount_due,amount_paid,status,due_date').eq('business_id',link.business_id).eq('taxpayer_id',link.taxpayer_id).order('created_at',{ascending:false}),
  db.from('municipal_revenue_payments').select('receipt_number,amount,payment_method,paid_at,status,bill_id').eq('business_id',link.business_id).eq('taxpayer_id',link.taxpayer_id).order('paid_at',{ascending:false})
 ]);
 if(te||be||pe)throw te||be||pe;
 const due=(b||[]).reduce((s,x)=>s+Math.max(0,Number(x.amount_due)-Number(x.amount_paid)),0);
 showPortal('Taxpayer','My taxpayer account',t.full_name+' · Personal council account',
 '<div class="grid"><div class="tile"><small>Taxpayer ID</small><b>'+esc(t.taxpayer_number)+'</b></div><div class="tile"><small>Account type</small><b>'+esc(t.taxpayer_type)+'</b></div><div class="tile"><small>Outstanding balance</small><b>'+money(due)+'</b></div></div><h3>What you are paying for</h3><div class="table"><table><thead><tr><th>Bill</th><th>Description</th><th>Category</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Status</th><th>Due date</th></tr></thead><tbody>'+(b||[]).map(x=>'<tr><td>'+esc(x.bill_number)+'</td><td>'+esc(x.description)+'</td><td>'+esc(x.revenue_category)+'</td><td>'+money(x.amount_due)+'</td><td>'+money(x.amount_paid)+'</td><td>'+money(Math.max(0,Number(x.amount_due)-Number(x.amount_paid)))+'</td><td>'+esc(x.status)+'</td><td>'+esc(x.due_date||'—')+'</td></tr>').join('')+'</tbody></table></div><h3>Payment history</h3><div class="table"><table><thead><tr><th>Receipt</th><th>Amount</th><th>Method</th><th>Date</th><th>Status</th></tr></thead><tbody>'+(p||[]).map(x=>'<tr><td>'+esc(x.receipt_number)+'</td><td>'+money(x.amount)+'</td><td>'+esc(x.payment_method)+'</td><td>'+esc(x.paid_at)+'</td><td>'+esc(x.status)+'</td></tr>').join('')+'</tbody></table></div><div class="tile"><b>Payment methods</b><p class="muted">Council-approved payment methods will appear here when enabled. Online E-Pay is not yet activated; do not send money to a personal wallet. Use the official bill payment page to check your bill.</p><a href="./fcc-epay.html">Open FCC E-Pay bill lookup</a></div>');
}
async function staffPortal(session,membership){
 const {data:assignments,error}=await db.from('municipal_revenue_collector_assignments').select('ward_id,zone_id,route_name,starts_on,ends_on,is_active').eq('business_id',membership.business_id).eq('user_id',session.user.id).eq('is_active',true);
 if(error)throw error;
 const {data:payments,error:pe}=await db.from('municipal_revenue_payments').select('receipt_number,amount,payment_method,paid_at,status').eq('business_id',membership.business_id).eq('collector_user_id',session.user.id).order('paid_at',{ascending:false}).limit(50);
 if(pe)throw pe;
 const {data:taxpayers,error:te}=await db.from('municipal_revenue_taxpayers').select('id,full_name,taxpayer_number,ward_id,zone_id').eq('business_id',membership.business_id).limit(500);
 if(te)throw te;
 const areas=new Set((assignments||[]).flatMap(a=>[a.ward_id,a.zone_id]).filter(Boolean));
 const inArea=(taxpayers||[]).filter(t=>assignments.some(a=>(a.ward_id&&a.ward_id===t.ward_id)||(a.zone_id&&a.zone_id===t.zone_id)));
 const ids=inArea.map(t=>t.id);
 let bills=[];
 if(ids.length){const r=await db.from('municipal_revenue_bills').select('bill_number,taxpayer_id,description,revenue_category,amount_due,amount_paid,status,due_date').eq('business_id',membership.business_id).in('taxpayer_id',ids).order('created_at',{ascending:false}).limit(200);if(r.error)throw r.error;bills=r.data||[];}
 showPortal('Revenue Collector','Collector field portal','Assigned area work and your submitted collection records',
 '<div class="grid"><div class="tile"><small>Active assignments</small><b>'+(assignments||[]).length+'</b></div><div class="tile"><small>Taxpayers in assigned areas</small><b>'+inArea.length+'</b></div><div class="tile"><small>Recent recorded collections</small><b>'+money((payments||[]).reduce((s,p)=>s+Number(p.amount||0),0))+'</b></div></div><h3>My assigned wards and routes</h3><div class="table"><table><thead><tr><th>Ward</th><th>Zone</th><th>Route</th><th>From</th><th>To</th></tr></thead><tbody>'+(assignments||[]).map(a=>'<tr><td>'+esc(a.ward_id)+'</td><td>'+esc(a.zone_id)+'</td><td>'+esc(a.route_name)+'</td><td>'+esc(a.starts_on)+'</td><td>'+esc(a.ends_on||'Open')+'</td></tr>').join('')+'</tbody></table></div><h3>Assigned-area bills</h3><div class="table"><table><thead><tr><th>Bill</th><th>Taxpayer</th><th>What for</th><th>Due</th><th>Paid</th><th>Status</th></tr></thead><tbody>'+bills.map(b=>'<tr><td>'+esc(b.bill_number)+'</td><td>'+esc((inArea.find(t=>t.id===b.taxpayer_id)||{}).taxpayer_number)+'</td><td>'+esc(b.description)+'</td><td>'+money(b.amount_due)+'</td><td>'+money(b.amount_paid)+'</td><td>'+esc(b.status)+'</td></tr>').join('')+'</tbody></table></div><h3>My collection records</h3><div class="table"><table><thead><tr><th>Receipt</th><th>Amount</th><th>Method</th><th>Date</th><th>Status</th></tr></thead><tbody>'+(payments||[]).map(p=>'<tr><td>'+esc(p.receipt_number)+'</td><td>'+money(p.amount)+'</td><td>'+esc(p.payment_method)+'</td><td>'+esc(p.paid_at)+'</td><td>'+esc(p.status)+'</td></tr>').join('')+'</tbody></table></div><p class="muted">Collection recording and receipt issuance remain subject to council approval and the configured payment controls. You cannot administer council users, rates or other collectors from this portal.</p>');
}
async function route(session){
 $('login').classList.add('hide');$('portal').classList.remove('hide');$('content').textContent='Checking your portal permissions…';
 const {data:members,error}=await db.from('business_members').select('business_id,role,is_active').eq('user_id',session.user.id).eq('is_active',true);
 if(error)throw error;
 const priority=['owner','admin','revenue_manager','collector_supervisor','revenue_collector','cashier','accountant','internal_auditor','read_only_officer','viewer'];
 const m=(members||[]).sort((a,b)=>priority.indexOf(a.role)-priority.indexOf(b.role))[0];
 if(m&&['owner','admin','manager','revenue_manager'].includes(m.role)){
  showPortal('Council Administration','Council administration portal','Administrator access verified for this council workspace.','<div class="tile"><h3>Administration access approved</h3><p class="muted">Continue to the secure municipal management workspace to manage taxpayers, rates, bills, collectors, payments, reports and audit records.</p><a class="btn" href="./index.html">Open council administration system</a></div>');return;
 }
 if(m&&['revenue_collector','collector_supervisor'].includes(m.role)){await staffPortal(session,m);return;}
 if(m&&['accountant','cashier','internal_auditor','read_only_officer','viewer'].includes(m.role)){showPortal('Council Staff','Restricted staff portal','Your account is authenticated, but it does not have council administrator permissions.','<div class="tile"><h3>Limited access</h3><p class="muted">Your assigned role does not permit entry to the council administration portal. Contact an authorised council administrator if your access needs to change.</p></div>');return;}
 await taxpayerPortal(session);
}
$('loginForm').onsubmit=async e=>{e.preventDefault();$('signIn').disabled=true;say('Signing in…');try{const {data,error}=await db.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;await route(data.session);}catch(err){say(err.message||'Sign-in failed.');$('portal').classList.add('hide');$('login').classList.remove('hide');}finally{$('signIn').disabled=false;}};
$('signUp').onclick=async()=>{const email=$('email').value.trim(),password=$('password').value;if(!email||password.length<8){say('Enter your email and a password of at least 8 characters.');return;}try{const {error}=await db.auth.signUp({email,password,options:{emailRedirectTo:location.href}});if(error)throw error;say('Account created. Check your email to verify the address, then sign in and link your taxpayer ID.');}catch(e){say(e.message);}};
$('logout').onclick=async()=>{await db.auth.signOut();location.reload();};
db.auth.getSession().then(async({data,error})=>{if(error)throw error;if(data.session)await route(data.session);}).catch(e=>say(e.message));
})();