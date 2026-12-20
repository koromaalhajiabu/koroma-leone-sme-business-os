'use strict';
(() => {
  const SUPABASE_URL='https://nclncqlgnxnijlumznnt.supabase.co';
  const SUPABASE_KEY='sb_publishable_iPIsAysPnlvPCAoqntoNRg_dKcSZxKX';
  const $=id=>document.getElementById(id);
  const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let db=null;
  async function loadSupabaseSdk(){
    if(window.supabase?.createClient)return;
    const sources=['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js','https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'];
    await new Promise((resolve,reject)=>{
      let index=0;
      const next=()=>{
        if(window.supabase?.createClient){resolve();return;}
        if(index>=sources.length){reject(new Error('Could not load the secure sign-in library. Check your connection or content blocker and refresh.'));return;}
        const script=document.createElement('script');
        const timer=window.setTimeout(()=>{script.remove();next();},12000);
        script.src=sources[index++];script.async=true;
        script.onload=()=>{window.clearTimeout(timer);if(window.supabase?.createClient)resolve();else next();};
        script.onerror=()=>{window.clearTimeout(timer);script.remove();next();};
        document.head.appendChild(script);
      };
      next();
    });
  }
  let session=null,catalogue=[],paymentInfo=null,refreshing=false;
  const notice=(text,type='info')=>{const el=$('pageNotice');el.textContent=text;el.className='notice '+type;};
  const amount=(value,currency)=>String(currency||'SLE')+' '+Number(value||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
  const date=value=>{if(!value)return '—';const d=new Date(value);return Number.isNaN(d.getTime())?'—':d.toLocaleString();};
  const pill=value=>'<span class="pill '+esc(String(value||'').toLowerCase())+'">'+esc(String(value||'unknown').replaceAll('_',' '))+'</span>';
  const signedFileTypes={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'};

  function showAuth(){
    $('authPanel').classList.remove('hidden');
    $('customerPanel').classList.add('hidden');
    $('catalogPanel').classList.remove('hidden');
  }
  function showCustomer(){
    $('authPanel').classList.add('hidden');
    $('customerPanel').classList.remove('hidden');
    $('catalogPanel').classList.remove('hidden');
    $('accountEmail').textContent=session?.user?.email||'Signed-in customer';
  }
  async function loadCatalogue(){
    const currency=$('catalogCurrency').value;
    const {data,error}=await db.from('website_sales_catalog').select('product_code,product_name,description,sle_starting_price,usd_starting_price,display_order').eq('active',true).order('display_order');
    if(error){$('catalogue').innerHTML='<div class="empty">The service catalogue could not be loaded. '+esc(error.message)+'</div>';return;}
    catalogue=Array.isArray(data)?data:[];
    $('catalogue').innerHTML=catalogue.length?catalogue.map(p=>{
      const price=currency==='USD'?p.usd_starting_price:p.sle_starting_price;
      return '<article class="product"><h3>'+esc(p.product_name)+'</h3><p>'+esc(p.description)+'</p><div class="price">'+amount(price,currency)+'<small>Starting price · final quote confirmed after scope review</small></div></article>';
    }).join(''):'<div class="empty">No services are currently listed.</div>';
    $('productSelect').innerHTML=catalogue.map(p=>'<option value="'+esc(p.product_code)+'">'+esc(p.product_name)+'</option>').join('');
  }
  async function loadPaymentInstructions(){
    const {data,error}=await db.rpc('get_public_platform_payment_instructions');
    if(error||!data){$('paymentInstructions').innerHTML='<div class="empty">Payment instructions could not be loaded. Contact Koroma Leone Tech before making a transfer.</div>';return;}
    paymentInfo=data;
    let html='';
    if(data.mobile_money_number){
      html+='<div class="payment-dest"><b>'+esc(data.mobile_money_network||'Mobile money')+'</b><strong>'+esc(data.mobile_money_number)+'</strong><small>Recipient: '+esc(data.mobile_money_account_name||'Koroma Leone Tech')+'</small></div>';
    }
    if(data.bank_details_visible&&data.bank_account_number){
      html+='<div class="payment-dest"><b>'+esc(data.bank_name||'Bank transfer')+'</b><strong>'+esc(data.bank_account_number)+'</strong><small>Account name: '+esc(data.bank_account_name||'')+' · '+esc(data.bank_branch||'')+'</small></div>';
    }
    if(data.payment_instructions)html+='<p class="muted">'+esc(data.payment_instructions)+'</p>';
    html+='<div class="warn">Only pay the exact amount on a confirmed order. Before authorising an Orange Money transfer, check that the recipient name is Koroma Leone Tech. Never share your wallet PIN or one-time code.</div>';
    $('paymentInstructions').innerHTML=html;
  }
  async function renderOrders(){
    if(!session||refreshing)return;
    refreshing=true;
    $('orders').innerHTML='<div class="empty">Refreshing your orders…</div>';
    try{
      const [
        {data:orders,error:orderError},
        {data:payments,error:paymentError},
        {data:milestones,error:milestoneError}
      ]=await Promise.all([
        db.from('website_sales_orders').select('id,order_number,customer_name,customer_email,customer_phone,product_name,description,quote_notes,amount_due,amount_paid,currency_code,payment_status,order_status,service_started_at,service_completed_at,customer_confirmed_at,customer_rating,customer_feedback,created_at,updated_at').order('created_at',{ascending:false}).limit(100),
        db.from('website_sales_payments').select('id,order_id,provider,transaction_reference,amount,currency_code,status,review_notes,submitted_at,reviewed_at').order('submitted_at',{ascending:false}).limit(200),
        db.from('website_sales_delivery_milestones').select('id,order_id,title,description,status,due_at,completed_at,sort_order,created_at').order('sort_order').order('created_at')
      ]);
      if(orderError)throw orderError;
      if(paymentError)throw paymentError;
      if(milestoneError)throw milestoneError;
      const rows=Array.isArray(orders)?orders:[];
      const paymentRows=Array.isArray(payments)?payments:[];
      const milestoneRows=Array.isArray(milestones)?milestones:[];
      if(!rows.length){$('orders').innerHTML='<div class="empty">You have not placed an order yet. Choose a service above and submit your requirements.</div>';return;}
      $('orders').innerHTML=rows.map(o=>{
        const orderPayments=paymentRows.filter(p=>p.order_id===o.id);
        const paid=Number(o.amount_paid||0),due=Number(o.amount_due||0),balance=Math.max(0,due-paid);
        const canPay=['confirmed','in_progress'].includes(o.order_status)&&!['paid','waived'].includes(o.payment_status)&&balance>0;
        const paymentForm=canPay?'<form class="pay-form" data-order-payment="'+esc(o.id)+'" data-currency="'+esc(o.currency_code)+'">'
          +'<label>Payment method<select name="provider"><option value="Orange Money">Orange Money</option>'+(paymentInfo?.bank_details_visible&&paymentInfo?.bank_account_number?'<option value="Bank transfer">Bank transfer</option>':'')+'</select></label>'
          +'<label>Amount paid<input name="amount" type="number" min="0.01" step="0.01" max="'+esc(balance)+'" value="'+esc(balance.toFixed(2))+'" required></label>'
          +'<label>Payer name<input name="payer_name" maxlength="160" required></label>'
          +'<label>Payer phone<input name="payer_phone" maxlength="40" required></label>'
          +'<label class="full">Transaction reference<input name="reference" minlength="3" maxlength="160" required></label>'
          +'<label class="full">Payment receipt (PDF, JPG, PNG or WEBP; max 8 MB)<input name="receipt" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required></label>'
          +'<label class="full">Receipt note (optional)<textarea name="receipt_note" maxlength="1000"></textarea></label>'
          +'<button class="btn primary" type="submit">Submit payment for verification</button><div class="status full" role="status"></div></form>':'';
        const statusMessage=o.order_status==='new'?'Your request is received. Koroma Leone Tech is reviewing the scope and will confirm the final quotation. Do not pay yet.'
          :o.order_status==='confirmed'?'Your quotation is confirmed. You can now submit payment evidence for the amount shown.'
          :o.order_status==='in_progress'?'Work is in progress. You can submit any outstanding agreed balance.'
          :o.order_status==='fulfilled'?(o.customer_confirmed_at?'You confirmed delivery. Thank you for your feedback.':'This order has been marked fulfilled. Review the delivery milestones and confirm when you are satisfied.')
          :o.order_status==='cancelled'?'This order was cancelled. Contact Koroma Leone Tech if you need assistance.':'Order status: '+o.order_status;
        const milestonesForOrder=milestoneRows.filter(m=>m.order_id===o.id);
        const deliveryHtml=milestonesForOrder.length?'<div class="history"><b>Delivery milestones</b>'+milestonesForOrder.map(m=>'<div class="history-item">'+pill(m.status)+' <b>'+esc(m.title)+'</b><br>'+esc(m.description||'')+'<br><small>Target: '+esc(date(m.due_at))+' · Completed: '+esc(date(m.completed_at))+'</small></div>').join('')+'</div>':'';
        const canConfirm=o.order_status==='fulfilled'&&['paid','waived'].includes(o.payment_status)&&!o.customer_confirmed_at;
        const confirmForm=canConfirm?'<form class="pay-form" data-confirm-delivery="'+esc(o.id)+'">'
          +'<label>Service rating<select name="rating"><option value="">No rating</option><option value="5">5 · Excellent</option><option value="4">4 · Good</option><option value="3">3 · Satisfactory</option><option value="2">2 · Needs improvement</option><option value="1">1 · Poor</option></select></label>'
          +'<label class="full">Feedback (optional)<textarea name="feedback" maxlength="2000" placeholder="Tell us about your experience"></textarea></label>'
          +'<button class="btn primary" type="submit">Confirm service delivery</button><div class="status full" role="status"></div></form>':'';
        return '<article class="order"><div class="order-head"><div><h3>'+esc(o.order_number)+' · '+esc(o.product_name)+'</h3><div class="order-meta">Placed '+esc(date(o.created_at))+' · '+esc(o.customer_email||'')+'</div></div><div>'+pill(o.order_status)+' '+pill(o.payment_status)+'</div></div>'
          +'<div class="order-meta">'+(o.order_status==='new'?'Starting estimate: ':'Confirmed quote: ')+'<b>'+amount(due,o.currency_code)+'</b> · Received: <b>'+amount(paid,o.currency_code)+'</b> · Balance: <b>'+amount(balance,o.currency_code)+'</b></div>'
          +'<div class="order-meta" style="margin-top:7px">'+esc(o.description||'')+'</div>'
          +(o.quote_notes?'<div class="notice success" style="margin:9px 0 0"><b>Confirmed quotation details:</b> '+esc(o.quote_notes)+'</div>':'')
          +'<div class="order-meta">Work started: '+esc(date(o.service_started_at))+' · Completed: '+esc(date(o.service_completed_at))+' · Your confirmation: '+esc(date(o.customer_confirmed_at))+'</div>'
          +deliveryHtml
          +'<div class="notice info" style="margin:10px 0 0">'+esc(statusMessage)+'</div>'
          +(orderPayments.length?'<div class="history">'+orderPayments.map(p=>'<div class="history-item">'+pill(p.status)+' '+esc(p.provider)+' · '+amount(p.amount,p.currency_code)+' · Reference '+esc(p.transaction_reference)+' · '+esc(date(p.submitted_at))+(p.review_notes?' · Review note: '+esc(p.review_notes):'')+'</div>').join('')+'</div>':'')
          +paymentForm+confirmForm+'</article>';
      }).join('');
      $('orders').querySelectorAll('[data-order-payment]').forEach(form=>form.addEventListener('submit',submitPayment));
      $('orders').querySelectorAll('[data-confirm-delivery]').forEach(form=>form.addEventListener('submit',confirmDelivery));
    }catch(error){
      $('orders').innerHTML='<div class="empty">Orders could not be loaded: '+esc(error?.message||String(error))+'</div>';
    }finally{refreshing=false;}
  }
  async function confirmDelivery(event){
    event.preventDefault();
    const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),status=form.querySelector('[role="status"]'),data=new FormData(form);
    const ratingValue=String(data.get('rating')||'');
    const rating=ratingValue?Number(ratingValue):null;
    button.disabled=true;status.textContent='Saving your delivery confirmation…';
    const {error}=await db.rpc('confirm_customer_website_sales_delivery',{
      p_order_id:form.dataset.confirmDelivery,p_rating:rating,p_feedback:String(data.get('feedback')||'').trim()
    });
    if(error){status.textContent='Delivery confirmation failed: '+error.message;button.disabled=false;return;}
    notice('Delivery confirmation saved. Thank you for your feedback.','success');
    await renderOrders();
    await renderCustomerNotifications();
  }

  async function loadNotificationPreferences(){
    const {data,error}=await db.from('notification_channel_preferences')
      .select('email_address,email_enabled,email_consent_at')
      .eq('user_id',session.user.id).maybeSingle();
    if(error){$('notificationPrefsStatus').textContent='Notification preference could not be loaded: '+error.message;return;}
    $('emailNotificationsEnabled').checked=!!(data?.email_enabled&&data?.email_consent_at);
  }

  async function saveNotificationPreferences(event){
    event.preventDefault();
    const enabled=$('emailNotificationsEnabled').checked;
    const status=$('notificationPrefsStatus'),button=event.currentTarget.querySelector('button[type="submit"]');
    if(enabled&&!session.user.email){status.textContent='Your account does not have a confirmed email address.';return;}
    button.disabled=true;status.textContent='Saving notification preference…';
    const {error}=await db.from('notification_channel_preferences').upsert({
      user_id:session.user.id,
      email_address:session.user.email||null,
      email_enabled:enabled,
      email_consent_at:enabled?new Date().toISOString():null
    },{onConflict:'user_id'});
    if(error){status.textContent='Preference was not saved: '+error.message;button.disabled=false;return;}
    status.textContent=enabled?'Email status updates enabled. You can turn them off here at any time.':'Email status updates disabled. In-app account notifications remain available.';
    button.disabled=false;
  }

  async function renderCustomerNotifications(){
    if(!session)return;
    const {data,error}=await db.from('business_notifications')
      .select('id,title,body,read_at,created_at')
      .order('created_at',{ascending:false}).limit(12);
    if(error){$('customerNotifications').innerHTML='<div class="empty">Notifications could not be loaded: '+esc(error.message)+'</div>';return;}
    const rows=Array.isArray(data)?data:[];
    $('customerNotifications').innerHTML=rows.length?rows.map(n=>'<div class="history-item"><b>'+esc(n.title)+'</b><br>'+esc(n.body)+'<br><small>'+esc(date(n.created_at))+(n.read_at?' · Read':' · New')+'</small></div>').join(''):'<div class="empty">No account notifications yet. Important order updates will appear here.</div>';
  }

  async function submitPayment(event){
    event.preventDefault();
    const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),status=form.querySelector('[role="status"]');
    const data=new FormData(form),file=form.querySelector('input[name="receipt"]')?.files?.[0];
    const amountPaid=Number(data.get('amount')),provider=String(data.get('provider')||'Orange Money');
    const reference=String(data.get('reference')||'').trim();
    if(!file||!signedFileTypes[file.type]){status.textContent='Attach a PDF, JPG, PNG or WEBP receipt.';return;}
    if(file.size>8*1024*1024){status.textContent='The receipt must be 8 MB or smaller.';return;}
    if(!Number.isFinite(amountPaid)||amountPaid<=0){status.textContent='Enter a valid payment amount.';return;}
    if(reference.length<3){status.textContent='Enter the transaction reference.';return;}
    button.disabled=true;button.textContent='Uploading private receipt…';status.textContent='Your receipt is uploaded to a private folder.';
    const orderId=form.dataset.orderPayment,ext=signedFileTypes[file.type];
    const token=window.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random().toString(16).slice(2);
    const path=session.user.id+'/'+orderId+'/'+Date.now()+'-'+token+'.'+ext;
    try{
      const {error:uploadError}=await db.storage.from('website-sales-payment-proofs').upload(path,file,{upsert:false,contentType:file.type,cacheControl:'3600'});
      if(uploadError)throw uploadError;
      button.textContent='Submitting for review…';
      const {error}=await db.rpc('submit_customer_website_sales_payment',{
        p_order_id:orderId,p_provider:provider,p_transaction_reference:reference,
        p_amount:amountPaid,p_currency_code:String(form.dataset.currency||'SLE'),
        p_receipt_path:path,p_payer_name:String(data.get('payer_name')||'').trim(),
        p_payer_phone:String(data.get('payer_phone')||'').trim(),p_receipt_note:String(data.get('receipt_note')||'').trim()
      });
      if(error){
        await db.storage.from('website-sales-payment-proofs').remove([path]).catch(()=>{});
        throw error;
      }
      notice('Payment evidence submitted. Your order will update after Koroma Leone Tech reviews the transaction.','success');
      await renderOrders();
    }catch(error){
      status.textContent='Payment submission failed: '+(error?.message||String(error));
      button.disabled=false;button.textContent='Submit payment for verification';
    }
  }
  async function createOrder(event){
    event.preventDefault();
    const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),status=$('orderStatus'),data=new FormData(form);
    button.disabled=true;button.textContent='Submitting order…';status.textContent='Sending your service request securely…';
    const {data:result,error}=await db.rpc('create_customer_website_sales_order',{
      p_product_code:String(data.get('product_code')||''),
      p_customer_name:String(data.get('customer_name')||'').trim(),
      p_customer_phone:String(data.get('customer_phone')||'').trim(),
      p_organisation:String(data.get('organisation')||'').trim()||null,
      p_currency_code:String(data.get('currency_code')||'SLE'),
      p_request_details:String(data.get('request_details')||'').trim()
    });
    if(error){status.textContent='Order request was not submitted: '+error.message;button.disabled=false;button.textContent='Submit service request';return;}
    notice('Order '+(result?.order_number||'')+' was created. It will appear below while Koroma Leone Tech reviews your quotation.','success');
    form.querySelector('textarea[name="request_details"]').value='';
    button.disabled=false;button.textContent='Submit service request';
    await renderOrders();
  }
  async function signIn(event){
    event.preventDefault();
    const form=event.currentTarget,data=new FormData(form),button=form.querySelector('button[type="submit"]');
    button.disabled=true;$('signInStatus').textContent='Signing in…';
    const {data:result,error}=await db.auth.signInWithPassword({email:String(data.get('email')).trim(),password:String(data.get('password'))});
    if(error){$('signInStatus').textContent=error.message;button.disabled=false;return;}
    session=result.session;await afterAuth();
  }
  async function signUp(event){
    event.preventDefault();
    const form=event.currentTarget,data=new FormData(form),button=form.querySelector('button[type="submit"]');
    const name=String(data.get('full_name')||'').trim(),phone=String(data.get('phone')||'').trim();
    button.disabled=true;$('signUpStatus').textContent='Creating your account…';
    const {data:result,error}=await db.auth.signUp({
      email:String(data.get('email')).trim(),password:String(data.get('password')),
      options:{data:{full_name:name,phone},emailRedirectTo:location.href.split('?')[0]}
    });
    if(error){$('signUpStatus').textContent=error.message;button.disabled=false;return;}
    if(!result.session){
      $('signUpStatus').textContent='Account created. Check your email and confirm the address, then return here to sign in.';
      button.disabled=false;return;
    }
    session=result.session;await afterAuth();
  }
  async function afterAuth(){
    if(!session){showAuth();return;}
    showCustomer();
    const name=session.user.user_metadata?.full_name||'';
    const phone=session.user.user_metadata?.phone||'';
    const nameInput=$('orderForm').elements.customer_name,phoneInput=$('orderForm').elements.customer_phone;
    if(name&&!nameInput.value)nameInput.value=name;
    if(phone&&!phoneInput.value)phoneInput.value=phone;
    await Promise.all([loadPaymentInstructions(),renderOrders(),loadNotificationPreferences(),renderCustomerNotifications()]);
    notice('Signed in as '+(session.user.email||'customer')+'. Your orders and payment records are private to this account.','success');
  }
  async function init(){
    await loadSupabaseSdk();
    db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    await loadCatalogue();
    $('catalogCurrency').addEventListener('change',loadCatalogue);
    $('signInForm').addEventListener('submit',signIn);
    $('signUpForm').addEventListener('submit',signUp);
    $('orderForm').addEventListener('submit',createOrder);
    $('refreshOrders').addEventListener('click',renderOrders);
    $('notificationPrefsForm').addEventListener('submit',saveNotificationPreferences);
    $('signOutButton').addEventListener('click',async()=>{await db.auth.signOut();session=null;showAuth();notice('You have signed out.','info');});
    const {data,error}=await db.auth.getSession();
    if(error){notice('Session check failed: '+error.message,'error');return;}
    session=data.session;
    if(session)await afterAuth();else{showAuth();notice('Sign in or create an account to place a service order and track payments.','info');}
    db.auth.onAuthStateChange((event,nextSession)=>{
      window.setTimeout(async()=>{session=nextSession;if(session)await afterAuth();else showAuth();},0);
    });
  }
  init().catch(error=>notice('Checkout initialisation failed: '+(error?.message||String(error)),'error'));
})();