/* Koroma Leone Tech — owner-only, read-only financial integrity and risk centre. */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const LIMIT = 10000;
  const state = {
    access:null, business:null, client:null, period:'30', findings:[],
    coverage:[], metrics:null, loading:false, lastRun:null
  };

  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[ch]));
  const money = value => (state.business?.currency_code || 'SLE') + ' ' +
    Number(value || 0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
  const statusLabel = level => level === 'high' ? 'HIGH RISK' : level === 'attention' ? 'REVIEW' : 'OBSERVATION';
  const statusClass = level => level === 'high' ? 'high' : level === 'attention' ? 'attention' : 'note';

  function localDate(date=new Date()) {
    const year=date.getFullYear(), month=String(date.getMonth()+1).padStart(2,'0'), day=String(date.getDate()).padStart(2,'0');
    return year+'-'+month+'-'+day;
  }
  function fromDate(period) {
    if (period === 'all') return '0001-01-01';
    const d=new Date();
    d.setDate(d.getDate()-Math.max(1,Number(period)||30)+1);
    return localDate(d);
  }
  function validDate(value) {
    const text=String(value || '').slice(0,10);
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
  }
  function addFinding(level,area,title,detail,meta={}) {
    state.findings.push({
      level,area,title,detail:String(detail || ''),
      ref:String(meta.ref || ''), branch:String(meta.branch || ''),
      date:String(meta.date || ''), amount:Number.isFinite(Number(meta.amount)) && meta.amount !== null ? Number(meta.amount) : null
    });
  }
  function median(values) {
    const data=values.map(Number).filter(Number.isFinite).sort((a,b)=>a-b);
    if (!data.length) return 0;
    const middle=Math.floor(data.length/2);
    return data.length%2 ? data[middle] : (data[middle-1]+data[middle])/2;
  }
  function robustThreshold(values,multiplier=5) {
    const data=values.map(Number).filter(x=>Number.isFinite(x)&&x>0);
    if (data.length < 6) return null;
    const mid=median(data);
    const mad=median(data.map(x=>Math.abs(x-mid)));
    if (mad > 0) return Math.max(mid*multiplier,mid+6*1.4826*mad);
    return mid*multiplier;
  }
  function grouped(rows,keyFn) {
    const map=new Map();
    for (const row of rows) {
      const key=keyFn(row);
      if (!key) continue;
      if (!map.has(key)) map.set(key,[]);
      map.get(key).push(row);
    }
    return map;
  }
  function rowDate(row,field) { return validDate(row?.[field]); }
  function branchName(branches,id) {
    if (!id) return 'Unassigned / not recorded';
    const match=branches.find(item=>String(item.id)===String(id));
    return match?.name || 'Branch ' + String(id).slice(0,8);
  }
  function addCoverage(name,rows,error) {
    state.coverage.push({name,count:Array.isArray(rows)?rows.length:0,ok:!error,error:error ? (error.message || String(error)) : ''});
  }

  async function verifyOwner() {
    const cloud=window.whiteLionCloud;
    const client=cloud?.getClient?.();
    const session=cloud?.getSession?.();
    const business=cloud?.getActiveBusiness?.();
    if (!client || !session?.user || !business?.id) {
      return {allowed:false,reason:'Sign in and select a business workspace owned by your account.'};
    }
    const {data,error}=await client.from('business_members')
      .select('role,is_active')
      .eq('business_id',business.id)
      .eq('user_id',session.user.id)
      .eq('is_active',true)
      .maybeSingle();
    if (error) return {allowed:false,reason:'Owner membership could not be verified: '+error.message};
    const owner=!!data && data.is_active===true && String(data.role).toLowerCase()==='owner';
    return {allowed:owner,client,business,session,reason:owner?'':'This centre is available only to the active owner of the selected business.'};
  }

  async function readRows(client,businessId,table,columns,dateColumn,from) {
    try {
      let query=client.from(table).select(columns).eq('business_id',businessId);
      if (dateColumn && from && from !== '0001-01-01') query=query.gte(dateColumn,dateColumn.endsWith('_at') ? new Date(from+'T00:00:00').toISOString() : from);
      if (dateColumn) query=query.order(dateColumn,{ascending:false});
      const result=await query.limit(LIMIT);
      if (result.error) throw result.error;
      return {rows:result.data || [],error:null};
    } catch(error) {
      return {rows:null,error};
    }
  }

  function makeShell() {
    const view=$('view');
    if (!view) return;
    view.innerHTML =
      '<section id="wlFinancialIntegrity">' +
        '<header class="fi-hero"><div><div class="fi-kicker">KOROMA LEONE TECH · OWNER CONTROLS</div><h1>Financial Integrity &amp; Risk Centre</h1><p>Read-only monitoring for unusual transactions, refunds, expenses, cash variances, stock adjustments and accounting exceptions.</p><div class="fi-scope" id="fiScope">Verifying owner access…</div></div><div class="fi-toolbar"><label for="fiPeriod">Reporting period</label><select id="fiPeriod"><option value="7">Last 7 days</option><option value="30" selected>Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option><option value="all">All available records</option></select><button id="fiRun" type="button">Run risk checks</button><button id="fiExport" type="button" class="secondary" disabled>Export findings CSV</button></div></header>' +
        '<div class="fi-kpis" id="fiKpis"><article><small>High-risk flags</small><b>—</b><span>Waiting for scan</span></article><article><small>Items to review</small><b>—</b><span>Waiting for scan</span></article><article><small>Records inspected</small><b>—</b><span>Selected period</span></article><article><small>Data sources</small><b>—</b><span>Waiting for scan</span></article></div>' +
        '<section class="fi-panel"><div class="fi-panel-head"><div><h2>Risk findings</h2><p>Each item includes the reason it was flagged and the source reference where available.</p></div><select id="fiFilter" aria-label="Filter findings"><option value="all">All findings</option><option value="high">High risk</option><option value="attention">Needs review</option><option value="note">Observations</option></select></div><div id="fiFindings" class="fi-findings"><div class="fi-empty">Run the checks to inspect this workspace.</div></div></section>' +
        '<section class="fi-panel"><div class="fi-panel-head"><div><h2>Data coverage</h2><p>Failed or restricted source queries are shown as not verified, never treated as clean.</p></div></div><div id="fiCoverage" class="fi-coverage">Coverage information will appear after the scan.</div></section>' +
        '<p class="fi-foot">These are rule-based review signals, not proof of fraud, theft, misconduct or accounting error. Unusual transactions may be legitimate. The centre does not post, edit, approve, reverse, reconcile or delete any record. Each source query is capped at 10,000 rows. All findings must be reviewed against source documents and business context.</p>' +
      '</section>';

    if (!$('wlFinancialIntegrityStyles')) {
      const style=document.createElement('style');
      style.id='wlFinancialIntegrityStyles';
      style.textContent=
        '#wlFinancialIntegrity{display:grid;gap:13px;color:var(--ink,#17243a)}' +
        '#wlFinancialIntegrity .fi-hero{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;flex-wrap:wrap;padding:19px;border:1px solid #dce9df;border-radius:16px;background:linear-gradient(135deg,#fff,#f3faf5);box-shadow:var(--shadow,0 8px 26px rgba(18,34,57,.055))}' +
        '#wlFinancialIntegrity .fi-kicker{font-size:9px;font-weight:850;letter-spacing:1.5px;color:#087a43}' +
        '#wlFinancialIntegrity h1{font-size:clamp(22px,3vw,29px);margin:6px 0;color:#17243a;letter-spacing:-.6px}' +
        '#wlFinancialIntegrity .fi-hero p,#wlFinancialIntegrity .fi-panel-head p{margin:4px 0;color:#748197;font-size:11px;line-height:1.6}' +
        '#wlFinancialIntegrity .fi-scope{margin-top:10px;font-size:10px;color:#486253;font-weight:750;overflow-wrap:anywhere}' +
        '#wlFinancialIntegrity .fi-toolbar{display:grid;grid-template-columns:1fr 1fr;gap:7px;min-width:min(100%,245px)}' +
        '#wlFinancialIntegrity .fi-toolbar label{grid-column:1/-1;color:#64776b;font-size:10px;font-weight:800}' +
        '#wlFinancialIntegrity select,#wlFinancialIntegrity button{min-height:38px;border:1px solid #cddfd2;border-radius:9px;padding:8px 10px;background:#fff;color:#244332;font:inherit;font-size:11px}' +
        '#wlFinancialIntegrity button{background:#087a43;border-color:#087a43;color:#fff;font-weight:800}' +
        '#wlFinancialIntegrity button.secondary{background:#fff;color:#17432b}' +
        '#wlFinancialIntegrity button:disabled{opacity:.5;cursor:not-allowed}' +
        '#wlFinancialIntegrity .fi-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}' +
        '#wlFinancialIntegrity .fi-kpis article{min-width:0;padding:12px;border:1px solid #e3ebe5;border-radius:12px;background:#fff;box-shadow:var(--shadow,0 8px 26px rgba(18,34,57,.04))}' +
        '#wlFinancialIntegrity .fi-kpis small,#wlFinancialIntegrity .fi-kpis span{display:block;color:#718078;font-size:9px;line-height:1.45}' +
        '#wlFinancialIntegrity .fi-kpis b{display:block;margin:5px 0;color:#173b29;font-size:23px;overflow-wrap:anywhere}' +
        '#wlFinancialIntegrity .fi-panel{padding:15px;border:1px solid #e1e9e3;border-radius:14px;background:#fff;box-shadow:var(--shadow,0 8px 26px rgba(18,34,57,.04));min-width:0}' +
        '#wlFinancialIntegrity .fi-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px}' +
        '#wlFinancialIntegrity h2{margin:0;color:#203b2b;font-size:14px}' +
        '#wlFinancialIntegrity .fi-panel-head select{min-width:140px}' +
        '#wlFinancialIntegrity .fi-findings{display:grid;gap:8px}' +
        '#wlFinancialIntegrity .fi-item{padding:11px;border:1px solid #e5ece7;border-radius:11px;background:#fbfdfb;min-width:0}' +
        '#wlFinancialIntegrity .fi-item-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}' +
        '#wlFinancialIntegrity .fi-item b{font-size:11px;color:#253c2e}' +
        '#wlFinancialIntegrity .fi-chip{padding:4px 7px;border-radius:20px;font-size:8px;font-weight:900;letter-spacing:.35px;white-space:nowrap}' +
        '#wlFinancialIntegrity .fi-chip.high{background:#fdebed;color:#a22e39}' +
        '#wlFinancialIntegrity .fi-chip.attention{background:#fff3dc;color:#8b5b08}' +
        '#wlFinancialIntegrity .fi-chip.note{background:#edf1f7;color:#607087}' +
        '#wlFinancialIntegrity .fi-item p{margin:7px 0 4px;color:#4f6357;font-size:10px;line-height:1.55;overflow-wrap:anywhere}' +
        '#wlFinancialIntegrity .fi-item small{display:block;color:#7b8b80;font-size:9px;line-height:1.5;overflow-wrap:anywhere}' +
        '#wlFinancialIntegrity .fi-empty{padding:17px;border:1px dashed #dce7df;border-radius:10px;color:#748197;font-size:11px;line-height:1.5}' +
        '#wlFinancialIntegrity .fi-coverage{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}' +
        '#wlFinancialIntegrity .fi-source{padding:9px;border:1px solid #e7ece8;border-radius:9px;background:#fbfdfb;min-width:0}' +
        '#wlFinancialIntegrity .fi-source b{display:block;font-size:10px;color:#274332}' +
        '#wlFinancialIntegrity .fi-source span{display:block;margin-top:3px;font-size:9px;color:#718078;line-height:1.45;overflow-wrap:anywhere}' +
        '#wlFinancialIntegrity .fi-source.fail{border-color:#f0dfc0;background:#fffaf1}' +
        '#wlFinancialIntegrity .fi-foot{margin:0;padding:3px 2px;color:#7b8798;font-size:9px;line-height:1.65}' +
        '@media(max-width:760px){#wlFinancialIntegrity .fi-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}#wlFinancialIntegrity .fi-coverage{grid-template-columns:1fr}#wlFinancialIntegrity .fi-hero{padding:14px}#wlFinancialIntegrity .fi-panel{padding:12px}}';
      document.head.appendChild(style);
    }
  }

  function applyFilter() {
    const host=$('fiFindings');
    if (!host) return;
    const filter=$('fiFilter')?.value || 'all';
    const rows=state.findings.filter(item=>filter==='all'||item.level===filter);
    if (!rows.length) {
      host.innerHTML='<div class="fi-empty">No findings match this filter. This does not mean every financial risk is excluded.</div>';
      return;
    }
    host.innerHTML=rows.map(item=>
      '<article class="fi-item"><div class="fi-item-head"><b>'+esc(item.area)+' · '+esc(item.title)+'</b><span class="fi-chip '+statusClass(item.level)+'">'+statusLabel(item.level)+'</span></div>' +
      '<p>'+esc(item.detail)+'</p><small>' +
      (item.ref ? 'Reference: '+esc(item.ref)+' · ' : '') +
      (item.branch ? esc(item.branch)+' · ' : '') +
      (item.date ? esc(item.date)+' · ' : '') +
      (item.amount !== null ? 'Amount: '+esc(money(item.amount)) : 'Amount: not applicable') +
      '</small></article>'
    ).join('');
  }

  function renderCoverage() {
    const host=$('fiCoverage');
    if (!host) return;
    if (!state.coverage.length) {host.textContent='No source queries have been completed.';return;}
    host.innerHTML=state.coverage.map(item=>
      '<article class="fi-source '+(item.ok?'':'fail')+'"><b>'+esc(item.name)+'</b><span>' +
      (item.ok ? item.count+' record(s) inspected.' : 'NOT VERIFIED · '+item.error) +
      '</span></article>'
    ).join('');
  }

  function renderKpis() {
    const host=$('fiKpis');
    if (!host) return;
    const high=state.findings.filter(x=>x.level==='high').length;
    const attention=state.findings.filter(x=>x.level==='attention').length;
    const records=state.coverage.reduce((sum,item)=>sum+(item.ok?item.count:0),0);
    const ok=state.coverage.filter(x=>x.ok).length;
    host.innerHTML=
      '<article><small>High-risk flags</small><b>'+high+'</b><span>Require priority review</span></article>'+
      '<article><small>Items to review</small><b>'+attention+'</b><span>Check source documents</span></article>'+
      '<article><small>Records inspected</small><b>'+records.toLocaleString()+'</b><span>Across available sources</span></article>'+
      '<article><small>Data sources</small><b>'+ok+'/'+state.coverage.length+'</b><span>Successfully queried</span></article>';
    const exportButton=$('fiExport');
    if (exportButton) exportButton.disabled=!state.findings.length;
  }

  function detectTransactionOutliers(sales,returns,expenses,branches) {
    const rules=[
      {label:'Sales register',kind:'sale',rows:sales,value:row=>Number(row.total||0),date:row=>row.transaction_date,ref:row=>row.client_transaction_id||row.id},
      {label:'Returns & refunds',kind:'refund',rows:returns,value:row=>Number(row.refund_total||0),date:row=>validDate(row.created_at),ref:row=>row.id},
      {label:'Expense register',kind:'expense',rows:expenses,value:row=>Number(row.amount||0),date:row=>row.expense_date,ref:row=>row.id}
    ];
    for (const rule of rules) {
      const threshold=robustThreshold(rule.rows.map(rule.value),5);
      if (threshold===null) continue;
      for (const row of rule.rows) {
        const amount=rule.value(row);
        if (amount < threshold) continue;
        addFinding('attention',rule.label,'Unusually large '+rule.kind+' amount',
          'Recorded amount '+money(amount)+' is above the data-derived review threshold of '+money(threshold)+' for this source and period. This statistical flag is not evidence of wrongdoing; compare the original invoice, receipt and business context.',
          {ref:rule.ref(row),branch:branchName(branches,row.branch_id),date:rule.date(row),amount});
      }
    }
  }

  function detectDuplicateExpenses(rows,branches) {
    const groups=grouped(rows,row=>[
      row.branch_id||'',rowDate(row,'expense_date'),Number(row.amount||0).toFixed(2),
      String(row.category||'').trim().toLowerCase(),String(row.description||'').trim().toLowerCase(),
      String(row.payment_method||'').trim().toLowerCase()
    ].join('|'));
    for (const group of groups.values()) if (group.length>1) {
      const first=group[0];
      addFinding('attention','Expense register','Repeated expense pattern',
        group.length+' expense entries share the same date, branch, amount, category, description and payment method. This may be a genuine recurring or split expense; verify receipts before treating it as a duplicate.',
        {ref:group.map(x=>x.id).filter(Boolean).join(', '),branch:branchName(branches,first.branch_id),date:first.expense_date,amount:first.amount});
    }
  }

  function detectDuplicateCashbook(rows,branches) {
    const groups=grouped(rows,row=>{
      const reference=String(row.reference||'').trim().toLowerCase();
      return reference ? [row.branch_id||'',rowDate(row,'entry_date'),row.entry_type,Number(row.amount||0).toFixed(2),reference].join('|') : '';
    });
    for (const group of groups.values()) if (group.length>1) {
      const first=group[0];
      addFinding('attention','Cashbook','Repeated cashbook reference',
        group.length+' cashbook entries reuse the same reference, date, branch, movement type and amount. Confirm whether they represent one transaction recorded more than once.',
        {ref:group.map(x=>x.id).filter(Boolean).join(', '),branch:branchName(branches,first.branch_id),date:first.entry_date,amount:first.amount});
    }
  }

  function detectDuplicatePurchases(rows,branches) {
    const groups=grouped(rows,row=>String(row.client_transaction_id||'').trim());
    for (const [transactionId,group] of groups) if (transactionId && group.length>1) {
      addFinding('high','Purchases register','Repeated purchase transaction ID',
        group.length+' purchase rows reuse the same client transaction identifier. Verify the supplier invoice and local offline-sync receipt before treating these as separate purchases.',
        {ref:transactionId,branch:branchName(branches,group[0].branch_id),date:rowDate(group[0],'transaction_date'),amount:group.reduce((sum,x)=>sum+Number(x.total||0),0)});
    }
  }

  function detectStockBalanceMismatch(branchStock,costBalances,branches) {
    if (!Array.isArray(branchStock) || !Array.isArray(costBalances)) return;
    const map=new Map(costBalances.map(row=>[String(row.branch_id)+'|'+String(row.product_id),Number(row.quantity_on_hand||0)]));
    const stockKeys=new Set(branchStock.map(row=>String(row.branch_id)+'|'+String(row.product_id)));
    let mismatches=0;
    for (const row of branchStock) {
      const key=String(row.branch_id)+'|'+String(row.product_id);
      const quantity=Number(row.quantity_on_hand||0);
      const costQuantity=map.get(key);
      if (costQuantity===undefined || Math.abs(quantity-costQuantity)>0.001) {
        mismatches++;
        addFinding('attention','Inventory valuation','Stock quantity differs from cost ledger',
          'Branch stock shows '+quantity+' unit(s); inventory-cost balance shows '+(costQuantity===undefined?'no matching balance':costQuantity+' unit(s)')+'. Compare the stock card and inventory-cost movement history.',
          {ref:row.product_id,branch:branchName(branches,row.branch_id)});
      }
    }
    for (const row of costBalances) {
      const key=String(row.branch_id)+'|'+String(row.product_id);
      if (!stockKeys.has(key) && Number(row.quantity_on_hand||0)!==0) {
        mismatches++;
        addFinding('attention','Inventory valuation','Cost ledger has stock without a branch stock row',
          'Inventory-cost balance has '+Number(row.quantity_on_hand||0)+' unit(s), but no matching branch inventory row was returned.',
          {ref:row.product_id,branch:branchName(branches,row.branch_id)});
      }
    }
    if (!mismatches) addFinding('note','Inventory valuation','Stock and cost quantities agree',
      'The returned branch stock and inventory-cost balance rows have matching quantities. The scan is limited to records returned by the database queries.');
  }

  function detectSalesAndRefunds(sales,returns,branches) {
    const salesById=new Map(sales.map(row=>[String(row.id),row]));
    const returnsBySale=grouped(returns,row=>row.sale_id ? String(row.sale_id) : '');
    for (const [saleId,rows] of returnsBySale) {
      const sale=salesById.get(saleId);
      if (!sale) {
        addFinding('note','Returns & refunds','Original sale not in current data window',
          'The original sale was not returned by the selected sale query. This may be an older sale or a data-access limitation; verify it in the sales register.',
          {ref:saleId,branch:branchName(branches,rows[0].branch_id),date:validDate(rows[0].created_at)});
        continue;
      }
      const refundTotal=rows.reduce((sum,row)=>sum+Number(row.refund_total||0),0);
      const saleTotal=Number(sale.total||0);
      if (refundTotal>saleTotal+0.01) {
        addFinding('high','Returns & refunds','Recorded refunds exceed original sale total',
          'Refund records total '+money(refundTotal)+' against an original sale total of '+money(saleTotal)+'. Check return quantities, discounts and the original receipt.',
          {ref:saleId,branch:branchName(branches,sale.branch_id),date:validDate(rows[0].created_at),amount:refundTotal});
      }
      const exact=grouped(rows,row=>[validDate(row.created_at),Number(row.refund_total||0).toFixed(2),String(row.refund_method||'').toLowerCase()].join('|'));
      for (const matches of exact.values()) if (matches.length>1) {
        const first=matches[0];
        addFinding('attention','Returns & refunds','Repeated refund pattern',
          matches.length+' refund records against the same sale share the same local date, amount and refund method. This can be legitimate partial repayment, but should be checked against receipts and approvals.',
          {ref:matches.map(x=>x.id).join(', '),branch:branchName(branches,first.branch_id),date:validDate(first.created_at),amount:first.refund_total});
      }
    }

    const salesByBranch=grouped(sales,row=>String(row.branch_id||'unassigned'));
    for (const [branchId,branchSales] of salesByBranch) {
      const gross=branchSales.reduce((sum,row)=>sum+Number(row.total||0),0);
      const refund=returns.filter(row=>String(row.branch_id||'unassigned')===branchId).reduce((sum,row)=>sum+Number(row.refund_total||0),0);
      if (branchSales.length>=5 && gross>0 && refund/gross>=0.20) {
        addFinding('attention','Returns & refunds','High branch refund ratio',
          'Refunds are at least 20% of recorded sales value for this period ('+money(refund)+' refunds against '+money(gross)+' sales). This is a review threshold, not a fraud conclusion; consider product quality, seasonality and return policy.',
          {branch:branchName(branches,branchId==='unassigned'?null:branchId),amount:refund});
      }
    }
  }

  function detectCashVariance(rows,branches) {
    const nonzero=rows.filter(row=>Math.abs(Number(row.cash_variance||0))>=0.01);
    const threshold=robustThreshold(nonzero.map(row=>Math.abs(Number(row.cash_variance||0))),4);
    for (const row of nonzero) {
      const amount=Number(row.cash_variance||0);
      const high=threshold!==null && Math.abs(amount)>=threshold;
      addFinding(high?'high':'attention','Daily cash close',high?'Unusually large cash-count variance':'Cash-count variance recorded',
        'Expected cash '+money(row.expected_cash)+'; counted cash '+money(row.counted_cash)+'; recorded variance '+money(amount)+'. Review the signed close, tenders, refunds and supporting vouchers.',
        {ref:row.id,branch:branchName(branches,row.branch_id),date:row.close_date,amount});
    }
    const rejected=rows.filter(row=>row.status==='rejected');
    for (const row of rejected) {
      addFinding('note','Daily cash close','Cash close was rejected',
        'The daily close is marked rejected. Read the review note and source records before resubmission.',
        {ref:row.id,branch:branchName(branches,row.branch_id),date:row.close_date});
    }
  }

  function detectStockAdjustments(adjustments,movements,branches) {
    const approved=adjustments.filter(row=>row.status==='approved');
    const threshold=robustThreshold(approved.map(row=>Number(row.quantity||0)),4);
    for (const row of approved) {
      const qty=Number(row.quantity||0);
      if (threshold!==null && qty>=threshold) {
        addFinding('attention','Stock adjustments','Unusually large approved quantity adjustment',
          'Approved '+String(row.adjustment_type||'').toLowerCase()+' of '+qty+' units. This is larger than the historical review threshold for this reporting set. Check the approval note and physical count.',
          {ref:row.id,branch:branchName(branches,row.branch_id),date:validDate(row.created_at),amount:qty});
      }
    }
    const pending=adjustments.filter(row=>row.status==='pending');
    if (pending.length) {
      addFinding('note','Stock adjustments','Pending adjustment requests',
        pending.length+' stock adjustment request(s) remain pending. They have not been treated as completed or suspicious; check the normal approval queue.');
    }
    const adjustmentMoves=movements.filter(row=>String(row.movement_type||'').startsWith('adjustment_'));
    const movementThreshold=robustThreshold(adjustmentMoves.map(row=>Number(row.total_cost||0)),4);
    for (const row of adjustmentMoves) {
      const cost=Number(row.total_cost||0);
      if (movementThreshold!==null && cost>=movementThreshold && cost>0) {
        addFinding('attention','Inventory-cost movements','Unusually large adjustment value',
          'Inventory adjustment movement value is '+money(cost)+' with quantity in '+Number(row.quantity_in||0)+' and quantity out '+Number(row.quantity_out||0)+'. Verify the underlying stock adjustment and costing source.',
          {ref:row.source_type+':'+row.source_id,branch:branchName(branches,row.branch_id),date:validDate(row.created_at),amount:cost});
      }
    }
  }

  function detectJournals(entries,lines) {
    const posted=entries.filter(row=>row.status==='posted');
    const postedIds=new Set(posted.map(row=>String(row.id)));
    const totals=new Map();
    for (const line of lines) {
      const id=String(line.journal_entry_id||'');
      if (!postedIds.has(id)) continue;
      const value=totals.get(id)||{debit:0,credit:0,count:0};
      value.debit+=Number(line.debit||0);
      value.credit+=Number(line.credit||0);
      value.count++;
      totals.set(id,value);
    }
    for (const entry of posted) {
      const value=totals.get(String(entry.id));
      if (!value || value.count<2 || Math.abs(value.debit-value.credit)>0.01) {
        addFinding('high','General ledger','Posted journal needs balance review',
          'Posted entry contains missing lines or an imbalance. Debits '+money(value?.debit||0)+'; credits '+money(value?.credit||0)+'; lines '+(value?.count||0)+'.',
          {ref:entry.id,date:entry.journal_date,amount:Math.abs((value?.debit||0)-(value?.credit||0))});
      }
    }
  }

  async function runChecks() {
    if (state.loading) return;
    state.loading=true;
    const run=$('fiRun');
    if (run) {run.disabled=true;run.textContent='Checking…';}
    state.findings=[];state.coverage=[];state.metrics=null;
    const access=await verifyOwner();
    if (!access.allowed) {
      const view=$('view');
      if (view) view.innerHTML='<div class="panel"><h2>Financial Integrity Centre restricted</h2><p class="panel-sub">'+esc(access.reason)+'</p></div>';
      state.loading=false;
      return;
    }
    state.access=access;state.client=access.client;state.business=access.business;
    const businessId=access.business.id;
    const period=$('fiPeriod')?.value || state.period || '30';
    state.period=period;
    const from=fromDate(period);
    const today=localDate();
    const sinceTimestamp=new Date(from+'T00:00:00').toISOString();

    const specs=[
      ['Sales','offline_sales','id,branch_id,total,subtotal,transaction_date,client_transaction_id','transaction_date'],
      ['Purchases','offline_purchases','id,branch_id,total,transaction_date,client_transaction_id','transaction_date'],
      ['Refunds','offline_sale_returns','id,sale_id,branch_id,refund_total,refund_method,created_at','created_at'],
      ['Expenses','expenses','id,branch_id,category,description,amount,payment_method,expense_date','expense_date'],
      ['Cashbook','cashbook_entries','id,branch_id,entry_type,category,description,amount,payment_method,entry_date,reference,created_at','entry_date'],
      ['Daily cash closes','daily_cash_closings','id,branch_id,close_date,status,expected_cash,counted_cash,cash_variance,flags,submitted_at','close_date'],
      ['Stock adjustments','stock_adjustments','id,branch_id,product_id,adjustment_type,quantity,reason,status,requested_by,approved_by,created_at,decided_at','created_at'],
      ['Branch stock','branch_inventory','branch_id,product_id,quantity_on_hand',''],
      ['Inventory-cost balances','inventory_cost_balances','branch_id,product_id,quantity_on_hand',''],
      ['Inventory-cost movements','inventory_cost_movements','id,branch_id,product_id,movement_type,source_type,source_id,quantity_in,quantity_out,unit_cost,total_cost,created_at','created_at'],
      ['Bank statement lines','bank_statement_lines','id,bank_account_id,transaction_date,description,reference,amount,direction,status','transaction_date'],
      ['Posted journals','journal_entries','id,status,journal_date','journal_date'],
      ['Journal lines','journal_lines','journal_entry_id,debit,credit','']
    ];
    const queryPromises=specs.map(([label,table,columns,dateColumn])=>
      readRows(access.client,businessId,table,columns,dateColumn,dateColumn?from:'')
    );
    const [branchResult,...queryResults]=await Promise.all([
      access.client.from('branches').select('id,name').eq('business_id',businessId).limit(500),
      ...queryPromises
    ]);
    const branches=!branchResult.error?(branchResult.data||[]):[];
    const resultMap={};
    specs.forEach((spec,index)=>{
      const [label]=spec, result=queryResults[index];
      resultMap[label]=result;
      addCoverage(label,result.rows,result.error);
    });
    addCoverage('Branches',branches,branchResult.error);

    const rows=name=>resultMap[name]?.rows || [];
    const sales=rows('Sales'),purchases=rows('Purchases'),returns=rows('Refunds'),expenses=rows('Expenses'),
      cashbook=rows('Cashbook'),closes=rows('Daily cash closes'),adjustments=rows('Stock adjustments'),
      movements=rows('Inventory-cost movements'),branchStock=rows('Branch stock'),costBalances=rows('Inventory-cost balances'),bank=rows('Bank statement lines'),
      journals=rows('Posted journals'),journalLines=rows('Journal lines');

    const salesByClientId=grouped(sales,row=>String(row.client_transaction_id||'').trim());
    for (const [transactionId,group] of salesByClientId) if (transactionId && group.length>1) {
      addFinding('high','Sales register','Repeated sale transaction ID',
        group.length+' sales rows reuse the same client transaction identifier. Verify the offline sync history and original receipts.',
        {ref:transactionId,branch:branchName(branches,group[0].branch_id),date:rowDate(group[0],'transaction_date'),amount:group.reduce((sum,x)=>sum+Number(x.total||0),0)});
    }

    detectSalesAndRefunds(sales,returns,branches);
    detectDuplicatePurchases(purchases,branches);
    detectTransactionOutliers(sales,returns,expenses,branches);
    if (resultMap['Branch stock']?.rows && resultMap['Inventory-cost balances']?.rows) {
      detectStockBalanceMismatch(branchStock,costBalances,branches);
    } else {
      addFinding('note','Inventory valuation','Stock-to-cost comparison not verified',
        'One or both stock quantity sources were unavailable. Review the data coverage panel; unavailable data is not treated as a clean reconciliation.');
    }
    detectDuplicateExpenses(expenses,branches);
    detectDuplicateCashbook(cashbook,branches);
    detectCashVariance(closes,branches);
    detectStockAdjustments(adjustments,movements,branches);
    detectJournals(journals,journalLines);

    const unmatched=bank.filter(row=>row.status==='unmatched');
    if (unmatched.length) {
      const total=unmatched.reduce((sum,row)=>sum+Math.abs(Number(row.amount||0)),0);
      addFinding('note','Bank & mobile money','Unmatched imported statement lines',
        unmatched.length+' statement line(s), totalling '+money(total)+', remain unmatched. These may be awaiting normal reconciliation; no provider balance or live account position is implied.',
        {amount:total});
    }
    if (state.coverage.every(item=>!item.ok)) {
      addFinding('note','Data coverage','No source data could be verified',
        'The owner page is available, but the database queries were unavailable. Check network access, table permissions and Supabase connectivity.');
    } else if (!state.findings.length) {
      addFinding('note','Risk scan','No rule-based review signals detected',
        'No findings matched the current rules in the available records. This is not a guarantee that fraud, error or policy breaches are absent.');
    }

    state.lastRun=new Date();
    if ($('fiScope')) $('fiScope').textContent=
      'Owner access verified · '+(access.business.name||'Selected business')+' · Period '+(period==='all'?'All available records':period+' days')+' · Checked '+state.lastRun.toLocaleString();
    applyFilter();
    renderCoverage();
    renderKpis();
    if (run) {run.disabled=false;run.textContent='Run risk checks';}
    state.loading=false;
  }

  function exportCsv() {
    if (!state.findings.length) return;
    const cell=value=>{
      let text=String(value==null?'':value);
      if (/^[=+\-@\t\r]/.test(text)) text="'"+text;
      return '"'+text.replace(/"/g,'""')+'"';
    };
    const rows=[
      ['Generated at',state.lastRun?.toISOString()||new Date().toISOString()],
      ['Business',state.business?.name||''],
      ['Business ID',state.business?.id||''],
      ['Period',state.period],
      [],
      ['Risk level','Area','Finding','Details','Reference','Branch','Date','Amount']
    ];
    state.findings.forEach(item=>rows.push([
      statusLabel(item.level),item.area,item.title,item.detail,item.ref,item.branch,item.date,item.amount===null?'':item.amount
    ]));
    const csv=rows.map(row=>row.map(cell).join(',')).join('\r\n');
    const blob=new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8;'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;
    link.download='koroma-leone-financial-integrity-'+new Date().toISOString().slice(0,10)+'.csv';
    document.body.appendChild(link);link.click();link.remove();
    URL.revokeObjectURL(url);
  }

  async function refreshVisibility() {
    const button=$('financialIntegrityNavLink');
    if (!button) return;
    const access=await verifyOwner();
    button.hidden=!access.allowed;
  }

  async function open() {
    const access=await verifyOwner();
    if (!access.allowed) return;
    document.querySelectorAll('[data-page]').forEach(item=>item.classList.remove('active'));
    const button=$('financialIntegrityNavLink');
    if (button) button.classList.add('active');
    $('sidebar')?.classList.remove('open');
    makeShell();
    $('fiRun')?.addEventListener('click',runChecks);
    $('fiExport')?.addEventListener('click',exportCsv);
    $('fiFilter')?.addEventListener('change',applyFilter);
    $('fiPeriod')?.addEventListener('change',()=>runChecks());
    await runChecks();
  }

  function bind() {
    const button=$('financialIntegrityNavLink');
    button?.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation();open();
    });
    window.addEventListener('whiteLionCloudReady',()=>setTimeout(refreshVisibility,0));
    window.addEventListener('whiteLionWorkspaceChanged',()=>{
      setTimeout(refreshVisibility,0);
      if ($('wlFinancialIntegrity')) runChecks();
    });
    window.addEventListener('whiteLionBranchChanged',()=>{if($('wlFinancialIntegrity'))runChecks();});
    window.addEventListener('whiteLionCloudSignedOut',refreshVisibility);
    window.addEventListener('load',()=>setTimeout(refreshVisibility,400));
  }

  bind();
  window.KoromaFinancialIntegrity = {open,refresh:runChecks,refreshVisibility};
})();