/* Koroma Leone SME — subscription plans, invoices and payment verification UI. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const money = (amount, currency) => { try { return new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'en-SL', { style:'currency', currency, maximumFractionDigits: currency === 'SLE' ? 0 : 2 }).format(Number(amount || 0)); } catch (_) { return (currency === 'USD' ? 'US$' : 'SLE ') + Number(amount || 0).toLocaleString(); } };
  const plansFallback = [
    {code:'starter',name:'Starter',description:'Essential tools for a small business',sle_monthly:250,sle_annual:2500,usd_monthly:10,usd_annual:100,max_users:2,max_branches:1,features:['Sales and POS','Products and basic inventory','Purchases and suppliers','Basic business reports','Offline working']},
    {code:'professional',name:'Professional',description:'More control for a growing business',sle_monthly:600,sle_annual:6000,usd_monthly:25,usd_annual:250,max_users:5,max_branches:1,features:['Everything in Starter','Advanced inventory and purchasing','Finance and performance reports','Customer and supplier management','Offline working and cloud sync']},
    {code:'enterprise',name:'Enterprise',description:'Multi-location operations and advanced controls',sle_monthly:1200,sle_annual:12000,usd_monthly:50,usd_annual:500,max_users:15,max_branches:5,features:['Everything in Professional','Multi-branch operations','Branch stock transfers','Advanced administration','Priority support']}
  ];
  let billingOpen = false;
  let selectedCurrency = 'SLE';
  let selectedCycle = 'monthly';
  let lastWorkspaceId = null;
  // Defaults shown until the platform developer sets public.platform_payment_settings
  // in the database (System settings → Payment settings). No bank account number
  // is ever hardcoded here or committed to the public repository; see migration
  // 20261206220000_platform_payment_settings.sql.
  const paymentFallback = { mobile_money_network:'Orange Money', mobile_money_account_name:'Koroma Leone Tech', mobile_money_number:'075075818', bank_name:'', bank_account_name:'', bank_account_number:'', bank_branch:'', payment_instructions:'' };
  function mergePaymentSettings(row) {
    const r = row || {};
    return {
      mobile_money_network: r.mobile_money_network || paymentFallback.mobile_money_network,
      mobile_money_account_name: r.mobile_money_account_name || paymentFallback.mobile_money_account_name,
      mobile_money_number: r.mobile_money_number || paymentFallback.mobile_money_number,
      bank_name: r.bank_name || '',
      bank_account_name: r.bank_account_name || '',
      bank_account_number: r.bank_account_number || '',
      bank_branch: r.bank_branch || '',
      payment_instructions: r.payment_instructions || ''
    };
  }

  const style = document.createElement('style');
  style.textContent = `
    .wl-billing-hero{padding:23px;border-radius:18px;background:linear-gradient(120deg,#14243d,#203b5c);color:#fff;margin-bottom:18px}
    .wl-billing-hero h1{margin:0 0 7px;font-size:25px}.wl-billing-hero p{margin:0;color:#d6dfeb;max-width:760px;font-size:12px;line-height:1.6}
    .wl-billing-controls{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:16px 0}
    .wl-billing-controls select{border:1px solid #dfe5ee;border-radius:9px;background:#fff;padding:10px 12px;color:#24334a}
    .wl-plan-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:15px 0 20px}
    .wl-plan{background:#fff;border:1px solid #e4e9f0;border-radius:16px;padding:18px;box-shadow:0 8px 22px rgba(18,34,57,.05);display:flex;flex-direction:column;min-width:0}
    .wl-plan.featured{border:2px solid #c9a253;box-shadow:0 12px 30px rgba(201,162,83,.12)}
    .wl-plan h3{margin:0 0 5px;font-size:16px}.wl-plan p{margin:0;color:#758196;font-size:11px;min-height:34px}
    .wl-plan-price{font-size:27px;font-weight:850;letter-spacing:-.7px;margin:14px 0 3px;color:#17243a}
    .wl-plan-price small{font-size:11px;color:#748197;font-weight:600;letter-spacing:0}
    .wl-plan ul{padding-left:17px;margin:13px 0 17px;color:#536177;font-size:11px;line-height:1.8;flex:1}
    .wl-plan .btn{width:100%;margin-top:auto}
    .wl-billing-note{padding:12px 14px;background:#fff8e8;border:1px solid #f0dfb8;border-radius:11px;color:#74571e;font-size:11px;line-height:1.6;margin:12px 0}
    .wl-billing-status{display:inline-block;padding:5px 9px;border-radius:20px;background:#edf3fa;color:#52637a;font-size:10px;font-weight:800;text-transform:uppercase}
    .wl-billing-status.active,.wl-billing-status.paid,.wl-billing-status.verified,.wl-billing-status.trial{background:#e7f6ed;color:#167247}
.wl-billing-status.grace_period{background:#fff3dd;color:#956710}
    .wl-billing-status.pending,.wl-billing-status.pending_payment,.wl-billing-status.awaiting_verification{background:#fff3dd;color:#956710}
    .wl-billing-status.expired,.wl-billing-status.rejected,.wl-billing-status.suspended{background:#fdebed;color:#a53b46}
    .wl-pay-form{display:grid;grid-template-columns:1fr 1.2fr 1fr auto;gap:7px;align-items:end;min-width:520px}
    .wl-pay-form label{display:grid;gap:4px;font-size:10px;color:#657187;font-weight:700}
    .wl-pay-form input,.wl-pay-form select{width:100%;min-width:0;padding:9px;border:1px solid #dfe5ee;border-radius:8px;background:#fff;color:#24334a}
    .wl-pay-form input[type=file]{font-size:11px;background:#f8fafc}
    .wl-receipt-hint{display:block;color:#718096;font-size:10px;align-self:center}
    .wl-payment-history{margin:10px 0;padding:10px 12px;border:1px solid #e8edf4;border-radius:10px;background:#f8fafc;display:grid;gap:9px}
    .wl-payment-history>div{display:grid;gap:4px;font-size:11px;color:#42536b}
    .wl-payment-history small{display:block;color:#718096;line-height:1.5;overflow-wrap:anywhere}
    .wl-billing-metrics{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin:13px 0}
    .wl-billing-metric{background:#f7f9fc;border:1px solid #e8edf4;border-radius:12px;padding:13px}
    .wl-billing-metric small{display:block;color:#718096;font-size:10px}.wl-billing-metric strong{display:block;margin-top:6px;font-size:19px;color:#17243a}
    .wl-review-row{display:flex;gap:12px;justify-content:space-between;align-items:center;padding:12px 0;border-top:1px solid #e9edf3}
    .wl-review-row small{display:block;color:#778397;font-size:10px;margin-top:3px}
    .wl-orange-money{padding:12px 14px;background:#fff8e8;border:1px solid #f0dfb8;border-radius:11px;color:#74571e;font-size:12px;line-height:1.6;margin:10px 0}
    .wl-orange-money strong{color:#49350e}
    .wl-payment-guide{margin:14px 0 18px;padding:17px;border:1px solid #dce7f2;border-radius:14px;background:#f7faff;color:#24334a}
    .wl-payment-guide h3{margin:0 0 7px;font-size:16px;color:#17243a}
    .wl-payment-guide p{margin:0 0 10px;font-size:12px;line-height:1.65;color:#536177}
    .wl-payment-guide ol{margin:8px 0 0;padding-left:20px;font-size:12px;line-height:1.8;color:#42536b}
    .wl-payment-guide li{padding:2px 0}
    .wl-payment-guide .wl-payment-number{display:inline-block;margin:3px 0 8px;padding:8px 12px;border-radius:9px;background:#fff;border:1px solid #e2e9f1;font-size:18px;font-weight:850;letter-spacing:1px;color:#17243a}
    .wl-payment-guide .wl-payment-warning{margin-top:10px;padding:9px 11px;border-radius:9px;background:#fff5df;color:#785b20;font-size:11px;line-height:1.6}
    @media(max-width:900px){.wl-plan-grid{grid-template-columns:1fr 1fr}.wl-billing-metrics{grid-template-columns:1fr 1fr}}
    @media(max-width:600px){.wl-plan-grid{grid-template-columns:1fr}.wl-billing-hero h1{font-size:21px}.wl-billing-metrics{grid-template-columns:1fr 1fr}.wl-review-row{align-items:flex-start;flex-direction:column}.wl-pay-form{grid-template-columns:1fr;min-width:0}.wl-pay-form button{width:100%}}
  `;
  document.head.appendChild(style);

  function client() { return window.whiteLionCloud?.getClient?.() || null; }
  function business() { return window.whiteLionCloud?.getActiveBusiness?.() || null; }
  function toast(message) { if (typeof window.toast === 'function') window.toast(message); else alert(message); }
  function statusPill(value) {
    const v=String(value||'unknown').toLowerCase();
    return '<span class="wl-billing-status '+esc(v)+'">'+esc(v.replaceAll('_',' '))+'</span>';
  }
  function setActiveNav() {
    document.querySelectorAll('[data-page]').forEach(button => {
      const active=button.dataset.page==='billing';
      button.classList.toggle('active',active);
      if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    });
    const crumb=document.getElementById('crumb'); if(crumb)crumb.textContent='Plans & Billing';
    document.getElementById('sidebar')?.classList.remove('open');
  }
  function renderCataloguePreview(view, message) {
    const currency=selectedCurrency,cycle=selectedCycle;
    view.innerHTML=`
      <div class="wl-billing-hero"><h1>Plans & Billing</h1><p>Compare Koroma Leone SME plans before setting up your business. Choose SLE or USD and monthly or annual pricing.</p></div>
      <div class="panel"><h3>Subscription plans</h3><p class="panel-sub">${esc(message)}</p>
        <div class="wl-billing-controls"><label>Currency <select id="wlBillCurrency"><option value="SLE" ${currency==='SLE'?'selected':''}>SLE · Sierra Leone Leone</option><option value="USD" ${currency==='USD'?'selected':''}>USD · US Dollar</option></select></label><label>Billing period <select id="wlBillCycle"><option value="monthly" ${cycle==='monthly'?'selected':''}>Monthly</option><option value="annual" ${cycle==='annual'?'selected':''}>Annual · 2 months free</option></select></label></div>
        <div class="wl-plan-grid">${plansFallback.map(p=>{
          const amount=currency==='SLE'?(cycle==='annual'?p.sle_annual:p.sle_monthly):(cycle==='annual'?p.usd_annual:p.usd_monthly);
          return `<article class="wl-plan ${p.code==='professional'?'featured':''}"><h3>${esc(p.name)}</h3><p>${esc(p.description)}</p><div class="wl-plan-price">${money(amount,currency)} <small>/ ${cycle==='annual'?'year':'month'}</small></div><div class="panel-sub">${p.max_users} employees · ${p.max_branches} branch(es)</div><ul>${p.features.map(f=>'<li>'+esc(f)+'</li>').join('')}</ul><button class="btn primary" type="button" disabled>Set up business to subscribe</button></article>`;
        }).join('')}</div>
        <div class="wl-billing-note">Eligible accounts receive one free 7-day Professional trial for their first business workspace. Each account can claim the trial only once; additional workspaces require a paid subscription. No payment details are required to start the trial.</div>
        <div class="wl-orange-money"><strong>How to pay</strong><br>1. Sign in and create or select your business workspace.<br>2. Choose a plan and request an invoice before sending money.<br>3. Pay the exact invoice amount using the mobile money or bank details shown on your invoice (sign in to see the current account details).<br>4. Return to the invoice and submit your transaction reference and exact amount.<br>5. Your subscription is activated only after manual payment verification. Do not send money without an invoice.</div>
      </div>`;
    document.getElementById('wlBillCurrency').onchange=e=>{selectedCurrency=e.target.value;renderCataloguePreview(view,message)};
    document.getElementById('wlBillCycle').onchange=e=>{selectedCycle=e.target.value;renderCataloguePreview(view,message)};
  }
  async function render() {
    const view=document.getElementById('view'); if(!view)return;
    billingOpen=true;setActiveNav();
    const sb=client(), active=business();
    if(!sb) {
      renderCataloguePreview(view,'You are not signed in. Plans are visible for comparison, but you must sign in and create a business workspace before requesting an invoice.');
      return;
    }
    if(!active) {
      renderCataloguePreview(view,'No business workspace is selected yet. You can compare prices now; create or select a business workspace to request an invoice.');
      return;
    }
    view.innerHTML='<div class="panel"><p class="panel-sub">Loading subscription information…</p></div>';
    try {
      const accessResult=await sb.rpc('get_business_subscription_access',{p_business_id:active.id});
      if(accessResult.error)throw accessResult.error;
      const access=accessResult.data||{};
      const [planResult,subResult,invoiceResult,paymentSettingsResult,paymentHistoryResult]=await Promise.all([
        sb.from('subscription_plans').select('*').eq('is_active',true).order('display_order'),
        sb.from('business_subscriptions').select('*').eq('business_id',active.id).maybeSingle(),
        sb.from('subscription_invoices').select('*').eq('business_id',active.id).order('created_at',{ascending:false}).limit(12),
        sb.rpc('get_public_platform_payment_instructions'),
        sb.from('subscription_payments').select('invoice_id,provider,payment_reference,amount,currency_code,status,review_notes,submitted_at,reviewed_at').eq('business_id',active.id).order('submitted_at',{ascending:false}).limit(20)
      ]);
      if(planResult.error)throw planResult.error;
      if(subResult.error)throw subResult.error;
      if(invoiceResult.error)throw invoiceResult.error;
      if(paymentHistoryResult.error)throw paymentHistoryResult.error;
      // Payment settings are not critical-path: if the table/migration isn't
      // applied yet, fall back to the defaults rather than blocking billing.
      const plans=planResult.data?.length?planResult.data:plansFallback;
      const sub=subResult.data, invoices=invoiceResult.data||[], paymentHistory=paymentHistoryResult.data||[];
      const payment=mergePaymentSettings(paymentSettingsResult?.error?null:paymentSettingsResult?.data);
      const hasBankDetails=Boolean(payment.bank_account_number&&payment.bank_name);
      // The permanent owner exemption is recognized only for the designated
      // platform workspace AND its verified database exemption flag.
      const ownerExempt = active.id === '50b69fb6-688c-4f28-8755-12cb5c34dc77' && sub?.subscription_exempt === true;
      if(ownerExempt) {
        view.innerHTML=`
          <div class="wl-billing-hero">
            <h1>Plans & Billing</h1>
            <p>Billing status for <b>${esc(active.name)}</b>.</p>
          </div>
          <div class="panel">
            <div class="panel-head">
              <div>
                <h3>Platform owner subscription</h3>
                <div class="panel-sub">Permanent owner entitlement verified from your workspace subscription record</div>
              </div>
              <span class="wl-billing-status active">Lifetime exempt</span>
            </div>
            <div class="report-cards">
              <div class="report-box"><small>Workspace classification</small><b>Platform Owner</b></div>
              <div class="report-box"><small>Subscription entitlement</small><b>Lifetime Exempt</b></div>
              <div class="report-box"><small>Payment required</small><b>No</b></div>
              <div class="report-box"><small>Subscription expiry</small><b>Never</b></div>
              <div class="report-box"><small>Current plan</small><b>${esc(plans.find(p=>p.code===sub.plan_code)?.name||sub.plan_code||'Professional')}</b></div>
              <div class="report-box"><small>Access status</small><b>Always active</b></div>
            </div>
            <div class="wl-billing-note" style="background:#eaf7ef;border-color:#ccebd8;color:#17633c">
              Koroma Leone Tech is the Koroma Leone platform owner's workspace. No subscription purchase, renewal, invoice or payment is required. This exemption does not apply to customer workspaces.
            </div>
          </div>
          <div class="panel">
            <h3>Customer subscription operations</h3>
            <p class="panel-sub">Your platform's customer billing controls remain available through the developer billing console. Other businesses continue to follow their assigned plans, trials, payment verification and expiry rules.</p>
          </div>
          <div id="wlBillingDeveloper"></div>`;
        await renderDeveloperOverview(sb);
        return;
      }
      const currency=selectedCurrency,cycle=selectedCycle;
      const trialEndsAt=sub?.status==='trial'&&sub.trial_ends_at?new Date(sub.trial_ends_at):null;
      const trialDaysLeft=trialEndsAt?Math.max(0,Math.ceil((trialEndsAt.getTime()-Date.now())/86400000)):0;
      const graceEndsAt=sub?.status==='grace_period'&&sub.grace_until?new Date(sub.grace_until):null;
      const periodEndsAt=sub?.current_period_end?new Date(sub.current_period_end):null;
      const accessUntil=trialEndsAt||graceEndsAt||periodEndsAt;
      const accessLabel=sub?.status==='trial'?'Free trial ends':sub?.status==='grace_period'?'Grace period ends':'Access until';
      const daysRemaining=accessUntil?Math.max(0,Math.ceil((accessUntil.getTime()-Date.now())/86400000)):null;
      const accessState=access.allowed===false?'Online access blocked':sub?.status==='grace_period'?'Online access allowed during grace':sub?.status==='trial'?'Free trial access active':sub?.status==='active'?'Paid subscription active':sub?.status==='pending_payment'?'Awaiting payment verification':access.status==='grandfathered'?'Existing workspace access preserved':'Check subscription status';
      view.innerHTML=`
        <div class="wl-billing-hero"><h1>Plans & Billing</h1><p>Manage the Koroma Leone SME subscription for <b>${esc(active.name)}</b>. Select SLE or USD pricing and choose monthly or annual billing. Annual subscriptions are priced at ten monthly payments.</p></div>
        <div class="panel">
          <div class="panel-head"><div><h3>Current subscription</h3><div class="panel-sub">Subscription status and access period for this workspace</div></div>${sub?statusPill(sub.status):statusPill('not subscribed')}</div>
          ${sub?`<div class="report-cards"><div class="report-box"><small>Current plan</small><b>${esc(plans.find(p=>p.code===sub.plan_code)?.name||sub.plan_code)}</b></div><div class="report-box"><small>Billing currency / cycle</small><b>${esc(sub.currency_code)} · ${esc(sub.billing_cycle)}</b></div><div class="report-box"><small>${esc(accessLabel)}</small><b>${accessUntil?accessUntil.toLocaleDateString():'Awaiting activation'}</b></div></div>`:'<p class="panel-sub">No subscription is recorded for this workspace. Eligible accounts receive one 7-day Professional trial for their first business workspace; additional workspaces require a paid subscription.</p>'}
        </div>
        <div class="panel">
          <div class="panel-head"><div><h3>Access and renewal status</h3><div class="panel-sub">Live status returned by the subscription access check</div></div>${statusPill(access.status||sub?.status||'unknown')}</div>
          <div class="report-cards">
            <div class="report-box"><small>Workspace access</small><b>${esc(accessState)}</b></div>
            <div class="report-box"><small>${sub?.status==='trial'?'Free trial ends':sub?.status==='grace_period'?'Grace period ends':'Next renewal / expiry'}</small><b>${accessUntil?accessUntil.toLocaleString():'Not scheduled'}</b></div>
            <div class="report-box"><small>Days remaining</small><b>${daysRemaining===null?'—':daysRemaining+' day(s)'}</b></div>
          </div>
          ${sub?.status==='grace_period'?'<div class="wl-billing-note">Your seven-day renewal grace period is active. Online access remains available until the deadline shown above. Renew before it ends to avoid interruption.</div>':''}
          ${sub?.status==='expired'||access.allowed===false?'<div class="wl-billing-note" style="background:#fdebed;border-color:#f3c9ce;color:#8c303b">Online access is blocked. Your business records are retained. Request a renewal invoice below; access is restored after payment verification.</div>':''}
          ${sub?.status==='trial'?'<div class="wl-billing-note">Your seven-day Professional trial is active. No payment is required during the trial. A seven-day renewal grace period starts automatically after the trial ends.</div>':''}
        </div>
        <div class="panel">
          <div class="panel-head"><div><h3>Choose your plan</h3><div class="panel-sub">Illustrative launch prices — review before public commercial launch.</div></div></div>
          <div class="wl-billing-controls"><label>Currency <select id="wlBillCurrency"><option value="SLE" ${currency==='SLE'?'selected':''}>SLE · Sierra Leone Leone</option><option value="USD" ${currency==='USD'?'selected':''}>USD · US Dollar</option></select></label><label>Billing period <select id="wlBillCycle"><option value="monthly" ${cycle==='monthly'?'selected':''}>Monthly</option><option value="annual" ${cycle==='annual'?'selected':''}>Annual · 2 months free</option></select></label></div>
          <div class="wl-plan-grid">${plans.map(p=>{
            const amount=currency==='SLE'?(cycle==='annual'?p.sle_annual:p.sle_monthly):(cycle==='annual'?p.usd_annual:p.usd_monthly);
            return `<article class="wl-plan ${p.code==='professional'?'featured':''}"><h3>${esc(p.name)}</h3><p>${esc(p.description)}</p><div class="wl-plan-price">${money(amount,currency)} <small>/ ${cycle==='annual'?'year':'month'}</small></div><div class="panel-sub">${Number(p.max_users)} employees · ${Number(p.max_branches)} branch(es)</div><ul>${(Array.isArray(p.features)?p.features:[]).map(f=>'<li>'+esc(f)+'</li>').join('')}</ul><button class="btn ${p.code==='professional'?'gold':'primary'}" data-request-plan="${esc(p.code)}">Request invoice</button></article>`;
          }).join('')}</div>
          <div class="wl-billing-note">${sub?.status==='trial'?'You are using the free Professional trial. '+trialDaysLeft+' day(s) remain. No payment is required during the trial.':sub?.status==='grace_period'?'You are in the seven-day renewal grace period. '+(daysRemaining??0)+' day(s) remain.':'A plan request creates an invoice only. Paid access is activated after Koroma Leone verifies the payment. Payment screenshots or references do not automatically activate subscriptions.'}</div>
        </div>
        <section class="wl-payment-guide" aria-labelledby="wlPaymentGuideTitle">
          <h3 id="wlPaymentGuideTitle">How to pay for your Koroma Leone subscription</h3>
          <p>Pay an invoice for this business workspace using ${esc(payment.mobile_money_network)}${hasBankDetails?' or bank transfer':''}. Follow these steps carefully:</p>
          <ol>
            <li>Choose your subscription plan above and tap <strong>Request invoice</strong>.</li>
            <li>Open the invoice below and confirm its currency and exact amount due.</li>
            <li>Send that exact amount to the account shown here.</li>
            <li>Keep the transaction ID/reference or bank slip from your successful transfer.</li>
            <li>Return to the invoice, select your payment method, enter the transaction reference and exact amount, then tap <strong>Submit reference</strong>.</li>
            <li>Koroma Leone will check the payment. Your subscription becomes active only after the payment is verified by the platform developer.</li>
          </ol>
          <div class="wl-payment-number">${esc(payment.mobile_money_network)} · ${esc(payment.mobile_money_number)} (${esc(payment.mobile_money_account_name)})</div>
          ${hasBankDetails?`<div class="wl-payment-number" style="margin-top:8px">Bank transfer · ${esc(payment.bank_name)}${payment.bank_branch?' ('+esc(payment.bank_branch)+')':''}<br>Account name: ${esc(payment.bank_account_name)}<br>Account number: ${esc(payment.bank_account_number)}</div>`:''}
          ${payment.payment_instructions?`<div class="panel-sub" style="margin-top:8px">${esc(payment.payment_instructions)}</div>`:''}
          <div class="wl-payment-warning"><strong>Important:</strong> Submit a reference only after you have completed the transfer. Do not send money without an invoice. A submitted reference is not proof of receipt, and it does not activate your subscription automatically.</div>
        </section>
        <div class="panel"><div class="panel-head"><div><h3>Invoices and payment records</h3><div class="panel-sub">Your workspace's subscription invoices, receipt evidence and payment review history</div></div></div>
          ${invoices.length?invoices.map(inv=>{const paymentRows=paymentHistory.filter(p=>p.invoice_id===inv.id);return `<div class="panel" style="box-shadow:none;border:1px solid #e9edf3;margin:10px 0;padding:14px"><div class="panel-head"><div><b>${esc(inv.invoice_number)}</b><div class="panel-sub">${esc(inv.plan_code)} · ${esc(inv.billing_cycle)} · due ${new Date(inv.due_at).toLocaleDateString()}</div></div><div style="text-align:right"><b>${money(inv.amount_due,inv.currency_code)}</b><div>${statusPill(inv.status)}</div></div></div>${paymentRows.length?'<div class="wl-payment-history">'+paymentRows.map(p=>'<div><b>'+statusPill(p.status)+'</b> <span>'+esc(p.provider)+' · '+money(p.amount,p.currency_code)+'</span><small>Ref: '+esc(p.payment_reference)+' · submitted '+new Date(p.submitted_at).toLocaleString()+'</small>'+(p.review_notes?'<small>Review note: '+esc(p.review_notes)+'</small>':'')+'</div>').join('')+'</div>':''}${inv.status==='pending'?`<div class="wl-orange-money"><strong>Payment instructions</strong><br>1. Send <strong>${money(inv.amount_due,inv.currency_code)}</strong> to <strong>${esc(payment.mobile_money_number)}</strong> using ${esc(payment.mobile_money_network)}${hasBankDetails?`, or transfer it to ${esc(payment.bank_name)} account ${esc(payment.bank_account_number)} (${esc(payment.bank_account_name)})`:''}.<br>2. Enter the transaction reference and exact amount below.<br>3. Submit the reference. Koroma Leone will verify it manually before activating your subscription.</div><form class="wl-pay-form" data-pay-invoice="${esc(inv.id)}"><label>Payment method<select name="provider" required><option value="${esc(payment.mobile_money_network)}">${esc(payment.mobile_money_network)} · ${esc(payment.mobile_money_number)}</option><option>Afrimoney</option>${hasBankDetails?`<option value="Bank transfer">Bank transfer · ${esc(payment.bank_name)}</option>`:'<option>Bank transfer</option>'}<option>Cash / manual</option></select></label><label>Transaction reference<input name="reference" required minlength="3" placeholder="Enter transaction ID or bank slip reference"></label><label>Exact amount<input name="amount" required type="number" min="0.01" step="0.01" value="${esc(inv.amount_due)}"></label><label>Payment receipt<input name="receipt" required type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></label><small class="wl-receipt-hint">Attach a PDF or image receipt (maximum 8 MB).</small><button class="btn primary" type="submit">Submit payment evidence</button></form>`:inv.status==='awaiting_verification'?'<div class="wl-billing-note">Your payment reference and receipt have been submitted. The payment is awaiting manual verification. Your subscription is not active until the payment is approved.</div>':'<div class="panel-sub">This invoice is not currently payable.</div>'}</div>`;}).join(''):'<div class="empty">No subscription invoices have been created for this business.</div>'}
        </div>
        <div id="wlBillingDeveloper"></div>`;
      document.getElementById('wlBillCurrency').onchange=e=>{selectedCurrency=e.target.value;render()};
      document.getElementById('wlBillCycle').onchange=e=>{selectedCycle=e.target.value;render()};
      view.querySelectorAll('[data-request-plan]').forEach(button=>button.onclick=()=>requestPlan(button.dataset.requestPlan,active.id));
      view.querySelectorAll('[data-pay-invoice]').forEach(form=>form.onsubmit=async e=>{
        e.preventDefault();
        const data=Object.fromEntries(new FormData(form).entries());
        const amount=Number(data.amount), file=form.querySelector('input[name="receipt"]')?.files?.[0];
        if(!Number.isFinite(amount)||amount<=0){toast('Enter a valid payment amount.');return}
        if(!file){toast('Attach your payment receipt before submitting.');return}
        const allowed=['application/pdf','image/jpeg','image/png','image/webp'];
        if(!allowed.includes(file.type)){toast('Use a PDF, JPG, PNG or WEBP receipt.');return}
        if(file.size>8*1024*1024){toast('The payment receipt must be 8 MB or smaller.');return}
        const extension=({ 'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp' })[file.type];
        const token=window.crypto?.randomUUID?.()||(''+Date.now()+'-'+Math.random().toString(16).slice(2));
        const receiptPath=active.id+'/'+form.dataset.payInvoice+'/'+Date.now()+'-'+token+'.'+extension;
        const button=form.querySelector('button[type="submit"]');
        if(button){button.disabled=true;button.textContent='Uploading receipt…'}
        try{
          const {error:uploadError}=await sb.storage.from('subscription-payment-proofs').upload(receiptPath,file,{
            cacheControl:'3600',upsert:false,contentType:file.type
          });
          if(uploadError)throw uploadError;
          if(button)button.textContent='Submitting for verification…';
          const {error:submitError}=await sb.rpc('submit_subscription_payment',{
            p_invoice_id:form.dataset.payInvoice,
            p_provider:data.provider,
            p_payment_reference:data.reference,
            p_amount:amount,
            p_receipt_path:receiptPath
          });
          if(submitError){
            await sb.storage.from('subscription-payment-proofs').remove([receiptPath]).catch(()=>{});
            throw submitError;
          }
          toast('Payment evidence submitted. Your subscription will activate after manual verification.');
          await render();
        }catch(error){
          toast('Payment submission failed: '+(error?.message||String(error)));
          if(button){button.disabled=false;button.textContent='Submit payment evidence'}
        }
      });
      await renderDeveloperOverview(sb);
    } catch(error) {
      renderCataloguePreview(view,'The plan catalogue is available. Sign in and select a business workspace to use subscription and invoice actions.');
      const notice=document.createElement('div');
      notice.className='wl-billing-note';
      notice.textContent='Workspace billing details could not be loaded: '+(error.message||String(error))+'. You can still compare the plans above.';
      view.appendChild(notice);
    }
  }
  async function requestPlan(code,businessId) {
    if(businessId === '50b69fb6-688c-4f28-8755-12cb5c34dc77'){toast('Koroma Leone Tech has a permanent platform owner exemption. No payment is required.');return;}
    const sb=client();if(!sb)return;
    const button=document.querySelector('[data-request-plan="'+CSS.escape(code)+'"]');
    if(button){button.disabled=true;button.textContent='Creating invoice…'}
    const {data,error}=await sb.rpc('request_business_subscription',{
      p_business_id:businessId,p_plan_code:code,p_currency_code:selectedCurrency,p_billing_cycle:selectedCycle
    });
    if(error){toast('Could not create invoice: '+error.message);if(button){button.disabled=false;button.textContent='Request invoice'}return}
    toast('Invoice '+(data?.invoice_number||'created')+'. Submit the payment reference below.');await render();
  }
  async function renderDeveloperPaymentSettings(sb) {
    const panel=document.getElementById("wlPaymentSettingsEditor"); if(!panel)return;
    panel.innerHTML="<div class='panel'><p class='panel-sub'>Loading secure payment settings…</p></div>";
    const {data,error}=await sb.from("platform_payment_settings").select("singleton,bank_name,bank_account_name,bank_account_number,bank_branch,mobile_money_network,mobile_money_account_name,mobile_money_number,payment_instructions,show_bank_details_to_customers").eq("singleton",true).maybeSingle();
    if(error){panel.innerHTML="<div class='panel'><h3>Payment settings</h3><p class='panel-sub'>Settings could not be loaded. Confirm that you are signed in with the platform developer account.</p></div>";return;}
    if(!data){panel.innerHTML="<div class='panel'><h3>Payment settings</h3><p class='panel-sub'>The platform payment settings record is missing. No changes have been made.</p></div>";return;}
    const account=String(data.bank_account_number||""),masked=account?"Saved account ending •••• "+account.slice(-4):"No bank account number saved";
    panel.innerHTML="<div class='panel'><div class='panel-head'><div><h3>Platform payment settings</h3><div class='panel-sub'>Developer-only controls for customer subscription payments</div></div><span class='wl-billing-status active'>Private editor</span></div>"+
      "<div class='wl-billing-note'>Full bank details are restricted to the platform developer. Customers will not see bank details unless you explicitly enable the display setting below. The saved account number is never shown in this editor.</div>"+
      "<form id='wlPlatformPaymentForm' style='display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px'>"+
      "<label style='display:grid;gap:5px;font-size:12px'>Bank name<input name='bank_name' value='"+esc(data.bank_name||"")+"' style='padding:10px;border:1px solid #dfe5ee;border-radius:8px'></label>"+
      "<label style='display:grid;gap:5px;font-size:12px'>Account holder name<input name='bank_account_name' value='"+esc(data.bank_account_name||"")+"' style='padding:10px;border:1px solid #dfe5ee;border-radius:8px'></label>"+
      "<label style='display:grid;gap:5px;font-size:12px'>Bank account number<input name='bank_account_number' type='password' inputmode='numeric' autocomplete='new-password' placeholder='Leave blank to keep the saved number' style='padding:10px;border:1px solid #dfe5ee;border-radius:8px'><small style='color:#718096'>"+esc(masked)+"</small></label>"+
      "<label style='display:grid;gap:5px;font-size:12px'>Bank branch<input name='bank_branch' value='"+esc(data.bank_branch||"")+"' style='padding:10px;border:1px solid #dfe5ee;border-radius:8px'></label>"+
      "<label style='display:grid;gap:5px;font-size:12px'>Mobile money network<input name='mobile_money_network' value='"+esc(data.mobile_money_network||"")+"' style='padding:10px;border:1px solid #dfe5ee;border-radius:8px'></label>"+
      "<label style='display:grid;gap:5px;font-size:12px'>Mobile money account name<input name='mobile_money_account_name' value='"+esc(data.mobile_money_account_name||"")+"' style='padding:10px;border:1px solid #dfe5ee;border-radius:8px'></label>"+
      "<label style='display:grid;gap:5px;font-size:12px'>Mobile money number<input name='mobile_money_number' value='"+esc(data.mobile_money_number||"")+"' inputmode='tel' autocomplete='off' style='padding:10px;border:1px solid #dfe5ee;border-radius:8px'></label>"+
      "<label style='display:flex;gap:8px;align-items:center;font-size:12px'><input type='checkbox' name='clear_bank_account_number'> Clear the saved bank account number</label>"+
      "<label style='display:flex;gap:8px;align-items:center;font-size:12px;grid-column:1/-1'><input type='checkbox' name='show_bank_details_to_customers' "+(data.show_bank_details_to_customers?"checked":"")+"> Allow customers to see bank-transfer details on payment instructions</label>"+
      "<label style='display:grid;gap:5px;font-size:12px;grid-column:1/-1'>Payment instructions<textarea name='payment_instructions' rows='3' style='padding:10px;border:1px solid #dfe5ee;border-radius:8px;resize:vertical'>"+esc(data.payment_instructions||"")+"</textarea></label>"+
      "<div style='grid-column:1/-1;display:flex;gap:9px;align-items:center;flex-wrap:wrap'><button class='btn primary' id='wlSavePlatformPayment' type='submit'>Save payment settings</button><span id='wlPlatformPaymentStatus' class='panel-sub' role='status'>Customer bank visibility is "+(data.show_bank_details_to_customers?"ON":"OFF")+".</span></div></form></div>";
    const form=document.getElementById("wlPlatformPaymentForm");
    form?.addEventListener("submit",async event=>{
      event.preventDefault(); const button=document.getElementById("wlSavePlatformPayment"),status=document.getElementById("wlPlatformPaymentStatus"),fd=new FormData(form);
      const showBank=fd.get("show_bank_details_to_customers")==="on",clearNumber=fd.get("clear_bank_account_number")==="on",newNumber=String(fd.get("bank_account_number")||"").trim();
      const updates={bank_name:String(fd.get("bank_name")||"").trim(),bank_account_name:String(fd.get("bank_account_name")||"").trim(),bank_branch:String(fd.get("bank_branch")||"").trim(),mobile_money_network:String(fd.get("mobile_money_network")||"").trim(),mobile_money_account_name:String(fd.get("mobile_money_account_name")||"").trim(),mobile_money_number:String(fd.get("mobile_money_number")||"").trim(),payment_instructions:String(fd.get("payment_instructions")||"").trim(),show_bank_details_to_customers:showBank,updated_at:new Date().toISOString()};
      if(clearNumber)updates.bank_account_number="";else if(newNumber)updates.bank_account_number=newNumber;
      if(showBank&&(!updates.bank_name||!updates.bank_account_name||(!account&&!newNumber)||clearNumber)){status.textContent="Add a bank name, account holder and account number before enabling customer visibility.";return;}
      button.disabled=true;button.textContent="Saving…";status.textContent="Saving securely…";
      try{const {data:saved,error:saveError}=await sb.from("platform_payment_settings").update(updates).eq("singleton",true).select("singleton").maybeSingle();
        if(saveError||!saved){status.textContent="Save failed. Check developer access and try again.";button.disabled=false;button.textContent="Save payment settings";return;}
        toast("Platform payment settings saved.");await renderDeveloperPaymentSettings(sb);
      }catch(_){status.textContent="Save failed. No confirmation was received.";button.disabled=false;button.textContent="Save payment settings";}
    });
  }
  async function renderDeveloperOverview(sb) {
    const host=document.getElementById('wlBillingDeveloper');if(!host)return;
    host.innerHTML='<div class="panel"><p class="panel-sub">Loading developer billing and customer workspace directory…</p></div>';
    const [billingResult,directoryResult]=await Promise.all([
      sb.rpc('get_platform_billing_overview'),
      sb.rpc('get_platform_dashboard')
    ]);
    if(billingResult.error){
      host.innerHTML='<div class="panel"><h3>Developer billing console</h3><p class="panel-sub">Billing overview could not be loaded: '+esc(billingResult.error.message)+'</p></div>';
      return;
    }
    const d=billingResult.data||{};
    const pendingPayments=await Promise.all((Array.isArray(d.pending)?d.pending:[]).map(async payment=>{
      if(!payment.receipt_path)return {...payment,receipt_url:null};
      const {data,error}=await sb.storage.from('subscription-payment-proofs').createSignedUrl(payment.receipt_path,300);
      return {...payment,receipt_url:error?null:data?.signedUrl||null};
    }));
    const directory=directoryResult.data||{};
    const allWorkspaces=Array.isArray(directory.businesses)?directory.businesses:[];
    const customers=allWorkspaces.filter(b=>b.id!=='50b69fb6-688c-4f28-8755-12cb5c34dc77');
    const suspended=customers.filter(b=>b.is_suspended===true).length;
    const frozen=customers.filter(b=>b.is_frozen===true).length;
    const active=customers.length-suspended;
    const workspaceRows=customers.map(b=>{
      const status=b.is_suspended?'Suspended':b.is_frozen?'Frozen':(b.subscription_status||'No subscription').replaceAll('_',' ');
      const plan=b.subscription_plan?String(b.subscription_plan).replaceAll('_',' '):'—';
      const created=b.created_at?new Date(b.created_at).toLocaleDateString():'—';
      const search=[b.name,b.owner_email,b.industry,plan,status].join(' ').toLowerCase();
      return '<tr data-customer-row data-search="'+esc(search)+'" data-status="'+esc(status.toLowerCase())+'">'+
        '<td><b>'+esc(b.name||'Unnamed workspace')+'</b><small style="display:block;color:#778397;margin-top:3px">'+esc(b.owner_email||'Owner email unavailable')+'</small></td>'+
        '<td>'+esc(b.industry||'—')+'</td>'+
        '<td>'+esc(plan)+'</td>'+
        '<td>'+statusPill(b.is_suspended?'suspended':b.is_frozen?'frozen':b.subscription_status||'no subscription')+'</td>'+
        '<td>'+Number(b.member_count||0)+'</td>'+
        '<td>'+esc(created)+'</td>'+
      '</tr>';
    }).join('');
    host.innerHTML=`<div class="panel">
      <div class="panel-head"><div><h3>Koroma Leone developer billing console</h3><div class="panel-sub">Customer subscription monitoring and payment verification</div></div><span class="wl-billing-status active">Developer</span></div>
      <div class="wl-billing-metrics">
        <div class="wl-billing-metric"><small>Customer workspaces</small><strong>${customers.length}</strong></div>
        <div class="wl-billing-metric"><small>Not suspended</small><strong>${active}</strong></div>
        <div class="wl-billing-metric"><small>Suspended</small><strong>${suspended}</strong></div>
        <div class="wl-billing-metric"><small>Frozen</small><strong>${frozen}</strong></div>
        <div class="wl-billing-metric"><small>Active subscriptions</small><strong>${Number(d.active_subscriptions||0)}</strong></div>
      </div>
      <div class="wl-billing-metrics">
        <div class="wl-billing-metric"><small>Pending payments</small><strong>${Number(d.pending_payments||0)}</strong></div>
        <div class="wl-billing-metric"><small>Pending invoices</small><strong>${Number(d.pending_invoices||0)}</strong></div>
        <div class="wl-billing-metric"><small>Verified SLE revenue</small><strong>${money(d.paid_sle,'SLE')}</strong></div>
        <div class="wl-billing-metric"><small>Verified USD revenue</small><strong>${money(d.paid_usd,'USD')}</strong></div>
      </div>
      <div id="wlPaymentSettingsEditor" style="margin-top:20px"></div>
      <div style="display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin:18px 0 12px">
        <div style="flex:1;min-width:190px"><input id="wlCustomerSearch" type="search" placeholder="Search business, owner email or industry…" style="width:100%;padding:11px 12px;border:1px solid #dfe5ee;border-radius:9px"></div>
        <select id="wlCustomerStatus" style="padding:11px 12px;border:1px solid #dfe5ee;border-radius:9px;background:#fff">
          <option value="all">All customer accounts</option><option value="active">Not suspended</option><option value="suspended">Suspended</option><option value="frozen">Frozen</option>
        </select>
        <button class="btn small" type="button" id="wlCustomerRefresh">Refresh list</button>
      </div>
      <h3 style="margin:10px 0 8px">Customer workspaces <span class="panel-sub">(${customers.length})</span></h3>
      <div class="table-wrap"><table><thead><tr><th>Business / owner</th><th>Industry</th><th>Plan</th><th>Account status</th><th>Members</th><th>Registered</th></tr></thead><tbody id="wlCustomerRows">${workspaceRows||'<tr><td colspan="6" class="empty">No customer workspaces have been registered yet.</td></tr>'}</tbody></table></div>
      <p id="wlCustomerEmpty" class="panel-sub" style="display:none;margin-top:10px">No customer workspaces match your search.</p>
      ${directoryResult.error?'<div class="wl-billing-note">Customer directory could not be loaded: '+esc(directoryResult.error.message)+'. The billing totals above are still available.</div>':''}
      <h3 style="margin:20px 0 5px">Pending payment verification</h3>
      ${pendingPayments.length?pendingPayments.map(p=>`<div class="wl-review-row"><div><b>${esc(p.business_name)}</b><small>${esc(p.invoice_number)} · ${esc(p.plan_code)} · ${esc(p.provider)} · Ref: ${esc(p.reference)}</small><small>${money(p.amount,p.currency_code)} · submitted ${new Date(p.submitted_at).toLocaleString()}</small><small>${p.receipt_url?'<a href="'+esc(p.receipt_url)+'" target="_blank" rel="noopener noreferrer">Open private payment receipt</a>':'No receipt link available for this submission'}</small></div><div><button class="btn primary small" data-review-payment="${esc(p.payment_id)}" data-approve="true">Verify & activate</button> <button class="btn danger small" data-review-payment="${esc(p.payment_id)}" data-approve="false">Reject</button></div></div>`).join(''):'<div class="empty">No payment references are awaiting verification.</div>'}
      <p class="panel-sub">Revenue totals include only verified customer payments. Koroma Leone's permanently exempt owner workspace is excluded. Payment-provider APIs are not connected; payment verification remains manual.</p>
    </div>`;
    await renderDeveloperPaymentSettings(sb);
    const filterRows=()=>{
      const q=(document.getElementById('wlCustomerSearch')?.value||'').trim().toLowerCase();
      const status=document.getElementById('wlCustomerStatus')?.value||'all';
      let visible=0;
      host.querySelectorAll('[data-customer-row]').forEach(row=>{
        const matchText=!q||row.dataset.search.includes(q);
        const rowStatus=row.dataset.status;
        const matchStatus=status==='all'||(status==='active'&&!['suspended','frozen'].includes(rowStatus))||rowStatus===status;
        row.style.display=matchText&&matchStatus?'':'none';
        if(matchText&&matchStatus)visible++;
      });
      const empty=document.getElementById('wlCustomerEmpty');if(empty)empty.style.display=visible?'none':'block';
    };
    document.getElementById('wlCustomerSearch')?.addEventListener('input',filterRows);
    document.getElementById('wlCustomerStatus')?.addEventListener('change',filterRows);
    document.getElementById('wlCustomerRefresh')?.addEventListener('click',()=>render());
    host.querySelectorAll('[data-review-payment]').forEach(button=>button.onclick=async()=>{
      const approve=button.dataset.approve==='true';
      const notes=prompt(approve?'Optional verification note:':'Reason for rejecting this payment (required):','');
      if(notes===null)return;
      if(!approve&&!notes.trim()){toast('Enter a rejection reason before continuing.');return}
      const {data:result,error:reviewError}=await sb.rpc('review_subscription_payment',{
        p_payment_id:button.dataset.reviewPayment,p_approve:approve,p_notes:notes
      });
      if(reviewError){toast('Review failed: '+reviewError.message);return}
      toast(approve?'Payment verified and subscription activated.':'Payment rejected.');await render();
    });
  }

  document.addEventListener('click',event=>{
    const target=event.target.closest('[data-page]');
    if(target&&target.dataset.page!=='billing'&&billingOpen)billingOpen=false;
  });
  window.addEventListener('whiteLionWorkspaceChanged',event=>{
    const id=event.detail?.business?.id;
    if(id!==lastWorkspaceId){lastWorkspaceId=id;if(billingOpen)render();}
  });
  window.addEventListener('whiteLionCloudReady',()=>{if(billingOpen)render()});
  window.whiteLionBilling={render};
  document.addEventListener('DOMContentLoaded',()=>{
    const nav=document.querySelector('.sidebar .nav-label:last-of-type');
    const adminNav=Array.from(document.querySelectorAll('.sidebar nav.nav')).at(-1);
    if(adminNav&&!adminNav.querySelector('[data-page="billing"]')){
      const button=document.createElement('button');button.type='button';button.dataset.page='billing';
      button.innerHTML='<span class="ico">＄</span>Plans & Billing';adminNav.appendChild(button);
    }
  });
})();
