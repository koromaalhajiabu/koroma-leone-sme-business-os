/* Koroma Leone Tech — Delivery & Logistics Desk */
(()=>{'use strict';
const cloud=()=>window.whiteLionCloud||{},db=()=>cloud().getClient&&cloud().getClient(),biz=()=>cloud().getActiveBusiness&&cloud().getActiveBusiness();
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>new Intl.NumberFormat('en-US',{style:'currency',currency:'SLE',maximumFractionDigits:0}).format(Number(v||0));
let tab='jobs',orders=[],jobs=[],riders=[];
const note=m=>{const t=document.getElementById('toast');if(t){t.textContent=m;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),3500)}else alert(m)};
const trackingUrl=code=>new URL('delivery-tracking.html?code='+encodeURIComponent(code),location.href).href;
const transitions={
 awaiting_collection:['collected','failed','cancelled'],
 collected:['in_transit','failed','returned'],
 in_transit:['delivered','failed','returned'],
 failed:['awaiting_collection','cancelled'],
 delivered:[],returned:[],cancelled:[]
};
async function load(){
 const b=biz(),s=db();if(!b?.id||!s)throw Error('Sign in and select a business first.');
 const [a,c,d]=await Promise.all([
  s.from('online_store_orders').select('id,order_number,customer_name,customer_phone,delivery_address,total_amount,delivery_fee,order_status,fulfilment_method,fulfilled_sale_id,payment_method,payment_status').eq('business_id',b.id).eq('fulfilment_method','delivery').order('created_at',{ascending:false}).limit(100),
  s.from('delivery_jobs').select('*').eq('business_id',b.id).order('created_at',{ascending:false}).limit(200),
  s.from('delivery_riders').select('*').eq('business_id',b.id).order('full_name')
 ]);
 for(const x of [a,c,d])if(x.error)throw x.error;
 orders=a.data||[];jobs=c.data||[];riders=d.data||[];
}
function shell(){
 return '<div class="welcome"><div><div class="eyebrow">Last-mile operations</div><h1>Delivery & Logistics</h1><p>Coordinate dispatch, riders, live tracking and proof of delivery from one operational desk.</p></div><button class="btn" id="deliveryRefresh">↻ Refresh</button></div>'+
 '<div class="notice">A delivery can be created only after its order has been fulfilled and posted to the business sales ledger. The customer’s checkout delivery fee and order total are preserved. Customers receive a tracking reference; delivery PINs must be shared privately.</div>'+
 '<div class="stats"><div class="stat"><div class="stat-head">Active deliveries</div><strong>'+jobs.filter(j=>!['delivered','returned','cancelled'].includes(j.delivery_status)).length+'</strong></div><div class="stat"><div class="stat-head">Awaiting collection</div><strong>'+jobs.filter(j=>j.delivery_status==='awaiting_collection').length+'</strong></div><div class="stat"><div class="stat-head">In transit</div><strong>'+jobs.filter(j=>j.delivery_status==='in_transit').length+'</strong></div><div class="stat"><div class="stat-head">Delivered</div><strong>'+jobs.filter(j=>j.delivery_status==='delivered').length+'</strong></div></div>'+
 '<div class="toolbar" style="margin-bottom:16px"><button class="btn '+(tab==='jobs'?'primary':'')+'" data-dtab="jobs">Delivery jobs</button><button class="btn '+(tab==='riders'?'primary':'')+'" data-dtab="riders">Riders & drivers</button></div><div id="deliveryBody">'+(tab==='jobs'?jobsView():ridersView())+'</div>';
}
function jobsView(){
 const eligible=o=>o.fulfilled_sale_id&&o.order_status==='shipped'&&o.fulfilment_method==='delivery'&&
  (o.payment_status==='paid'||o.payment_method==='cash_on_delivery')&&!jobs.some(j=>j.order_id===o.id);
 const pending=orders.filter(eligible);
 const options=pending.map(o=>'<option value="'+esc(o.id)+'">'+esc(o.order_number)+' · '+esc(o.customer_name)+' · '+money(o.total_amount)+'</option>').join('');
 const jobRows=jobs.map(j=>{
  const r=riders.find(x=>x.id===j.rider_id),order=orders.find(o=>o.id===j.order_id);
  const allowed=transitions[j.delivery_status]||[];
  const statusOptions=allowed.map(x=>'<option value="'+x+'">'+x.replaceAll('_',' ')+'</option>').join('');
  const terminal=['delivered','returned','cancelled'].includes(j.delivery_status);
  return '<tr><td><b>'+esc(j.tracking_code)+'</b><br><small>'+esc(order?.order_number||'Online order')+'</small><br><small>'+esc(order?.customer_name||'')+'</small></td>'+
   '<td>'+esc(j.delivery_address)+'</td>'+
   '<td>'+esc(r?.full_name||'Unassigned')+(r?.phone?'<br><small>'+esc(r.phone)+'</small>':'')+'</td>'+
   '<td>'+esc(j.delivery_status.replaceAll('_',' '))+'<br><small>COD: '+money(j.cash_on_delivery)+' · Collected: '+money(j.cash_collected)+'</small></td>'+
   '<td><select data-rider="'+esc(j.id)+'" '+(terminal?'disabled':'')+'><option value="">'+(j.rider_id?'Change rider…':'Assign rider…')+'</option>'+riders.filter(x=>x.is_active).map(x=>'<option value="'+esc(x.id)+'" '+(x.id===j.rider_id?'selected':'')+'>'+esc(x.full_name)+'</option>').join('')+'</select> '+
   (statusOptions?'<select data-status="'+esc(j.id)+'"><option value="">Update status…</option>'+statusOptions+'</select>':'<small>No further status changes</small>')+
   ' <button class="btn small" data-share="'+esc(j.tracking_code)+'">Share tracking</button>'+
   ' <button class="btn small" data-pin="'+esc(j.delivery_pin)+'">View customer PIN</button></td></tr>';
 }).join('');
 return '<div class="panel"><div class="panel-head"><div><h3>Ready for dispatch</h3><div class="panel-sub">Only fulfilled delivery orders appear here. Bank/mobile-money payments must be verified before dispatch; cash-on-delivery orders remain collectable by the rider.</div></div><span class="pill">'+pending.length+' eligible</span></div>'+
  (pending.length?'<div class="form-grid"><div class="field full"><label>Fulfilled customer order</label><select id="deliveryOrder"><option value="">Select a fulfilled order…</option>'+options+'</select></div><div class="field"><label>Delivery fee (from checkout)</label><input id="deliveryFee" type="text" readonly value="—"></div><div class="field"><label>Cash to collect (calculated)</label><input id="deliveryCod" type="text" readonly value="—"></div><div class="field full"><label>Delivery address</label><input id="deliveryAddress" maxlength="500" placeholder="Customer delivery address"></div><div class="field full"><label>Delivery notes</label><input id="deliveryNotes" maxlength="1000" placeholder="Gate, landmark, or delivery instructions"></div></div><button class="btn primary" id="createDelivery" disabled>Create delivery job</button>'
  :'<div class="empty">There are no fulfilled delivery orders awaiting dispatch. Confirm and fulfil an online order in the Online Store desk first.')+
 '</div>'+
 '<div class="panel"><div class="panel-head"><div><h3>Delivery jobs</h3><div class="panel-sub">Status transitions are controlled. A delivery can only be completed with the customer PIN.</div></div><span class="pill">'+jobs.length+' jobs</span></div>'+
 (jobRows?'<div class="table-wrap"><table><thead><tr><th>Tracking / order</th><th>Address</th><th>Rider</th><th>Progress / cash</th><th>Actions</th></tr></thead><tbody>'+jobRows+'</tbody></table></div>':'<div class="empty">No delivery jobs have been created for this workspace.</div>')+'</div>';
}
function ridersView(){
 return '<div class="panel"><h3>Register rider or driver</h3><form id="riderForm" class="form-grid"><div class="field"><label>Full name</label><input name="full_name" required maxlength="120"></div><div class="field"><label>Phone number</label><input name="phone" required maxlength="40"></div><div class="field"><label>Vehicle type</label><input name="vehicle_type" maxlength="80" placeholder="Motorbike, car, van"></div><div class="field"><label>Vehicle registration</label><input name="vehicle_registration" maxlength="80"></div><div class="field full"><button class="btn primary">Save rider</button></div></form></div><div class="panel"><h3>Registered delivery team</h3>'+(riders.length?'<div class="table-wrap"><table><thead><tr><th>Name</th><th>Phone</th><th>Vehicle</th><th>Active</th></tr></thead><tbody>'+riders.map(r=>'<tr><td>'+esc(r.full_name)+'</td><td>'+esc(r.phone)+'</td><td>'+esc([r.vehicle_type,r.vehicle_registration].filter(Boolean).join(' · '))+'</td><td>'+(r.is_active?'Active':'Inactive')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty">No riders registered.</div>')+'</div>';
}
async function render(){
 const v=document.getElementById('view');if(!v)return;v.innerHTML='<div class="panel">Loading delivery operations…</div>';
 try{await load();v.innerHTML=shell();bind()}
 catch(e){v.innerHTML='<div class="panel"><h3>Delivery module could not load</h3><p>'+esc(e.message||e)+'</p><p class="panel-sub">Check your workspace access and the delivery logistics migration.</p></div>'}
}
function bind(){
 document.querySelectorAll('[data-dtab]').forEach(x=>x.onclick=()=>{tab=x.dataset.dtab;render()});
 document.getElementById('deliveryRefresh').onclick=render;
 const orderSelect=document.getElementById('deliveryOrder');
 const fee=document.getElementById('deliveryFee'),cod=document.getElementById('deliveryCod'),address=document.getElementById('deliveryAddress'),create=document.getElementById('createDelivery');
 const updatePreview=()=>{
  const order=orders.find(o=>o.id===orderSelect?.value);
  if(fee)fee.value=order?money(order.delivery_fee):'—';
  if(cod)cod.value=order?(order.payment_status==='paid'?money(0):money(order.total_amount)):'—';
  if(address&&order)address.value=order.delivery_address||'';
  if(create)create.disabled=!order;
 };
 orderSelect?.addEventListener('change',updatePreview);
 document.getElementById('createDelivery')?.addEventListener('click',async()=>{
  const id=orderSelect?.value,order=orders.find(x=>x.id===id);
  if(!order){note('Select a fulfilled delivery order first.');return}
  if(!confirm('Create a delivery job for '+order.order_number+'? The checkout delivery fee and order total will remain unchanged.'))return;
  create.disabled=true;
  const {data,error}=await db().rpc('create_delivery_job',{
   p_order_id:id,p_delivery_fee:Number(order.delivery_fee||0),
   p_delivery_address:address.value.trim()||order.delivery_address,
   p_cash_on_delivery:order.payment_status==='paid'?0:Number(order.total_amount||0),
   p_notes:document.getElementById('deliveryNotes').value.trim()||null
  });
  if(error){note(error.message);create.disabled=false;return}
  note(data?.status==='already_exists'?'A delivery job already exists.':'Delivery job created. Tracking: '+data.tracking_code+'. Customer PIN: '+data.delivery_pin+'. Share the PIN privately.');
  await render();
 });
 document.getElementById('riderForm')?.addEventListener('submit',async e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);
  const {error}=await db().from('delivery_riders').insert({business_id:biz().id,full_name:f.get('full_name'),phone:f.get('phone'),vehicle_type:f.get('vehicle_type')||null,vehicle_registration:f.get('vehicle_registration')||null});
  if(error){note(error.message);return}note('Rider registered.');await render();
 });
 document.querySelectorAll('[data-rider]').forEach(x=>x.onchange=async()=>{
  if(!x.value)return;const {error}=await db().rpc('assign_delivery_rider',{p_delivery_id:x.dataset.rider,p_rider_id:x.value});
  if(error){note(error.message);return}note('Rider assignment updated.');await render();
 });
 document.querySelectorAll('[data-status]').forEach(x=>x.onchange=async()=>{
  if(!x.value)return;let pin=null,cash=null;
  if(x.value==='delivered'){
   pin=prompt('Enter the 6-digit customer delivery PIN:');if(!pin){x.value='';return}
   cash=prompt('Enter the cash actually collected (SLE). Enter 0 if none:','0');
   if(cash===null){x.value='';return}cash=Number(cash);
   if(!Number.isFinite(cash)||cash<0){note('Enter a valid cash amount.');x.value='';return}
  }
  const {error}=await db().rpc('update_delivery_status',{p_delivery_id:x.dataset.status,p_new_status:x.value,p_event_note:null,p_cash_collected:cash,p_delivery_pin:pin});
  if(error){note(error.message);return}note('Delivery status updated.');await render();
 });
 document.querySelectorAll('[data-share]').forEach(x=>x.onclick=()=>{
  const url=trackingUrl(x.dataset.share),msg='Track your Koroma Leone Tech delivery here: '+url;
  if(navigator.share)navigator.share({title:'Delivery tracking',text:msg,url}).catch(()=>{});
  else window.open('https://wa.me/?text='+encodeURIComponent(msg),'_blank','noopener');
 });
 document.querySelectorAll('[data-pin]').forEach(x=>x.onclick=()=>alert('Customer delivery PIN: '+x.dataset.pin+'\nShare this privately with the customer, not in the public tracking link.'));
}
function attach(){
 const nav=document.getElementById('nav');if(!nav)return;let b=document.getElementById('deliveryNavLink');
 if(!b){b=document.createElement('button');b.id='deliveryNavLink';b.type='button';b.innerHTML='<span class="ico">🚚</span>Delivery & Logistics';nav.appendChild(b)}
 if(b.dataset.bound!=='1'){b.dataset.bound='1';b.onclick=()=>{
  if(typeof state!=='undefined')state.page='delivery';document.querySelectorAll('[data-page]').forEach(x=>x.classList.remove('active'));
  document.getElementById('storefrontNavLink')?.classList.remove('active');b.classList.add('active');
  const crumb=document.getElementById('crumb');if(crumb)crumb.textContent='Delivery & Logistics';
  document.getElementById('sidebar')?.classList.remove('open');render();
 }}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attach);else attach();
window.addEventListener('whiteLionCloudReady',attach);
window.addEventListener('whiteLionWorkspaceChanged',()=>{if(typeof state!=='undefined'&&state.page==='delivery')render()});
})();