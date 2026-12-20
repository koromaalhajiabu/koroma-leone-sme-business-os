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

  const commercialStyle=document.createElement('style');
  commercialStyle.textContent=[
    '#wlCustomerCentre{margin:0 0 18px;padding:17px;border:1px solid #dfe7ef;border-radius:15px;background:#fff}',
    '#wlCustomerCentre .klt-cc-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;margin-bottom:13px}',
    '#wlCustomerCentre .klt-cc-head h2{font-size:18px;margin:0;color:#17243a}',
    '#wlCustomerCentre .klt-cc-head p{font-size:11px;line-height:1.6;margin:4px 0 0;color:#65738a}',
    '#wlCustomerCentre .klt-cc-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
    '#wlCustomerCentre .klt-cc-card{border:1px solid #e5ebf2;border-radius:12px;padding:13px;min-width:0}',
    '#wlCustomerCentre .klt-cc-card h3{font-size:13px;color:#1b2b41;margin:0 0 8px}',
    '#wlCustomerCentre .klt-cc-card p{font-size:10px;line-height:1.55;color:#6c7a8e}',
    '#wlCustomerCentre .klt-cc-form{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    '#wlCustomerCentre .klt-cc-form label{display:grid;gap:4px;color:#66758a;font-size:10px;font-weight:750;min-width:0}',
    '#wlCustomerCentre .klt-cc-form label.full{grid-column:1/-1}',
    '#wlCustomerCentre .klt-cc-form input,#wlCustomerCentre .klt-cc-form select{box-sizing:border-box;width:100%;min-width:0;padding:9px 10px;border:1px solid #dce4ed;border-radius:8px;background:#fff;color:#26374d;font:inherit;font-size:11px}',
    '#wlCustomerCentre .klt-cc-form button{grid-column:1/-1}',
    '#wlCustomerCentre .klt-cc-team{display:grid;gap:7px;margin:9px 0}',
    '#wlCustomerCentre .klt-cc-member{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-top:1px solid #eef1f5}',
    '#wlCustomerCentre .klt-cc-member:first-child{border-top:0}',
    '#wlCustomerCentre .klt-cc-member strong{display:block;font-size:11px;color:#26374d;overflow-wrap:anywhere}',
    '#wlCustomerCentre .klt-cc-member small{display:block;color:#778397;font-size:10px;margin-top:2px}',
    '#wlCustomerCentre .klt-cc-actions{display:flex;gap:7px;flex-wrap:wrap;align-items:center;margin-top:9px}',
    '#wlCustomerCentre .klt-cc-note{padding:9px 10px;border-radius:8px;background:#f5f8fb;color:#65738a;font-size:10px;line-height:1.55;margin-top:8px}',
    '@media(max-width:720px){#wlCustomerCentre .klt-cc-grid{grid-template-columns:1fr}}',
    '@media(max-width:560px){#wlCustomerCentre .klt-cc-form{grid-template-columns:1fr}#wlCustomerCentre .klt-cc-form label.full{grid-column:auto}#wlCustomerCentre .klt-cc-form button{grid-column:auto}#wlCustomerCentre .klt-cc-member{align-items:flex-start;flex-direction:column}}',
    '#wlCommercialOperations{margin-top:18px}',
    '#wlCommercialOperations .klt-commercial-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:12px}',
    '#wlCommercialOperations .klt-commercial-head h3{margin:0;color:#17243a;font-size:18px}',
    '#wlCommercialOperations .klt-commercial-head p{margin:4px 0 0;color:#66758a;font-size:11px}',
    '#wlCommercialOperations .klt-commercial-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin:12px 0}',
    '#wlCommercialOperations .klt-commercial-metric{padding:12px;border:1px solid #e5ebf2;border-radius:12px;background:#f7f9fc;min-width:0}',
    '#wlCommercialOperations .klt-commercial-metric small{display:block;color:#718096;font-size:10px}',
    '#wlCommercialOperations .klt-commercial-metric strong{display:block;margin-top:5px;color:#17243a;font-size:19px;overflow-wrap:anywhere}',
    '#wlCommercialOperations .klt-commercial-grid{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:12px;margin-top:12px}',
    '#wlCommercialOperations .klt-commercial-card{min-width:0;padding:15px;border:1px solid #e3e9f0;border-radius:14px;background:#fff}',
    '#wlCommercialOperations .klt-commercial-card h4{margin:0 0 10px;color:#1b2b41;font-size:13px}',
    '#wlCommercialOperations .klt-commercial-form{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    '#wlCommercialOperations .klt-commercial-form label{display:grid;gap:4px;color:#637188;font-size:10px;font-weight:750;min-width:0}',
    '#wlCommercialOperations .klt-commercial-form label.full{grid-column:1/-1}',
    '#wlCommercialOperations .klt-commercial-form input,#wlCommercialOperations .klt-commercial-form select,#wlCommercialOperations .klt-commercial-form textarea{width:100%;min-width:0;padding:9px 10px;border:1px solid #dce4ed;border-radius:8px;background:#fff;color:#26374d;font:inherit;font-size:11px;box-sizing:border-box}',
    '#wlCommercialOperations .klt-commercial-form textarea{min-height:64px;resize:vertical}',
    '#wlCommercialOperations .klt-commercial-form button{grid-column:1/-1}',
    '#wlCommercialOperations .klt-commercial-list{display:grid;gap:9px}',
    '#wlCommercialOperations .klt-commercial-row{padding:11px 0;border-top:1px solid #e9eef4;display:grid;gap:7px}',
    '#wlCommercialOperations .klt-commercial-row:first-child{border-top:0}',
    '#wlCommercialOperations .klt-commercial-row-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}',
    '#wlCommercialOperations .klt-commercial-row-head strong{display:block;color:#1d2d43;font-size:12px;overflow-wrap:anywhere}',
    '#wlCommercialOperations .klt-commercial-row small{display:block;color:#758397;font-size:10px;line-height:1.5;overflow-wrap:anywhere}',
    '#wlCommercialOperations .klt-commercial-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}',
    '#wlCommercialOperations .klt-commercial-actions .btn{font-size:10px;padding:7px 9px}',
    '#wlCommercialOperations .klt-commercial-empty{padding:12px;border:1px dashed #d4dee9;border-radius:10px;color:#718096;font-size:11px}',
    '#wlCommercialOperations .klt-commercial-note{padding:10px 12px;border-radius:9px;background:#f7f9fc;color:#637188;font-size:10px;line-height:1.55;margin:9px 0}',
    '#wlCommercialOperations table{width:100%;border-collapse:collapse;font-size:11px;display:block;overflow:auto}',
    '#wlCommercialOperations th,#wlCommercialOperations td{padding:9px 8px;border-bottom:1px solid #e9eef4;text-align:left;vertical-align:top;white-space:nowrap}',
    '@media(max-width:900px){#wlCommercialOperations .klt-commercial-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}#wlCommercialOperations .klt-commercial-grid{grid-template-columns:1fr}}',
    '@media(max-width:560px){#wlCommercialOperations .klt-commercial-form{grid-template-columns:1fr}#wlCommercialOperations .klt-commercial-form label.full{grid-column:auto}#wlCommercialOperations .klt-commercial-form button{grid-column:auto}#wlCommercialOperations .klt-commercial-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}'
  ].join('');
  document.head.appendChild(commercialStyle);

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
    const billingNav=document.querySelector('[data-page="billing"]');if(billingNav)billingNav.innerHTML='<span class="ico">＄</span>Customer Centre';
    const crumb=document.getElementById('crumb'); if(crumb)crumb.textContent='Customer Centre';
    document.getElementById('sidebar')?.classList.remove('open');
  }
  function renderCustomerCentreMarkup(active, canManageWorkspace, teamMembers, teamError) {
    const profile=active||{}, team=Array.isArray(teamMembers)?teamMembers:[];
    const memberRows=teamError
      ? '<div class="klt-cc-note">Team access could not be loaded: '+esc(teamError.message||teamError)+'</div>'
      : team.length ? team.map(member=>{
          const owner=String(member.role||'').toLowerCase()==='owner';
          const label=member.full_name||member.email||'Registered account';
          const action=canManageWorkspace&&!owner
            ? '<button class="btn small '+(member.is_active?'danger':'primary')+'" type="button" data-klt-team-toggle data-email="'+esc(member.email||'')+'" data-role="'+esc(member.role||'viewer')+'" data-active="'+(member.is_active?'true':'false')+'">'+(member.is_active?'Deactivate':'Reactivate')+'</button>'
            : '';
          return '<div class="klt-cc-member"><div><strong>'+esc(label)+'</strong><small>'+esc(member.email||'Email unavailable')+' · '+esc(String(member.role||'viewer').replaceAll('_',' '))+' · '+(member.is_active?'Active':'Inactive')+'</small></div>'+action+'</div>';
        }).join('') : '<div class="klt-cc-note">No team accounts are currently listed.</div>';
    const profileForm=canManageWorkspace
      ? '<form id="kltCustomerProfileForm" class="klt-cc-form">'
        +'<label class="full">Business / organisation name<input name="name" required minlength="2" maxlength="160" value="'+esc(profile.name||'')+'"></label>'
        +'<label>Contact email<input name="contact_email" type="email" maxlength="254" value="'+esc(profile.contact_email||'')+'"></label>'
        +'<label>Phone / WhatsApp<input name="contact_phone" type="tel" maxlength="40" value="'+esc(profile.contact_phone||'')+'"></label>'
        +'<label class="full">Business address<input name="address" maxlength="300" value="'+esc(profile.address||'')+'"></label>'
        +'<label class="full">Website<input name="website" type="url" maxlength="240" placeholder="https://example.com" value="'+esc(profile.website||'')+'"></label>'
        +'<button type="submit" class="btn primary">Save workspace profile</button><small class="full" id="kltCustomerProfileStatus" role="status"></small></form>'
      : '<div class="klt-cc-note">Workspace contact details are read-only for your role. Ask the workspace owner or an administrator to update them.</div>';
    const teamControls=canManageWorkspace
      ? '<form id="kltCustomerTeamForm" class="klt-cc-form">'
        +'<label class="full">Existing Koroma Leone account email<input name="email" type="email" required maxlength="254" placeholder="staff@example.com"></label>'
        +'<label>Workspace role<select name="role"><option value="viewer">Viewer</option><option value="cashier">Cashier</option><option value="storekeeper">Storekeeper</option><option value="accountant">Accountant</option><option value="manager">Manager</option><option value="admin">Administrator</option></select></label>'
        +'<label>Access<select name="is_active"><option value="true">Active</option><option value="false">Inactive</option></select></label>'
        +'<button type="submit" class="btn primary">Add / update team access</button><small class="full" id="kltCustomerTeamStatus" role="status"></small></form>'
      : '<div class="klt-cc-note">Team access management is restricted to active workspace owners and administrators.</div>';
    return '<section id="wlCustomerCentre">'
      +'<div class="klt-cc-head"><div><h2>Customer Self-Service Centre</h2><p>Manage your workspace profile, staff access, subscription, invoices and payment records. Official milestone: <strong>KLT Commercial Launch 2.0 — Build, Sell, Manage and Scale.</strong></p></div><span class="wl-billing-status active">Customer workspace</span></div>'
      +'<div class="klt-cc-grid">'
      +'<section class="klt-cc-card"><h3>Business profile</h3><p>Keep the official workspace contact details current. Login credentials are not changed here.</p>'+profileForm+'</section>'
      +'<section class="klt-cc-card"><h3>Team and access</h3><p>Only already registered, email-confirmed Koroma Leone accounts can be added. This does not create a new login or change the workspace owner.</p><div class="klt-cc-team">'+memberRows+'</div>'+teamControls+'</section>'
      +'</div><div class="klt-cc-actions"><button class="btn small" type="button" id="kltCustomerOpenSettings">Open business settings</button><a class="btn small" href="./customer-support/index.html">Help &amp; Support</a></div>'
      +'<div class="klt-cc-note">Team seats are enforced against the active subscription plan. Adding a team member may be blocked when your plan limit is reached or the subscription is inactive. Every access change is recorded in the business audit log.</div></section>';
  }

  function printSubscriptionInvoice(invoice, businessRecord) {
    const popup=window.open('', '_blank');
    if(!popup){toast('Allow pop-ups for this site to print or save the invoice as PDF.');return;}
    const businessName=esc(businessRecord?.name||'Koroma Leone Tech customer');
    const invoiceNo=esc(invoice.invoice_number||'Subscription invoice');
    const due=invoice.due_at?new Date(invoice.due_at).toLocaleDateString():'—';
    const status=String(invoice.status||'pending').replaceAll('_',' ');
    const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+invoiceNo+'</title><style>body{font:14px/1.5 Arial,sans-serif;color:#17243a;margin:32px}header{border-bottom:3px solid #087a43;padding-bottom:14px;margin-bottom:22px}h1{font-size:25px;margin:0}small{color:#65738a}.row{display:flex;justify-content:space-between;gap:20px;border-bottom:1px solid #e5eaf0;padding:12px 0}.total{font-size:22px;font-weight:800}.foot{margin-top:30px;color:#65738a;font-size:11px}@media print{button{display:none}body{margin:16mm}}</style></head><body><header><h1>Koroma Leone Tech</h1><small>SME Business OS subscription invoice</small></header><h2>'+invoiceNo+'</h2><p><strong>Bill to:</strong> '+businessName+'</p><div class="row"><span>Plan</span><strong>'+esc(invoice.plan_code||'')+'</strong></div><div class="row"><span>Billing cycle</span><strong>'+esc(invoice.billing_cycle||'')+'</strong></div><div class="row"><span>Invoice date</span><strong>'+esc(invoice.created_at?new Date(invoice.created_at).toLocaleDateString():'—')+'</strong></div><div class="row"><span>Due date</span><strong>'+esc(due)+'</strong></div><div class="row"><span>Status</span><strong>'+esc(status.toUpperCase())+'</strong></div><div class="row total"><span>Amount due</span><strong>'+esc(money(invoice.amount_due,invoice.currency_code))+'</strong></div><p class="foot">A submitted payment reference is not confirmation of receipt. Subscription access activates only after Koroma Leone Tech verifies the payment. This invoice is for the named business workspace only.</p><button onclick="window.print()">Print / Save as PDF</button></body></html>';
    popup.document.open();popup.document.write(html);popup.document.close();popup.focus();
    popup.onload=()=>popup.print();
  }

  function wireCustomerCentre(sb, active, invoices) {
    const profileForm=document.getElementById('kltCustomerProfileForm');
    if(profileForm)profileForm.onsubmit=async event=>{
      event.preventDefault();
      const form=event.currentTarget,data=new FormData(form),button=form.querySelector('button[type="submit"]');
      const name=String(data.get('name')||'').trim(),email=String(data.get('contact_email')||'').trim();
      const phone=String(data.get('contact_phone')||'').trim(),address=String(data.get('address')||'').trim();
      const website=String(data.get('website')||'').trim(),status=form.querySelector('#kltCustomerProfileStatus');
      if(name.length<2){status.textContent='Enter a business name with at least two characters.';return;}
      if(website){try{const parsed=new URL(website);if(!['http:','https:'].includes(parsed.protocol))throw new Error('bad protocol');}catch(_){status.textContent='Enter a complete website URL beginning with https:// or http://.';return;}}
      button.disabled=true;status.textContent='Saving workspace profile…';
      const patch={name,contact_email:email||null,contact_phone:phone||null,address:address||null,website:website||null};
      const {data:saved,error}=await sb.from('businesses').update(patch).eq('id',active.id).select('id,name,contact_email,contact_phone,address,website').maybeSingle();
      if(error||!saved){status.textContent='Profile was not saved: '+(error?.message||'No updated workspace record was returned. Check that you are an owner or administrator.');button.disabled=false;return;}
      Object.assign(active,saved);status.textContent='Workspace profile saved.';toast('Business profile updated.');button.disabled=false;
    };
    const teamForm=document.getElementById('kltCustomerTeamForm');
    if(teamForm)teamForm.onsubmit=async event=>{
      event.preventDefault();
      const form=event.currentTarget,data=new FormData(form),button=form.querySelector('button[type="submit"]');
      const status=form.querySelector('#kltCustomerTeamStatus');
      button.disabled=true;status.textContent='Checking account and subscription seat limit…';
      const {error}=await sb.rpc('manage_business_customer_team_member',{
        p_business_id:active.id,p_email:String(data.get('email')||'').trim(),
        p_role:String(data.get('role')||'viewer'),p_is_active:String(data.get('is_active')||'true')==='true'
      });
      if(error){status.textContent='Team access was not changed: '+error.message;button.disabled=false;return;}
      toast('Team access updated and recorded.');await render();
    };
    document.querySelectorAll('[data-klt-team-toggle]').forEach(button=>button.onclick=async()=>{
      const current=button.dataset.active==='true',next=!current;
      if(!confirm((next?'Reactivate ':'Deactivate ')+button.dataset.email+' for this business workspace?'))return;
      button.disabled=true;
      const {error}=await sb.rpc('manage_business_customer_team_member',{
        p_business_id:active.id,p_email:button.dataset.email,p_role:button.dataset.role||'viewer',p_is_active:next
      });
      if(error){toast('Team access was not changed: '+error.message);button.disabled=false;return;}
      toast('Team access updated.');await render();
    });
    document.getElementById('kltCustomerOpenSettings')?.addEventListener('click',()=>{
      document.querySelector('[data-page="settings"]')?.click();
    });
    document.querySelectorAll('[data-print-invoice]').forEach(button=>button.addEventListener('click',()=>{
      const invoice=invoices.find(item=>item.id===button.dataset.printInvoice);
      if(invoice)printSubscriptionInvoice(invoice,active);
    }));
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
        <div class="wl-billing-note">Eligible accounts receive one free 14-day Professional trial for their first business workspace. Each account can claim the trial only once; additional workspaces require a paid subscription. No payment details are required to start the trial.</div>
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
      const canManageWorkspace=['owner','admin'].includes(String(active.role||'').toLowerCase());
      const [planResult,subResult,invoiceResult,paymentSettingsResult,paymentHistoryResult]=await Promise.all([
        sb.from('subscription_plans').select('*').eq('is_active',true).order('display_order'),
        sb.from('business_subscriptions').select('*').eq('business_id',active.id).maybeSingle(),
        sb.from('subscription_invoices').select('*').eq('business_id',active.id).order('created_at',{ascending:false}).limit(12),
        sb.rpc('get_public_platform_payment_instructions'),
        sb.from('subscription_payments').select('invoice_id,provider,payment_reference,amount,currency_code,status,review_notes,receipt_path,submitted_at,reviewed_at').eq('business_id',active.id).order('submitted_at',{ascending:false}).limit(20)
      ]);
      if(planResult.error)throw planResult.error;
      if(subResult.error)throw subResult.error;
      if(invoiceResult.error)throw invoiceResult.error;
      if(paymentHistoryResult.error)throw paymentHistoryResult.error;
      // Payment settings are not critical-path: if the table/migration isn't
      // applied yet, fall back to the defaults rather than blocking billing.
      const plans=planResult.data?.length?planResult.data:plansFallback;
      const sub=subResult.data, invoices=invoiceResult.data||[], paymentHistory=paymentHistoryResult.data||[];
      const teamResult=canManageWorkspace ? await sb.rpc('get_business_customer_team',{p_business_id:active.id}) : {data:[],error:null};
      const teamMembers=Array.isArray(teamResult.data)?teamResult.data:[];
      const receiptUrls=new Map();
      await Promise.all(paymentHistory.filter(p=>p.receipt_path).map(async paymentRow=>{
        const {data,error}=await sb.storage.from('subscription-payment-proofs').createSignedUrl(paymentRow.receipt_path,300);
        if(!error&&data?.signedUrl)receiptUrls.set(paymentRow.receipt_path,data.signedUrl);
      }));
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
        <div class="wl-billing-hero"><h1>Customer Self-Service Centre</h1><p>Manage your Koroma Leone SME workspace, subscription and payment records for <b>${esc(active.name)}</b>. This is the customer workspace for KLT Commercial Launch 2.0 — Build, Sell, Manage and Scale.</p></div>\n        ${renderCustomerCentreMarkup(active,canManageWorkspace,teamMembers,teamResult?.error)}
        <div class="panel">
          <div class="panel-head"><div><h3>Current subscription</h3><div class="panel-sub">Subscription status and access period for this workspace</div></div>${sub?statusPill(sub.status):statusPill('not subscribed')}</div>
          ${sub?`<div class="report-cards"><div class="report-box"><small>Current plan</small><b>${esc(plans.find(p=>p.code===sub.plan_code)?.name||sub.plan_code)}</b></div><div class="report-box"><small>Billing currency / cycle</small><b>${esc(sub.currency_code)} · ${esc(sub.billing_cycle)}</b></div><div class="report-box"><small>${esc(accessLabel)}</small><b>${accessUntil?accessUntil.toLocaleDateString():'Awaiting activation'}</b></div></div>`:'<p class="panel-sub">No subscription is recorded for this workspace. Eligible accounts receive one 14-day Professional trial for their first business workspace; additional workspaces require a paid subscription.</p>'}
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
          ${sub?.status==='trial'?'<div class="wl-billing-note">Your 14-day Professional trial is active. No payment is required during the trial. A seven-day renewal grace period starts automatically after the trial ends.</div>':''}
        </div>
        <div class="panel">
          <div class="panel-head"><div><h3>Choose your plan</h3><div class="panel-sub">Illustrative launch prices — review before public commercial launch.</div></div></div>
          <div class="wl-billing-controls"><label>Currency <select id="wlBillCurrency"><option value="SLE" ${currency==='SLE'?'selected':''}>SLE · Sierra Leone Leone</option><option value="USD" ${currency==='USD'?'selected':''}>USD · US Dollar</option></select></label><label>Billing period <select id="wlBillCycle"><option value="monthly" ${cycle==='monthly'?'selected':''}>Monthly</option><option value="annual" ${cycle==='annual'?'selected':''}>Annual · 2 months free</option></select></label></div>
          <div class="wl-plan-grid">${plans.map(p=>{
            const amount=currency==='SLE'?(cycle==='annual'?p.sle_annual:p.sle_monthly):(cycle==='annual'?p.usd_annual:p.usd_monthly);
            return `<article class="wl-plan ${p.code==='professional'?'featured':''}"><h3>${esc(p.name)}</h3><p>${esc(p.description)}</p><div class="wl-plan-price">${money(amount,currency)} <small>/ ${cycle==='annual'?'year':'month'}</small></div><div class="panel-sub">${Number(p.max_users)} employees · ${Number(p.max_branches)} branch(es)</div><ul>${(Array.isArray(p.features)?p.features:[]).map(f=>'<li>'+esc(f)+'</li>').join('')}</ul>${canManageWorkspace?'<button class="btn '+(p.code==='professional'?'gold':'primary')+'" data-request-plan="'+esc(p.code)+'">Request invoice</button>':'<button class="btn" type="button" disabled>Owner / admin only</button>'}</article>`;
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
          ${invoices.length?invoices.map(inv=>{const paymentRows=paymentHistory.filter(p=>p.invoice_id===inv.id);return `<div class="panel" style="box-shadow:none;border:1px solid #e9edf3;margin:10px 0;padding:14px"><div class="panel-head"><div><b>${esc(inv.invoice_number)}</b><div class="panel-sub">${esc(inv.plan_code)} · ${esc(inv.billing_cycle)} · due ${new Date(inv.due_at).toLocaleDateString()}</div></div><div style="text-align:right"><b>${money(inv.amount_due,inv.currency_code)}</b><div>${statusPill(inv.status)}</div><button class="btn small" type="button" data-print-invoice="${esc(inv.id)}">Print / Save PDF</button></div></div>${paymentRows.length?'<div class="wl-payment-history">'+paymentRows.map(p=>'<div><b>'+statusPill(p.status)+'</b> <span>'+esc(p.provider)+' · '+money(p.amount,p.currency_code)+'</span><small>Ref: '+esc(p.payment_reference)+' · submitted '+new Date(p.submitted_at).toLocaleString()+'</small>'+(receiptUrls.get(p.receipt_path)?'<small><a href="'+esc(receiptUrls.get(p.receipt_path))+'" target="_blank" rel="noopener noreferrer">Open private payment receipt (5-minute link)</a></small>':'')+(p.review_notes?'<small>Review note: '+esc(p.review_notes)+'</small>':'')+'</div>').join('')+'</div>':''}${inv.status==='pending'&&canManageWorkspace?`<div class="wl-orange-money"><strong>Payment instructions</strong><br>1. Send <strong>${money(inv.amount_due,inv.currency_code)}</strong> to <strong>${esc(payment.mobile_money_number)}</strong> using ${esc(payment.mobile_money_network)}${hasBankDetails?`, or transfer it to ${esc(payment.bank_name)} account ${esc(payment.bank_account_number)} (${esc(payment.bank_account_name)})`:''}.<br>2. Enter the transaction reference and exact amount below.<br>3. Submit the reference. Koroma Leone will verify it manually before activating your subscription.</div><form class="wl-pay-form" data-pay-invoice="${esc(inv.id)}"><label>Payment method<select name="provider" required><option value="${esc(payment.mobile_money_network)}">${esc(payment.mobile_money_network)} · ${esc(payment.mobile_money_number)}</option><option>Afrimoney</option>${hasBankDetails?`<option value="Bank transfer">Bank transfer · ${esc(payment.bank_name)}</option>`:'<option>Bank transfer</option>'}<option>Cash / manual</option></select></label><label>Transaction reference<input name="reference" required minlength="3" placeholder="Enter transaction ID or bank slip reference"></label><label>Exact amount<input name="amount" required type="number" min="0.01" step="0.01" value="${esc(inv.amount_due)}"></label><label>Payment receipt<input name="receipt" required type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></label><small class="wl-receipt-hint">Attach a PDF or image receipt (maximum 8 MB).</small><button class="btn primary" type="submit">Submit payment evidence</button></form>`:inv.status==='awaiting_verification'?'<div class="wl-billing-note">Your payment reference and receipt have been submitted. The payment is awaiting manual verification. Your subscription is not active until the payment is approved.</div>':'<div class="panel-sub">This invoice is not currently payable.</div>'}</div>`;}).join(''):'<div class="empty">No subscription invoices have been created for this business.</div>'}
        </div>
        <div id="wlBillingDeveloper"></div>`;
      document.getElementById('wlBillCurrency').onchange=e=>{selectedCurrency=e.target.value;render()};
      document.getElementById('wlBillCycle').onchange=e=>{selectedCycle=e.target.value;render()};
      wireCustomerCentre(sb,active,invoices);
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

  async function renderKltCommercialOperations(sb) {
    const host=document.getElementById('wlCommercialOperations');
    if(!host)return;
    host.innerHTML='<div class="panel"><p class="panel-sub">Loading the private commercial register…</p></div>';

    const results=await Promise.all([
      sb.rpc('get_platform_commercial_register'),
      sb.from('website_sales_orders').select('id,order_number,customer_user_id,customer_name,organisation,customer_email,customer_phone,product_code,product_name,amount_due,amount_paid,currency_code,payment_status,order_status,due_at,delivery_due_at,service_started_at,service_completed_at,customer_confirmed_at,customer_rating,customer_feedback,created_at').order('created_at',{ascending:false}).limit(150),
      sb.from('website_sales_payments').select('id,order_id,provider,payer_name,payer_phone,transaction_reference,amount,currency_code,status,review_notes,receipt_path,submitted_at,reviewed_at').order('submitted_at',{ascending:false}).limit(200),
      sb.from('website_enquiries').select('id,full_name,organisation,email,phone,interest,status,created_at').order('created_at',{ascending:false}).limit(100),
      sb.rpc('get_klt_financial_intelligence',{p_months:12}),
      sb.from('website_sales_delivery_milestones').select('id,order_id,title,description,status,due_at,completed_at,customer_visible,sort_order,created_at').order('sort_order').order('created_at'),
      sb.rpc('get_klt_notification_delivery_summary')
    ]);
    const registerResult=results[0],ordersResult=results[1],paymentsResult=results[2],enquiriesResult=results[3],financeResult=results[4],milestonesResult=results[5],notificationSummaryResult=results[6];
    if(registerResult.error){
      host.innerHTML='<div class="panel"><h3>Commercial register unavailable</h3><p class="panel-sub">'+esc(registerResult.error.message)+'</p></div>';
      return;
    }
    const register=registerResult.data||{};
    const orders=Array.isArray(ordersResult.data)?ordersResult.data:[];
    const payments=Array.isArray(paymentsResult.data)?paymentsResult.data:[];
    const enquiries=Array.isArray(enquiriesResult.data)?enquiriesResult.data:[];
    const finance=financeResult?.data||{};
    const notificationSummary=notificationSummaryResult?.data||{};
    const milestones=Array.isArray(milestonesResult.data)?milestonesResult.data:[];
    const milestonesByOrder=new Map();
    milestones.forEach(m=>{const list=milestonesByOrder.get(m.order_id)||[];list.push(m);milestonesByOrder.set(m.order_id,list);});
    const subscriptions=Array.isArray(register.subscriptions)?register.subscriptions:[];
    const academy=Array.isArray(register.academy_enrollments)?register.academy_enrollments:[];
    const licences=Array.isArray(register.slfa_licenses)?register.slfa_licenses:[];
    const pending=payments.filter(x=>x.status==='pending');
    const receiptUrls=new Map();
    await Promise.all(payments.filter(p=>p.receipt_path).map(async p=>{
      const {data,error}=await sb.storage.from('website-sales-payment-proofs').createSignedUrl(p.receipt_path,300);
      if(!error&&data?.signedUrl)receiptUrls.set(p.id,data.signedUrl);
    }));
    const paidSle=payments.filter(x=>x.status==='verified'&&x.currency_code==='SLE').reduce((n,x)=>n+Number(x.amount||0),0);
    const paidUsd=payments.filter(x=>x.status==='verified'&&x.currency_code==='USD').reduce((n,x)=>n+Number(x.amount||0),0);
    const partlyPaid=orders.filter(x=>x.payment_status==='partially_paid').length;
    const expiredSubs=subscriptions.filter(x=>x.status==='expired'||(x.current_period_end&&new Date(x.current_period_end).getTime()<Date.now()&&x.status!=='active')).length;
    const academyPending=academy.filter(x=>x.payment_status==='submitted'&&x.enrollment_status==='pending').length;
    const activeLicences=licences.filter(x=>x.status==='active'&&(!x.valid_until||new Date(x.valid_until+'T23:59:59Z').getTime()>=Date.now())).length;
    const dateText=value=>{if(!value)return '—';const d=new Date(value);return Number.isNaN(d.getTime())?'—':d.toLocaleDateString();};
    const options=(values,current)=>values.map(s=>'<option value="'+esc(s)+'" '+(s===current?'selected':'')+'>'+esc(s.replaceAll('_',' '))+'</option>').join('');
    const orderIndex=new Map(orders.map(x=>[x.id,x]));
    const enquiryOptions=enquiries.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.full_name||'Enquiry')+' · '+esc(x.interest||x.status||'Website enquiry')+'</option>').join('');

    const pendingHtml=pending.length?pending.map(p=>{
      const o=orderIndex.get(p.order_id)||{};
      const receiptUrl=receiptUrls.get(p.id);
      return '<article class="wl-review-row"><div><b>'+esc(o.order_number||'Order')+' · '+esc(o.customer_name||'Customer')+'</b><small>'+esc(o.product_name||'Product')+' · '+esc(p.provider)+' · Ref: '+esc(p.transaction_reference)+'</small><small>'+money(p.amount,p.currency_code)+' · submitted '+esc(dateText(p.submitted_at))+' · '+esc(p.payer_name||'Payer not supplied')+'</small>'+(receiptUrl?'<small><a href="'+esc(receiptUrl)+'" target="_blank" rel="noopener noreferrer">Open private receipt · 5-minute link</a></small>':'<small>No receipt file attached.</small>')+'</div><div><button type="button" class="btn primary small" data-klt-review-sales-payment="'+esc(p.id)+'" data-approve="true">Verify</button> <button type="button" class="btn danger small" data-klt-review-sales-payment="'+esc(p.id)+'" data-approve="false">Reject</button></div></article>';
    }).join(''):'<div class="empty">No one-off payment references are awaiting review.</div>';

    const ordersHtml=orders.length?orders.map(o=>{
      const balance=Math.max(0,Number(o.amount_due||0)-Number(o.amount_paid||0));
      const orderPayments=payments.filter(p=>p.order_id===o.id);
      const history=orderPayments.length?'<small>Payments: '+orderPayments.map(p=>esc(p.provider)+' '+esc(money(p.amount,p.currency_code))+' · '+esc(p.status)+' · '+esc(p.transaction_reference)).join(' | ')+'</small>':'<small>No payment reference recorded yet.</small>';
      const statusOptions=options(['new','confirmed','in_progress','fulfilled','cancelled'],o.order_status);
      const orderMilestones=milestonesByOrder.get(o.id)||[];
      const milestoneRows=orderMilestones.length?orderMilestones.map(m=>
        '<article class="klt-commercial-row"><div class="klt-commercial-row-head"><strong>'+esc(m.title)+(m.customer_visible?'':' · Internal only')+'</strong>'+statusPill(m.status)+'</div><small>'+esc(m.description||'No detail added')+' · Due '+esc(dateText(m.due_at))+' · Updated '+esc(dateText(m.created_at))+'</small><form class="klt-commercial-actions" data-klt-save-milestone="'+esc(o.id)+'" data-milestone-id="'+esc(m.id)+'">'
        +'<select name="status" aria-label="Milestone status">'+options(['pending','in_progress','blocked','completed'],m.status)+'</select>'
        +'<button type="submit" class="btn small">Update milestone</button></form></article>'
      ).join(''):'<div class="klt-commercial-empty">No delivery milestones have been added.</div>';
      const milestoneEditor=o.customer_user_id&&['confirmed','in_progress'].includes(o.order_status)
        ?'<details><summary>Manage customer delivery milestones</summary><div class="klt-commercial-list">'+milestoneRows+'</div><form class="klt-commercial-form" data-klt-add-milestone="'+esc(o.id)+'" style="margin-top:10px">'
         +'<label class="full">Milestone title *<input name="title" required minlength="3" maxlength="160" placeholder="Example: Initial review completed"></label>'
         +'<label class="full">Customer-facing progress note<textarea name="description" maxlength="2000"></textarea></label>'
         +'<label>Status<select name="status"><option value="pending">Pending</option><option value="in_progress">In progress</option><option value="blocked">Blocked</option><option value="completed">Completed</option></select></label>'
         +'<label>Target date<input name="due_at" type="date"></label>'
         +'<label class="full" style="display:flex;grid-template-columns:auto 1fr;align-items:center"><input type="checkbox" name="customer_visible" checked style="width:auto"> Show this milestone to the customer</label>'
         +'<button type="submit" class="btn primary">Add delivery milestone</button><small role="status" data-klt-milestone-status></small></form></details>':'';
      const quoteReview=o.customer_user_id&&o.order_status==='new'
        ?'<details><summary>Review request and confirm final quote</summary><form class="klt-commercial-form" data-klt-confirm-sales-quote="'+esc(o.id)+'" style="margin-top:9px">'
          +'<label>Final quote amount ('+esc(o.currency_code)+') *<input name="amount_due" type="number" min="0.01" step="0.01" value="'+esc(Number(o.amount_due||0).toFixed(2))+'" required></label>'
          +'<label>Payment due date<input name="due_at" type="date"></label>'
          +'<label class="full">Customer-facing quote note<textarea name="notes" maxlength="1000" placeholder="Scope, deliverables, assumptions and payment terms"></textarea></label>'
          +'<button type="submit" class="btn primary">Confirm quote and enable payment</button><small role="status" data-klt-quote-status></small></form></details>':'';
      return '<article class="klt-commercial-row" data-klt-sales-order="'+esc(o.id)+'">'
        +'<div class="klt-commercial-row-head"><div><strong>'+esc(o.order_number)+' · '+esc(o.customer_name)+'</strong><small>'+esc(o.product_name)+' · '+esc(o.organisation||'Individual customer')+' · '+esc(o.customer_email||o.customer_phone||'No contact recorded')+'</small>'+(o.customer_user_id?'<small>Customer portal order · authenticated account</small>':'')+'</div>'+statusPill(o.order_status)+'</div>'
        +'<small>Due '+money(o.amount_due,o.currency_code)+' · Received '+money(o.amount_paid,o.currency_code)+' · Balance '+money(balance,o.currency_code)+' · Payment '+esc(o.payment_status)+' · Created '+esc(dateText(o.created_at))+'</small>'
        +history
        +'<small>Service started '+esc(dateText(o.service_started_at))+' · Completed '+esc(dateText(o.service_completed_at))+' · Customer confirmed '+esc(dateText(o.customer_confirmed_at))+'</small>'
        +milestoneEditor
        +quoteReview
        +'<details><summary>Record a payment / deposit</summary><form class="klt-commercial-form" data-klt-record-sales-payment="'+esc(o.id)+'" data-order-currency="'+esc(o.currency_code)+'" style="margin-top:9px">'
        +'<label>Provider<select name="provider"><option>Orange Money</option><option>Bank transfer</option><option>Cash</option></select></label>'
        +'<label>Amount received<input name="amount" type="number" min="0.01" step="0.01" max="'+esc(balance)+'" required></label>'
        +'<label>Payer name<input name="payer_name" maxlength="160"></label><label>Payer phone<input name="payer_phone" maxlength="40"></label>'
        +'<label class="full">Transaction reference *<input name="transaction_reference" minlength="3" maxlength="160" required></label>'
        +'<label class="full">Receipt note<textarea name="receipt_note" maxlength="1000"></textarea></label>'
        +'<button type="submit" class="btn primary">Record pending payment</button><small role="status" data-klt-payment-status></small></form></details>'
        +'<div class="klt-commercial-actions"><select data-klt-order-status aria-label="Order status">'+statusOptions+'</select><button type="button" class="btn small" data-klt-save-order-status="'+esc(o.id)+'">Save order status</button></div>'
        +'</article>';
    }).join(''):'<div class="klt-commercial-empty">No website orders have been created yet. Add an order when a customer accepts a quotation or offer.</div>';

    const subscriptionsHtml=subscriptions.length?subscriptions.map(s=>{
      const end=s.current_period_end||s.trial_ends_at||s.grace_until;
      const days=end?Math.ceil((new Date(end).getTime()-Date.now())/86400000):null;
      const note=days===null?'No expiry recorded':days<0?Math.abs(days)+' day(s) overdue':days+' day(s) remaining';
      return '<article class="klt-commercial-row"><div class="klt-commercial-row-head"><strong>'+esc(s.business_name||'Business workspace')+'</strong>'+statusPill(s.status)+'</div><small>'+esc(s.owner_email||'Owner email unavailable')+' · '+esc(s.plan_code||'No plan')+' · '+esc(s.currency_code||'')+'</small><small>Period ends '+esc(dateText(s.current_period_end))+' · Trial ends '+esc(dateText(s.trial_ends_at))+' · Grace until '+esc(dateText(s.grace_until))+'</small><small>'+esc(note)+'</small></article>';
    }).join(''):'<div class="klt-commercial-empty">No customer subscriptions are currently listed.</div>';

    const academyHtml=academy.length?academy.map(e=>{
      const actions=e.payment_status==='submitted'&&e.enrollment_status==='pending'
        ?'<div class="klt-commercial-actions"><button type="button" class="btn primary small" data-klt-academy-review="'+esc(e.id)+'" data-approve="true">Verify & activate course</button><button type="button" class="btn danger small" data-klt-academy-review="'+esc(e.id)+'" data-approve="false">Reject payment</button></div>':'';
      return '<article class="klt-commercial-row"><div class="klt-commercial-row-head"><strong>'+esc(e.student_name)+' · '+esc(e.course_title)+'</strong>'+statusPill(e.payment_status)+'</div><small>'+esc(e.student_email)+' '+esc(e.student_phone||'')+' · Due '+money(e.amount_due,'SLE')+' · Paid '+money(e.amount_paid,'SLE')+'</small><small>'+esc(e.enrollment_status)+' · '+esc(e.payment_method||'No method')+' · Ref '+esc(e.payment_reference||'Not submitted')+' · Requested '+esc(dateText(e.requested_at))+'</small>'+actions+'</article>';
    }).join(''):'<div class="klt-commercial-empty">No Academy enrolments have been recorded yet.</div>';

    const licencesHtml=licences.length?'<div class="table-wrap"><table><thead><tr><th>Association / workspace</th><th>Package</th><th>Status</th><th>Valid until</th><th>Seats</th><th>Agreement</th><th>Manage</th></tr></thead><tbody>'+licences.map(l=>'<tr><td>'+esc(l.business_name)+'<small>'+esc(l.industry||'')+'</small></td><td>'+esc(l.package_name)+'</td><td>'+statusPill(l.status)+'</td><td>'+esc(dateText(l.valid_until))+'</td><td>'+Number(l.seat_limit||0)+'</td><td>'+esc(l.agreement_reference||'—')+'</td><td><button type="button" class="btn small" data-klt-manage-license="'+esc(l.business_id)+'">Manage</button></td></tr>').join('')+'</tbody></table></div>':'<div class="klt-commercial-empty">No SLFA Match Operations licences are currently recorded.</div>';

    host.innerHTML='<section class="panel">'
      +'<div class="klt-commercial-head"><div><h3>Commercial Operations Centre</h3><p>Private owner dashboard · Website orders · Mobile-money receipts · Subscriptions · Academy · Product licences · <a href="./customer-checkout.html" target="_blank" rel="noopener noreferrer">Open customer checkout</a></p></div><button type="button" class="btn small" id="kltCommercialRefresh">Refresh commercial records</button></div>'
      +'<div class="klt-commercial-metrics">'
      +'<div class="klt-commercial-metric"><small>Website orders</small><strong>'+orders.length+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Pending payment checks</small><strong>'+pending.length+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Part-paid orders</small><strong>'+partlyPaid+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Verified one-off receipts · SLE</small><strong>'+money(paidSle,'SLE')+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Verified one-off receipts · USD</small><strong>'+money(paidUsd,'USD')+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Customer subscriptions</small><strong>'+subscriptions.length+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Expired subscriptions</small><strong>'+expiredSubs+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Academy payments to review</small><strong>'+academyPending+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Active SLFA licences</small><strong>'+activeLicences+'</strong></div></div>'
      +'<p class="wl-billing-note">Only verified transactions count as received revenue. Website one-off orders are separate from recurring SME OS subscriptions. Payment checks remain manual; this dashboard does not query Orange Money or Afrimoney in real time.</p>'
      +'<div class="klt-commercial-grid">'
      +'<section class="klt-commercial-card"><h4>Create a customer order / quotation</h4>'
      +'<form id="kltCommercialOrderForm" class="klt-commercial-form">'
      +'<label>Customer name *<input name="customer_name" required minlength="2" maxlength="160" placeholder="Customer or contact name"></label>'
      +'<label>Product / service category *<select name="product_code" required><option value="sme_os_setup">SME Business OS setup</option><option value="digital_academy">Digital Academy</option><option value="security_service">Bug fixing / Security Desk</option><option value="custom_software">Custom software project</option><option value="digital_download">Digital download / toolkit</option><option value="other">Other service</option></select></label>'
      +'<label class="full">Product or service name *<input name="product_name" required maxlength="180" placeholder="Example: SME Business OS — Starter setup"></label>'
      +'<label>Amount due *<input name="amount_due" type="number" min="0.01" step="0.01" required></label>'
      +'<label>Currency<select name="currency_code"><option value="SLE">SLE · Sierra Leone leones</option><option value="USD">USD · US dollars</option></select></label>'
      +'<label>Email<input name="customer_email" type="email" maxlength="254"></label><label>Phone / WhatsApp<input name="customer_phone" maxlength="40"></label>'
      +'<label>Organisation<input name="organisation" maxlength="160"></label>'
      +'<label>Link to website enquiry<select name="enquiry_id"><option value="">No linked enquiry</option>'+enquiryOptions+'</select></label>'
      +'<label>Payment / quotation due date<input name="due_at" type="date"></label>'
      +'<label class="full">Description / scope<textarea name="description" maxlength="4000" placeholder="Agreed features, deliverables, setup or support details"></textarea></label>'
      +'<label class="full">Private owner notes<textarea name="notes" maxlength="4000" placeholder="Internal notes, follow-up or agreement reference"></textarea></label>'
      +'<button type="submit" class="btn primary">Create order</button><small class="full" id="kltCommercialOrderStatus" role="status"></small></form></section>'
      +'<section class="klt-commercial-card"><h4>Pending one-off payment verification</h4>'+pendingHtml+'</section></div>'
      +'<section class="klt-commercial-card" style="margin-top:12px"><h4>Website orders and payment history ('+orders.length+')</h4><div class="klt-commercial-list">'+ordersHtml+'</div></section>'
      +'<section class="klt-commercial-card" style="margin-top:12px"><h4>Financial intelligence · last 12 months</h4>'
      +'<div class="klt-commercial-metrics">'
      +'<div class="klt-commercial-metric"><small>Verified one-off revenue · SLE</small><strong>'+money(finance.verified_one_off_revenue?.SLE||0,'SLE')+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Verified one-off revenue · USD</small><strong>'+money(finance.verified_one_off_revenue?.USD||0,'USD')+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Estimated subscription MRR · SLE</small><strong>'+money(finance.estimated_mrr?.SLE||0,'SLE')+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Estimated subscription MRR · USD</small><strong>'+money(finance.estimated_mrr?.USD||0,'USD')+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Outstanding balances · SLE</small><strong>'+money(finance.outstanding_balances?.SLE||0,'SLE')+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Outstanding balances · USD</small><strong>'+money(finance.outstanding_balances?.USD||0,'USD')+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Active paid subscriptions</small><strong>'+Number(finance.active_subscriptions||0)+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Trials · grace periods</small><strong>'+Number(finance.trial_subscriptions||0)+' · '+Number(finance.grace_period_subscriptions||0)+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Customers · repeat customers</small><strong>'+Number(finance.customer_count||0)+' · '+Number(finance.repeat_customers||0)+'</strong></div></div>'
      +'<p class="klt-commercial-note">One-off revenue includes only verified payments. Subscription MRR is an estimate normalised monthly; annual plans are divided by 12. SLE and USD are shown separately, without currency conversion. The platform owner workspace is excluded from recurring subscription revenue.</p>'
      +(Array.isArray(finance.monthly_verified_revenue)&&finance.monthly_verified_revenue.length?'<div class="klt-commercial-table-wrap"><table><thead><tr><th>Month</th><th>Verified SLE</th><th>Verified USD</th></tr></thead><tbody>'+finance.monthly_verified_revenue.map(m=>'<tr><td>'+esc(m.month)+'</td><td>'+money(m.SLE,'SLE')+'</td><td>'+money(m.USD,'USD')+'</td></tr>').join('')+'</tbody></table></div>':'')
      +'</section>'
      +'<section class="klt-commercial-card" style="margin-top:12px"><h4>Notification delivery operations · last 30 days</h4>'
      +'<div class="klt-commercial-metrics">'
      +'<div class="klt-commercial-metric"><small>Queued</small><strong>'+Number(notificationSummary.queued||0)+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Sending</small><strong>'+Number(notificationSummary.sending||0)+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Provider accepted</small><strong>'+Number(notificationSummary.accepted||0)+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Delivered (provider status)</small><strong>'+Number(notificationSummary.delivered||0)+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Blocked</small><strong>'+Number(notificationSummary.blocked||0)+'</strong></div>'
      +'<div class="klt-commercial-metric"><small>Failed</small><strong>'+Number(notificationSummary.failed||0)+'</strong></div></div>'
      +'<div class="klt-commercial-note">Email, SMS and WhatsApp are sent only when the recipient has enabled that channel and recorded consent. “Provider accepted” is not the same as confirmed delivery. The dispatcher retries temporary failures; missing provider configuration is marked blocked.</div>'
      +(Array.isArray(notificationSummary.channels)&&notificationSummary.channels.length?'<div class="klt-commercial-table-wrap"><table><thead><tr><th>Channel</th><th>Queued</th><th>Sent</th><th>Blocked</th><th>Failed</th><th>Delivered</th></tr></thead><tbody>'+notificationSummary.channels.map(x=>'<tr><td>'+esc(x.channel)+'</td><td>'+Number(x.queued||0)+'</td><td>'+Number(x.sent||0)+'</td><td>'+Number(x.blocked||0)+'</td><td>'+Number(x.failed||0)+'</td><td>'+Number(x.delivered||0)+'</td></tr>').join('')+'</tbody></table></div>':'<div class="klt-commercial-empty">No external notifications have been queued during this period.</div>')
      +'</section>'
      +'<div class="klt-commercial-grid"><section class="klt-commercial-card"><h4>SME Business OS subscriptions and expiry</h4><div class="klt-commercial-list">'+subscriptionsHtml+'</div></section>'
      +'<section class="klt-commercial-card"><h4>Digital Academy enrolments and fee verification</h4><div class="klt-commercial-list">'+academyHtml+'</div><p class="klt-commercial-note">Academy activation follows manual transaction-reference verification.</p></section></div>'
      +'<section class="klt-commercial-card" style="margin-top:12px"><h4>SLFA Match Operations product licences</h4>'+licencesHtml+'<p class="klt-commercial-note">Licence changes use the existing developer-only SLFA Match Operations licensing function.</p></section>';

    const orderForm=host.querySelector('#kltCommercialOrderForm');
    if(orderForm)orderForm.onsubmit=async event=>{
      event.preventDefault();
      const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),status=form.querySelector('#kltCommercialOrderStatus');
      const data=new FormData(form),due=String(data.get('due_at')||''),amount=Number(data.get('amount_due'));
      if(!Number.isFinite(amount)||amount<=0){status.textContent='Enter a valid amount greater than zero.';return;}
      button.disabled=true;status.textContent='Creating order securely…';
      const {data:created,error}=await sb.rpc('create_website_sales_order',{
        p_customer_name:String(data.get('customer_name')||'').trim(),
        p_product_code:String(data.get('product_code')||''),
        p_product_name:String(data.get('product_name')||'').trim(),
        p_amount_due:amount,p_currency_code:String(data.get('currency_code')||'SLE'),
        p_customer_email:String(data.get('customer_email')||'').trim()||null,
        p_customer_phone:String(data.get('customer_phone')||'').trim()||null,
        p_organisation:String(data.get('organisation')||'').trim()||null,
        p_description:String(data.get('description')||'').trim(),
        p_enquiry_id:String(data.get('enquiry_id')||'')||null,p_business_id:null,
        p_due_at:due?new Date(due+'T23:59:00').toISOString():null,
        p_notes:String(data.get('notes')||'').trim()
      });
      if(error){status.textContent='Order creation failed: '+error.message;button.disabled=false;return;}
      toast('Order '+(created?.order_number||'')+' created.');
      await renderKltCommercialOperations(sb);
    };

    host.querySelectorAll('[data-klt-add-milestone]').forEach(form=>form.onsubmit=async event=>{
      event.preventDefault();
      const data=new FormData(form),button=form.querySelector('button[type="submit"]'),status=form.querySelector('[data-klt-milestone-status]');
      const due=String(data.get('due_at')||'');
      button.disabled=true;status.textContent='Saving milestone…';
      const {error}=await sb.rpc('set_website_sales_delivery_milestone',{
        p_order_id:form.dataset.kltAddMilestone,
        p_title:String(data.get('title')||'').trim(),
        p_description:String(data.get('description')||'').trim(),
        p_status:String(data.get('status')||'pending'),
        p_due_at:due?new Date(due+'T23:59:00').toISOString():null,
        p_customer_visible:data.get('customer_visible')==='on',
        p_sort_order:10,
        p_milestone_id:null
      });
      if(error){status.textContent='Milestone was not saved: '+error.message;button.disabled=false;return;}
      toast('Delivery milestone saved.');
      await renderKltCommercialOperations(sb);
    });

    host.querySelectorAll('[data-klt-save-milestone]').forEach(form=>form.onsubmit=async event=>{
      event.preventDefault();
      const data=new FormData(form),button=form.querySelector('button[type="submit"]');
      const milestone=milestones.find(m=>m.id===form.dataset.milestoneId);
      if(!milestone)return;
      button.disabled=true;
      const {error}=await sb.rpc('set_website_sales_delivery_milestone',{
        p_order_id:form.dataset.kltSaveMilestone,p_title:milestone.title,
        p_description:milestone.description,p_status:String(data.get('status')||'pending'),
        p_due_at:milestone.due_at,p_customer_visible:milestone.customer_visible,
        p_sort_order:milestone.sort_order,p_milestone_id:milestone.id
      });
      if(error){toast('Milestone update failed: '+error.message);button.disabled=false;return;}
      toast('Milestone progress updated.');
      await renderKltCommercialOperations(sb);
    });

    host.querySelectorAll('[data-klt-confirm-sales-quote]').forEach(form=>form.onsubmit=async event=>{
      event.preventDefault();
      const data=new FormData(form),button=form.querySelector('button[type="submit"]'),status=form.querySelector('[data-klt-quote-status]');
      const amount=Number(data.get('amount_due'));
      if(!Number.isFinite(amount)||amount<=0){status.textContent='Enter a valid quoted amount.';return;}
      button.disabled=true;status.textContent='Confirming quote…';
      const {error}=await sb.rpc('confirm_customer_website_sales_quote',{
        p_order_id:form.dataset.kltConfirmSalesQuote,p_amount_due:amount,
        p_notes:String(data.get('notes')||'').trim(),
        p_due_at:String(data.get('due_at')||'')?new Date(String(data.get('due_at'))+'T23:59:00').toISOString():null
      });
      if(error){status.textContent='Quote was not confirmed: '+error.message;button.disabled=false;return;}
      toast('Customer quote confirmed. The customer can now pay from the checkout portal.');
      await renderKltCommercialOperations(sb);
    });

    host.querySelectorAll('[data-klt-record-sales-payment]').forEach(form=>form.onsubmit=async event=>{
      event.preventDefault();
      const data=new FormData(form),button=form.querySelector('button[type="submit"]'),status=form.querySelector('[data-klt-payment-status]');
      const amount=Number(data.get('amount'));
      if(!Number.isFinite(amount)||amount<=0){status.textContent='Enter a valid amount.';return;}
      button.disabled=true;status.textContent='Saving payment reference…';
      const {error}=await sb.rpc('record_website_sales_payment',{
        p_order_id:form.dataset.kltRecordSalesPayment,p_provider:String(data.get('provider')||'Orange Money'),
        p_transaction_reference:String(data.get('transaction_reference')||'').trim(),p_amount:amount,
        p_currency_code:String(form.dataset.orderCurrency||'SLE'),
        p_payer_name:String(data.get('payer_name')||'').trim(),
        p_payer_phone:String(data.get('payer_phone')||'').trim(),
        p_receipt_note:String(data.get('receipt_note')||'').trim()
      });
      if(error){status.textContent='Payment reference could not be saved: '+error.message;button.disabled=false;return;}
      toast('Payment reference saved as pending verification.');
      await renderKltCommercialOperations(sb);
    });

    host.querySelectorAll('[data-klt-review-sales-payment]').forEach(button=>button.onclick=async()=>{
      const approve=button.dataset.approve==='true';
      const notes=prompt(approve?'Optional payment verification note:':'Reason for rejecting this payment (required):','');
      if(notes===null)return;if(!approve&&!notes.trim()){toast('A rejection reason is required.');return;}
      button.disabled=true;
      const {error}=await sb.rpc('review_website_sales_payment',{
        p_payment_id:button.dataset.kltReviewSalesPayment,p_approve:approve,p_notes:notes
      });
      if(error){toast('Payment review failed: '+error.message);button.disabled=false;return;}
      toast(approve?'Payment verified and order balance updated.':'Payment rejected.');
      await renderKltCommercialOperations(sb);
    });

    host.querySelectorAll('[data-klt-save-order-status]').forEach(button=>button.onclick=async()=>{
      const card=button.closest('[data-klt-sales-order]');
      const status=card?.querySelector('[data-klt-order-status]')?.value;
      if(!status)return;
      const note=prompt('Optional order-status note:','');if(note===null)return;
      button.disabled=true;
      const {error}=await sb.rpc('set_website_sales_order_status',{
        p_order_id:button.dataset.kltSaveOrderStatus,p_status:status,p_notes:note
      });
      if(error){toast('Order status was not changed: '+error.message);button.disabled=false;return;}
      toast('Order status updated.');await renderKltCommercialOperations(sb);
    });

    host.querySelectorAll('[data-klt-academy-review]').forEach(button=>button.onclick=async()=>{
      const approve=button.dataset.approve==='true';
      const notes=prompt(approve?'Optional Academy payment verification note:':'Reason for returning the payment reference (required):','');
      if(notes===null)return;if(!approve&&!notes.trim()){toast('A rejection reason is required.');return;}
      button.disabled=true;
      const {error}=await sb.rpc('review_academy_course_enrollment',{
        p_enrollment_id:button.dataset.kltAcademyReview,p_approve:approve,p_notes:notes
      });
      if(error){toast('Academy review failed: '+error.message);button.disabled=false;return;}
      toast(approve?'Academy payment verified; course access activated.':'Academy payment returned for correction.');
      await renderKltCommercialOperations(sb);
    });

    host.querySelectorAll('[data-klt-manage-license]').forEach(button=>button.onclick=async()=>{
      const licence=licences.find(x=>x.business_id===button.dataset.kltManageLicense);
      if(!licence)return;
      const status=prompt('Licence status: pending_activation, active, suspended or expired',licence.status);
      if(status===null)return;
      const starts=prompt('Licence start date (YYYY-MM-DD; blank means no start limit)',licence.starts_on||'');
      if(starts===null)return;
      const expiry=prompt('Licence expiry date (YYYY-MM-DD; blank means no expiry)',licence.valid_until||'');
      if(expiry===null)return;
      const pkg=prompt('Package name',licence.package_name||'Association Operations');
      if(pkg===null)return;
      const seats=Number(prompt('Seat limit (1–50000)',String(licence.seat_limit||250)));
      if(!Number.isInteger(seats)||seats<1||seats>50000){toast('Enter a valid seat limit.');return;}
      const agreement=prompt('Agreement reference',licence.agreement_reference||'');
      if(agreement===null)return;
      const notes=prompt('Licence notes',licence.notes||'');
      if(notes===null)return;
      button.disabled=true;
      const {error}=await sb.rpc('slfa_match_ops_set_license',{
        p_business_id:licence.business_id,p_status:status.trim().toLowerCase(),
        p_starts_on:starts.trim()||null,p_valid_until:expiry.trim()||null,
        p_package_name:pkg,p_seat_limit:seats,p_agreement_reference:agreement,p_notes:notes
      });
      if(error){toast('Licence update failed: '+error.message);button.disabled=false;return;}
      toast('SLFA Match Operations licence updated.');
      await renderKltCommercialOperations(sb);
    });

    const refresh=host.querySelector('#kltCommercialRefresh');
    if(refresh)refresh.onclick=()=>renderKltCommercialOperations(sb);
    const loadErrors=[
      ordersResult.error?'Website orders: '+ordersResult.error.message:'',
      paymentsResult.error?'Payment records: '+paymentsResult.error.message:'',
      enquiriesResult.error?'Website enquiries: '+enquiriesResult.error.message:'',
      financeResult?.error?'Financial intelligence: '+financeResult.error.message:'',
      milestonesResult?.error?'Delivery milestones: '+milestonesResult.error.message:'',
      notificationSummaryResult?.error?'Notification delivery: '+notificationSummaryResult.error.message:''
    ].filter(Boolean);
    if(loadErrors.length){
      const note=document.createElement('p');note.className='klt-commercial-note';note.textContent=loadErrors.join(' · ');host.appendChild(note);
    }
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
    </div>
    <div id="wlCommercialOperations"></div>`;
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
    await renderKltCommercialOperations(sb);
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
