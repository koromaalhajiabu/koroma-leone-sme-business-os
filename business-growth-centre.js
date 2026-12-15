/* Koroma Leone Tech — Business Growth & Retention Centre.
   Additive dashboard enhancement: reads tenant-scoped data and links to existing workflows.
   It does not change subscription enforcement, payment approval, or tenant permissions. */
(() => {
  'use strict';
  if (window.KoromaGrowthCentre) return;

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[ch]));
  const cloud = () => window.whiteLionCloud;
  const client = () => cloud()?.getClient?.() || null;
  const business = () => cloud()?.getActiveBusiness?.() || null;
  let observer = null;
  let mountTimer = null;
  let requestToken = 0;

  const style = document.createElement('style');
  style.textContent = `
    #klGrowthCentre{margin:0 0 18px;padding:clamp(17px,2.2vw,25px);border:1px solid #dce9e0;border-radius:20px;background:linear-gradient(135deg,#f8fcf9 0%,#fff 58%,#f1f8f3 100%);box-shadow:0 14px 38px rgba(12,54,31,.07);color:#1c3528}
    #klGrowthCentre *{box-sizing:border-box}
    #klGrowthCentre .klgc-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;margin-bottom:18px}
    #klGrowthCentre .klgc-kicker{font-size:9px;font-weight:900;letter-spacing:1.7px;color:#087a43;text-transform:uppercase}
    #klGrowthCentre h2{margin:5px 0 5px;font-size:clamp(19px,2.1vw,25px);letter-spacing:-.45px;color:#153d29}
    #klGrowthCentre .klgc-sub{margin:0;color:#6c7d71;font-size:11px;line-height:1.65;max-width:640px}
    #klGrowthCentre .klgc-plan{flex:0 0 auto;padding:8px 11px;border:1px solid #cfe5d6;border-radius:11px;background:#fff;color:#17643d;font-size:10px;font-weight:850}
    #klGrowthCentre .klgc-grid{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(265px,.88fr);gap:14px}
    #klGrowthCentre .klgc-panel{min-width:0;padding:15px;border:1px solid #e2ece5;border-radius:15px;background:rgba(255,255,255,.88)}
    #klGrowthCentre .klgc-panel h3{margin:0 0 5px;font-size:13px;color:#1d3b2b}
    #klGrowthCentre .klgc-muted{color:#7a897f;font-size:10px;line-height:1.55}
    #klGrowthCentre .klgc-progress-head{display:flex;justify-content:space-between;gap:10px;align-items:center;margin:13px 0 7px;font-size:10px;color:#617468}
    #klGrowthCentre .klgc-progress{height:7px;border-radius:20px;background:#edf3ee;overflow:hidden}
    #klGrowthCentre .klgc-progress span{display:block;height:100%;border-radius:20px;background:linear-gradient(90deg,#087a43,#32a95f);transition:width .25s ease}
    #klGrowthCentre .klgc-steps{display:grid;gap:7px;margin-top:13px}
    #klGrowthCentre .klgc-step{display:grid;grid-template-columns:22px minmax(0,1fr) auto;align-items:center;gap:9px;padding:9px 10px;border:1px solid #edf1ed;border-radius:10px;background:#fff}
    #klGrowthCentre .klgc-check{width:20px;height:20px;display:grid;place-items:center;border-radius:50%;background:#eef3ef;color:#8a9b8f;font-size:11px;font-weight:900}
    #klGrowthCentre .klgc-step.done .klgc-check{background:#e3f5e9;color:#087a43}
    #klGrowthCentre .klgc-step b{display:block;color:#294536;font-size:10px}
    #klGrowthCentre .klgc-step small{display:block;margin-top:2px;color:#819086;font-size:9px;line-height:1.45}
    #klGrowthCentre .klgc-step button{border:0;background:transparent;color:#087a43;font-size:9px;font-weight:850;cursor:pointer;padding:5px}
    #klGrowthCentre .klgc-usage{display:grid;gap:12px;margin-top:13px}
    #klGrowthCentre .klgc-usage-row{display:grid;gap:6px}
    #klGrowthCentre .klgc-usage-label{display:flex;justify-content:space-between;gap:10px;color:#52685a;font-size:10px}
    #klGrowthCentre .klgc-usage-label b{color:#1e4931}
    #klGrowthCentre .klgc-meter{height:7px;border-radius:20px;background:#eef3ef;overflow:hidden}
    #klGrowthCentre .klgc-meter span{display:block;height:100%;border-radius:20px;background:#239458}
    #klGrowthCentre .klgc-status{margin-top:14px;padding:11px 12px;border:1px solid #e2ece5;border-radius:11px;background:#f8fcf9;color:#52685a;font-size:10px;line-height:1.6}
    #klGrowthCentre .klgc-status strong{color:#1d5033}
    #klGrowthCentre .klgc-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:13px}
    #klGrowthCentre .klgc-actions button{border:1px solid #d8e6dc;border-radius:9px;padding:8px 10px;background:#fff;color:#1b6540;font-size:10px;font-weight:800;cursor:pointer}
    #klGrowthCentre .klgc-actions button.primary{background:linear-gradient(135deg,#087a43,#075b35);border-color:#075b35;color:#fff}
    #klGrowthCentre .klgc-foot{margin-top:13px;color:#829087;font-size:9px;line-height:1.55}
    #klGrowthCentre .klgc-loading{padding:18px;color:#718078;font-size:11px}
    @media(max-width:760px){#klGrowthCentre .klgc-grid{grid-template-columns:1fr}#klGrowthCentre .klgc-head{flex-direction:column}#klGrowthCentre .klgc-plan{align-self:flex-start}#klGrowthCentre .klgc-panel{padding:13px}}
    @media(prefers-reduced-motion:reduce){#klGrowthCentre .klgc-progress span{transition:none}}
    html[data-theme="dark"] #klGrowthCentre{background:linear-gradient(135deg,#14271f,#182a22);border-color:#315443;color:#e7f2e9}
    html[data-theme="dark"] #klGrowthCentre h2,html[data-theme="dark"] #klGrowthCentre .klgc-panel h3,html[data-theme="dark"] #klGrowthCentre .klgc-step b,html[data-theme="dark"] #klGrowthCentre .klgc-usage-label b{color:#d9f2e0}
    html[data-theme="dark"] #klGrowthCentre .klgc-panel,html[data-theme="dark"] #klGrowthCentre .klgc-step,html[data-theme="dark"] #klGrowthCentre .klgc-plan,html[data-theme="dark"] #klGrowthCentre .klgc-actions button{background:#1d3328;border-color:#345444;color:#dcece0}
    html[data-theme="dark"] #klGrowthCentre .klgc-muted,html[data-theme="dark"] #klGrowthCentre .klgc-sub,html[data-theme="dark"] #klGrowthCentre .klgc-foot{color:#9ab0a0}
    html[data-theme="dark"] #klGrowthCentre .klgc-status{background:#20392c;border-color:#3a5a46;color:#bed3c4}
  `;
  document.head.appendChild(style);

  async function countRows(sb, table, businessId, extra) {
    let query = sb.from(table).select('id', { count:'exact', head:true }).eq('business_id', businessId);
    (extra || []).forEach(([method, column, value]) => { query = query[method](column, value); });
    const result = await query;
    if (result.error) return null;
    return Number(result.count || 0);
  }

  async function loadSnapshot(b) {
    const sb = client();
    if (!sb || !b?.id) throw new Error('Workspace data is not ready.');
    const [profileRes, subRes, branches, members, products, sales, customers, modulesRes] = await Promise.all([
      sb.from('businesses').select('contact_email,contact_phone,address,website,logo_path').eq('id', b.id).maybeSingle(),
      sb.from('business_subscriptions').select('plan_code,status,current_period_end,trial_ends_at,grace_until,subscription_exempt').eq('business_id', b.id).maybeSingle(),
      countRows(sb,'branches',b.id,[['eq','is_active',true]]),
      countRows(sb,'business_members',b.id,[['eq','is_active',true]]),
      countRows(sb,'products',b.id,[['eq','is_active',true],['is','deleted_at',null]]),
      countRows(sb,'sales',b.id,[]),
      countRows(sb,'customers',b.id,[['is','deleted_at',null]]),
      sb.from('business_industry_modules').select('module_key').eq('business_id',b.id).eq('is_enabled',true)
    ]);
    const sub = subRes.error ? null : subRes.data;
    let plan = null;
    if (sub?.plan_code) {
      const planRes = await sb.from('subscription_plans').select('name,max_users,max_branches').eq('code',sub.plan_code).maybeSingle();
      if (!planRes.error) plan = planRes.data;
    }
    return {
      profile: profileRes.error ? (b || {}) : (profileRes.data || b || {}),
      subscription: sub,
      plan: plan || { name:sub?.plan_code || 'Existing workspace', max_users:2, max_branches:1 },
      branches, members, products, sales, customers,
      modules: modulesRes.error ? [] : (modulesRes.data || []).map(row => row.module_key)
    };
  }

  function route(page) {
    if (typeof window.setPage === 'function') window.setPage(page);
  }
  function meter(label, value, limit) {
    if (value === null || value === undefined) {
      return '<div class="klgc-usage-row"><div class="klgc-usage-label"><span>'+label+'</span><b>Unavailable</b></div><div class="klgc-meter"><span style="width:0%"></span></div></div>';
    }
    const max = Math.max(1, Number(limit || 1));
    const pct = Math.min(100, Math.round((Number(value) / max) * 100));
    return '<div class="klgc-usage-row"><div class="klgc-usage-label"><span>'+label+'</span><b>'+Number(value)+' / '+max+'</b></div><div class="klgc-meter"><span style="width:'+pct+'%"></span></div></div>';
  }
  function renewalText(sub) {
    if (!sub) return 'No subscription record is attached. Existing workspace access is preserved; open Plans & Billing to review available plans.';
    if (sub.subscription_exempt) return 'Platform owner entitlement: lifetime exemption is active for this workspace.';
    const end = sub.status === 'trial' ? sub.trial_ends_at : (sub.status === 'grace_period' ? sub.grace_until : sub.current_period_end);
    if (!end) return 'Subscription status: '+String(sub.status || 'unknown').replaceAll('_',' ')+'.';
    const days = Math.ceil((new Date(end).getTime() - Date.now()) / 86400000);
    if (sub.status === 'expired' || days < 0) return 'Subscription access has expired. Review Plans & Billing to restore service after payment verification.';
    if (sub.status === 'grace_period') return 'Grace period: '+Math.max(0,days)+' day(s) remain. Renew through the existing invoice and manual verification process.';
    if (sub.status === 'trial') return 'Trial: '+Math.max(0,days)+' day(s) remain before renewal is required.';
    return 'Next renewal: '+Math.max(0,days)+' day(s) remaining.';
  }
  function primaryToolFor(b, modules) {
    const enabled = new Set(modules || []);
    const industry = String(b?.industry || '').toLowerCase();
    const options = [
      {test:/municipal|council|local government/,key:'municipal_revenue',page:'municipal-revenue',label:'Municipal Revenue Collector',special:true},
      {test:/school|primary|secondary education/,key:'school',page:'school',label:'School Management',special:true},
      {test:/university|college|tertiary|campus/,key:'campus',page:'campus',label:'Campus Management',special:true},
      {test:/healthcare|hospital|clinic|medical/,key:'hospital',page:'hospital',label:'Hospital Management',special:true},
      {test:/football|sports|sport association/,key:'sports_league',page:'football-platform-hub',label:'Football & Player Platform',special:true},
      {test:/travel|tourism|visa/,key:'travel_agency',page:'travel',label:'Travel Operations',special:true},
      {test:/photo|video|media studio/,key:'photo_studio',page:'photo-studio',label:'Professional Photo Studio',special:true}
    ];
    const industryMatch = options.find(option => option.test.test(industry) && enabled.has(option.key));
    if (industryMatch) return industryMatch;
    const fallback = [
      {key:'sales_pos',page:'sales',label:'Sales & POS'},
      {key:'inventory',page:'inventory',label:'Inventory Management'},
      {key:'school',page:'school',label:'School Management'},
      {key:'campus',page:'campus',label:'Campus Management'},
      {key:'hospital',page:'hospital',label:'Hospital Management'},
      {key:'municipal_revenue',page:'municipal-revenue',label:'Municipal Revenue Collector'},
      {key:'sports_league',page:'football-platform-hub',label:'Football & Player Platform'},
      {key:'travel_agency',page:'travel',label:'Travel Operations'},
      {key:'photo_studio',page:'photo-studio',label:'Professional Photo Studio'}
    ].find(option => enabled.has(option.key));
    return fallback ? {...fallback,special:!['sales_pos','inventory'].includes(fallback.key)} : {page:'documents',label:'Business Documents',special:false};
  }

  function render(host, b, data) {
    const profile = data.profile || {};
    const profileDone = Boolean(profile.contact_email && profile.contact_phone && profile.address);
    const mainTool = primaryToolFor(b,data.modules);
    const commerceWorkspace = !mainTool.special && (data.modules || []).some(key => ['sales_pos','inventory','online_store'].includes(key));
    const steps = commerceWorkspace ? [
      {done:profileDone,title:'Complete your business profile',desc:'Add a contact email, phone number and business address.',page:'settings',action:'Open profile'},
      {done:Number(data.products)>0,title:'Add your first products or services',desc:'Create a catalogue so your team can record stock and sales.',page:'products',action:'Open catalogue'},
      {done:Number(data.sales)>0,title:'Record your first sale',desc:'Use Sales & POS to start recording business activity.',page:'sales',action:'Open Sales & POS'},
      {done:Number(data.customers)>0,title:'Build your customer list',desc:'Save customer details and manage repeat business.',page:'customers',action:'Open customers'},
      {done:Number(data.members)>1,title:'Invite a team member',desc:'Give staff the role and branch access they need.',page:'settings',action:'Manage team',optional:true}
    ] : [
      {done:profileDone,title:'Complete your workspace profile',desc:'Confirm the official contact email, phone number and address.',page:'settings',action:'Open profile'},
      {done:Number(data.members)>1,title:'Invite your authorised team',desc:'Add staff only when they need access, then assign the appropriate role and branch.',page:'settings',action:'Manage team',optional:true}
    ];
    const complete = steps.filter(s=>s.done).length;
    const pct = Math.round((complete / steps.length) * 100);
    const sub = data.subscription;
    const planName = data.plan?.name || sub?.plan_code || 'Existing workspace';
    const maxUsers = Number(data.plan?.max_users || 2);
    const maxBranches = Number(data.plan?.max_branches || 1);
    const memberCount = data.members;
    const branchCount = data.branches;
    const fullSeats = memberCount !== null && memberCount >= maxUsers;
    const fullBranches = branchCount !== null && branchCount >= maxBranches;
    const status = sub?.status ? String(sub.status).replaceAll('_',' ') : (sub ? 'recorded' : 'legacy');
    const renewal = renewalText(sub);
    let next = 'Your workspace is ready for the next operating step.';
    if (!profileDone) next = 'Start by completing your business contact details.';
    else if (commerceWorkspace && !Number(data.products)) next = 'Add your first products or services before recording sales.';
    else if (commerceWorkspace && !Number(data.sales)) next = 'Your catalogue is ready. Record the first sale to activate the sales workflow.';
    else if (!commerceWorkspace && Number(data.members)<=1) next = 'Your main workspace tool is ready. Add authorised colleagues when your operation needs more staff access.';
    else if (fullSeats || fullBranches) next = 'You are at a plan capacity limit. Review the next plan before adding more people or locations.';

    host.innerHTML = `
      <div class="klgc-head">
        <div><div class="klgc-kicker">Koroma Leone Tech · Growth &amp; Retention</div><h2>Business Growth Centre</h2><p class="klgc-sub">A practical view of workspace setup, operating capacity and the next steps that help your business grow.</p></div>
        <span class="klgc-plan">${esc(planName)} · ${esc(status)}</span>
      </div>
      <div class="klgc-grid">
        <section class="klgc-panel">
          <h3>Workspace launch checklist</h3><div class="klgc-muted">Progress is calculated from your workspace records. Day 1, Day 3 and Day 7 setup check-ins appear in Alerts only; this checklist does not send email, SMS or WhatsApp.</div>
          <div class="klgc-progress-head"><span>Setup progress</span><b>${complete} of ${steps.length} complete · ${pct}%</b></div>
          <div class="klgc-progress"><span style="width:${pct}%"></span></div>
          <div class="klgc-steps">${steps.map(s=>'<div class="klgc-step '+(s.done?'done':'')+'"><span class="klgc-check">'+(s.done?'✓':'·')+'</span><div><b>'+esc(s.title)+(s.optional?' · Optional':'')+'</b><small>'+esc(s.desc)+'</small></div><button type="button" data-growth-page="'+esc(s.page)+'">'+esc(s.done?'Review':s.action)+'</button></div>').join('')}</div>
        </section>
        <section class="klgc-panel">
          <h3>Expansion capacity</h3><div class="klgc-muted">Your plan limits are checked against the live subscription record.</div>
          <div class="klgc-usage">${meter('Active team seats',memberCount,maxUsers)}${meter('Active branches',branchCount,maxBranches)}</div>
          <div class="klgc-status"><strong>Retention status</strong><br>${esc(renewal)}</div>
          <div class="klgc-actions">
            <button class="primary" type="button" data-growth-page="billing">Compare plans &amp; upgrade</button>
            <button type="button" data-growth-page="${esc(mainTool.page)}">Open ${esc(mainTool.label)}</button>
            <button type="button" data-growth-action="notifications">View reminders</button>
            <button type="button" data-growth-page="reports-centre">Open analytics</button>
            <button type="button" data-growth-page="platform-referrals">Refer &amp; Earn</button>
          </div>
          <div class="klgc-foot">Payments remain manually verified by the platform administrator. This panel does not charge accounts or change workspace access. Branch and seat limits remain enforced by Supabase.</div>
        </section>
      </div>
      <div class="klgc-foot">${esc(next)} Cloud activity, invoices and branch/member permissions continue using the existing tenant-scoped workflows.</div>
    `;
  }

  async function mount() {
    const view = document.getElementById('view');
    if (!view) return;
    const activeNav = document.querySelector('#nav [data-page].active');
    if (activeNav?.dataset.page !== 'dashboard') {
      view.querySelector('#klGrowthCentre')?.remove();
      return;
    }
    const b = business();
    if (!b?.id) return;
    let host = view.querySelector('#klGrowthCentre');
    if (host?.dataset.businessId === b.id) return;
    if (host) host.remove();
    view.insertAdjacentHTML('afterbegin','<section id="klGrowthCentre" class="panel" data-business-id="'+esc(b.id)+'"><div class="klgc-loading">Loading workspace growth indicators…</div></section>');
    host = view.querySelector('#klGrowthCentre');
    const token = ++requestToken;
    try {
      const snapshot = await loadSnapshot(b);
      if (token !== requestToken || !host?.isConnected || business()?.id !== b.id) return;
      render(host,b,snapshot);
    } catch (error) {
      if (token !== requestToken || !host?.isConnected) return;
      host.innerHTML = '<div class="klgc-loading">Growth indicators could not be loaded. Your existing workspace tools remain available.</div>';
    }
  }

  function scheduleMount() {
    clearTimeout(mountTimer);
    mountTimer = setTimeout(mount, 100);
  }
  document.addEventListener('click', event => {
    const pageButton = event.target?.closest?.('[data-growth-page]');
    if (pageButton) {
      event.preventDefault();
      route(pageButton.getAttribute('data-growth-page'));
      return;
    }
    const actionButton = event.target?.closest?.('[data-growth-action="notifications"]');
    if (actionButton) {
      event.preventDefault();
      const notificationButton = document.getElementById('klNotificationButton');
      if (notificationButton) notificationButton.click();
      else route('billing');
    }
  });
  window.addEventListener('whiteLionCloudReady',scheduleMount);
  window.addEventListener('whiteLionActiveBusinessChanged',scheduleMount);
  window.addEventListener('whiteLionWorkspaceChanged',scheduleMount);
  window.addEventListener('whiteLionBusinessChanged',scheduleMount);
  const view = document.getElementById('view');
  if (view && typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(scheduleMount);
    observer.observe(view,{childList:true,subtree:false});
  }
  window.KoromaGrowthCentre = { refresh:scheduleMount };
  scheduleMount();
})();
