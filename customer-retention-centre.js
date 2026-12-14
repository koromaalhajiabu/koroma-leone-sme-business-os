/* Koroma Leone Tech — Customer Retention Centre.
   Tenant-scoped CRM, segmentation, follow-up tasks and loyalty controls.
   Reuses existing customers, posted sales, loyalty accounts and ledger. */
(function(){
'use strict';
if(window.__koromaRetentionCentreLoaded)return;
window.__koromaRetentionCentreLoaded=true;
const cloud=()=>window.whiteLionCloud||{};
const db=()=>cloud().getClient?.()||null;
const biz=()=>cloud().getActiveBusiness?.()||null;
const session=()=>cloud().getSession?.()||null;
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const dateOnly=d=>{const x=new Date(d);return Number.isNaN(x.getTime())?'—':x.toLocaleDateString()};
const daysAgo=d=>{if(!d)return null;const t=new Date(d).getTime();return Number.isNaN(t)?null:Math.max(0,Math.floor((Date.now()-t)/86400000))};
const currency=()=>biz()?.currency_code||biz()?.currency||'SLE';
const money=v=>{try{return new Intl.NumberFormat(undefined,{style:'currency',currency:currency(),maximumFractionDigits:2}).format(num(v))}catch(_){return currency()+' '+num(v).toFixed(2)}};
const notify=m=>{const t=$('toast');if(t){t.textContent=m;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),3200)}else alert(m)};
let snapshot=null;
function addNav(){
 const anchor=document.querySelector('#nav [data-page="customers"]');
 if(!anchor||$('klCustomerRetentionNav'))return;
 anchor.insertAdjacentHTML('afterend','<button id="klCustomerRetentionNav" type="button"><span class="ico">♧</span>Customer Retention</button>');
 $('klCustomerRetentionNav').addEventListener('click',open);
}
function styles(){
 if($('klRetentionStyles'))return;
 const s=document.createElement('style');s.id='klRetentionStyles';
 s.textContent=".kl-retention{color:var(--ink,#203047)}.kl-retention .kr-hero{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:17px}.kl-retention h1{margin:0 0 5px;font-size:clamp(20px,2vw,25px);letter-spacing:-.5px}.kl-retention .kr-muted{font-size:11px;line-height:1.6;color:var(--muted,#778499)}.kl-retention .kr-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:13px 0}.kl-retention .kr-card{min-width:0;background:var(--white,#fff);border:1px solid var(--line,#e5eaf0);border-radius:14px;padding:14px;box-shadow:var(--shadow,0 6px 20px #15233b08)}.kl-retention .kr-card h3{margin:0 0 10px;font-size:13px}.kl-retention .kr-kpi{margin-top:6px;font-size:22px;font-weight:850;letter-spacing:-.5px}.kl-retention .kr-kpi-label{font-size:10px;color:var(--muted,#7c899b)}.kl-retention .kr-layout{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(280px,.75fr);gap:12px}.kl-retention .kr-field{display:grid;gap:5px;min-width:0}.kl-retention label{font-size:10px;font-weight:800;color:var(--muted,#68768a)}.kl-retention input,.kl-retention select,.kl-retention textarea{width:100%;min-width:0;box-sizing:border-box;border:1px solid var(--line,#dfe5ee);border-radius:9px;padding:10px;background:var(--white,#fff);color:var(--ink,#203047);font:inherit;font-size:11px}.kl-retention textarea{min-height:66px;resize:vertical}.kl-retention .kr-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.kl-retention .kr-full{grid-column:1/-1}.kl-retention .kr-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}.kl-retention .kr-btn{border:1px solid var(--line,#dfe5ee);border-radius:9px;padding:9px 11px;background:var(--white,#fff);color:var(--ink,#24334a);font-size:10px;font-weight:800;cursor:pointer}.kl-retention .kr-btn.primary{background:#087a43;border-color:#087a43;color:#fff}.kl-retention .kr-btn:disabled{opacity:.55;cursor:not-allowed}.kl-retention .kr-table-wrap{overflow:auto;max-width:100%}.kl-retention table{width:100%;border-collapse:collapse;font-size:10px}.kl-retention th,.kl-retention td{text-align:left;padding:9px 8px;border-bottom:1px solid var(--line,#e9edf2);white-space:nowrap}.kl-retention th{font-size:9px;letter-spacing:.5px;text-transform:uppercase;color:var(--muted,#7d899b)}.kl-retention .kr-pill{display:inline-flex;align-items:center;border-radius:20px;padding:4px 8px;background:#edf5ef;color:#17633a;font-size:9px;font-weight:800}.kl-retention .kr-pill.warn{background:#fff4df;color:#96611b}.kl-retention .kr-pill.danger{background:#fdebed;color:#a83e4d}.kl-retention .kr-note{margin:10px 0;padding:10px 12px;border:1px solid #e7dfc8;border-radius:10px;background:#fffaf0;color:#6d5724;font-size:10px;line-height:1.6}.kl-retention .kr-empty{padding:18px;text-align:center;color:var(--muted,#778499)}.kl-retention .kr-section{margin-top:12px}.kl-retention .kr-progress{height:6px;border-radius:20px;background:#edf1f5;overflow:hidden;margin-top:7px}.kl-retention .kr-progress i{display:block;height:100%;background:#239458}@media(max-width:900px){.kl-retention .kr-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.kl-retention .kr-layout{grid-template-columns:1fr}}@media(max-width:600px){.kl-retention .kr-card{padding:12px}.kl-retention .kr-form{grid-template-columns:1fr}.kl-retention .kr-full{grid-column:auto}.kl-retention .kr-grid{gap:8px}.kl-retention .kr-kpi{font-size:19px}}";
 document.head.appendChild(s);
}
function shell(body){
 styles();
 document.querySelectorAll('#nav button.active').forEach(b=>b.classList.remove('active'));$('klCustomerRetentionNav')?.classList.add('active');
 $('sidebar')?.classList.remove('open');
 $('crumb').textContent='Customer Retention';
 $('view').innerHTML='<div class="kl-retention"><div class="kr-hero"><div><div class="eyebrow">Koroma Leone Tech · Customer intelligence</div><h1>Customer Retention Centre</h1><div class="kr-muted">Understand buying patterns, follow up with inactive customers and reward repeat business.</div></div><button type="button" class="kr-btn" id="krRefresh">↻ Refresh data</button></div>'+body+'</div>';
 $('krRefresh').onclick=open;
}
function segmentFor(x){
 if(!x.count)return {key:'prospect',label:'No purchase yet',style:'neutral'};
 const age=x.days;
 if(age!==null&&age>90)return {key:'dormant',label:'Dormant',style:'danger'};
 if(age!==null&&age>60)return {key:'at_risk',label:'At risk',style:'warn'};
 if(x.count>=5&&age!==null&&age<=90)return {key:'loyal',label:'Loyal',style:''};
 if(x.count>=2&&age!==null&&age<=60)return {key:'repeat',label:'Repeat',style:''};
 return {key:'active',label:'Active',style:''};
}
async function load(){
 const client=db(),business=biz();
 if(!client||!business?.id)throw Error('Sign in and select a business workspace first.');
 const id=business.id;
 const [cr,sr,osr,orr,ar,lr,fr,rr,pr]=await Promise.all([
  client.from('customers').select('id,name,phone,email,created_at').eq('business_id',id).is('deleted_at',null).order('name').limit(2000),
  client.from('sales').select('id,customer_id,total,created_at,status').eq('business_id',id).eq('status','posted').not('customer_id','is',null).order('created_at',{ascending:false}).limit(10000),
  client.from('offline_sales').select('id,customer_id,total,created_at').eq('business_id',id).not('customer_id','is',null).order('created_at',{ascending:false}).limit(10000),
  client.from('offline_sale_returns').select('sale_id,refund_total').eq('business_id',id).limit(10000),
  client.from('customer_loyalty_accounts').select('customer_id,points_balance,lifetime_points,tier').eq('business_id',id),
  client.from('customer_loyalty_ledger').select('customer_id,points_delta,entry_type,source_reference,note,created_at').eq('business_id',id).order('created_at',{ascending:false}).limit(40),
  client.from('customer_followups').select('id,customer_id,follow_up_on,reason,note,status,created_at').eq('business_id',id).eq('status','open').order('follow_up_on').limit(80),
  client.from('customer_loyalty_rewards').select('id,name,description,points_required,reward_value,is_active').eq('business_id',id).order('points_required'),
  client.from('customer_loyalty_settings').select('is_enabled,earn_amount,points_per_earn').eq('business_id',id).maybeSingle()
 ]);
 for(const r of [cr,sr,osr,orr,ar,lr,fr,rr,pr])if(r.error)throw r.error;
 const customers=cr.data||[],sales=[...(sr.data||[]),...(osr.data||[])],accounts=ar.data||[],ledger=lr.data||[],followups=fr.data||[],rewards=rr.data||[],settings=pr.data||{is_enabled:false,earn_amount:100,points_per_earn:1};
 const refundMap=new Map();(orr.data||[]).forEach(r=>refundMap.set(r.sale_id,(refundMap.get(r.sale_id)||0)+num(r.refund_total)));
 const saleMap=new Map();
 sales.forEach(s=>{
  if(!s.customer_id)return;
  const entry=saleMap.get(s.customer_id)||{count:0,spend:0,last:null};
  entry.count++;entry.spend+=Math.max(0,num(s.total)-(refundMap.get(s.id)||0));
  const stamp=s.created_at?new Date(s.created_at).getTime():0;
  if(stamp&&(!entry.last||stamp>new Date(entry.last).getTime()))entry.last=s.created_at;
  saleMap.set(s.customer_id,entry);
 });
 const accountMap=new Map(accounts.map(a=>[a.customer_id,a]));
 const rows=customers.map(c=>{
  const stat=saleMap.get(c.id)||{count:0,spend:0,last:null};
  const info={...c,count:stat.count,spend:stat.spend,last:stat.last,days:daysAgo(stat.last),account:accountMap.get(c.id)||null};
  info.segment=segmentFor(info);
  return info;
 });
 return {id,customers,sales,accounts,ledger,followups,rewards,settings,rows};
}
function kpi(label,value,sub){return '<div class="kr-card"><div class="kr-kpi-label">'+esc(label)+'</div><div class="kr-kpi">'+esc(value)+'</div><div class="kr-muted">'+esc(sub)+'</div></div>'}
function customerOptions(rows){return '<option value="">Choose a customer</option>'+rows.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+' · '+esc(c.phone||c.email||'No contact')+'</option>').join('')}
function render(data){
 snapshot=data;
 const {rows,sales,accounts,followups,rewards,settings,ledger}=data;
 const repeat=rows.filter(x=>x.count>=2).length;
 const dormant=rows.filter(x=>x.segment.key==='dormant'||x.segment.key==='at_risk').length;
 const due=followups.filter(x=>x.follow_up_on<=new Date().toISOString().slice(0,10)).length;
 const points=accounts.reduce((n,a)=>n+num(a.points_balance),0);
 const body=
 '<div class="kr-grid">'+kpi('Customer records',rows.length,'Active customer profiles in this workspace')+kpi('Repeat customers',repeat,rows.length?Math.round(repeat/rows.length*100)+'% of customers':'No customers yet')+kpi('At risk / dormant',dormant,'No purchase in more than 60 days')+kpi('Follow-ups due',due,followups.length+' open follow-up tasks')+'</div>'+
 '<div class="kr-note">Customer purchase totals include linked posted and POS sales, less recorded POS refunds. Sales without a customer link are excluded. This dashboard does not create or change sales records.</div>'+
 '<div class="kr-layout"><section class="kr-card"><h3>Customer segments</h3><div class="kr-muted">Segment definitions: Repeat = 2+ purchases; Loyal = 5+ purchases within 90 days; At risk = 61–90 days since last purchase; Dormant = more than 90 days; No purchase = no linked posted sales.</div><div class="kr-form" style="margin:12px 0"><div class="kr-field"><label for="krSegment">Filter by segment</label><select id="krSegment"><option value="all">All customers</option><option value="loyal">Loyal</option><option value="repeat">Repeat</option><option value="active">Active</option><option value="at_risk">At risk</option><option value="dormant">Dormant</option><option value="prospect">No purchase yet</option></select></div><div class="kr-field"><label for="krSearch">Search customers</label><input id="krSearch" type="search" placeholder="Name, phone or email"></div></div><div id="krCustomerRows" class="kr-table-wrap"></div></section>'+
 '<section class="kr-card"><h3>Loyalty programme</h3><div class="kr-muted">Automatic earning is available for new posted sales once a manager enables the programme. Points remain inside this business workspace.</div><form id="krSettingsForm" class="kr-form" style="margin-top:12px"><div class="kr-field kr-full"><label for="krLoyaltyEnabled">Programme status</label><select id="krLoyaltyEnabled" name="is_enabled"><option value="false">Disabled</option><option value="true">Enabled</option></select></div><div class="kr-field"><label for="krEarnAmount">Spend required for points</label><input id="krEarnAmount" name="earn_amount" type="number" min="1" step="0.01" required></div><div class="kr-field"><label for="krPointsPerEarn">Points awarded</label><input id="krPointsPerEarn" name="points_per_earn" type="number" min="1" step="1" required></div><div class="kr-full kr-muted">Example: award 1 point for every SLE 100 spent. Points are calculated from the posted sale total.</div><div class="kr-actions kr-full"><button class="kr-btn primary" type="submit">Save loyalty rules</button><button class="kr-btn" id="krBackfill" type="button">Award points for past sales</button></div></form><div class="kr-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div><div class="kr-kpi">'+accounts.length+'</div><div class="kr-kpi-label">Enrolled members</div></div><div><div class="kr-kpi">'+points.toLocaleString()+'</div><div class="kr-kpi-label">Available points</div></div></div><div class="kr-muted">Tier thresholds: Bronze 100+, Silver 500+, Gold 1,000+ lifetime points balance.</div><div class="kr-actions"><button id="krOpenLoyalty" class="kr-btn" type="button">Open detailed loyalty ledger</button></div></section></div>'+
 '<div class="kr-layout kr-section"><section class="kr-card"><h3>Create a customer follow-up</h3><div class="kr-muted">Create a reminder for your team. No email, SMS or WhatsApp message is sent.</div><form id="krFollowupForm" class="kr-form" style="margin-top:12px"><div class="kr-field kr-full"><label>Customer</label><select name="customer_id" required>'+customerOptions(rows)+'</select></div><div class="kr-field"><label>Follow-up date</label><input type="date" name="follow_up_on" value="'+new Date(Date.now()+3*86400000).toISOString().slice(0,10)+'" required></div><div class="kr-field"><label>Reason</label><select name="reason"><option>Reactivation check-in</option><option>Post-purchase satisfaction</option><option>Quote follow-up</option><option>Service renewal reminder</option><option>Resolve customer issue</option><option>Other</option></select></div><div class="kr-field kr-full"><label>Internal note</label><textarea name="note" maxlength="1000" placeholder="What should the team discuss?"></textarea></div><div class="kr-actions kr-full"><button class="kr-btn primary" type="submit">Save follow-up task</button></div></form></section>'+
 '<section class="kr-card"><h3>Customer rewards</h3><div class="kr-muted">Create rewards that customers can redeem using their points.</div><form id="krRewardForm" class="kr-form" style="margin-top:12px"><div class="kr-field kr-full"><label>Reward name</label><input name="name" required maxlength="100" placeholder="e.g. SLE 25 discount"></div><div class="kr-field"><label>Points required</label><input name="points_required" type="number" min="1" step="1" required></div><div class="kr-field"><label>Reward value (optional)</label><input name="reward_value" type="number" min="0" step="0.01" value="0"></div><div class="kr-field kr-full"><label>Description</label><input name="description" maxlength="500" placeholder="Terms and conditions"></div><div class="kr-actions kr-full"><button class="kr-btn primary" type="submit" '+(!settings.is_enabled?'disabled':'')+'>Create reward</button></div></form><div class="kr-note" style="margin-top:12px">Rewards are redeemed at Sales &amp; POS during a completed checkout. The system checks the live wallet and deducts points in the same transaction as the sale; points are never deducted by this catalogue alone.</div><div class="kr-table-wrap" style="margin-top:12px"><table><thead><tr><th>Reward</th><th>Points</th><th>Value</th><th>Status</th><th></th></tr></thead><tbody>'+(rewards.length?rewards.map(r=>'<tr><td><b>'+esc(r.name)+'</b><br><span class="kr-muted">'+esc(r.description||'')+'</span></td><td>'+num(r.points_required)+'</td><td>'+money(r.reward_value)+'</td><td><span class="kr-pill">'+(r.is_active?'Active':'Paused')+'</span></td><td><button class="kr-btn" data-toggle-reward="'+esc(r.id)+'">'+(r.is_active?'Pause':'Activate')+'</button></td></tr>').join(''):'<tr><td colspan="5" class="kr-empty">No rewards defined yet.</td></tr>')+'</tbody></table></div></section></div>'+
 '<section class="kr-card kr-section"><h3>Upcoming follow-ups</h3><div class="kr-table-wrap"><table><thead><tr><th>Due</th><th>Customer</th><th>Reason</th><th>Internal note</th><th>Status</th><th>Action</th></tr></thead><tbody>'+(followups.length?followups.map(f=>{const c=rows.find(x=>x.id===f.customer_id);return '<tr><td>'+dateOnly(f.follow_up_on)+'</td><td><b>'+esc(c?.name||'Customer')+'</b></td><td>'+esc(f.reason)+'</td><td>'+esc(f.note||'—')+'</td><td><span class="kr-pill '+(f.follow_up_on<=new Date().toISOString().slice(0,10)?'warn':'')+'">'+(f.follow_up_on<=new Date().toISOString().slice(0,10)?'Due':'Scheduled')+'</span></td><td><button class="kr-btn" data-complete-followup="'+esc(f.id)+'">Complete</button></td></tr>'}).join(''):'<tr><td colspan="6" class="kr-empty">No open follow-up tasks.</td></tr>')+'</tbody></table></div></section>'+
 '<section class="kr-card kr-section"><h3>Recent loyalty activity</h3><div class="kr-table-wrap"><table><thead><tr><th>Date</th><th>Customer</th><th>Type</th><th>Points</th><th>Reference</th></tr></thead><tbody>'+(ledger.length?ledger.map(x=>'<tr><td>'+dateOnly(x.created_at)+'</td><td>'+esc(rows.find(c=>c.id===x.customer_id)?.name||'Customer')+'</td><td>'+esc(x.entry_type)+'</td><td>'+(x.points_delta>0?'+':'')+num(x.points_delta)+'</td><td>'+esc(x.source_reference||'—')+'</td></tr>').join(''):'<tr><td colspan="5" class="kr-empty">No loyalty activity yet.</td></tr>')+'</tbody></table></div></section>';
 shell(body);
 $('krLoyaltyEnabled').value=String(!!settings.is_enabled);
 $('krEarnAmount').value=num(settings.earn_amount||100);
 $('krPointsPerEarn').value=num(settings.points_per_earn||1);
 renderCustomerTable(rows);
 $('krSegment').onchange=()=>renderCustomerTable(rows);
 $('krSearch').oninput=()=>renderCustomerTable(rows);
 $('krSettingsForm').onsubmit=saveSettings;
 $('krRewardForm').onsubmit=saveReward;
 $('krFollowupForm').onsubmit=saveFollowup;
 $('krBackfill').onclick=backfill;
 $('krOpenLoyalty').onclick=()=>{if(window.KoromaPeopleTools?.openLoyalty)window.KoromaPeopleTools.openLoyalty();else notify('The detailed loyalty module is still loading. Refresh and try again.')};
 document.querySelectorAll('[data-toggle-reward]').forEach(b=>b.onclick=()=>toggleReward(b.dataset.toggleReward));
 document.querySelectorAll('[data-complete-followup]').forEach(b=>b.onclick=()=>completeFollowup(b.dataset.completeFollowup));
}
function renderCustomerTable(rows){
 const filter=$('krSegment')?.value||'all',query=String($('krSearch')?.value||'').trim().toLowerCase();
 const filtered=rows.filter(c=>(filter==='all'||c.segment.key===filter)&&(!query||[c.name,c.phone,c.email].some(v=>String(v||'').toLowerCase().includes(query))));
 $('krCustomerRows').innerHTML='<table><thead><tr><th>Customer</th><th>Segment</th><th>Purchases</th><th>Total spend</th><th>Last purchase</th><th>Points</th></tr></thead><tbody>'+(filtered.length?filtered.slice(0,250).map(c=>'<tr><td><b>'+esc(c.name)+'</b><br><span class="kr-muted">'+esc(c.phone||c.email||'')+'</span></td><td><span class="kr-pill '+(c.segment.style==='danger'?'danger':c.segment.style==='warn'?'warn':'')+'">'+esc(c.segment.label)+'</span></td><td>'+c.count+'</td><td>'+money(c.spend)+'</td><td>'+(c.last?dateOnly(c.last)+' · '+c.days+'d':'Never')+'</td><td>'+num(c.account?.points_balance).toLocaleString()+'</td></tr>').join(''):'<tr><td colspan="6" class="kr-empty">No customers match this filter.</td></tr>')+'</tbody></table><div class="kr-muted" style="padding-top:8px">Showing '+Math.min(filtered.length,250)+' of '+filtered.length+' matching customer(s). '+(rows.length>filtered.length?'Use the search or segment filter to narrow the list.':'')+'</div>';
}
async function saveSettings(ev){
 ev.preventDefault();
 const client=db(),business=biz(),form=new FormData(ev.currentTarget);
 const earn=num(form.get('earn_amount')),points=Math.trunc(num(form.get('points_per_earn')));
 if(earn<=0||points<=0){notify('Spend threshold and awarded points must be greater than zero.');return}
 const user=session()?.user;
 const payload={business_id:business.id,is_enabled:form.get('is_enabled')==='true',earn_amount:earn,points_per_earn:points,created_by:user?.id||null,updated_at:new Date().toISOString()};
 const result=await client.from('customer_loyalty_settings').upsert(payload,{onConflict:'business_id'});
 if(result.error){notify(result.error.message);return}
 notify('Loyalty rules saved. '+(payload.is_enabled?'Automatic earning is enabled for new posted sales.':'The programme is disabled.'));
 open();
}
async function saveReward(ev){
 ev.preventDefault();
 const client=db(),business=biz(),form=Object.fromEntries(new FormData(ev.currentTarget));
 const required=Math.trunc(num(form.points_required)),value=num(form.reward_value);
 if(!snapshot?.settings?.is_enabled){notify('Enable the loyalty programme before creating rewards.');return}
 if(required<=0||value<0){notify('Enter valid reward values.');return}
 const result=await client.from('customer_loyalty_rewards').insert({business_id:business.id,name:form.name.trim(),description:form.description||'',points_required:required,reward_value:value,created_by:session()?.user?.id||null});
 if(result.error){notify(result.error.message);return}
 notify('Reward created.');
 open();
}
async function redeemReward(ev){
 ev.preventDefault();
 const form=Object.fromEntries(new FormData(ev.currentTarget));
 const customer=snapshot?.rows.find(x=>x.id===form.customer_id);
 const reward=snapshot?.rewards.find(x=>x.id===form.reward_id);
 if(!customer||!reward||!reward.is_active){notify('Choose a valid customer and active reward.');return}
 const balance=num(customer.account?.points_balance);
 if(balance<num(reward.points_required)){notify('This customer does not have enough points.');return}
 if(!confirm('Redeem "'+reward.name+'" for '+customer.name+'? This will deduct '+num(reward.points_required)+' points.'))return;
 const result=await db().rpc('apply_customer_loyalty_points',{
  p_business_id:biz().id,p_customer_id:customer.id,p_points_delta:-Math.abs(num(reward.points_required)),
  p_entry_type:'redeemed',p_note:'Reward redeemed: '+reward.name,
  p_source_reference:'reward:'+reward.id
 });
 if(result.error){notify(result.error.message);return}
 notify('Reward redeemed and points balance updated.');
 open();
}
async function toggleReward(id){
 const item=snapshot?.rewards.find(x=>x.id===id);if(!item)return;
 const result=await db().from('customer_loyalty_rewards').update({is_active:!item.is_active,updated_at:new Date().toISOString()}).eq('id',id).eq('business_id',biz().id);
 if(result.error){notify(result.error.message);return}
 notify('Reward status updated.');open();
}
async function saveFollowup(ev){
 ev.preventDefault();
 const form=Object.fromEntries(new FormData(ev.currentTarget)),business=biz();
 const result=await db().from('customer_followups').insert({business_id:business.id,customer_id:form.customer_id,follow_up_on:form.follow_up_on,reason:form.reason,note:form.note||'',created_by:session()?.user?.id||null});
 if(result.error){notify(result.error.message);return}
 notify('Follow-up task saved. No customer message was sent.');
 open();
}
async function completeFollowup(id){
 const result=await db().from('customer_followups').update({status:'completed',completed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',id).eq('business_id',biz().id).eq('status','open');
 if(result.error){notify(result.error.message);return}
 notify('Follow-up marked complete.');open();
}
async function backfill(){
 if(!snapshot?.settings?.is_enabled){notify('Enable the loyalty programme first.');return}
 if(!confirm('Award points from eligible past posted sales linked to customers? Existing awards are skipped automatically.'))return;
 const [result,posResult]=await Promise.all([
  db().rpc('backfill_customer_loyalty_points',{p_business_id:biz().id}),
  db().rpc('backfill_customer_pos_loyalty_points',{p_business_id:biz().id})
 ]);
 if(result.error){notify(result.error.message);return}
 if(posResult.error){notify('Legacy sales were processed, but POS backfill needs attention: '+posResult.error.message);return}
 notify('Past sales processed. New awards: '+(num(result.data)+num(posResult.data))+'.');
 open();
}
async function open(){
 try{
  if(!db()||!biz()?.id)throw Error('Sign in and select a business workspace first.');
  const data=await load();
  if(biz()?.id!==data.id)return;
  render(data);
 }catch(error){
  shell('<section class="kr-card"><b>Customer Retention Centre could not load.</b><p class="kr-muted">'+esc(error?.message||error)+'</p></section>');
 }
}
function routeWhenReady(){
 addNav();
 if($('klCustomerRetentionNav')?.classList.contains('active'))open();
}
const navRoot=document.getElementById('nav');
if(navRoot&&'MutationObserver'in window){
 const navObserver=new MutationObserver(()=>{
  const active=[...navRoot.querySelectorAll('button.active')].some(button=>button.id!=='klCustomerRetentionNav');
  if(active)$('klCustomerRetentionNav')?.classList.remove('active');
 });
 navObserver.observe(navRoot,{subtree:true,attributes:true,attributeFilter:['class']});
}
document.addEventListener('DOMContentLoaded',addNav);
addNav();
window.addEventListener('whiteLionCloudReady',addNav);
window.addEventListener('whiteLionWorkspaceChanged',routeWhenReady);
window.addEventListener('whiteLionBusinessChanged',routeWhenReady);
window.KoromaCustomerRetention={open,refresh:open};
})();