/* Koroma Leone Tech · Professional Bookkeeping & Accounting Workspace */
(function(){
"use strict";
if(window.KoromaBookkeeping)return;
const state={tab:"overview",context:null,cache:null,report:null,loading:false};
const $=id=>document.getElementById(id);
const today=()=>new Date().toISOString().slice(0,10);
const monthStart=()=>today().slice(0,8)+"01";
const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const number=value=>Number(value||0);
const money=(value,currency)=>{try{return new Intl.NumberFormat("en-SL",{style:"currency",currency:currency||"SLE",maximumFractionDigits:2}).format(number(value));}catch{return (currency||"SLE")+" "+number(value).toFixed(2);}};
const dateText=value=>value?new Date(value+"T00:00:00").toLocaleDateString():"—";
const allowedRoles=["owner","admin","manager","accountant"];
const canPost=role=>["owner","admin","accountant"].includes(String(role||"").toLowerCase());
const canFinanceWrite=role=>["owner","admin","manager","accountant"].includes(String(role||"").toLowerCase());
const canTax=canPost;
function context(){
 const cloud=window.whiteLionCloud,client=cloud?.getClient?.(),business=cloud?.getActiveBusiness?.();
 if(!client)throw new Error("The cloud service is not ready. Refresh after signing in.");
 if(!business?.id)throw new Error("Select or create a cloud business workspace first.");
 const role=String(business.role||"").toLowerCase();
 if(!allowedRoles.includes(role))throw new Error("This workspace role does not have finance access.");
 return {client,business,businessId:business.id,role,branch:cloud.getSelectedBranch?.()||null,userId:cloud.getSession?.()?.user?.id||null,approvalSettings:cloud.getApprovalSettings?.()||{},refreshApprovalSettings:cloud.refreshApprovalSettings,currency:business.currency_code||business.currency||"SLE"};
}
async function query(ctx,table,select,configure){
 let q=ctx.client.from(table).select(select).eq("business_id",ctx.businessId);
 if(configure)q=configure(q);
 const result=await q;if(result.error)throw result.error;return result.data||[];
}
async function rpc(ctx,name,args){const result=await ctx.client.rpc(name,args);if(result.error)throw result.error;return result.data;}
function toast(message){if(typeof window.toast==="function")window.toast(message);else if($("toast")){$("toast").textContent=message;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2500);}}
function pill(value){
 const v=String(value||"").toLowerCase(),tone=["paid","filed","settled","posted","reviewed"].includes(v)?"good":["overdue","failed","void"].includes(v)?"warn":"";
 return '<span class="bk-pill '+tone+'">'+esc(value||"—")+'</span>';
}
function kpi(label,value,note){return '<article class="bk-kpi"><small>'+esc(label)+'</small><b>'+value+'</b><span>'+esc(note)+'</span></article>';}
function table(headers,rows,empty){return '<div class="bk-table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+(rows||'<tr><td colspan="'+headers.length+'" class="bk-empty">'+esc(empty||"No records found.")+'</td></tr>')+'</tbody></table></div>';}
function input(name,label,type,value,attrs){return '<div class="bk-field"><label for="bk-'+name+'">'+esc(label)+'</label><input id="bk-'+name+'" name="'+esc(name)+'" type="'+(type||"text")+'" value="'+esc(value??"")+'" '+(attrs||"")+'></div>';}
function select(name,label,options,value){return '<div class="bk-field"><label for="bk-'+name+'">'+esc(label)+'</label><select id="bk-'+name+'" name="'+esc(name)+'">'+options.map(x=>'<option value="'+esc(x.value)+'" '+(String(x.value)===String(value)?"selected":"")+'>'+esc(x.label)+'</option>').join("")+'</select></div>';}
function shell(ctx){
 const tabs=[["overview","Overview"],["documents","Invoices & Receipts"],["ledger","General Ledger"],["cashbook","Cashbook"],["credit","Receivables & Payables"],["bank","Bank Reconciliation"],["payroll","Payroll Journals"],["tax","GST & Tax Centre"]];
 return '<div class="klt-bk"><section class="bk-hero"><div><div class="bk-kicker">KOROMA LEONE TECH · FINANCE SUITE</div><h1>Bookkeeping &amp; Accounting</h1><p>'+esc(ctx.business.name||"Active business")+' · '+esc(ctx.role)+' access · '+esc(ctx.currency)+' reporting currency. One business-scoped finance workspace.</p></div><div class="bk-actions"><button type="button" class="btn small" id="bkRefresh">Refresh</button><button type="button" class="btn small" id="bkExport">Export current view</button></div></section><nav class="bk-tabs" aria-label="Bookkeeping sections">'+tabs.map(([id,label])=>'<button type="button" data-bk-tab="'+id+'" class="'+(state.tab===id?"active":"")+'">'+label+'</button>').join("")+'</nav><div id="bkBody"></div></div>';
}
async function loadAll(ctx){
 const branchId=ctx.branch?.id,taxAccess=canTax(ctx.role),payrollAccess=canPost(ctx.role);
 const [obligations,cashbook,accounts,journals,profileResult,periods,sales,purchases,bankAccounts,bankLines,payrollRuns,payrollItems,products]=await Promise.all([
  query(ctx,"financial_obligations","id,obligation_type,party_name,description,reference,amount,amount_paid,due_date,status,branch_id,created_at",q=>q.order("due_date",{ascending:true}).limit(250)),
  query(ctx,"cashbook_entries","id,entry_type,category,description,amount,payment_method,entry_date,reference,branch_id,bank_account_id,created_at",q=>(branchId?q.eq("branch_id",branchId):q).order("entry_date",{ascending:false}).limit(250)),
  query(ctx,"chart_of_accounts","id,account_code,account_name,account_type,normal_balance,is_active",q=>q.order("account_code")),
  query(ctx,"journal_entries","id,entry_number,journal_date,memo,source_type,source_id,status,posted_at",q=>q.order("journal_date",{ascending:false}).limit(150)),
  taxAccess?ctx.client.from("business_tax_profiles").select("*").eq("business_id",ctx.businessId).maybeSingle():Promise.resolve({data:null,error:null}),
  taxAccess?query(ctx,"business_tax_periods","id,period_start,period_end,gst_rate_percent,standard_rated_sales,zero_rated_sales,exempt_sales,outside_scope_sales,eligible_input_gst,adjustments,output_gst,net_gst_due,return_status,filing_reference,payment_reference,filed_at,paid_at,notes",q=>q.order("period_start",{ascending:false}).limit(24)):Promise.resolve([]),
  query(ctx,"sales","id,reference,status,subtotal,discount,total,amount_paid,payment_method,created_at,customer_id,branch_id",q=>(branchId?q.eq("branch_id",branchId):q).order("created_at",{ascending:false}).limit(100)),
  query(ctx,"purchases","id,reference,status,total,amount_paid,created_at,supplier_id,branch_id",q=>(branchId?q.eq("branch_id",branchId):q).order("created_at",{ascending:false}).limit(100)),
  query(ctx,"bank_accounts","id,account_name,institution_name,account_type,account_last4,currency,opening_balance,is_active,branch_id",q=>q.eq("is_active",true).order("account_name")),
  query(ctx,"bank_statement_lines","id,bank_account_id,transaction_date,description,reference,amount,direction,status,matched_cashbook_entry_id,matched_by,matched_at",q=>q.order("transaction_date",{ascending:false}).limit(250)),
  payrollAccess?query(ctx,"payroll_runs","id,period_start,period_end,pay_date,status,gross_total,deduction_total,net_total,approved_by,approved_at,paid_at,created_at",q=>q.order("pay_date",{ascending:false}).limit(50)):Promise.resolve([]),
  payrollAccess?query(ctx,"payroll_items","id,payroll_run_id,employee_id,gross_pay,tax_deduction,other_deductions,net_pay,payment_reference,payment_status",q=>q.order("created_at",{ascending:false}).limit(1000)):Promise.resolve([]),
  query(ctx,"products","id,name",q=>q.order("name").limit(1000))
 ]);
 if(profileResult.error)throw profileResult.error;
 state.cache={obligations,cashbook,accounts,journals,profile:profileResult.data,periods,taxAccess,sales,purchases,bankAccounts,bankLines,payrollRuns,payrollItems,products,payrollAccess};
 return state.cache;
}
function renderOverview(ctx,data){
 const ar=data.obligations.filter(x=>x.obligation_type==="receivable"&&["open","part_paid"].includes(x.status));
 const ap=data.obligations.filter(x=>x.obligation_type==="payable"&&["open","part_paid"].includes(x.status));
 const sum=rows=>rows.reduce((n,x)=>n+Math.max(0,number(x.amount)-number(x.amount_paid)),0);
 const incoming=data.cashbook.filter(x=>x.entry_type==="income").reduce((n,x)=>n+number(x.amount),0);
 const outgoing=data.cashbook.filter(x=>x.entry_type==="expense").reduce((n,x)=>n+number(x.amount),0);
 const overdue=rows=>rows.filter(x=>x.due_date&&x.due_date<today());
 const issues=[];
 if(overdue(ar).length)issues.push('<div class="bk-alert"><b>Customer balances need follow-up</b>'+overdue(ar).length+' receivable records are past their entered due dates.</div>');
 if(overdue(ap).length)issues.push('<div class="bk-alert"><b>Supplier commitments need review</b>'+overdue(ap).length+' payable records are past their entered due dates.</div>');
 if(!issues.length)issues.push('<div class="bk-alert"><b>No date-based exceptions in the loaded records</b>Only recorded due dates are assessed; this is not a bank or fraud check.</div>');
 const rows=data.obligations.slice(0,8).map(x=>'<tr><td>'+esc(x.party_name)+'</td><td>'+esc(x.obligation_type)+'</td><td>'+money(number(x.amount)-number(x.amount_paid),ctx.currency)+'</td><td>'+esc(dateText(x.due_date))+'</td><td>'+pill(x.status)+'</td></tr>').join("");
 $("bkBody").innerHTML='<div class="bk-grid">'+kpi("Outstanding receivables",money(sum(ar),ctx.currency),ar.length+" open / part-paid customer balances")+kpi("Outstanding payables",money(sum(ap),ctx.currency),ap.length+" open / part-paid supplier balances")+kpi("Cashbook income",money(incoming,ctx.currency),"Loaded entries · "+data.cashbook.length+" records")+kpi("Cashbook expenses",money(outgoing,ctx.currency),"Read-only view · selected branch scope")+'</div><div class="bk-two"><section class="bk-panel"><div class="bk-panel-head"><div><h2>Financial follow-up</h2><div class="bk-sub">Based on recorded open obligations and due dates.</div></div></div>'+issues.join("")+'</section><section class="bk-panel"><div class="bk-panel-head"><div><h2>Accounting coverage</h2><div class="bk-sub">Existing cloud records used by this workspace.</div></div></div><div class="bk-alert"><b>'+data.accounts.length+' chart-of-account rows available</b>Chart data is business-scoped. Reports use posted journal entries only.</div><div class="bk-alert"><b>'+data.journals.filter(x=>x.status==="posted").length+' posted journals in the latest 100</b>Drafts and posted entries are shown separately in the ledger.</div><div class="bk-alert"><b>GST setup: '+esc(data.profile?.gst_registration_status||"not configured")+'</b>Tax worksheets require an owner, administrator or accountant to confirm registration and rates.</div></section></div><section class="bk-panel"><div class="bk-panel-head"><div><h2>Recent obligations</h2><div class="bk-sub">Customer receivables and supplier payables · this business only.</div></div><button type="button" class="btn small" data-bk-tab="credit">Open credit control</button></div>'+table(["Party","Type","Outstanding","Due date","Status"],rows,"No receivables or payables have been recorded for this workspace.")+'</section><p class="bk-footer">The dashboard uses recorded cashbook and obligation entries. Cashbook totals are not the same as bank-confirmed cash. General-ledger reports and statutory balances depend on complete, reconciled posting and opening balances.</p>';
 $("bkBody").querySelector("[data-bk-tab=credit]").onclick=()=>{state.tab="credit";render();};
}
async function renderLedger(ctx,data){
 const from=monthStart(),to=today();
 $("bkBody").innerHTML='<section class="bk-panel"><div class="bk-panel-head"><div><h2>Posted ledger and financial reports</h2><div class="bk-sub">Use the existing double-entry ledger. Posted journals are immutable; corrections require reversal entries.</div></div><span class="bk-pill">Cloud ledger</span></div><form class="bk-form" id="bkReportFilter">'+input("from","From date","date",from,"required")+input("to","To date","date",to,"required")+'<div class="bk-field full"><button class="btn primary" type="submit">Load ledger reports</button></div></form><div id="bkLedgerReports" class="bk-status">Loading posted-ledger reports…</div></section><div class="bk-two"><section class="bk-panel"><div class="bk-panel-head"><div><h2>Chart of accounts</h2><div class="bk-sub">Account code, type and normal balance.</div></div></div>'+table(["Code","Account","Type","Normal balance"],data.accounts.map(a=>'<tr><td>'+esc(a.account_code)+'</td><td>'+esc(a.account_name)+'</td><td>'+esc(a.account_type)+'</td><td>'+esc(a.normal_balance)+'</td></tr>').join(""),"No chart of accounts found. Initialize accounting through the secured workspace controls.")+'</section><section class="bk-panel"><div class="bk-panel-head"><div><h2>Recent journal entries</h2><div class="bk-sub">Latest 100 entries; posted records are immutable.</div></div></div>'+table(["Entry","Date","Memo","Source","Status"],data.journals.map(j=>'<tr><td>'+esc(j.entry_number||j.id.slice(0,8))+'</td><td>'+esc(dateText(j.journal_date))+'</td><td>'+esc(j.memo)+'</td><td>'+esc(j.source_type)+'</td><td>'+pill(j.status)+'</td></tr>').join(""),"No journal entries found.")+'</section></div>';
 const loadReports=async(start,end)=>{
  const host=$("bkLedgerReports");host.textContent="Loading reports…";
  try{
   if(end<start)throw new Error("The end date must not be before the start date.");
   const [income,trial,balance,cash]=await Promise.all([
    rpc(ctx,"accounting_income_statement",{p_business_id:ctx.businessId,p_from:start,p_to:end}),
    rpc(ctx,"accounting_trial_balance",{p_business_id:ctx.businessId,p_from:start,p_to:end}),
    rpc(ctx,"accounting_balance_sheet",{p_business_id:ctx.businessId,p_as_of:end}),
    rpc(ctx,"accounting_cash_flow",{p_business_id:ctx.businessId,p_from:start,p_to:end})
   ]);
   const incomes=(income||[]).map(x=>'<tr><td>'+esc(x.account_code)+'</td><td>'+esc(x.account_name)+'</td><td>'+esc(x.account_type)+'</td><td>'+money(x.amount,ctx.currency)+'</td></tr>').join("");
   const trials=(trial||[]).map(x=>'<tr><td>'+esc(x.account_code)+'</td><td>'+esc(x.account_name)+'</td><td>'+money(x.total_debit,ctx.currency)+'</td><td>'+money(x.total_credit,ctx.currency)+'</td><td>'+money(x.net_balance,ctx.currency)+'</td></tr>').join("");
   const balances=(balance||[]).map(x=>'<tr><td>'+esc(x.account_code)+'</td><td>'+esc(x.account_name)+'</td><td>'+esc(x.account_type)+'</td><td>'+money(x.amount,ctx.currency)+'</td></tr>').join("");
   const cashRows=(cash||[]).map(x=>'<tr><td>'+esc(x.account_name)+'</td><td>'+money(x.cash_in,ctx.currency)+'</td><td>'+money(x.cash_out,ctx.currency)+'</td><td>'+money(x.net_cash_flow,ctx.currency)+'</td></tr>').join("");
   const debit=(trial||[]).reduce((n,x)=>n+number(x.total_debit),0),credit=(trial||[]).reduce((n,x)=>n+number(x.total_credit),0);
   host.innerHTML='<div class="bk-grid">'+kpi("Income accounts",money((income||[]).filter(x=>x.account_type==="income").reduce((n,x)=>n+number(x.amount),0),ctx.currency),"Posted journal entries only")+kpi("Expense accounts",money((income||[]).filter(x=>x.account_type==="expense").reduce((n,x)=>n+number(x.amount),0),ctx.currency),"Posted journal entries only")+kpi("Trial balance difference",money(debit-credit,ctx.currency),Math.abs(debit-credit)<0.01?"Debits and credits match":"Review the posted journal balance")+kpi("Cash movement",money((cash||[]).reduce((n,x)=>n+number(x.net_cash_flow),0),ctx.currency),"Posted cash-account movements")+'</div><div class="bk-panel"><h2>Income statement</h2><div class="bk-sub">'+esc(start)+' to '+esc(end)+'</div>'+table(["Code","Account","Type","Amount"],incomes,"No posted income or expense lines in this period.")+'</div><div class="bk-panel"><h2>Trial balance</h2>'+table(["Code","Account","Debits","Credits","Net balance"],trials,"No trial balance rows.")+'</div><div class="bk-panel"><h2>Balance sheet</h2><div class="bk-sub">As of '+esc(end)+'</div>'+table(["Code","Account","Type","Balance"],balances,"No balance sheet rows.")+'</div><div class="bk-panel"><h2>Cash-flow report</h2>'+table(["Cash account","Cash in","Cash out","Net movement"],cashRows,"No posted cash-account movements.")+'</div><p class="bk-footer">These reports contain posted ledger transactions only. They are not an audit opinion, verified bank statement or statutory filing. Check ledger coverage and opening balances before relying on the reports.</p>';
   state.report={income,trial,balance,cash,from:start,to:end};
  }catch(error){host.innerHTML='<div class="bk-note">'+esc(error.message||"Accounting reports could not be loaded. Check finance access and migrations.")+'</div>';}
 };
 $("bkReportFilter").addEventListener("submit",event=>{event.preventDefault();const form=new FormData(event.currentTarget);loadReports(form.get("from"),form.get("to"));});
 loadReports(from,to);
 if(canPost(ctx.role))addJournalComposer(ctx,data);
}
function addJournalComposer(ctx,data){
 const panel=document.createElement("section");panel.className="bk-panel";
 panel.innerHTML='<div class="bk-panel-head"><div><h2>Post a manual journal</h2><div class="bk-sub">Owner, administrator or accountant only. Journals post permanently after validation and confirmation.</div></div></div><form id="bkJournalForm" class="bk-form">'+input("journalDate","Journal date","date",today(),"required")+input("journalMemo","Journal memo","text","","required maxlength=500")+'<div class="bk-field full"><label>Journal lines</label><div class="bk-sub">Select active accounts and enter a debit or credit per line. Total debits must equal total credits.</div><div id="bkJournalLines"></div><button class="btn small" type="button" id="bkAddJournalLine">＋ Add line</button></div><div class="bk-field full"><div id="bkJournalTotals" class="bk-status" aria-live="polite">Debits 0.00 · Credits 0.00</div><button class="btn primary" type="submit">Review and post journal</button></div></form>';
 $("bkBody").appendChild(panel);
 const host=$("bkJournalLines"),accounts=data.accounts.filter(a=>a.is_active);
 function totals(){let debit=0,credit=0;host.querySelectorAll(".bk-line-row").forEach(row=>{debit+=number(row.children[1].value);credit+=number(row.children[2].value);});$("bkJournalTotals").textContent="Debits "+money(debit,ctx.currency)+" · Credits "+money(credit,ctx.currency)+" · Difference "+money(debit-credit,ctx.currency);}
 function addLine(){
  const row=document.createElement("div");row.className="bk-line-row";
  row.innerHTML='<select aria-label="Account code"><option value="">Choose account</option>'+accounts.map(a=>'<option value="'+esc(a.account_code)+'">'+esc(a.account_code+" · "+a.account_name)+'</option>').join("")+'</select><input type="number" min="0" step="0.01" placeholder="Debit" aria-label="Debit"><input type="number" min="0" step="0.01" placeholder="Credit" aria-label="Credit"><input type="text" maxlength="180" placeholder="Line description" aria-label="Line description"><button type="button" class="btn small" aria-label="Remove journal line">×</button>';
  host.appendChild(row);row.addEventListener("input",totals);row.querySelector("button").onclick=()=>{row.remove();totals();};
 }
 addLine();addLine();$("bkAddJournalLine").onclick=addLine;
 $("bkJournalForm").onsubmit=async event=>{
  event.preventDefault();const form=new FormData(event.currentTarget),lines=[];
  host.querySelectorAll(".bk-line-row").forEach(row=>lines.push({code:row.children[0].value,debit:number(row.children[1].value),credit:number(row.children[2].value),description:row.children[3].value.trim()}));
  const debit=lines.reduce((n,x)=>n+x.debit,0),credit=lines.reduce((n,x)=>n+x.credit,0);
  if(lines.length<2||lines.some(x=>!x.code||((x.debit>0)===(x.credit>0))))return toast("Each journal line needs an account and exactly one positive debit or credit.");
  if(Math.abs(debit-credit)>0.009||debit<=0)return toast("Journal is not balanced. Debits and credits must match.");
  if(!confirm("Post this balanced journal permanently? Posted journals cannot be edited or deleted; corrections require a reversal."))return;
  try{await rpc(ctx,"post_general_journal",{p_business_id:ctx.businessId,p_journal_date:form.get("journalDate"),p_memo:String(form.get("journalMemo")||"").trim(),p_lines:lines});toast("Manual journal posted.");await render();}
  catch(error){toast(error.message||"Manual journal could not be posted.");}
 };
}
function renderCashbook(ctx,data){
 const total=type=>data.cashbook.filter(x=>x.entry_type===type).reduce((n,x)=>n+number(x.amount),0);
 $("bkBody").innerHTML='<div class="bk-grid">'+kpi("Income",money(total("income"),ctx.currency),"Loaded cashbook entries")+kpi("Expenses",money(total("expense"),ctx.currency),"Loaded cashbook entries")+kpi("Net cashbook movement",money(total("income")-total("expense"),ctx.currency),"Not a verified bank balance")+kpi("Visible entries",data.cashbook.length,"Latest 100 · selected branch scope")+'</div><section class="bk-panel"><div class="bk-panel-head"><div><h2>Cashbook register</h2><div class="bk-sub">Read-only register. New expense entries must go through the approved Expenses workflow; payable/receivable settlements post through the secured payment RPC.</div></div></div>'+table(["Date","Type","Category","Description","Payment method","Reference","Amount"],data.cashbook.map(x=>'<tr><td>'+esc(dateText(x.entry_date))+'</td><td>'+pill(x.entry_type)+'</td><td>'+esc(x.category)+'</td><td>'+esc(x.description)+'</td><td>'+esc(x.payment_method)+'</td><td>'+esc(x.reference||"—")+'</td><td><b>'+money(x.amount,ctx.currency)+'</b></td></tr>').join(""),"No cashbook entries are available for the current branch.")+'</section><p class="bk-footer">Cashbook entries are protected by business-role RLS and existing approval/daily-close triggers. This workspace does not bypass those controls.</p>';
}
function renderCredit(ctx,data){
 const obligations=data.obligations;
 const rows=obligations.map(x=>{
  const outstanding=Math.max(0,number(x.amount)-number(x.amount_paid));
  return '<tr><td><b>'+esc(x.party_name)+'</b><div class="bk-sub">'+esc(x.description)+'</div></td><td>'+esc(x.obligation_type)+'</td><td>'+money(x.amount,ctx.currency)+'</td><td>'+money(x.amount_paid,ctx.currency)+'</td><td><b>'+money(outstanding,ctx.currency)+'</b></td><td>'+esc(dateText(x.due_date))+'</td><td>'+pill(x.status)+'</td><td>'+(canFinanceWrite(ctx.role)&&outstanding>0?'<button type="button" class="btn small" data-bk-pay="'+esc(x.id)+'">Record payment</button>':'—')+'</td></tr>';
 }).join("");
 $("bkBody").innerHTML='<section class="bk-panel"><div class="bk-panel-head"><div><h2>Receivables and payables register</h2><div class="bk-sub">Record customer debt or supplier commitments. Data remains scoped to the active business.</div></div><span class="bk-pill">'+obligations.length+' records</span></div>'+(canFinanceWrite(ctx.role)?'<form id="bkObligationForm" class="bk-form">'+select("obligationType","Record type",[{value:"receivable",label:"Customer receivable"},{value:"payable",label:"Supplier payable"}],"receivable")+input("partyName","Customer or supplier name","text","","required maxlength=180")+input("description","Invoice / obligation description","text","","required maxlength=500")+input("reference","Invoice or reference number","text","","maxlength=120")+input("amount","Total amount","number","","required min=0.01 step=0.01")+input("dueDate","Due date","date",today())+'<div class="bk-field full"><button class="btn primary" type="submit">Save obligation</button></div></form>':'<div class="bk-note info">This role has read-only access. An owner, administrator or accountant can create or settle obligations.</div>')+'<div style="margin-top:16px">'+table(["Party / description","Type","Total","Paid","Outstanding","Due date","Status","Action"],rows,"No receivables or payables have been recorded.")+'</div></section>';
 if(canFinanceWrite(ctx.role)){
  $("bkObligationForm").onsubmit=async event=>{
   event.preventDefault();const f=new FormData(event.currentTarget),amount=number(f.get("amount"));
   if(amount<=0)return toast("Enter an amount greater than zero.");
   const payload={business_id:ctx.businessId,branch_id:ctx.branch?.id||null,obligation_type:f.get("obligationType"),party_name:String(f.get("partyName")||"").trim(),description:String(f.get("description")||"").trim(),reference:String(f.get("reference")||"").trim()||null,amount,amount_paid:0,due_date:f.get("dueDate")||null,status:"open"};
   try{const result=await ctx.client.from("financial_obligations").insert(payload);if(result.error)throw result.error;toast("Financial obligation saved.");await render();}
   catch(error){toast(error.message||"Obligation could not be saved. Check finance access.");}
  };
  $("bkBody").querySelectorAll("[data-bk-pay]").forEach(button=>button.onclick=()=>openPayment(ctx,button.dataset.bkPay));
 }
}
async function openPayment(ctx,id){
 const obligation=state.cache?.obligations.find(x=>x.id===id);if(!obligation)return;
 const remaining=Math.max(0,number(obligation.amount)-number(obligation.amount_paid));
 const amount=prompt("Outstanding balance: "+money(remaining,ctx.currency)+". Enter the payment amount:");if(amount===null)return;
 const value=Number(amount);if(!Number.isFinite(value)||value<=0||value>remaining)return toast("Enter a valid amount no greater than the outstanding balance.");
 const method=prompt("Payment method (cash, mobile money, bank transfer or card):","cash");if(method===null)return;
 const allowed=["cash","mobile money","bank transfer","card"];if(!allowed.includes(method.trim().toLowerCase()))return toast("Choose cash, mobile money, bank transfer or card.");
 const date=prompt("Payment date (YYYY-MM-DD):",today());if(date===null)return;if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return toast("Use a valid YYYY-MM-DD payment date.");
 const paymentMethod=method.trim().toLowerCase();
 let approvalSettings=ctx.approvalSettings||{};
 if(typeof ctx.refreshApprovalSettings==="function"){
  try{approvalSettings=await ctx.refreshApprovalSettings();}catch(error){return toast(error.message||"Could not refresh the expense approval rules. Payment was not recorded.");}
 }
 const payableApproval=obligation.obligation_type==="payable"&&Boolean(approvalSettings?.require_expense_approvals);
 if(payableApproval){
  if(!confirm("Submit a payment request for "+money(value,ctx.currency)+" against "+obligation.party_name+"? The payable will remain outstanding until an authorised approver approves and executes the request."))return;
  try{
   const requestId=crypto.randomUUID();
   await rpc(ctx,"create_business_payable_payment_approval",{p_business_id:ctx.businessId,p_client_request_id:requestId,p_obligation_id:id,p_amount:value,p_payment_method:paymentMethod,p_payment_date:date});
   toast("Payable payment request submitted. It is not yet recorded as paid; an authorised approver must approve it.");
   await render();
  }catch(error){toast(error.message||"Payable payment request could not be submitted.");}
  return;
 }
 const reference=prompt("Payment reference (optional):","");if(reference===null)return;
 if(!confirm("Record "+money(value,ctx.currency)+" against "+obligation.party_name+"? The payment will update the balance, cashbook, journal and audit record."))return;
 try{await rpc(ctx,"record_obligation_payment",{p_obligation_id:id,p_amount:value,p_payment_method:paymentMethod,p_payment_date:date,p_reference:reference.trim()||null});toast("Payment recorded and posted.");await render();}
 catch(error){toast(error.message||"Payment could not be posted. Check approval and period controls.");}
}
async function renderTax(ctx,data){
 if(!data.taxAccess){$("bkBody").innerHTML='<section class="bk-panel"><h2>Tax records are restricted</h2><p class="bk-sub">Only the business owner, administrator or accountant can view the tax registration profile and GST worksheets.</p></section>';return;}
 const profile=data.profile||{gst_registration_status:"not_configured",gst_rate_percent:15,accounting_year_start_month:1};
 const periods=data.periods||[];
 $("bkBody").innerHTML='<section class="bk-panel"><div class="bk-panel-head"><div><h2>Business tax profile</h2><div class="bk-sub">Owner, administrator or accountant access. Align this profile with current NRA registration documents.</div></div>'+pill(profile.gst_registration_status)+'</div>'+(canTax(ctx.role)?'<form id="bkTaxProfileForm" class="bk-form">'+select("gstStatus","GST registration status",[{value:"not_configured",label:"Not configured"},{value:"not_registered",label:"Not GST registered"},{value:"registered",label:"GST registered"},{value:"review_required",label:"Needs professional review"}],profile.gst_registration_status)+input("gstRate","GST rate (%)","number",profile.gst_rate_percent??15,"min=0 max=100 step=0.01")+input("taxId","Taxpayer identification number","text",profile.taxpayer_identification_number||"","maxlength=100")+input("gstNumber","GST registration number","text",profile.gst_registration_number||"","maxlength=100")+input("gstDate","GST effective date","date",profile.gst_effective_date||"")+select("yearStart","Accounting year begins",Array.from({length:12},(_,i)=>({value:i+1,label:new Date(2026,i,1).toLocaleDateString(undefined,{month:"long"})})),profile.accounting_year_start_month||1)+'<div class="bk-field full"><label for="bk-taxNotes">Internal tax notes</label><textarea id="bk-taxNotes" name="notes" maxlength="1200">'+esc(profile.notes||"")+'</textarea></div><div class="bk-field full"><button class="btn primary" type="submit">Save tax profile</button></div></form>':'<div class="bk-note info">Your role can view tax periods but cannot change the tax profile.</div>')+'<div class="bk-note">The 15% GST rate is an editable starting reference for standard-rated supplies, not a decision that every sale is taxable. The Finance Act 2026 changed some GST exemptions, so do not rely on old product classifications; confirm the current treatment of each supply, registration and input-tax eligibility with NRA guidance before using a return worksheet. <a href="https://mof.gov.sl/wp-content/uploads/2026/11/Fiscal-Strategy-Statement-FSS-2027.pdf" target="_blank" rel="noopener noreferrer">Ministry of Finance tax measures summary ↗</a>.</div><p class="bk-sub"><a href="https://www.nra.gov.sl/" target="_blank" rel="noopener noreferrer">National Revenue Authority of Sierra Leone ↗</a> · <a href="https://www.nra.gov.sl/tax-laws/" target="_blank" rel="noopener noreferrer">NRA tax laws ↗</a> · <a href="https://portal.nra.gov.sl/" target="_blank" rel="noopener noreferrer">NRA Single Taxpayer Portal · calculators ↗</a></p></section>'+
 '<section class="bk-panel"><div class="bk-panel-head"><div><h2>GST period worksheet</h2><div class="bk-sub">Enter verified sales classifications and eligible input tax manually. This is not an automatic tax filing.</div></div></div>'+(canTax(ctx.role)?'<form id="bkTaxPeriodForm" class="bk-form">'+input("periodStart","Period start","date",monthStart(),"required")+input("periodEnd","Period end","date",today(),"required")+input("standardSales","Standard-rated sales (before GST)","number","0","min=0 step=0.01")+input("zeroSales","Zero-rated sales","number","0","min=0 step=0.01")+input("exemptSales","Exempt sales","number","0","min=0 step=0.01")+input("outsideSales","Outside-scope sales","number","0","min=0 step=0.01")+input("inputGst","Eligible input GST","number","0","min=0 step=0.01")+input("adjustments","Adjustments (+/-)","number","0","step=0.01")+'<div class="bk-field full"><label for="bk-periodNotes">Evidence and reconciliation notes</label><textarea id="bk-periodNotes" name="notes" maxlength="2000"></textarea></div><div class="bk-field full"><button class="btn primary" type="submit">Save draft GST worksheet</button></div></form>':'<div class="bk-note info">Only an owner, administrator or accountant can prepare GST period worksheets.</div>')+'<div class="bk-note info">Output GST is calculated only on the standard-rated sales amount you enter. Zero-rated, exempt and outside-scope values are kept separate. Input tax credit is entered manually after invoice eligibility review.</div></section>'+
 '<section class="bk-panel"><div class="bk-panel-head"><div><h2>Saved tax periods</h2><div class="bk-sub">Draft, reviewed, filed and paid statuses are recorded with references.</div></div></div>'+table(["Period","Standard sales","Output GST","Eligible input GST","Net GST due","Status","Reference / action"],periods.map(p=>{
  const action=canTax(ctx.role)&&p.return_status!=="paid"?'<button type="button" class="btn small" data-bk-tax-status="'+esc(p.id)+'" data-status="'+esc(p.return_status)+'">Update status</button>':'—';
  return '<tr><td>'+esc(dateText(p.period_start))+' – '+esc(dateText(p.period_end))+'</td><td>'+money(p.standard_rated_sales,ctx.currency)+'</td><td>'+money(p.output_gst,ctx.currency)+'</td><td>'+money(p.eligible_input_gst,ctx.currency)+'</td><td><b>'+money(p.net_gst_due,ctx.currency)+'</b></td><td>'+pill(p.return_status)+'</td><td>'+esc(p.filing_reference||p.payment_reference||"—")+'<div style="margin-top:5px">'+action+'</div></td></tr>';
 }).join(""),"No GST worksheet periods have been created.")+'</section><p class="bk-footer">This workspace stores internal worksheets and workflow status only. It does not file returns, validate a taxpayer’s legal obligations, connect to NRA systems or replace a qualified Sierra Leone tax professional.</p>';
 if(canTax(ctx.role)){
  $("bkTaxProfileForm").onsubmit=async event=>{
   event.preventDefault();const f=new FormData(event.currentTarget),rate=Number(f.get("gstRate"));
   if(!Number.isFinite(rate)||rate<0||rate>100)return toast("Enter a valid GST rate from 0 to 100.");
   const payload={business_id:ctx.businessId,gst_registration_status:f.get("gstStatus"),gst_rate_percent:rate,taxpayer_identification_number:String(f.get("taxId")||"").trim()||null,gst_registration_number:String(f.get("gstNumber")||"").trim()||null,gst_effective_date:f.get("gstDate")||null,accounting_year_start_month:Number(f.get("yearStart")),notes:String(f.get("notes")||"").trim(),updated_by:ctx.userId};
   try{const result=await ctx.client.from("business_tax_profiles").upsert(payload,{onConflict:"business_id"});if(result.error)throw result.error;toast("Tax profile saved.");await render();}
   catch(error){toast(error.message||"Tax profile could not be saved.");}
  };
  $("bkTaxPeriodForm").onsubmit=async event=>{
   event.preventDefault();if(profile.gst_registration_status!=="registered")return toast("Set the verified GST registration status to GST registered before creating a return worksheet.");
   const f=new FormData(event.currentTarget),rate=number(profile.gst_rate_percent),start=f.get("periodStart"),end=f.get("periodEnd");
   if(end<start)return toast("Period end must not be before period start.");
   const payload={business_id:ctx.businessId,period_start:start,period_end:end,gst_rate_percent:rate,standard_rated_sales:number(f.get("standardSales")),zero_rated_sales:number(f.get("zeroSales")),exempt_sales:number(f.get("exemptSales")),outside_scope_sales:number(f.get("outsideSales")),eligible_input_gst:number(f.get("inputGst")),adjustments:number(f.get("adjustments")),notes:String(f.get("notes")||"").trim(),return_status:"draft",prepared_by:ctx.userId};
   try{const result=await ctx.client.from("business_tax_periods").insert(payload);if(result.error)throw result.error;toast("GST worksheet saved as draft.");await render();}
   catch(error){toast(error.message||"GST worksheet could not be saved.");}
  };
  $("bkBody").querySelectorAll("[data-bk-tax-status]").forEach(button=>button.onclick=()=>updateTaxStatus(ctx,button.dataset.bkTaxStatus,button.dataset.status));
 }
}
async function updateTaxStatus(ctx,id,current){
 const period=state.cache?.periods.find(x=>x.id===id);if(!period)return;
 const next=current==="draft"?"reviewed":current==="reviewed"?"filed":current==="filed"?"paid":null;
 if(!next)return toast("This tax worksheet is already in its final status.");
 const update={return_status:next};
 if(next==="reviewed"){update.reviewed_by=ctx.userId;update.reviewed_at=new Date().toISOString();}
 if(next==="filed"){const ref=prompt("Enter the NRA filing reference. The app does not submit the return to the NRA.");if(!ref?.trim())return;update.filing_reference=ref.trim();update.filed_at=new Date().toISOString();}
 if(next==="paid"){const ref=prompt("Enter the payment reference for the tax payment.");if(!ref?.trim())return;update.payment_reference=ref.trim();update.paid_at=new Date().toISOString();}
 if(!confirm("Change this GST worksheet to "+next+"?"))return;
 try{const result=await ctx.client.from("business_tax_periods").update(update).eq("business_id",ctx.businessId).eq("id",id);if(result.error)throw result.error;toast("GST worksheet status updated.");await render();}
 catch(error){toast(error.message||"Tax worksheet status could not be updated.");}
}
function renderDocuments(ctx,data){
 const salesRows=(data.sales||[]).map(x=>'<tr><td><b>'+esc(x.reference)+'</b></td><td>'+esc(dateText(String(x.created_at||"").slice(0,10)))+'</td><td>'+esc(x.status)+'</td><td>'+money(x.total,ctx.currency)+'</td><td>'+money(x.amount_paid,ctx.currency)+'</td><td>'+money(number(x.total)-number(x.amount_paid),ctx.currency)+'</td><td><button type="button" class="btn small" data-bk-print-sale="'+esc(x.id)+'">Download printable invoice / receipt</button></td></tr>').join("");
 const purchaseRows=(data.purchases||[]).map(x=>'<tr><td><b>'+esc(x.reference)+'</b></td><td>'+esc(dateText(String(x.created_at||"").slice(0,10)))+'</td><td>'+esc(x.status)+'</td><td>'+money(x.total,ctx.currency)+'</td><td>'+money(x.amount_paid,ctx.currency)+'</td><td>'+money(number(x.total)-number(x.amount_paid),ctx.currency)+'</td><td><button type="button" class="btn small" data-bk-print-purchase="'+esc(x.id)+'">Download printable purchase record</button></td></tr>').join("");
 $("bkBody").innerHTML='<div class="bk-grid">'+kpi("Sales invoices",data.sales.length,"Existing business sales records")+kpi("Sales value",money(data.sales.reduce((n,x)=>n+number(x.total),0),ctx.currency),"Recorded transaction totals")+kpi("Purchase records",data.purchases.length,"Existing supplier purchases")+kpi("Purchase value",money(data.purchases.reduce((n,x)=>n+number(x.total),0),ctx.currency),"Recorded purchase totals")+'</div><section class="bk-panel"><div class="bk-panel-head"><div><h2>Sales invoices and receipts</h2><div class="bk-sub">Print a customer document from the original sale header and line items. No duplicate invoice table is created.</div></div></div>'+table(["Reference","Date","Status","Total","Paid","Balance","Document"],salesRows,"No sales documents found for this business.")+'</section><section class="bk-panel"><div class="bk-panel-head"><div><h2>Supplier purchase records</h2><div class="bk-sub">Print a purchase record from the existing supplier purchase and line items.</div></div></div>'+table(["Reference","Date","Status","Total","Paid","Balance","Document"],purchaseRows,"No purchase records found for this business.")+'</section><div class="bk-note info">Printed documents reproduce the fields currently stored in the sales/purchase source records. Tax breakdowns, customer/supplier legal identifiers and statutory invoice fields are shown only where the source data contains them; do not treat this as a tax-compliant invoice until those fields are configured and independently accepted.</div>';
 $("bkBody").querySelectorAll("[data-bk-print-sale]").forEach(button=>button.onclick=()=>printSourceDocument(ctx,data,"sale",button.dataset.bkPrintSale));
 $("bkBody").querySelectorAll("[data-bk-print-purchase]").forEach(button=>button.onclick=()=>printSourceDocument(ctx,data,"purchase",button.dataset.bkPrintPurchase));
}
async function printSourceDocument(ctx,data,type,id){
 const sale=type==="sale",record=(sale?data.sales:data.purchases).find(x=>x.id===id);if(!record)return;
 try{
  const tableName=sale?"sale_items":"purchase_items",foreignKey=sale?"sale_id":"purchase_id";
  const lineSelect=sale?"id,product_id,quantity,unit_price,line_total":"id,product_id,quantity,unit_cost,line_total";
  const lineResult=await ctx.client.from(tableName).select(lineSelect).eq("business_id",ctx.businessId).eq(foreignKey,id);
  if(lineResult.error)throw lineResult.error;
  const productNames=new Map((data.products||[]).map(p=>[p.id,p.name]));
  const partyId=sale?record.customer_id:record.supplier_id;
  let partyName=sale?"Walk-in customer":"Supplier not recorded";
  if(partyId){
   const result=await ctx.client.from(sale?"customers":"suppliers").select("name").eq("business_id",ctx.businessId).eq("id",partyId).maybeSingle();
   if(!result.error&&result.data?.name)partyName=result.data.name;
  }
  const rows=(lineResult.data||[]).map(line=>'<tr><td>'+esc(productNames.get(line.product_id)||("Product "+String(line.product_id||"").slice(0,8)))+'</td><td>'+number(line.quantity).toLocaleString("en-SL")+'</td><td>'+money(sale?line.unit_price:line.unit_cost,ctx.currency)+'</td><td>'+money(line.line_total,ctx.currency)+'</td></tr>').join("");
  const subtotal=sale?number(record.subtotal):number(record.total);
  const discount=sale?number(record.discount):0;
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc((sale?"Sales invoice ":"Purchase record ")+record.reference)+'</title><style>body{font:14px/1.5 Arial,sans-serif;color:#17243a;margin:30px auto;max-width:850px;padding:0 18px}header{border-bottom:3px solid #172a45;padding-bottom:15px;margin-bottom:20px}h1{font-size:25px;margin:0}small,.muted{color:#6e7b90}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{text-align:left;padding:10px;border-bottom:1px solid #e6eaf1;font-size:12px}th{background:#f5f7fa;text-transform:uppercase;font-size:10px}.totals{margin:24px 0 0 auto;width:min(340px,100%)}.totals div{display:flex;justify-content:space-between;padding:6px;border-bottom:1px solid #e6eaf1}.strong{font-size:17px;font-weight:800}.note{margin-top:30px;color:#6e7b90;font-size:10px}@media print{body{margin:0;max-width:none}.no-print{display:none}}</style></head><body><header><small>KOROMA LEONE TECH · BUSINESS RECORD</small><h1>'+esc(sale?"Sales invoice / receipt":"Supplier purchase record")+'</h1><div class="muted">'+esc(ctx.business.name||"Business")+'</div></header><div><b>Reference:</b> '+esc(record.reference)+'<br><b>Date:</b> '+esc(String(record.created_at||"").slice(0,10))+'<br><b>'+esc(sale?"Customer":"Supplier")+':</b> '+esc(partyName)+'<br><b>Status:</b> '+esc(record.status)+'</div><table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Line total</th></tr></thead><tbody>'+rows+'</tbody></table><div class="totals"><div><span>Subtotal / purchase total</span><b>'+money(subtotal,ctx.currency)+'</b></div>'+(sale?'<div><span>Discount</span><b>'+money(discount,ctx.currency)+'</b></div>':"")+'<div class="strong"><span>Total</span><b>'+money(record.total,ctx.currency)+'</b></div><div><span>Paid</span><b>'+money(record.amount_paid,ctx.currency)+'</b></div><div><span>Outstanding</span><b>'+money(number(record.total)-number(record.amount_paid),ctx.currency)+'</b></div></div><p class="note">This document is generated from the current source transaction. Tax details and statutory invoice fields are not added or inferred. Confirm any legal invoice requirements with the relevant tax authority before issuing externally.</p><button class="no-print" onclick="window.print()">Print / Save as PDF</button></body></html>';
  const url=URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download="klt-"+type+"-"+String(record.reference||id).replace(/[^A-Za-z0-9_-]/g,"_")+".html";link.rel="noopener noreferrer";document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
 }catch(error){toast(error.message||"The source document could not be prepared.");}
}
function parseCsvRows(text){
 const rows=[];let row=[],field="",quoted=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i],next=text[i+1];
  if(quoted){if(ch==='"'&&next==='"'){field+='"';i++;}else if(ch==='"'){quoted=false;}else field+=ch;}
  else if(ch==='"'){quoted=true;}
  else if(ch===","){row.push(field);field="";}
  else if(ch==="\n"){row.push(field);if(row.some(x=>String(x).trim()!==""))rows.push(row);row=[];field="";}
  else if(ch!=="\r"){field+=ch;}
 }
 if(quoted)throw new Error("The CSV file has an unclosed quotation mark.");
 row.push(field);if(row.some(x=>String(x).trim()!==""))rows.push(row);
 return rows;
}
function parseBankCsv(text){
 const rows=parseCsvRows(text);if(rows.length<2)throw new Error("The CSV must contain a header and at least one statement row.");
 const normalize=value=>String(value||"").trim().toLowerCase().replace(/[^a-z0-9]/g,"");
 const header=rows[0].map(normalize);
 const find=names=>header.findIndex(x=>names.includes(x));
 const ix={date:find(["date","transactiondate","valuedate","postingdate"]),description:find(["description","details","narration","memo","particulars"]),reference:find(["reference","ref","transactionreference","externalreference"]),amount:find(["amount","value","transactionamount"]),direction:find(["direction","drcr","debitcredit","type","transactiontype"])};
 if(ix.date<0||ix.description<0||ix.amount<0)throw new Error("CSV needs Date, Description and Amount columns. Direction may be a separate column or indicated by a signed amount.");
 const dateISO=value=>{
  const raw=String(value||"").trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw;
  const m=raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if(m){const a=Number(m[1]),b=Number(m[2]),y=m[3];const day=a>12?a:b>12?b:a,month=a>12?b:b>12?a:b;return y+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0");}
  const parsed=new Date(raw);if(Number.isNaN(parsed.getTime()))throw new Error("Invalid statement date: "+raw);
  return parsed.toISOString().slice(0,10);
 };
 const result=rows.slice(1).map((row,index)=>{
  const rawAmount=String(row[ix.amount]||"").trim().replace(/[,\s]/g,"").replace(/[£$€]/g,"");
  const signed=Number(rawAmount);
  if(!Number.isFinite(signed)||signed===0)throw new Error("Invalid non-zero amount on CSV row "+(index+2)+".");
  const rawDirection=ix.direction>=0?normalize(row[ix.direction]):"";
  let direction="";
  if(["debit","dr","withdrawal","withdraw","payment","out"].includes(rawDirection))direction="debit";
  if(["credit","cr","deposit","receipt","in"].includes(rawDirection))direction="credit";
  if(!direction&&!rawDirection)direction=signed<0?"debit":"credit";
  if(!direction)throw new Error("Use debit/credit direction (or signed amounts) on CSV row "+(index+2)+".");
  const description=String(row[ix.description]||"").trim();
  if(!description)throw new Error("Description is missing on CSV row "+(index+2)+".");
  return {transaction_date:dateISO(row[ix.date]),description,reference:ix.reference>=0?String(row[ix.reference]||"").trim()||null:null,amount:Math.abs(signed),direction};
 });
 if(result.length>5000)throw new Error("A statement import is limited to 5,000 rows.");
 return result;
}
function renderBank(ctx,data){
 const accounts=data.bankAccounts||[],lines=data.bankLines||[];
 const unmatched=lines.filter(x=>x.status==="unmatched"),matched=lines.filter(x=>x.status==="matched");
 const accountOptions=accounts.map(a=>({value:a.id,label:a.account_name+" · "+a.institution_name+" · "+a.currency}));
 const activeAccount=accounts[0]||null;
 const rows=lines.map(line=>{
  const account=accounts.find(a=>a.id===line.bank_account_id);
  const candidates=data.cashbook.filter(c=>c.bank_account_id===line.bank_account_id&&Math.abs(number(c.amount)-number(line.amount))<0.01&&c.entry_type===(line.direction==="credit"?"income":"expense"));
  const chooser=candidates.length?'<select data-bk-candidate="'+esc(line.id)+'"><option value="">Choose matching cashbook entry</option>'+candidates.map(c=>'<option value="'+esc(c.id)+'">'+esc(dateText(c.entry_date))+' · '+esc(c.description)+' · '+money(c.amount,ctx.currency)+'</option>').join("")+'</select>':'<span class="bk-sub">'+(line.status==="matched"?"Already matched":"No exact same-account amount/direction candidate in the loaded cashbook rows")+'</span>';
  const action=line.status==="unmatched"&&canPost(ctx.role)&&candidates.length?'<button class="btn small" type="button" data-bk-match="'+esc(line.id)+'">Match</button>':"—";
  return '<tr><td>'+esc(dateText(line.transaction_date))+'</td><td>'+esc(account?.account_name||"Bank account")+'</td><td>'+esc(line.description)+'</td><td>'+esc(line.reference||"—")+'</td><td>'+esc(line.direction)+'</td><td>'+money(line.amount,ctx.currency)+'</td><td>'+pill(line.status)+'</td><td>'+chooser+'<div style="margin-top:5px">'+action+'</div></td></tr>';
 }).join("");
 $("bkBody").innerHTML='<div class="bk-grid">'+kpi("Bank / mobile-money accounts",accounts.length,"Active business accounts")+kpi("Unmatched statement lines",unmatched.length,"Based on latest 250 imported lines")+kpi("Matched statement lines",matched.length,"Matched to recorded cashbook entries")+kpi("Loaded statement lines",lines.length,"Business-scoped register")+'</div>'+
 '<section class="bk-panel"><div class="bk-panel-head"><div><h2>Bank and mobile-money accounts</h2><div class="bk-sub">Only store the account label, institution and last four digits. Do not enter full account numbers or credentials.</div></div></div>'+table(["Account","Institution","Type","Last four","Currency","Opening balance"],accounts.map(a=>'<tr><td>'+esc(a.account_name)+'</td><td>'+esc(a.institution_name)+'</td><td>'+esc(a.account_type)+'</td><td>'+esc(a.account_last4||"—")+'</td><td>'+esc(a.currency)+'</td><td>'+money(a.opening_balance,a.currency)+'</td></tr>').join(""),"No active bank or mobile-money accounts configured.")+(canPost(ctx.role)?'<form id="bkBankAccountForm" class="bk-form" style="margin-top:14px">'+input("bankAccountName","Account label","text","","required maxlength=100")+input("institutionName","Institution / provider","text","","required maxlength=120")+select("accountType","Account type",[{value:"bank",label:"Bank account"},{value:"mobile_money",label:"Mobile money"},{value:"cash_clearing",label:"Cash clearing"},{value:"other",label:"Other"}],"bank")+input("last4","Last four digits (optional)","text","","maxlength=4 pattern=[0-9]{4}")+input("bankCurrency","Currency code","text",ctx.currency,"required maxlength=3 pattern=[A-Za-z]{3}")+input("openingBalance","Opening balance","number","0","min=0 step=0.01")+select("branchId","Branch",[{value:"",label:"Business-wide / no branch"},...(ctx.branch?[{value:ctx.branch.id,label:ctx.branch.name}]:[])],"")+'<div class="bk-field full"><button class="btn primary" type="submit">Add account reference</button></div></form>':"")+'</section>'+
 '<section class="bk-panel"><div class="bk-panel-head"><div><h2>Import bank or mobile-money statement</h2><div class="bk-sub">CSV import uses the secured RPC, duplicate-reference protection and audit logging. This does not connect directly to the bank.</div></div></div>'+(canPost(ctx.role)?'<form id="bkBankImportForm" class="bk-form">'+select("bankAccount","Account",accountOptions,activeAccount?.id||"")+ '<div class="bk-field"><label for="bkBankFile">Statement CSV</label><input id="bkBankFile" type="file" accept=".csv,text/csv" required></div><div class="bk-field full"><div id="bkBankPreview" class="bk-status">Expected columns: Date, Description, Reference (optional), Amount, Direction (debit/credit).</div><button type="submit" class="btn primary">Import statement rows</button></div></form>':'<div class="bk-note info">Your role has read-only access to bank reconciliation. An owner, administrator or accountant can import and match statements.</div>')+'<div class="bk-note info">Direction mapping: credit = money received / cashbook income; debit = money paid / cashbook expense. CSV amounts may be signed if no Direction column is supplied. Verify the bank statement before importing.</div></section>'+
 '<section class="bk-panel"><div class="bk-panel-head"><div><h2>Statement reconciliation</h2><div class="bk-sub">Only exact account, amount and direction matches are offered. The database also validates the statement and cashbook record.</div></div></div>'+table(["Date","Account","Description","Reference","Direction","Amount","Status","Cashbook match"],rows,"No statement lines imported for this business.")+'</section>';
 if(canPost(ctx.role)){
  $("bkBankAccountForm")?.addEventListener("submit",async event=>{
   event.preventDefault();const f=new FormData(event.currentTarget),name=String(f.get("bankAccountName")||"").trim(),institution=String(f.get("institutionName")||"").trim(),last4=String(f.get("last4")||"").trim(),currency=String(f.get("bankCurrency")||"").trim().toUpperCase();
   if(last4&&!/^\d{4}$/.test(last4))return toast("Enter exactly four digits or leave last four blank.");
   if(!/^[A-Z]{3}$/.test(currency))return toast("Enter a valid three-letter currency code.");
   const payload={business_id:ctx.businessId,branch_id:f.get("branchId")||null,account_name:name,institution_name:institution,account_type:f.get("accountType"),account_last4:last4||null,currency,opening_balance:number(f.get("openingBalance")),is_active:true,created_by:ctx.userId};
   try{const result=await ctx.client.from("bank_accounts").insert(payload);if(result.error)throw result.error;toast("Bank account reference added.");await render();}
   catch(error){toast(error.message||"Bank account could not be added.");}
  });
  let pendingLines=[];
  $("bkBankFile")?.addEventListener("change",async event=>{
   const file=event.target.files?.[0];pendingLines=[];
   if(!file){$("bkBankPreview").textContent="Choose a CSV file.";return;}
   if(file.size>2*1024*1024){$("bkBankPreview").textContent="File exceeds the 2 MB import limit.";return;}
   try{pendingLines=parseBankCsv(await file.text());$("bkBankPreview").textContent=pendingLines.length+" rows ready for import. First row: "+pendingLines[0].transaction_date+" · "+pendingLines[0].direction+" · "+money(pendingLines[0].amount,ctx.currency);}
   catch(error){$("bkBankPreview").textContent=error.message||"CSV could not be read.";}
  });
  $("bkBankImportForm")?.addEventListener("submit",async event=>{
   event.preventDefault();const f=new FormData(event.currentTarget),accountId=String(f.get("bankAccount")||"");
   if(!accountId||!pendingLines.length)return toast("Choose an account and a valid statement CSV first.");
   if(!confirm("Import "+pendingLines.length+" statement rows? Duplicate references will be skipped. This will not create new cashbook transactions."))return;
   try{const result=await rpc(ctx,"import_bank_statement_lines",{p_bank_account_id:accountId,p_lines:pendingLines});toast("Statement import complete. "+number(result?.inserted_rows)+" new rows added.");await render();}
   catch(error){toast(error.message||"Statement import failed.");}
  });
  $("bkBody").querySelectorAll("[data-bk-match]").forEach(button=>button.onclick=async()=>{
   const lineId=button.dataset.bkMatch,select=$("bkBody").querySelector('[data-bk-candidate="'+lineId+'"]'),cashbookId=select?.value;
   if(!cashbookId)return toast("Choose a matching cashbook entry first.");
   if(!confirm("Match this statement line to the selected cashbook record? This adds a reconciliation link and audit event; it does not change the cashbook amount."))return;
   try{await rpc(ctx,"match_bank_statement_line",{p_statement_line_id:lineId,p_cashbook_entry_id:cashbookId});toast("Statement line matched.");await render();}
   catch(error){toast(error.message||"Statement match failed. The database rejected the match.");}
  });
 }
}
async function renderPayroll(ctx,data){
 if(!data.payrollAccess){$("bkBody").innerHTML='<section class="bk-panel"><h2>Payroll records are restricted</h2><p class="bk-sub">Only owners, administrators and accountants can view payroll details.</p></section>';return;}
 const runs=data.payrollRuns||[],items=data.payrollItems||[];
 const itemFor=run=>items.filter(x=>x.payroll_run_id===run.id);
 const rows=runs.map(run=>{
  const runItems=itemFor(run),paid=runItems.filter(x=>x.payment_status==="paid"),posted=data.journals.filter(j=>j.source_id===run.id&&["payroll_accrual","payroll_payment"].includes(j.source_type));
  const ready=["approved","paid"].includes(run.status);
  return '<tr><td>'+esc(dateText(run.pay_date))+'</td><td>'+esc(dateText(run.period_start))+' – '+esc(dateText(run.period_end))+'</td><td>'+money(run.gross_total,ctx.currency)+'</td><td>'+money(run.deduction_total,ctx.currency)+'</td><td>'+money(run.net_total,ctx.currency)+'</td><td>'+pill(run.status)+'</td><td>'+paid.length+'/'+runItems.length+' paid</td><td>'+posted.length+' journals</td><td>'+(ready?'<button type="button" class="btn small" data-bk-payroll-post="'+esc(run.id)+'">Post / verify journals</button>':"Approve payroll in HR &amp; Payroll first")+'</td></tr>';
 }).join("");
 $("bkBody").innerHTML='<div class="bk-grid">'+kpi("Payroll runs",runs.length,"Latest 50 records")+kpi("Approved / paid runs",runs.filter(x=>["approved","paid"].includes(x.status)).length,"Eligible for journal preparation")+kpi("Gross payroll",money(runs.reduce((n,x)=>n+number(x.gross_total),0),ctx.currency),"Latest loaded runs")+kpi("Net payroll",money(runs.reduce((n,x)=>n+number(x.net_total),0),ctx.currency),"Latest loaded runs")+'</div><section class="bk-panel"><div class="bk-panel-head"><div><h2>Payroll accounting journal control</h2><div class="bk-sub">Only approved payroll runs are eligible. Paid runs must have all employee payment references recorded.</div></div></div>'+table(["Pay date","Period","Gross","Deductions","Net","Run status","Items paid","Journal status","Action"],rows,"No payroll runs found for this business.")+'</section><div class="bk-note info">Posting uses separate accounts: 6200 salaries and wages, 2110 payroll tax deductions payable, 2120 other payroll deductions payable, 2130 net wages payable, and 1000 cash and bank. Approved runs post an accrual journal; fully paid runs also post the net-pay settlement. Existing payroll amounts and payment records are not changed by this action.</div>';
 $("bkBody").querySelectorAll("[data-bk-payroll-post]").forEach(button=>button.onclick=async()=>{
  const run=runs.find(x=>x.id===button.dataset.bkPayrollPost);if(!run)return;
  const runItems=itemFor(run);
  if(run.status==="paid"&&runItems.some(x=>x.payment_status!=="paid"||!String(x.payment_reference||"").trim()))return toast("This run is marked paid, but one or more employee payment references are missing.");
  if(!confirm("Prepare accounting journals for payroll run ending "+dateText(run.period_end)+"? "+(run.status==="paid"?"This will post the payroll accrual and the net-wage settlement.":"This will post the payroll accrual only; settlement waits until the run is marked paid.")+" Posted journals are immutable."))return;
  try{
   const result=await rpc(ctx,"post_payroll_run_journals",{p_business_id:ctx.businessId,p_payroll_run_id:run.id});
   toast("Payroll journals verified / posted. Accrual: "+String(result?.accrual_journal_id||"existing")+".");
   state.cache=null;await render();
  }catch(error){toast(error.message||"Payroll journal could not be posted. Check the run, deductions and accounting period.");}
 });
}
function exportCurrent(ctx,data){
 let rows=[];
 if(state.tab==="cashbook")rows=data.cashbook.map(x=>({date:x.entry_date,type:x.entry_type,category:x.category,description:x.description,amount:x.amount,method:x.payment_method,bank_account_id:x.bank_account_id,reference:x.reference}));
 else if(state.tab==="credit")rows=data.obligations.map(x=>({party:x.party_name,type:x.obligation_type,amount:x.amount,paid:x.amount_paid,outstanding:number(x.amount)-number(x.amount_paid),due:x.due_date,status:x.status,reference:x.reference}));
 else if(state.tab==="tax")rows=data.periods.map(x=>({start:x.period_start,end:x.period_end,standard_sales:x.standard_rated_sales,output_gst:x.output_gst,input_gst:x.eligible_input_gst,adjustments:x.adjustments,net_gst_due:x.net_gst_due,status:x.return_status,filing_reference:x.filing_reference,payment_reference:x.payment_reference}));
 else if(state.tab==="documents")rows=[...(data.sales||[]).map(x=>({document_type:"sale",reference:x.reference,date:x.created_at,status:x.status,total:x.total,paid:x.amount_paid,balance:number(x.total)-number(x.amount_paid)})),...(data.purchases||[]).map(x=>({document_type:"purchase",reference:x.reference,date:x.created_at,status:x.status,total:x.total,paid:x.amount_paid,balance:number(x.total)-number(x.amount_paid)}))];
 else if(state.tab==="bank")rows=data.bankLines.map(x=>({date:x.transaction_date,description:x.description,reference:x.reference,direction:x.direction,amount:x.amount,status:x.status,bank_account_id:x.bank_account_id}));
 else if(state.tab==="payroll")rows=data.payrollRuns.map(x=>({period_start:x.period_start,period_end:x.period_end,pay_date:x.pay_date,status:x.status,gross:x.gross_total,deductions:x.deduction_total,net:x.net_total,paid_at:x.paid_at}));
 else if(state.tab==="ledger"&&state.report)rows=state.report.trial||[];
 else rows=data.obligations.map(x=>({party:x.party_name,type:x.obligation_type,outstanding:number(x.amount)-number(x.amount_paid),due:x.due_date,status:x.status}));
 if(!rows.length)return toast("There are no rows to export in this view.");
 const headers=[...new Set(rows.flatMap(x=>Object.keys(x)))],cell=value=>{let text=String(value??"");if(/^[=+\-@]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';};
 const csv=[headers.map(cell).join(","),...rows.map(row=>headers.map(h=>cell(row[h])).join(","))].join("\r\n");
 const link=document.createElement("a"),url=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
 link.href=url;link.download="klt-bookkeeping-"+state.tab+"-"+today()+".csv";document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
}
async function render(){
 const host=$("view");if(!host)return;let ctx;
 try{ctx=context();}catch(error){host.innerHTML='<section class="klt-bk"><div class="bk-panel"><h2>Bookkeeping workspace unavailable</h2><p class="bk-sub">'+esc(error.message)+'</p></div></section>';return;}
 if(!navigator.onLine){host.innerHTML='<section class="klt-bk"><div class="bk-note">Connect to the internet to load the live cloud ledger and financial records. This workspace does not create offline journal or tax entries.</div></section>';return;}
 host.innerHTML='<section class="klt-bk"><div class="bk-panel"><h2>Loading business finance records…</h2><p class="bk-sub">Checking this workspace’s cashbook, ledger, obligations and tax records.</p></div></section>';
 try{await loadAll(ctx);}catch(error){host.innerHTML='<section class="klt-bk"><div class="bk-panel"><h2>Financial records could not be loaded</h2><p class="bk-sub">'+esc(error.message||"Check finance permissions, database migrations and connection.")+'</p><button class="btn small" id="bkTryAgain">Try again</button></div></section>';$("bkTryAgain").onclick=()=>render();return;}
 host.innerHTML=shell(ctx);
 host.querySelectorAll(".bk-tabs [data-bk-tab]").forEach(button=>button.addEventListener("click",()=>{state.tab=button.dataset.bkTab;render();}));
 $("bkRefresh").onclick=()=>render();
 $("bkExport").onclick=()=>exportCurrent(ctx,state.cache);
 if(state.tab==="overview")renderOverview(ctx,state.cache);
 if(state.tab==="documents")renderDocuments(ctx,state.cache);
 if(state.tab==="ledger")await renderLedger(ctx,state.cache);
 if(state.tab==="cashbook")renderCashbook(ctx,state.cache);
 if(state.tab==="credit")renderCredit(ctx,state.cache);
 if(state.tab==="bank")renderBank(ctx,state.cache);
 if(state.tab==="payroll")await renderPayroll(ctx,state.cache);
 if(state.tab==="tax")await renderTax(ctx,state.cache);
}
function bindEvents(){
 ["whiteLionCloudReady","whiteLionWorkspaceChanged","whiteLionBranchChanged"].forEach(name=>window.addEventListener(name,()=>{if(document.querySelector('[data-page="bookkeeping"]')?.classList.contains("active"))render();}));
}
window.KoromaBookkeeping={render,refresh:render};
bindEvents();
})();
