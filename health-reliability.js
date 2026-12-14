/* Koroma Leone Tech — owner-only, read-only Business Health & Reliability Centre. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const BACKUP_PATH = '.github/workflows/supabase-backup.yml';
  const API_BASE = 'https://api.github.com/repos/koromaalhajiabu/koroma-leone-sme-business-os';
  const LAST_CONFIRMED_BACKUP = {
    id: 47679828240,
    run_number: 50,
    conclusion: 'success',
    created_at: '2026-12-06T17:33:27Z',
    html_url: 'https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/actions/runs/47679828240',
    artifact: {
      id: 16000755743,
      name: 'koroma-leone-supabase-backup-47679828240',
      size_in_bytes: 2163052,
      expires_at: '2027-03-06T17:33:28Z',
      digest: 'sha256:512e8153c1c3e3706df517500f968beab38a74860e097da82b659b69ee37449b'
    },
    previousFailure: {
      run_number: 48,
      created_at: '2026-12-06T10:42:50Z',
      reason: 'A temporary DNS resolution failure stopped the export before Storage backup and artifact creation. The later run #50 completed successfully.'
    },
    exportSummary: 'REST data export and Auth metadata completed; 13 Storage buckets and 8 Storage objects were included.'
  };
  const state = {allowed:false,developer:false,owner:false,business:null,client:null,session:null,findings:[],busy:false,backup:null,recycleItems:[],recycleLoading:false};
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const timeLabel = value => {
    if (!value) return 'Not recorded';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
  };
  const statusLabel = status => status === 'pass' ? 'PASS' : status === 'warn' ? 'ATTENTION' : status === 'fail' ? 'FAILED' : 'NOT VERIFIED';
  const statusClass = status => status === 'pass' ? 'ok' : status === 'warn' ? 'warn' : status === 'fail' ? 'bad' : 'neutral';
  function addFinding(section, label, status, detail) {
    state.findings.push({section,label,status,detail:String(detail || '')});
  }
  function setCard(id, title, status, detail, meta) {
    const host = $(id);
    if (!host) return;
    host.innerHTML = '<div class="hr-card-head"><b>' + esc(title) + '</b><span class="hr-state ' + statusClass(status) + '">' + statusLabel(status) + '</span></div><p>' + esc(detail) + '</p>' + (meta ? '<small>' + esc(meta) + '</small>' : '');
  }
  function renderShell() {
    const view = $('view');
    if (!view) return;
    view.innerHTML =
      '<section id="wlHealthPage">' +
        '<header class="hr-hero"><div><div class="hr-eyebrow">KOROMA LEONE TECH · GOVERNANCE &amp; PLATFORM ASSURANCE</div><h1>Platform Assurance &amp; Business Continuity Centre</h1><p>Protected system health, workspace integrity, security posture, release evidence, backup status and recovery readiness in one administration centre.</p><div class="hr-scope" id="hrScope">Checking access and selected workspace…</div></div><div class="hr-actions"><button id="hrOpenAudit" type="button" class="secondary">Open Audit Trail</button><button id="hrRefresh" type="button">Run all checks</button><button id="hrExport" type="button" class="secondary">Export health report</button></div></header>' +
        '<div class="hr-metrics" id="hrMetrics"><article><small>Overall checks</small><b>—</b><span>Run checks to calculate</span></article><article><small>Pending sync</small><b>—</b><span>Selected workspace</span></article><article><small>Data exceptions</small><b>—</b><span>Read-only scan</span></article><article><small>Latest backup</small><b>—</b><span>GitHub Actions evidence</span></article></div>' +
        '<div class="hr-grid">' +
          '<section class="hr-panel"><div class="hr-panel-title"><div><h2>1. Offline Sync Monitor</h2><p>Local queue, completed syncs, failures and unresolved conflicts.</p></div></div><div id="hrSync" class="hr-check">Waiting for checks.</div></section>' +
          '<section class="hr-panel"><div class="hr-panel-title"><div><h2>2. Data Integrity Monitor</h2><p>Duplicate product identifiers, negative stock and unmatched stock references.</p></div></div><div id="hrData" class="hr-check">Waiting for checks.</div></section>' +
          '<section class="hr-panel"><div class="hr-panel-title"><div><h2>3. Backup &amp; Recovery Monitor</h2><p>Live workflow status, database authentication, SQL completeness, encrypted artifact, recovery tests and failure-email evidence.</p></div></div><div id="hrBackup" class="hr-check">Waiting for checks.</div></section>' +
          '<section class="hr-panel hr-wide"><div class="hr-panel-title"><div><h2>4. Recoverable Business Records</h2><p>30-day recovery for products, customers and suppliers. Linked records remain in place.</p></div><button id="hrRecycleRefresh" class="secondary" type="button">Refresh list</button></div><div id="hrRecycle" class="hr-check"><div class="hr-card">Select a business workspace to review its recoverable records.</div></div></section>' +
          '<section class="hr-panel"><div class="hr-panel-title"><div><h2>5. Security &amp; Access Monitor</h2><p>Verified developer or workspace-owner access, active membership and role-scoped visibility.</p></div></div><div id="hrSecurity" class="hr-check">Waiting for checks.</div><div id="hrProjectSecurityReview" class="hr-audit-links" hidden><b>Project-wide security review</b><p>Open Supabase Security Advisor to inspect database policies, exposed functions and configuration findings. Browser checks do not replace this review.</p><a href="https://supabase.com/dashboard/project/nclncqlgnxnijlumznnt/advisors/security" target="_blank" rel="noopener noreferrer">Open Supabase Security Advisor ↗</a></div></section>' +
          '<section class="hr-panel hr-wide"><div class="hr-panel-title"><div><h2>6. Project-wide Security Posture</h2><p>Developer-only inventory of public tables, row-level security coverage and publicly executable SECURITY DEFINER functions. Findings are reported, not automatically changed.</p></div></div><div id="hrProjectSecurity" class="hr-check">Waiting for developer security review.</div></section>' +
          '<section class="hr-panel hr-wide"><div class="hr-panel-title"><div><h2>7. Platform Infrastructure Monitor</h2><p>Live Supabase authentication/database response, public application availability and GitHub Pages deployment.</p></div></div><div id="hrInfrastructure" class="hr-check">Waiting for checks.</div></section>' +
          '<section class="hr-panel hr-wide"><div class="hr-panel-title"><div><h2>8. System Diagnostics &amp; Reports</h2><p>Application startup, loaded scripts, browser capabilities, service worker and local storage estimate.</p></div></div><div id="hrDiagnostics" class="hr-check">Waiting for checks.</div><div class="hr-findings"><h3>Check results</h3><div id="hrFindings" class="hr-table-note">Run the checks to produce a report.</div></div></section>' +
        '</div>' +
        '<p class="hr-footnote">Routine dashboard checks are read-only. The recycle bin currently covers products, customers and suppliers, with a 30-day restoration window. Student, employee, staff, financial and transaction records are excluded from this first release. Expired entries remain as restricted audit references and are not automatically purged. The separate database recovery drill restores a validated backup into a new, empty recovery project; it is not an in-place rollback.</p>' +
      '</section>';
    const style = document.createElement('style');
    style.id = 'wlHealthStyles';
    style.textContent =
      '#wlHealthPage{display:grid;gap:15px;color:var(--ink,#17243a)}' +
      '#wlHealthPage .hr-hero{display:flex;justify-content:space-between;align-items:flex-start;gap:15px;flex-wrap:wrap;padding:20px;border:1px solid var(--line,#e6eaf1);border-radius:16px;background:linear-gradient(135deg,#fff,#f2f8f4);box-shadow:var(--shadow,0 8px 26px rgba(18,34,57,.055))}' +
      '#wlHealthPage .hr-eyebrow{font-size:9px;letter-spacing:1.6px;font-weight:850;color:#087a43}' +
      '#wlHealthPage h1{font-size:clamp(22px,3vw,29px);margin:6px 0;color:#17243a;letter-spacing:-.7px}' +
      '#wlHealthPage .hr-hero p,#wlHealthPage .hr-panel-title p{font-size:11px;line-height:1.6;color:#748197;margin:4px 0}' +
      '#wlHealthPage .hr-scope{font-size:10px;color:#486253;margin-top:10px;font-weight:700;overflow-wrap:anywhere}' +
      '#wlHealthPage .hr-actions{display:flex;gap:7px;flex-wrap:wrap}' +
      '#wlHealthPage .hr-actions button{border:1px solid #125c3a;border-radius:9px;padding:9px 12px;background:#125c3a;color:#fff;font-size:11px;font-weight:800}' +
      '#wlHealthPage .hr-actions button.secondary{background:#fff;color:#254334;border-color:#d5e2d9}' +
      '#wlHealthPage .hr-actions button:disabled{opacity:.55;cursor:wait}' +
      '#wlHealthPage .hr-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}' +
      '#wlHealthPage .hr-metrics article{border:1px solid var(--line,#e6eaf1);border-radius:13px;padding:13px;background:#fff;box-shadow:var(--shadow,0 8px 26px rgba(18,34,57,.055));min-width:0}' +
      '#wlHealthPage .hr-metrics small,#wlHealthPage .hr-metrics span{display:block;color:#748197;font-size:9px;line-height:1.5}' +
      '#wlHealthPage .hr-metrics b{display:block;font-size:23px;margin:4px 0;color:#17243a}' +
      '#wlHealthPage .hr-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}' +
      '#wlHealthPage .hr-panel{min-width:0;border:1px solid var(--line,#e6eaf1);border-radius:14px;padding:16px;background:#fff;box-shadow:var(--shadow,0 8px 26px rgba(18,34,57,.055))}' +
      '#wlHealthPage .hr-wide{grid-column:1/-1}' +
      '#wlHealthPage .hr-panel-title{display:flex;justify-content:space-between;gap:8px;margin-bottom:10px}' +
      '#wlHealthPage h2{margin:0;font-size:14px;color:#203b2b}' +
      '#wlHealthPage .hr-check{display:grid;gap:8px}' +
      '#wlHealthPage .hr-bin-list{display:grid;gap:8px}' +
      '#wlHealthPage .hr-bin-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:11px;border:1px solid #e6ece8;border-radius:10px;background:#fbfdfb}' +
      '#wlHealthPage .hr-bin-copy{min-width:0;display:grid;gap:4px}' +
      '#wlHealthPage .hr-bin-copy b{font-size:11px;color:#233c2e}' +
      '#wlHealthPage .hr-bin-copy small{font-size:9px;color:#748197;line-height:1.5;overflow-wrap:anywhere}' +
      '#wlHealthPage .hr-bin-row button{border:1px solid #125c3a;border-radius:8px;padding:7px 11px;background:#125c3a;color:#fff;font-size:10px;font-weight:800}' +
      '#wlHealthPage .hr-bin-row button:disabled{opacity:.45;cursor:not-allowed}' +
      '#wlHealthPage .hr-bin-status{font-size:10px;color:#66766c;line-height:1.5;margin:6px 0}' +
      '#wlHealthPage .hr-bin-empty{padding:18px;border:1px dashed #d9e4dc;border-radius:10px;color:#748197;text-align:center;font-size:10px;background:#fbfdfb}' +
      '#wlHealthPage .hr-bin-error{padding:12px;border:1px solid #f0d8d8;border-radius:10px;background:#fff8f8;color:#8e3838;font-size:10px;line-height:1.6}' +
      '#wlHealthPage .hr-card{padding:10px;border:1px solid #e6ece8;border-radius:10px;background:#fbfdfb;min-width:0}' +
      '#wlHealthPage .hr-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}' +
      '#wlHealthPage .hr-card b{font-size:11px;color:#233c2e}' +
      '#wlHealthPage .hr-card p{font-size:10px;line-height:1.6;color:#53675b;margin:6px 0 3px;overflow-wrap:anywhere}' +
      '#wlHealthPage .hr-card small{display:block;font-size:9px;line-height:1.5;color:#7b8b80;overflow-wrap:anywhere}' +
      '#wlHealthPage .hr-state{font-size:8px;font-weight:900;letter-spacing:.5px;border-radius:30px;padding:4px 7px;white-space:nowrap}' +
      '#wlHealthPage .hr-state.ok{background:#e7f6ed;color:#176b43}#wlHealthPage .hr-state.warn{background:#fff3dc;color:#8b5b08}#wlHealthPage .hr-state.bad{background:#fdebed;color:#a22e39}#wlHealthPage .hr-state.neutral{background:#edf1f7;color:#607087}' +
      '#wlHealthPage .hr-findings{margin-top:17px;border-top:1px solid #e8edf2;padding-top:12px}' +
      '#wlHealthPage .hr-findings h3{font-size:12px;margin:0 0 8px}' +
      '#wlHealthPage .hr-findings table{width:100%;border-collapse:collapse;white-space:normal;font-size:10px}' +
      '#wlHealthPage .hr-findings th,#wlHealthPage .hr-findings td{text-align:left;padding:8px;border-bottom:1px solid #edf0f5;vertical-align:top;overflow-wrap:anywhere}' +
      '#wlHealthPage .hr-findings th{background:#f7f9fb;color:#68778b;font-size:9px}' +
      '#wlHealthPage .hr-table-note{font-size:10px;color:#748197;line-height:1.6}' +
      '#wlHealthPage .hr-link{color:#075b35;font-weight:800;text-decoration:underline;overflow-wrap:anywhere}' +
      '#wlHealthPage .hr-footnote{font-size:9px;line-height:1.7;color:#7b8798;margin:0;padding:3px 2px}' +
      '#wlHealthPage .hr-audit-links{margin-top:12px;padding:12px;border:1px solid #dce8df;border-radius:11px;background:#f7fbf8}#wlHealthPage .hr-audit-links b{font-size:11px;color:#244b36}#wlHealthPage .hr-audit-links p{font-size:10px;color:#65766b;line-height:1.6;margin:5px 0 8px}#wlHealthPage .hr-audit-links a{font-size:10px;font-weight:850;color:#075b35;text-decoration:underline}' +
      '@media(max-width:760px){#wlHealthPage .hr-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}#wlHealthPage .hr-grid{grid-template-columns:1fr}#wlHealthPage .hr-wide{grid-column:auto}#wlHealthPage .hr-hero{padding:15px}#wlHealthPage .hr-panel{padding:13px}}';
    if (!$('wlHealthStyles')) document.head.appendChild(style);
  }
  async function verifyAccess() {
    const api = window.whiteLionCloud;
    const client = api && api.getClient ? api.getClient() : null;
    const session = api && api.getSession ? api.getSession() : null;
    const business = api && api.getActiveBusiness ? api.getActiveBusiness() : null;
    if (!client || !session || !session.user) return {allowed:false,client,business,session,reason:'Sign in to a verified account first.'};
    let developer = false;
    try {
      const result = await client.rpc('get_my_platform_access_status');
      developer = !result.error && result.data && result.data.is_developer === true;
    } catch (_) {}
    let owner = false, membership = null, membershipError = null;
    if (business && business.id) {
      const result = await client.from('business_members')
        .select('role,is_active')
        .eq('business_id',business.id)
        .eq('user_id',session.user.id)
        .eq('is_active',true)
        .maybeSingle();
      membership = result.data || null;
      membershipError = result.error || null;
      owner = !membershipError && membership && membership.is_active === true && String(membership.role).toLowerCase() === 'owner';
    }
    return {allowed:developer || owner,developer,owner,client,business,session,membership,membershipError,reason:'This centre is restricted to the selected business owner or the verified platform developer.'};
  }
  async function fetchJson(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(url,{cache:'no-store',headers:{Accept:'application/vnd.github+json'},signal:controller.signal});
      if (!response.ok) throw new Error('GitHub API returned HTTP ' + response.status + '.');
      return await response.json();
    } finally { clearTimeout(timer); }
  }
  async function inspectBackup() {
    const listUrl = API_BASE + '/actions/runs?per_page=100';
    try {
      const payload = await fetchJson(listUrl);
      const runs = (payload.workflow_runs || []).filter(run => run.path === BACKUP_PATH);
      if (!runs.length) throw new Error('No backup workflow runs were returned by GitHub.');
      runs.sort((a,b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
      const latest = runs[0];
      const successful = runs.find(run => run.conclusion === 'success') || null;
      let failedStep = '';
      let skippedSteps = [];
      let backupSteps = [];
      let artifactCount = null;
      let artifact = null;
      try {
        const jobs = await fetchJson(API_BASE + '/actions/runs/' + latest.id + '/jobs?per_page=20');
        backupSteps = (jobs.jobs || []).flatMap(job => (job.steps || []).map(step => ({name:step.name,conclusion:step.conclusion,status:step.status})));
        failedStep = (backupSteps.find(step => step.conclusion === 'failure') || {}).name || '';
        skippedSteps = backupSteps.filter(step => step.conclusion === 'skipped').map(step => step.name);
      } catch (_) {}
      try {
        // Failed runs can still preserve an encrypted diagnostic/partial artifact.
        // Artifact presence must never be interpreted as full database recoverability.
        const artifacts = await fetchJson(API_BASE + '/actions/runs/' + latest.id + '/artifacts?per_page=100');
        const activeArtifacts = (artifacts.artifacts || []).filter(item => !item.expired);
        artifactCount = activeArtifacts.length;
        artifact = activeArtifacts[0] || null;
      } catch (_) {}

      let restoreDrill = null;
      let localRecoveryDrill = null;
      try {
        const recoveryPayload = await fetchJson(API_BASE + '/actions/runs?per_page=100');
        const recoveryRuns = (recoveryPayload.workflow_runs || []).filter(run => run.path === '.github/workflows/supabase-recovery-drill.yml');
        recoveryRuns.sort((a,b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
        restoreDrill = recoveryRuns[0] || null;
      } catch (_) {}
      try {
        const localPayload = await fetchJson(API_BASE + '/actions/runs?per_page=100');
        const localRuns = (localPayload.workflow_runs || []).filter(run => run.path === '.github/workflows/supabase-local-recovery-drill.yml');
        localRuns.sort((a,b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
        localRecoveryDrill = localRuns[0] || null;
        if (localRecoveryDrill) {
          const localJobs = await fetchJson(API_BASE + '/actions/runs/' + localRecoveryDrill.id + '/jobs?per_page=20');
          const localSteps = (localJobs.jobs || []).flatMap(job => (job.steps || []).map(step => ({name:step.name,conclusion:step.conclusion})));
          localRecoveryDrill.failed_step = (localSteps.find(step => step.conclusion === 'failure') || {}).name || '';
        }
      } catch (_) {}

      let successfulComplete = null;
      if (successful) {
        try {
          let successfulSteps = backupSteps;
          if (successful.id !== latest.id) {
            const successJobs = await fetchJson(API_BASE + '/actions/runs/' + successful.id + '/jobs?per_page=20');
            successfulSteps = (successJobs.jobs || []).flatMap(job => (job.steps || []).map(step => ({name:step.name,conclusion:step.conclusion,status:step.status})));
          }
          const successStep = phrase => successfulSteps.find(step => step.name.toLowerCase().includes(phrase));
          // These test/export steps use continue-on-error so their GitHub "conclusion"
          // can be success even after an underlying failure. Their explicit marker steps
          // must therefore be absent before a run is classed as full SQL recovery evidence.
          const noDatabaseFailureMarkers = [
            'record postgresql connection preflight failure',
            'record postgresql password authentication failure',
            'record postgresql export failure',
            'record postgresql export not configured'
          ].every(phrase => successStep(phrase)?.conclusion !== 'success');
          const fullSql = successStep('create postgresql logical database export')?.conclusion === 'success'
            && successStep('verify postgresql password authentication')?.conclusion === 'success'
            && noDatabaseFailureMarkers;
          const validated = successStep('validate backup contents before encryption')?.conclusion === 'success';
          const encrypted = successStep('encrypt, authenticate and re-open')?.conclusion === 'success';
          if (fullSql && validated && encrypted) successfulComplete = successful;
        } catch (_) {}
      }

      const latestFailure = runs.find(run => run.conclusion === 'failure') || null;
      const dbPreflightStep = backupSteps.find(step => step.name.toLowerCase().includes('validate postgresql connection username and host')) || null;
      const dbPreflightFailureStep = backupSteps.find(step => step.name.toLowerCase().includes('record postgresql connection preflight failure')) || null;
      const dbAuthStep = backupSteps.find(step => step.name.toLowerCase().includes('verify postgresql password authentication')) || null;
      const dbAuthFailureStep = backupSteps.find(step => step.name.toLowerCase().includes('record postgresql password authentication failure')) || null;
      const dbDumpStep = backupSteps.find(step => step.name.toLowerCase().includes('create postgresql logical database export')) || null;
      const dbDumpFailureStep = backupSteps.find(step => step.name.toLowerCase().includes('record postgresql export failure')) || null;
      const dbDumpNotConfiguredStep = backupSteps.find(step => step.name.toLowerCase().includes('record postgresql export not configured')) || null;
      const packageValidationStep = backupSteps.find(step => step.name.toLowerCase().includes('validate backup contents before encryption')) || null;
      const encryptedRecheckStep = backupSteps.find(step => step.name.toLowerCase().includes('encrypt, authenticate and re-open')) || null;
      const alertStep = backupSteps.find(step => step.name.toLowerCase().includes('email owner when backup workflow fails')) || null;
      return {live:true,latest,successful,successfulComplete,latestFailure,failedStep,skippedSteps,backupSteps,dbPreflightStep,dbPreflightFailureStep,dbAuthStep,dbAuthFailureStep,dbDumpStep,dbDumpFailureStep,dbDumpNotConfiguredStep,packageValidationStep,encryptedRecheckStep,alertStep,artifactCount,artifact,restoreDrill,localRecoveryDrill,historyCount:runs.length};
    } catch (error) {
      return {live:false,latest:LAST_CONFIRMED_BACKUP,successful:LAST_CONFIRMED_BACKUP,successfulComplete:null,latestFailure:LAST_CONFIRMED_BACKUP.previousFailure,failedStep:'',skippedSteps:[],backupSteps:[],dbPreflightStep:null,dbPreflightFailureStep:null,dbAuthStep:null,dbAuthFailureStep:null,dbDumpStep:null,dbDumpFailureStep:null,dbDumpNotConfiguredStep:null,packageValidationStep:null,encryptedRecheckStep:null,alertStep:null,artifactCount:1,artifact:LAST_CONFIRMED_BACKUP.artifact,restoreDrill:null,localRecoveryDrill:null,error:error.message,historyCount:0};
    }
  }
  async function refreshBackupCard() {
    const host = $('hrBackup');
    if (host) host.textContent = 'Checking backup, validation and recovery history…';
    const backup = await inspectBackup();
    state.backup = backup;
    const run = backup.latest;
    const date = timeLabel(run.created_at);
    const outcome = run.conclusion || run.status || 'unknown';
    const link = run.html_url || 'https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/actions/workflows/supabase-backup.yml';
    const lastSuccessText = backup.successfulComplete
      ? 'Most recent fully verified SQL backup: run #' + (backup.successfulComplete.run_number || '—') + ' · ' + timeLabel(backup.successfulComplete.created_at) + '.'
      : backup.successful
        ? 'Latest workflow success was run #' + (backup.successful.run_number || '—') + ', but its PostgreSQL SQL export and encrypted validation were not both confirmed. Do not treat it as a complete database restore point.'
        : 'No successful backup workflow run was found in the recent history.';
    let stepText = backup.failedStep ? 'Failed step: ' + backup.failedStep + '.' : '';
    if (backup.skippedSteps && backup.skippedSteps.length) stepText += ' Skipped: ' + backup.skippedSteps.join('; ') + '.';
    if (!backup.live) stepText += ' Live GitHub query unavailable; cached data is historical only.';
    
    const artifactStatus = backup.artifactCount == null ? 'neutral' : backup.artifactCount > 0 ? 'pass' : (run.status === 'completed' ? 'warn' : 'neutral');
    const artifactText = backup.artifactCount == null
      ? 'GitHub artifact listing could not be verified.'
      : backup.artifactCount > 0
        ? backup.artifactCount + ' active artifact(s) listed for this run.'
          + (backup.artifact ? ' Artifact: ' + backup.artifact.name + ' · ' + (Number(backup.artifact.size_in_bytes || 0) / 1048576).toFixed(2) + ' MB · expires ' + timeLabel(backup.artifact.expires_at) + '.' : '')
          + (run.conclusion === 'success' ? ' Artifact upload is confirmed; package validation and SQL completeness are shown separately.' : ' An encrypted diagnostic/partial artifact may exist even though this workflow failed. It is not automatically a full database recovery point.')
        : 'No active artifact is listed for this run.';

    const validationPassed = backup.packageValidationStep?.conclusion === 'success' && backup.encryptedRecheckStep?.conclusion === 'success';
    const validationStatus = !backup.live ? 'neutral' : validationPassed ? 'pass' : run.conclusion === 'failure' ? 'warn' : 'neutral';
    const validationText = validationPassed
      ? 'Backup contents passed the resource, row-count, Auth metadata, Storage object-count and migration checks. The encrypted archive passed checksum/HMAC verification, decryption and a second package validation.'
      : 'Package validation and encrypted re-open evidence are not confirmed for this run. Older backup runs predate the validation workflow.';

    const databasePreflightFailed = backup.dbPreflightFailureStep?.conclusion === 'success';
    const databaseAuthFailed = backup.dbAuthFailureStep?.conclusion === 'success';
    const databaseExportFailed = backup.dbDumpFailureStep?.conclusion === 'success';
    const databaseNotConfigured = backup.dbDumpNotConfiguredStep?.conclusion === 'success';
    const databaseComplete = backup.dbDumpStep?.conclusion === 'success'
      && backup.dbAuthStep?.conclusion === 'success'
      && !databasePreflightFailed && !databaseAuthFailed && !databaseExportFailed && !databaseNotConfigured;
    const backupStatus = !backup.live ? 'neutral'
      : run.conclusion === 'failure' ? 'fail'
        : run.conclusion === 'success' && !databaseComplete ? 'warn'
          : run.conclusion === 'success' ? 'pass' : 'neutral';
    const databaseStatus = !backup.live ? 'neutral'
      : databaseComplete ? 'pass'
        : databasePreflightFailed || databaseAuthFailed || databaseExportFailed ? 'fail' : 'warn';
    const authenticationStatus = !backup.live ? 'neutral'
      : databaseAuthFailed ? 'fail'
        : backup.dbAuthStep?.conclusion === 'success' ? 'pass'
          : databaseNotConfigured ? 'neutral' : 'warn';
    const authenticationText = databaseAuthFailed
      ? 'PostgreSQL rejected the database credentials. The URI preflight passed, but SQL export was skipped. Confirm the current Supabase database password and URL-encode reserved characters in the GitHub SUPABASE_DB_URL secret.'
      : backup.dbAuthStep?.conclusion === 'success'
        ? 'PostgreSQL accepted the supplied database credentials. The logical SQL export step is checked separately.'
        : databaseNotConfigured
          ? 'No PostgreSQL connection URL was configured for this run.'
          : 'PostgreSQL password authentication has not yet been confirmed for this run.';
    const databaseText = databasePreflightFailed
      ? 'The connection preflight rejected the database URI before export. Verify the Session Pooler username, port 5432, DNS hostname formatting and URL-encoded password. This is not a complete SQL backup.'
      : databaseAuthFailed
        ? 'The PostgreSQL password-authentication test failed. The encrypted REST/Auth/Storage diagnostic package may still be retained, but it is not a complete SQL backup.'
        : databaseExportFailed
          ? 'PostgreSQL accepted the connection, but the roles/schema/data SQL export failed. Inspect the workflow logs before relying on this package.'
          : databaseNotConfigured
            ? 'PostgreSQL SQL export is not configured. Add SUPABASE_DB_URL and run a new backup. REST JSON and migrations alone are not a full SQL restore package.'
            : backup.dbDumpStep?.conclusion === 'success'
              ? 'PostgreSQL roles, schema and data SQL exports were created for this backup.'
              : 'PostgreSQL SQL export is pending or not verified for this run.';

    const latest = backup.restoreDrill;
    const restoreStatus = !backup.live ? 'neutral' : latest?.conclusion === 'success' ? 'pass'
      : latest?.conclusion === 'failure' ? 'warn' : 'neutral';
    const restoreText = latest
      ? 'Latest cross-project recovery drill: run #' + (latest.run_number || '—') + ' · ' + (latest.conclusion || latest.status || 'in progress') + ' · ' + timeLabel(latest.created_at) + '. A successful run checks restore to a separate empty Supabase project. Auth accounts, MFA, sessions and project settings still require separate validation.'
      : 'No cross-project recovery drill is recorded. This optional drill requires a separate empty Supabase recovery project and dedicated recovery secrets.';
    const localDrill = backup.localRecoveryDrill;
    const localDrillStatus = !backup.live ? 'neutral' : localDrill?.conclusion === 'success' ? 'pass'
      : localDrill?.conclusion === 'failure' ? 'warn' : 'neutral';
    const localDrillText = localDrill
      ? localDrill.conclusion === 'skipped'
        ? 'Latest local recovery drill: run #' + (localDrill.run_number || '—') + ' was skipped on ' + timeLabel(localDrill.created_at) + '. The backup workflow did not complete successfully, so no local restore verification ran.'
        : 'Latest local recovery drill: run #' + (localDrill.run_number || '—') + ' · ' + (localDrill.conclusion || localDrill.status || 'in progress') + ' · ' + timeLabel(localDrill.created_at) + '.' + (localDrill.failed_step ? ' Failed step: ' + localDrill.failed_step + '.' : '') + ' This is a disposable local PostgreSQL recovery test, not a production-project restore.'
      : 'No local recovery drill is recorded in the recent workflow history.';
    const restoreLink = latest?.html_url || 'https://github.com/' + API_BASE.split('/repos/')[1] + '/actions/workflows/supabase-recovery-drill.yml';

    const alertFailed = backup.alertStep?.conclusion === 'failure';
    const alertAccepted = backup.alertStep?.conclusion === 'success';
    const alertStatus = !backup.live ? 'neutral' : alertFailed ? 'fail' : alertAccepted ? 'pass' : run.conclusion === 'failure' ? 'warn' : 'neutral';
    const alertText = alertAccepted
      ? 'The backup-failure alert step completed. The email function reported acceptance by Gmail SMTP; this confirms provider acceptance, not final inbox delivery.'
      : alertFailed
        ? 'The workflow attempted to send the failure email, but the notification step failed. Open the run logs to inspect its non-secret HTTP status.'
        : run.conclusion === 'failure'
          ? 'No successful failure-email step is recorded for this run. Check the workflow alert step and notification-function logs.'
          : 'The failure-email alert is configured to run only when the backup job fails.';

    const recoveryReady = run.conclusion === 'success' && databaseComplete
      && validationPassed && localDrill?.conclusion === 'success';
    const recoveryStatus = !backup.live ? 'neutral'
      : run.status !== 'completed' ? 'neutral'
        : recoveryReady ? 'pass' : 'warn';
    const recoveryText = recoveryReady
      ? 'The latest backup passed SQL completeness, package validation, encryption re-open and disposable local recovery checks. This does not prove a live restore of managed Auth, MFA, sessions or production project configuration.'
      : run.status !== 'completed'
        ? 'Recovery readiness will be assessed after this backup run finishes.'
        : 'Recovery readiness is not established. A completed SQL export, package validation, encrypted re-open and successful local recovery drill are all required.';

    const freshnessBasis = run.conclusion === 'success' && databaseComplete && validationPassed ? run : backup.successfulComplete;
    const ageMs = freshnessBasis?.created_at ? Date.now() - Date.parse(freshnessBasis.created_at) : NaN;
    const ageHours = Number.isFinite(ageMs) ? Math.max(0, Math.floor(ageMs / 3600000)) : null;
    const freshnessStatus = !backup.live ? 'neutral' : !freshnessBasis ? 'fail' : ageHours == null ? 'neutral' : ageHours <= 36 ? 'pass' : ageHours <= 72 ? 'warn' : 'fail';
    const freshnessText = !freshnessBasis
      ? 'No recent backup with verified PostgreSQL roles, schema and data SQL plus package validation has been found. A recent workflow success without those checks is not counted as a complete recovery point.'
      : ageHours == null ? 'Age of the last fully verified SQL backup could not be calculated.'
        : 'Last fully verified SQL backup is approximately ' + ageHours + ' hour(s) old. ' + (backup.artifact?.expires_at ? 'Current run artifact retention expiry: ' + timeLabel(backup.artifact.expires_at) + '.' : 'Artifact retention expiry is not currently available.');
    const previousFailureText = backup.latestFailure
      ? 'Previous failed run #' + (backup.latestFailure.run_number || '—') + ' · ' + timeLabel(backup.latestFailure.created_at) + '.'
      : '';

    host.innerHTML =
      '<article class="hr-card"><div class="hr-card-head"><b>Latest Supabase backup package &amp; completeness</b><span class="hr-state ' + statusClass(backupStatus) + '">' + esc(statusLabel(backupStatus)) + '</span></div><p>Run #' + esc(run.run_number || '—') + ' · ' + esc(outcome) + ' · ' + esc(date) + '</p><p>' + esc(stepText || lastSuccessText) + '</p><small>' + esc(lastSuccessText) + (databaseComplete ? ' Full PostgreSQL roles, schema and data exports are included.' : ' PARTIAL BACKUP: a complete PostgreSQL SQL export is not included in this package.') + (previousFailureText ? ' ' + esc(previousFailureText) : '') + (backup.live ? '' : ' Live GitHub history unavailable; the displayed run is only a historical reference.') + '</small><p><a class="hr-link" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">Open backup run in GitHub ↗</a></p></article>' +
      '<article class="hr-card"><div class="hr-card-head"><b>Package integrity &amp; encryption</b><span class="hr-state ' + statusClass(validationStatus) + '">' + statusLabel(validationStatus) + '</span></div><p>' + esc(validationText) + '</p><small>' + esc(artifactText) + '</small></article>' +
      '<article class="hr-card"><div class="hr-card-head"><b>PostgreSQL password authentication</b><span class="hr-state ' + statusClass(authenticationStatus) + '">' + statusLabel(authenticationStatus) + '</span></div><p>' + esc(authenticationText) + '</p></article>' +
      '<article class="hr-card"><div class="hr-card-head"><b>PostgreSQL logical database export</b><span class="hr-state ' + statusClass(databaseStatus) + '">' + statusLabel(databaseStatus) + '</span></div><p>' + esc(databaseText) + '</p><small><a class="hr-link" href="https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/settings/secrets/actions" target="_blank" rel="noopener noreferrer">Open protected database-secret settings ↗</a> · <a class="hr-link" href="https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/blob/main/BACKUP_GUIDE.md" target="_blank" rel="noopener noreferrer">Connection setup guide ↗</a></small></article>' +
      '<article class="hr-card"><div class="hr-card-head"><b>Backup freshness &amp; retention</b><span class="hr-state ' + statusClass(freshnessStatus) + '">' + statusLabel(freshnessStatus) + '</span></div><p>' + esc(freshnessText) + '</p></article>' +
      '<article class="hr-card"><div class="hr-card-head"><b>Isolated database &amp; Storage recovery drill</b><span class="hr-state ' + statusClass(restoreStatus) + '">' + statusLabel(restoreStatus) + '</span></div><p>' + esc(restoreText) + '</p><small><a class="hr-link" href="' + esc(restoreLink) + '" target="_blank" rel="noopener noreferrer">Open recovery drill in GitHub ↗</a> · <a class="hr-link" href="https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/blob/main/BACKUP_GUIDE.md" target="_blank" rel="noopener noreferrer">Read recovery guide ↗</a></small></article>' +
      '<article class="hr-card"><div class="hr-card-head"><b>Local migration replay test</b><span class="hr-state ' + statusClass(localDrillStatus) + '">' + statusLabel(localDrillStatus) + '</span></div><p>' + esc(localDrillText) + '</p><small><a class="hr-link" href="' + esc(localDrill?.html_url || 'https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/actions/workflows/supabase-local-recovery-drill.yml') + '" target="_blank" rel="noopener noreferrer">Open local replay test in GitHub ↗</a></small></article>' +
      '<article class="hr-card"><div class="hr-card-head"><b>Automated recovery readiness</b><span class="hr-state ' + statusClass(recoveryStatus) + '">' + statusLabel(recoveryStatus) + '</span></div><p>' + esc(recoveryText) + '</p></article>' +
      '<article class="hr-card"><div class="hr-card-head"><b>Backup failure email alert</b><span class="hr-state ' + statusClass(alertStatus) + '">' + statusLabel(alertStatus) + '</span></div><p>' + esc(alertText) + '</p></article>';

    addFinding('Backup & recovery','Latest backup run',backupStatus,'Run #' + (run.run_number || '—') + ' · ' + outcome + ' · ' + date + (backup.failedStep ? ' · Failed at ' + backup.failedStep : '') + (backup.live ? '' : ' · Live status not refreshed.'));
    addFinding('Backup & recovery','Package integrity and encryption',validationStatus,validationText);
    addFinding('Backup & recovery','PostgreSQL password authentication',authenticationStatus,authenticationText);
    addFinding('Backup & recovery','PostgreSQL SQL export',databaseStatus,databaseText);
    addFinding('Backup & recovery','Backup freshness and retention',freshnessStatus,freshnessText);
    addFinding('Backup & recovery','Cross-project recovery drill',restoreStatus,restoreText);
    addFinding('Backup & recovery','Local schema migration replay',localDrillStatus,localDrillText);
    addFinding('Backup & recovery','Automated recovery readiness',recoveryStatus,recoveryText);
    addFinding('Backup & recovery','Backup failure email alert',alertStatus,alertText);
  }
  function countDuplicates(rows, field) {
    const values = new Map();
    rows.forEach(row => {
      const key = String(row[field] || '').trim().toLowerCase();
      if (!key) return;
      values.set(key,(values.get(key)||0)+1);
    });
    return [...values.values()].filter(count => count > 1).length;
  }
  async function checkDataIntegrity(client,business) {
    const host = $('hrData');
    if (!business || !business.id) {
      setCard('hrData','Workspace data integrity','neutral','Select a business workspace to run business-scoped checks.');
      addFinding('Data integrity','Workspace-scoped scan','neutral','No active business workspace is selected.');
      return {exceptions:null};
    }
    if (host) host.textContent = 'Reading products, stock, transactions and accounting totals (read-only)…';
    try {
      const optional = async query => {
        try {
          const result = await query;
          return result && result.error ? {data:null,error:result.error} : {data:result?.data || [],error:null};
        } catch (error) { return {data:null,error}; }
      };
      const [
        productsResult,stockResult,salesResult,saleItemsResult,purchasesResult,purchaseItemsResult,
        costBalancesResult,journalsResult,journalLinesResult,bankLinesResult
      ] = await Promise.all([
        client.from('products').select('id,name,sku,barcode,is_active').eq('business_id',business.id).limit(5000),
        client.from('branch_inventory').select('branch_id,product_id,quantity_on_hand').eq('business_id',business.id).limit(10000),
        optional(client.from('offline_sales').select('id,client_transaction_id,total,subtotal,discount,tax').eq('business_id',business.id).limit(10000)),
        optional(client.from('offline_sale_items').select('sale_id,line_total').eq('business_id',business.id).limit(20000)),
        optional(client.from('offline_purchases').select('id,client_transaction_id,total').eq('business_id',business.id).limit(10000)),
        optional(client.from('offline_purchase_items').select('purchase_id,line_total').eq('business_id',business.id).limit(20000)),
        optional(client.from('inventory_cost_balances').select('branch_id,product_id,quantity_on_hand').eq('business_id',business.id).limit(10000)),
        optional(client.from('journal_entries').select('id,status').eq('business_id',business.id).eq('status','posted').limit(10000)),
        optional(client.from('journal_lines').select('journal_entry_id,debit,credit').eq('business_id',business.id).limit(30000)),
        optional(client.from('bank_statement_lines').select('id,status,amount').eq('business_id',business.id).limit(10000))
      ]);
      if (productsResult.error) throw new Error('Product integrity query: ' + productsResult.error.message);
      if (stockResult.error) throw new Error('Branch stock integrity query: ' + stockResult.error.message);
      const products = productsResult.data || [];
      const stock = stockResult.data || [];
      const productIds = new Set(products.map(row => String(row.id)));
      const duplicateSku = countDuplicates(products,'sku');
      const duplicateBarcode = countDuplicates(products,'barcode');
      const unnamed = products.filter(row => !String(row.name || '').trim()).length;
      const negativeStock = stock.filter(row => Number(row.quantity_on_hand) < 0).length;
      const orphanStock = stock.filter(row => !productIds.has(String(row.product_id))).length;
      let exceptions = duplicateSku + duplicateBarcode + unnamed + negativeStock + orphanStock;
      let unknownChecks = 0;
      addFinding('Data integrity','Product/stock integrity',exceptions ? 'warn' : 'pass',
        'Products ' + products.length + '; stock rows ' + stock.length + '; duplicate SKU ' + duplicateSku + '; duplicate barcode ' + duplicateBarcode + '; unnamed products ' + unnamed + '; negative stock ' + negativeStock + '; orphan stock rows ' + orphanStock + '. Scans are limited to the first 5,000 products and 10,000 stock rows.');

      const stockCostRows = costBalancesResult.data;
      if (stockCostRows) {
        const costMap = new Map(stockCostRows.map(row => [String(row.branch_id)+'|'+String(row.product_id),Number(row.quantity_on_hand || 0)]));
        const stockCostVariance = stock.filter(row => {
          const key=String(row.branch_id)+'|'+String(row.product_id);
          return !costMap.has(key) ? Number(row.quantity_on_hand || 0) !== 0 : Math.abs(Number(row.quantity_on_hand || 0)-costMap.get(key)) > 0.001;
        }).length;
        const costingStatus = stockCostVariance ? 'warn' : 'pass';
        exceptions += stockCostVariance;
        addFinding('Data integrity','Stock vs inventory-cost balances',costingStatus,
          stockCostVariance + ' branch stock row(s) differ from the cost-balance quantity; ' + stock.length + ' stock rows and ' + stockCostRows.length + ' cost-balance rows were compared.');
      } else {
        unknownChecks++;
        addFinding('Data integrity','Stock vs inventory-cost balances','neutral',
          'Inventory-cost balance query unavailable: ' + (costBalancesResult.error?.message || 'No data returned.'));
      }

      const sales = salesResult.data;
      const saleItems = saleItemsResult.data;
      if (sales && saleItems) {
        const saleTotals = new Map();
        saleItems.forEach(row => saleTotals.set(String(row.sale_id),(saleTotals.get(String(row.sale_id)) || 0)+Number(row.line_total || 0)));
        const duplicateSales = countDuplicates(sales,'client_transaction_id');
        const missingSaleLines = sales.filter(row => Number(row.total || 0) > 0 && !saleTotals.has(String(row.id))).length;
        const saleSubtotalMismatch = sales.filter(row => row.subtotal != null && Math.abs((saleTotals.get(String(row.id)) || 0)-Number(row.subtotal || 0)) > 0.01).length;
        const saleHeaderMismatch = sales.filter(row => row.subtotal != null && Math.abs(Number(row.total || 0)-(Number(row.subtotal || 0)-Number(row.discount || 0)+Number(row.tax || 0))) > 0.01).length;
        const saleExceptions = duplicateSales + missingSaleLines + saleSubtotalMismatch + saleHeaderMismatch;
        exceptions += saleExceptions;
        addFinding('Data integrity','Sales transaction checks',saleExceptions ? 'warn' : 'pass',
          sales.length + ' sale(s) checked; duplicate transaction IDs ' + duplicateSales + '; sales missing item rows ' + missingSaleLines + '; item subtotal mismatches ' + saleSubtotalMismatch + '; header arithmetic mismatches ' + saleHeaderMismatch + '.');
      } else {
        unknownChecks++;
        addFinding('Data integrity','Sales transaction checks','neutral',
          'Sales checks unavailable: ' + [salesResult.error,saleItemsResult.error].filter(Boolean).map(error=>error.message || String(error)).join('; '));
      }

      const purchases = purchasesResult.data;
      const purchaseItems = purchaseItemsResult.data;
      if (purchases && purchaseItems) {
        const purchaseTotals = new Map();
        purchaseItems.forEach(row => purchaseTotals.set(String(row.purchase_id),(purchaseTotals.get(String(row.purchase_id)) || 0)+Number(row.line_total || 0)));
        const duplicatePurchases = countDuplicates(purchases,'client_transaction_id');
        const missingPurchaseLines = purchases.filter(row => Number(row.total || 0) > 0 && !purchaseTotals.has(String(row.id))).length;
        const purchaseTotalMismatch = purchases.filter(row => Math.abs((purchaseTotals.get(String(row.id)) || 0)-Number(row.total || 0)) > 0.01).length;
        const purchaseExceptions = duplicatePurchases + missingPurchaseLines + purchaseTotalMismatch;
        exceptions += purchaseExceptions;
        addFinding('Data integrity','Purchase transaction checks',purchaseExceptions ? 'warn' : 'pass',
          purchases.length + ' purchase(s) checked; duplicate transaction IDs ' + duplicatePurchases + '; purchases missing item rows ' + missingPurchaseLines + '; item/header total mismatches ' + purchaseTotalMismatch + '.');
      } else {
        unknownChecks++;
        addFinding('Data integrity','Purchase transaction checks','neutral',
          'Purchase checks unavailable: ' + [purchasesResult.error,purchaseItemsResult.error].filter(Boolean).map(error=>error.message || String(error)).join('; '));
      }

      const journals = journalsResult.data;
      const journalLines = journalLinesResult.data;
      if (journals && journalLines) {
        const postedIds = new Set(journals.map(row => String(row.id)));
        const journalMap = new Map();
        journalLines.filter(row => postedIds.has(String(row.journal_entry_id))).forEach(row => {
          const value = journalMap.get(String(row.journal_entry_id)) || {debit:0,credit:0,lines:0};
          value.debit += Number(row.debit || 0);
          value.credit += Number(row.credit || 0);
          value.lines++;
          journalMap.set(String(row.journal_entry_id),value);
        });
        const unbalanced = journals.filter(row => {
          const totals = journalMap.get(String(row.id));
          return !totals || totals.lines < 2 || Math.abs(totals.debit-totals.credit) > 0.01;
        }).length;
        exceptions += unbalanced;
        addFinding('Data integrity','Posted journal balance',unbalanced ? 'warn' : 'pass',
          journals.length + ' posted journal(s) checked; ' + unbalanced + ' journal(s) have missing lines or debit/credit imbalance.');
      } else {
        unknownChecks++;
        addFinding('Data integrity','Posted journal balance','neutral',
          'Ledger balance check unavailable: ' + [journalsResult.error,journalLinesResult.error].filter(Boolean).map(error=>error.message || String(error)).join('; '));
      }

      if (bankLinesResult.data) {
        const unmatched = bankLinesResult.data.filter(row => row.status === 'unmatched').length;
        addFinding('Data integrity','Unmatched bank/mobile-money lines',unmatched ? 'warn' : 'pass',
          unmatched + ' bank/mobile-money statement line(s) are still unmatched. These may be awaiting normal reconciliation; no matches were changed.');
      } else {
        unknownChecks++;
        addFinding('Data integrity','Unmatched bank/mobile-money lines','neutral',
          'Statement check unavailable: ' + (bankLinesResult.error?.message || 'No data returned.'));
      }

      const status = exceptions ? 'warn' : unknownChecks ? 'neutral' : 'pass';
      setCard('hrData','Workspace data integrity',status,
        products.length + ' products, ' + stock.length + ' stock rows and available transaction/accounting records inspected. ' + exceptions + ' exception(s) found.',
        'Duplicate SKU ' + duplicateSku + ' · Duplicate barcode ' + duplicateBarcode + ' · Missing product name ' + unnamed + ' · Negative stock ' + negativeStock + ' · Orphan stock rows ' + orphanStock + '. See detailed results below for transaction, cost-balance and ledger checks.');
      return {exceptions,products:products.length,stock:stock.length};
    } catch (error) {
      setCard('hrData','Workspace data integrity','neutral','Checks could not be completed: ' + error.message,'No business records were changed.');
      addFinding('Data integrity','Product/stock integrity','neutral','Query unavailable: ' + error.message);
      return {exceptions:null,error:error.message};
    }
  }
  async function checkSecurity(access) {
    const host = $('hrSecurity');
    if (!access.business || !access.business.id) {
      setCard('hrSecurity','Security and access','neutral','No active business workspace is selected. Platform developer access is verified separately.');
      addFinding('Security & access','Business membership scan','neutral','No active business workspace selected.');
      return;
    }
    if (access.membershipError) {
      setCard('hrSecurity','Security and access','neutral','Could not independently verify your active owner membership: ' + access.membershipError.message,'No changes were made.');
      addFinding('Security & access','Owner membership','neutral','Membership check failed: ' + access.membershipError.message);
      return;
    }
    if (!access.owner && access.developer) {
      setCard('hrSecurity','Security and access','pass','Verified platform developer access. The current account is not being reported as the business owner of this selected workspace.','Business membership details are not inferred from platform-developer access.');
      addFinding('Security & access','Platform access','pass','Supabase confirmed platform developer access.');
      addFinding('Security & access','Business owner membership','neutral','The selected account did not verify as owner for this workspace.');
      return;
    }
    try {
      const result = await access.client.from('business_members')
        .select('user_id,role,is_active')
        .eq('business_id',access.business.id)
        .limit(500);
      if (result.error) throw result.error;
      const members = result.data || [];
      const active = members.filter(row => row.is_active === true);
      const inactive = members.filter(row => row.is_active !== true);
      const ownerRows = active.filter(row => String(row.role).toLowerCase() === 'owner');
      const ownerStatus = access.owner && ownerRows.length === 1 ? 'pass' : 'warn';
      setCard('hrSecurity','Security and access',ownerStatus,
        'Current user verified as active owner. Membership query returned ' + active.length + ' active and ' + inactive.length + ' inactive member row(s).',
        'Active owner records visible: ' + ownerRows.length + '. Result is subject to the current account’s Supabase row-level security policies.');
      addFinding('Security & access','Active owner membership',ownerStatus,'Active owner membership verified; active member rows ' + active.length + '; inactive member rows ' + inactive.length + '; active owners visible ' + ownerRows.length + '.');
    } catch (error) {
      setCard('hrSecurity','Security and access','neutral','Owner role was verified, but the membership review query is unavailable: ' + (error.message || String(error)),'No account permissions or records were changed.');
      addFinding('Security & access','Membership review','neutral','Membership list unavailable: ' + (error.message || String(error)));
    }
  }
  async function checkProjectSecurityPosture(access) {
    const host = $('hrProjectSecurity');
    if (!host) return;
    if (!access.developer) {
      setCard('hrProjectSecurity','Project-wide security posture','neutral',
        'This system-wide review is restricted to the verified platform developer. Workspace owners continue to see their own membership and workspace checks above.');
      addFinding('Security posture','Project-wide security review','neutral','Developer-only review was not requested for this workspace-owner session.');
      return;
    }
    host.textContent = 'Inspecting public tables, RLS coverage and public SECURITY DEFINER execution grants…';
    try {
      const result = await access.client.rpc('get_platform_security_posture');
      if (result.error) throw result.error;
      const posture = result.data || {};
      const missingRls = Array.isArray(posture.public_tables_without_rls) ? posture.public_tables_without_rls : [];
      const anonFunctions = Array.isArray(posture.public_security_definer_anon_functions) ? posture.public_security_definer_anon_functions : [];
      const extensions = Array.isArray(posture.extensions_in_public) ? posture.extensions_in_public : [];
      const tableCount = Number(posture.public_table_count || 0);
      const policyCount = Number(posture.public_rls_policy_count || 0);
      const rlsStatus = missingRls.length ? 'fail' : 'pass';
      const functionStatus = anonFunctions.length ? 'warn' : 'pass';
      const extensionStatus = extensions.length ? 'warn' : 'pass';
      const overall = missingRls.length ? 'fail' : (anonFunctions.length || extensions.length ? 'warn' : 'pass');
      const list = (items, limit) => items.length
        ? items.slice(0,limit).map(item => typeof item === 'string' ? item : (item.signature || item.name || 'Unlabelled item'))
            .map(item => '<li>' + esc(item) + '</li>').join('') +
            (items.length > limit ? '<li>…and ' + (items.length-limit) + ' more</li>' : '')
        : '<li>None detected</li>';
      host.innerHTML =
        '<article class="hr-card"><div class="hr-card-head"><b>Public table RLS coverage</b><span class="hr-state ' + statusClass(rlsStatus) + '">' + statusLabel(rlsStatus) + '</span></div><p>' +
          tableCount + ' public table(s) and partitioned table(s) inspected; ' + policyCount + ' RLS policy record(s) found. Tables without RLS: ' + missingRls.length + '.</p>' +
          (missingRls.length ? '<small>Tables requiring immediate review:</small><ul>' + list(missingRls,15) + '</ul>' : '<small>Every public table returned by this inventory currently has row-level security enabled. This check does not prove that every policy is correctly scoped.</small>') +
        '</article>' +
        '<article class="hr-card"><div class="hr-card-head"><b>Public SECURITY DEFINER RPC grants</b><span class="hr-state ' + statusClass(functionStatus) + '">' + statusLabel(functionStatus) + '</span></div><p>' +
          anonFunctions.length + ' public-schema SECURITY DEFINER function(s) are executable by the anonymous role. Some are intentional public endpoints; each must be reviewed against input validation and returned data.</p>' +
          '<details><summary>Review function inventory</summary><ul>' + list(anonFunctions.map(item => item.signature || item.name),20) + '</ul></details>' +
        '</article>' +
        '<article class="hr-card"><div class="hr-card-head"><b>Extensions in the public schema</b><span class="hr-state ' + statusClass(extensionStatus) + '">' + statusLabel(extensionStatus) + '</span></div><p>' +
          (extensions.length ? extensions.map(esc).join(', ') : 'No extensions in public schema were detected.') +
          '</p><small>Confirm dependencies before changing extension locations.</small></article>' +
        '<article class="hr-card"><div class="hr-card-head"><b>Project-wide review status</b><span class="hr-state ' + statusClass(overall) + '">' + statusLabel(overall) + '</span></div><p>Checked ' + esc(timeLabel(posture.checked_at)) + '. No permission or schema changes were made by this report.</p><small><a class="hr-link" href="https://supabase.com/dashboard/project/nclncqlgnxnijlumznnt/advisors/security" target="_blank" rel="noopener noreferrer">Open Supabase Security Advisor ↗</a> · <a class="hr-link" href="https://supabase.com/dashboard/project/nclncqlgnxnijlumznnt/advisors/performance" target="_blank" rel="noopener noreferrer">Open Performance Advisor ↗</a></small></article>';
      addFinding('Project security','Public tables without RLS',rlsStatus,missingRls.length ? missingRls.join(', ') : 'No public tables without RLS were found among ' + tableCount + ' inspected.');
      addFinding('Project security','Public SECURITY DEFINER functions callable by anon',functionStatus,anonFunctions.length + ' function(s) require source-level review. The list can include intentionally public endpoints; no grants were changed.');
      addFinding('Project security','Extensions in public schema',extensionStatus,extensions.length ? extensions.join(', ') : 'No extensions in public schema were found.');
      return posture;
    } catch (error) {
      setCard('hrProjectSecurity','Project-wide security posture','neutral',
        'The developer-only inventory could not be completed: ' + (error.message || String(error)),
        'No permissions or business records were changed.');
      addFinding('Project security','Project-wide inventory','neutral','RPC unavailable: ' + (error.message || String(error)));
      return null;
    }
  }
  async function checkDiagnostics() {
    const host = $('hrDiagnostics');
    if (!host) return;
    const lines = [];
    const failures = Array.isArray(window.__wlScriptFail) ? window.__wlScriptFail : [];
    const startupError = window.__wlStartupError || '';
    const startupComplete = window.__wlStartupComplete === true;
    const scripts = Array.from(document.scripts).map(script => script.src || '').filter(Boolean);
    const essential = ['cloud.js','operations.js','audit-trail.js','health-reliability.js'];
    const missing = essential.filter(name => !scripts.some(src => src.includes('/' + name)));
    lines.push({name:'Application startup',status:startupComplete && !startupError ? 'pass' : 'warn',detail:startupError || (startupComplete ? 'The main application startup flag is complete.' : 'Main startup completion has not been confirmed.')});
    lines.push({name:'Core application scripts',status:missing.length ? 'warn' : 'pass',detail:missing.length ? 'Missing from the document: ' + missing.join(', ') : 'Cloud, operations, audit and health scripts are referenced by the page.'});
    lines.push({name:'Script load errors',status:failures.length ? 'warn' : 'pass',detail:failures.length ? failures.join(', ') : 'No script load failures were recorded by the startup monitor.'});
    lines.push({name:'Network state',status:navigator.onLine === false ? 'warn' : 'pass',detail:navigator.onLine === false ? 'Browser reports offline. Cloud checks may be unavailable.' : 'Browser reports an online connection.'});
    lines.push({name:'IndexedDB support',status:window.indexedDB ? 'pass' : 'fail',detail:window.indexedDB ? 'Browser provides IndexedDB for local application data.' : 'IndexedDB is unavailable in this browser context.'});
    let swCount = 0;
    if ('serviceWorker' in navigator) {
      try { swCount = (await navigator.serviceWorker.getRegistrations()).length; } catch (_) {}
    }
    lines.push({name:'Service worker',status:swCount > 0 ? 'pass' : 'warn',detail:swCount > 0 ? swCount + ' service-worker registration(s) found.' : 'No active service-worker registration was found in this browser context.'});
    let storageText = 'Storage estimate not available in this browser.';
    let storageStatus = 'neutral';
    if (navigator.storage && navigator.storage.estimate) {
      try {
        const estimate = await navigator.storage.estimate();
        const used = Number(estimate.usage || 0);
        const quota = Number(estimate.quota || 0);
        storageText = 'Estimated browser storage: ' + (used / 1048576).toFixed(1) + ' MB used of ' + (quota ? (quota / 1048576).toFixed(1) + ' MB' : 'unknown quota') + '. This is an estimate, not a backup.';
        storageStatus = quota && used / quota > 0.85 ? 'warn' : 'pass';
      } catch (error) { storageText = 'Storage estimate failed: ' + error.message; }
    }
    lines.push({name:'Local storage estimate',status:storageStatus,detail:storageText});
    host.innerHTML = lines.map(item =>
      '<article class="hr-card"><div class="hr-card-head"><b>' + esc(item.name) + '</b><span class="hr-state ' + statusClass(item.status) + '">' + statusLabel(item.status) + '</span></div><p>' + esc(item.detail) + '</p></article>'
    ).join('');
    lines.forEach(item => addFinding('System diagnostics',item.name,item.status,item.detail));
  }
  async function checkInfrastructure(access) {
    const host = $('hrInfrastructure');
    if (!host) return;
    host.textContent = 'Checking Supabase, public application availability and GitHub Pages deployment…';

    const databaseProbe = (async () => {
      try {
        if (!access.client || !access.session?.user) throw new Error('No authenticated Supabase client is available.');
        const results = await Promise.all([
          access.client.auth.getUser(),
          access.client.rpc('get_my_platform_access_status')
        ]);
        const authResult = results[0], databaseResult = results[1];
        if (authResult.error) throw authResult.error;
        if (!authResult.data?.user || authResult.data.user.id !== access.session.user.id) {
          throw new Error('Supabase Auth did not confirm the current signed-in user.');
        }
        if (databaseResult.error) throw databaseResult.error;
        return {
          name: 'Supabase Auth & database API',
          status: 'pass',
          detail: 'Supabase Auth confirmed the current account and a protected database RPC completed successfully. This verifies a live authenticated path; it does not certify every table or policy.'
        };
      } catch (error) {
        return {
          name: 'Supabase Auth & database API',
          status: navigator.onLine === false ? 'neutral' : 'warn',
          detail: 'A live authenticated check could not be completed: ' + (error.message || String(error))
        };
      }
    })();

    const publicAppProbe = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const url = new URL('./index.html', window.location.href);
        url.searchParams.set('klt_health_probe', String(Date.now()));
        const response = await fetch(url.toString(), {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal
        });
        if (!response.ok) throw new Error('Application host returned HTTP ' + response.status + '.');
        return {
          name: 'Public application response',
          status: 'pass',
          detail: 'The current application host returned HTTP ' + response.status + ' to this browser. This is a point-in-time client check, not external 24/7 uptime monitoring.'
        };
      } catch (error) {
        return {
          name: 'Public application response',
          status: navigator.onLine === false ? 'neutral' : 'warn',
          detail: 'The application host could not be confirmed from this browser: ' + (error.message || String(error))
        };
      } finally {
        clearTimeout(timer);
      }
    })();

    const deploymentProbe = (async () => {
      try {
        const payload = await fetchJson(API_BASE + '/actions/runs?per_page=100');
        const runs = (payload.workflow_runs || [])
          .filter(run => run.path === 'dynamic/pages/pages-build-deployment')
          .sort((a,b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
        if (!runs.length) throw new Error('No GitHub Pages deployment runs were returned.');
        const latest = runs[0];
        const outcome = latest.conclusion || latest.status || 'unknown';
        const status = latest.conclusion === 'success' ? 'pass'
          : latest.conclusion === 'failure' ? 'warn' : 'neutral';
        return {
          name: 'GitHub Pages deployment',
          status,
          detail: 'Latest recorded deployment: run #' + (latest.run_number || '—') + ' · ' + outcome + ' · ' + timeLabel(latest.created_at) + '. The public application response is checked separately.',
          href: latest.html_url || ('https://github.com/koromaalhajiabu/koroma-leone-sme-business-os/actions')
        };
      } catch (error) {
        return {
          name: 'GitHub Pages deployment',
          status: 'neutral',
          detail: 'Deployment history could not be refreshed from GitHub: ' + (error.message || String(error))
        };
      }
    })();

    const probes = await Promise.all([databaseProbe, publicAppProbe, deploymentProbe]);
    host.innerHTML = probes.map(item =>
      '<article class="hr-card"><div class="hr-card-head"><b>' + esc(item.name) + '</b><span class="hr-state ' + statusClass(item.status) + '">' + statusLabel(item.status) + '</span></div><p>' + esc(item.detail) + '</p>' +
      (item.href ? '<small><a class="hr-link" href="' + esc(item.href) + '" target="_blank" rel="noopener noreferrer">Open deployment run in GitHub ↗</a></small>' : '') +
      '</article>'
    ).join('');
    probes.forEach(item => addFinding('Platform infrastructure', item.name, item.status, item.detail));
  }
  async function checkSync(access) {
    const api = window.whiteLionCloud;
    const host = $('hrSync');
    if (!access.business || !api || typeof api.getReliabilitySnapshot !== 'function') {
      setCard('hrSync','Offline sync monitor','neutral','Select a business workspace with the updated cloud module to read the local sync queue.');
      addFinding('Offline sync','Local queue','neutral','No active workspace or reliability snapshot method available.');
      return null;
    }
    try {
      const snapshot = await api.getReliabilitySnapshot();
      if (!snapshot) throw new Error('The local sync snapshot returned no data.');
      const pending = Number(snapshot.pending || 0);
      const failed = Number(snapshot.failed || 0);
      const conflicts = Number(snapshot.conflicts || 0);
      const unassigned = Number(snapshot.unassigned || 0);
      const status = failed || conflicts ? 'warn' : pending ? 'warn' : 'pass';
      const history = snapshot.lastSync
        ? String(snapshot.lastSync.status || 'event').toUpperCase() + ' · ' + timeLabel(snapshot.lastSync.at) + ' · ' + (snapshot.lastSync.message || 'Sync event')
        : 'No sync history has been recorded on this device for this workspace.';
      host.innerHTML =
        '<article class="hr-card"><div class="hr-card-head"><b>Local queue for selected business</b><span class="hr-state ' + statusClass(status) + '">' + statusLabel(status) + '</span></div><p>Pending: ' + pending + ' · Synced: ' + Number(snapshot.synced || 0) + ' · Failed: ' + failed + ' · Conflicts: ' + conflicts + ' · Unassigned local records: ' + unassigned + '</p><small>Awaiting approval: ' + Number(snapshot.awaitingApproval || 0) + ' · Auto-sync: ' + (snapshot.autoSyncEnabled ? 'enabled' : 'disabled') + ' · Network: ' + (navigator.onLine === false ? 'offline' : 'online') + '</small></article>' +
        '<article class="hr-card"><div class="hr-card-head"><b>Last device sync event</b><span class="hr-state neutral">DEVICE HISTORY</span></div><p>' + esc(history) + '</p></article>';
      addFinding('Offline sync','Local queue',status,'Pending ' + pending + '; synced ' + Number(snapshot.synced || 0) + '; failed ' + failed + '; conflicts ' + conflicts + '; unassigned ' + unassigned + '; awaiting approval ' + Number(snapshot.awaitingApproval || 0) + '.');
      addFinding('Offline sync','Automatic retry state',snapshot.autoSyncEnabled ? 'pass' : 'neutral','Automatic sync preference is ' + (snapshot.autoSyncEnabled ? 'enabled' : 'disabled') + '. This does not guarantee that a sync is currently running.');
      addFinding('Offline sync','Latest local sync history',snapshot.lastSync ? 'pass' : 'neutral',history);
      return snapshot;
    } catch (error) {
      setCard('hrSync','Offline sync monitor','neutral','Sync snapshot could not be read: ' + (error.message || String(error)),'No local or cloud records were changed.');
      addFinding('Offline sync','Local queue','neutral','Snapshot unavailable: ' + (error.message || String(error)));
      return null;
    }
  }
  function renderFindings() {
    const host = $('hrFindings');
    if (!host) return;
    const rows = state.findings;
    if (!rows.length) { host.textContent = 'No checks have been run.'; return; }
    host.innerHTML = '<table><thead><tr><th>Area</th><th>Check</th><th>Status</th><th>Finding</th></tr></thead><tbody>' +
      rows.map(row => '<tr><td>' + esc(row.section) + '</td><td>' + esc(row.label) + '</td><td><span class="hr-state ' + statusClass(row.status) + '">' + statusLabel(row.status) + '</span></td><td>' + esc(row.detail) + '</td></tr>').join('') +
      '</tbody></table>';
  }
  function renderMetrics(snapshot,data) {
    const host = $('hrMetrics');
    if (!host) return;
    const count = state.findings.filter(item => item.status === 'pass').length;
    const alerts = state.findings.filter(item => item.status === 'warn' || item.status === 'fail').length;
    const notVerified = state.findings.filter(item => item.status === 'neutral').length;
    const backupLabel = state.backup?.live ? (state.backup.latest?.conclusion || 'unknown') : 'NOT VERIFIED';
    host.innerHTML =
      '<article><small>Checks passing</small><b>' + count + '</b><span>' + alerts + ' attention item(s) · ' + notVerified + ' not verified</span></article>' +
      '<article><small>Pending sync</small><b>' + (snapshot ? Number(snapshot.pending || 0) : '—') + '</b><span>Selected workspace</span></article>' +
      '<article><small>Data exceptions</small><b>' + (data && data.exceptions != null ? data.exceptions : '—') + '</b><span>Product and branch-stock scan</span></article>' +
      '<article><small>Latest backup</small><b style="font-size:16px;text-transform:uppercase">' + esc(backupLabel) + '</b><span>' + esc(state.backup?.latest?.run_number ? 'Run #' + state.backup.latest.run_number : 'GitHub evidence') + '</span></article>';
  }
  function recycleTypeLabel(table) {
    return table === 'products' ? 'Product / inventory record'
      : table === 'customers' ? 'Customer record'
      : table === 'suppliers' ? 'Supplier record' : 'Business record';
  }
  async function loadRecycleBin() {
    const host = $('hrRecycle');
    if (!host) return;
    if (!state.client || !state.business?.id) {
      host.innerHTML = '<div class="hr-bin-empty">Select an active business workspace to review its recoverable records.</div>';
      return;
    }
    if (state.recycleLoading) return;
    state.recycleLoading = true;
    host.textContent = 'Loading recoverable records for the selected workspace…';
    try {
      const result = await state.client.rpc('list_recoverable_business_records',{
        p_business_id:state.business.id,p_limit:100
      });
      if (result.error) throw result.error;
      const rows = Array.isArray(result.data) ? result.data : [];
      state.recycleItems = rows;
      if (!rows.length) {
        host.innerHTML = '<div class="hr-bin-empty">No records are currently in this workspace’s recycle bin.</div><p class="hr-bin-status">New deletions from Products, Customers or Suppliers will appear here for 30 days.</p>';
        return;
      }
      host.innerHTML = '<div class="hr-bin-status">' + rows.length + ' recoverable or expired record(s) in ' + esc(state.business.name || 'the selected workspace') + '.</div><div class="hr-bin-list">' +
        rows.map(row => {
          const expired = row.is_expired === true;
          const shortId = String(row.record_id || '').slice(0,8);
          return '<article class="hr-bin-row"><div class="hr-bin-copy"><b>' + esc(recycleTypeLabel(row.record_table)) + (expired ? ' · Restore period expired' : '') + '</b>' +
            '<small>Record ID: ' + esc(shortId) + '… · Deleted: ' + esc(timeLabel(row.deleted_at)) + '</small>' +
            '<small>' + (expired ? 'Restore unavailable after ' : 'Restore available until ') + esc(timeLabel(row.expires_at)) + '</small></div>' +
            '<button type="button" data-recycle-restore="' + esc(row.bin_id) + '"' + (expired ? ' disabled' : '') + '>Restore record</button></article>';
        }).join('') + '</div><p class="hr-bin-status" id="hrRecycleStatus" role="status">Restoring a record returns the original row using its original ID. The original linked records were retained when the row was soft-deleted.</p>';
      host.querySelectorAll('button[data-recycle-restore]').forEach(button => {
        button.addEventListener('click',() => restoreRecycleRecord(button.dataset.recycleRestore,button));
      });
    } catch (_) {
      state.recycleItems = [];
      host.innerHTML = '<div class="hr-bin-error">The recycle bin could not be loaded. Confirm that your account has owner, administrator or manager access to this workspace. No records were changed.</div>';
    } finally {
      state.recycleLoading = false;
    }
  }
  async function restoreRecycleRecord(binId,button) {
    const row = state.recycleItems.find(item => String(item.bin_id) === String(binId));
    if (!row || row.is_expired) return;
    if (!window.confirm('Restore this ' + recycleTypeLabel(row.record_table).toLowerCase() + ' to the active workspace?')) return;
    const status = $('hrRecycleStatus');
    if (button) { button.disabled = true; button.textContent = 'Restoring…'; }
    if (status) status.textContent = 'Requesting a protected restore…';
    try {
      const result = await state.client.rpc('restore_business_record',{p_bin_id:binId});
      if (result.error) throw result.error;
      await loadRecycleBin();
    } catch (error) {
      if (status) status.textContent = error?.message || 'Restore could not be completed. The record was not changed.';
      if (button) { button.disabled = false; button.textContent = 'Restore record'; }
    }
  }
  async function runAll() {
    if (state.busy) return;
    state.busy = true;
    const refresh = $('hrRefresh');
    if (refresh) {refresh.disabled = true;refresh.textContent = 'Checking…';}
    state.findings = [];
    const access = await verifyAccess();
    if (!access.allowed) {
      const view = $('view');
      if (view) view.innerHTML = '<div class="panel"><h2>Business Health &amp; Reliability access restricted</h2><p class="panel-sub">' + esc(access.reason) + '</p></div>';
      state.busy = false;
      return;
    }
    state.client = access.client; state.business = access.business; state.session = access.session;
    const scope = access.business ? access.business.name + ' · ' + access.business.id : 'No active business selected';
    if ($('hrScope')) $('hrScope').textContent = 'Access verified · ' + (access.owner ? 'Business owner' : 'Platform developer') + ' · ' + scope + ' · Report time ' + new Date().toLocaleString();
    await checkSecurity(access);
    const syncPromise = checkSync(access);
    const dataPromise = checkDataIntegrity(access.client,access.business);
    const infrastructurePromise = checkInfrastructure(access);
    const diagnosticsPromise = checkDiagnostics();
    const backupPromise = refreshBackupCard();
    const recyclePromise = loadRecycleBin();
    const securityPosturePromise = checkProjectSecurityPosture(access);
    const results = await Promise.all([syncPromise,dataPromise,infrastructurePromise,diagnosticsPromise,backupPromise,recyclePromise,securityPosturePromise]);
    const snapshot = results[0], data = results[1];
    renderFindings();
    renderMetrics(snapshot,data);
    if (refresh) {refresh.disabled = false;refresh.textContent = 'Run all checks';}
    state.busy = false;
  }
  function exportReport() {
    if (!state.findings.length) return;
    const cell = value => {
      let text = String(value == null ? '' : value);
      if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g,'""') + '"';
    };
    const rows = [['Generated at',new Date().toISOString()],['Workspace',state.business?.name || 'Not selected'],['Business ID',state.business?.id || 'Not selected'],[],['Area','Check','Status','Finding']];
    state.findings.forEach(item => rows.push([item.section,item.label,statusLabel(item.status),item.detail]));
    const csv = rows.map(row => row.map(cell).join(',')).join('\r\n');
    const blob = new Blob([csv],{type:'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'koroma-leone-business-health-' + new Date().toISOString().slice(0,10) + '.csv';
    link.click();
    URL.revokeObjectURL(url);
  }
  async function refreshVisibility() {
    const button = $('healthReliabilityNavLink');
    if (!button) return;
    const access = await verifyAccess();
    state.allowed = access.allowed;
    button.hidden = !access.allowed;
  }
  async function open() {
    const access = await verifyAccess();
    if (!access.allowed) return;
    const button = $('healthReliabilityNavLink');
    document.querySelectorAll('[data-page]').forEach(item => item.classList.remove('active'));
    if (button) button.classList.add('active');
    $('sidebar')?.classList.remove('open');
    renderShell();
    $('hrRefresh')?.addEventListener('click',runAll);
    $('hrExport')?.addEventListener('click',exportReport);
    $('hrRecycleRefresh')?.addEventListener('click',loadRecycleBin);
    $('hrOpenAudit')?.addEventListener('click',()=>{ if (typeof window.setPage === 'function') window.setPage('audit'); });
    const projectReview = $('hrProjectSecurityReview');
    if (projectReview) projectReview.hidden = !access.developer;
    await runAll();
  }
  function bind() {
    const button = $('healthReliabilityNavLink');
    if (button) button.addEventListener('click',event => {event.preventDefault();event.stopPropagation();open();});
    window.addEventListener('whiteLionCloudReady',()=>setTimeout(refreshVisibility,0));
    window.addEventListener('whiteLionWorkspaceChanged',()=>setTimeout(refreshVisibility,0));
    window.addEventListener('whiteLionBranchChanged',()=>{if($('wlHealthPage'))runAll();});
    window.addEventListener('whiteLionCloudSignedOut',refreshVisibility);
    window.addEventListener('load',()=>setTimeout(refreshVisibility,350));
  }
  bind();
  window.KoromaBusinessHealth = {open,refresh:runAll,refreshVisibility};
})();