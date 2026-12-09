/* Koroma Leone Tech — Photo Studio workspace module. */
(function(){
'use strict';
var AI_EDITING_PAUSED = true; // Legacy OpenAI editor remains paused; Gemini has its own secure endpoint.
if(window.KoromaPhotoStudio)return;
var activeTab='overview',activeBusinessId='',D={packages:[],bookings:[],payments:[],equipment:[],gallery:[],audit:[],aiUsage:[]},membershipRole='viewer',busy=false;
var editor={image:null,imageUrl:'',fileName:'',cutout:null,bgImage:null,bgUrl:'',rotation:0,flip:false,ratio:'original',brightness:100,contrast:100,saturation:100,warmth:0,smooth:0,exposure:0,vibrance:0,temperature:0,tint:0,straighten:0,cropX:0,cropY:0,showOriginal:false,text:'',textColor:'#ffffff',background:'#e9edf2',maskCanvas:null,maskHasEdits:false,painting:false,maskLastPoint:null,activeTool:'heal',retouchSize:28,retouchOpacity:85,retouchHardness:62,retouchCanvas:null,retouchWorking:null,retouchPainting:false,retouchLastPoint:null,retouchCurrentStroke:[],retouchStrokes:[],retouchRedo:[],cloneSource:null,cloneSourceMode:false,cloneOffset:null,previewScheduled:false,aiHistory:[],editSessionId:'',editSessionFileName:'',editVersions:[],editHistorySaving:false,editHistoryPromise:null,activeVideoJob:null,aiReference:null,aiReferenceUrl:''};
var segmentationEngine=null,freeImageResultDataUrl='',editCompareUrls=[];
var root=function(){return document.getElementById('view')};
var client=function(){return window.whiteLionCloud&&window.whiteLionCloud.getClient&&window.whiteLionCloud.getClient()};
var business=function(){return window.whiteLionCloud&&window.whiteLionCloud.getActiveBusiness&&window.whiteLionCloud.getActiveBusiness()};
var session=function(){return window.whiteLionCloud&&window.whiteLionCloud.getSession&&window.whiteLionCloud.getSession()};
var manager=function(){return ['owner','admin','manager'].indexOf(membershipRole)>=0};
var financeViewer=function(){return manager()||membershipRole==='accountant'};
var esc=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var currency=function(){return (business()&&business().currency_code)||'SLE'};
var money=function(v){try{return new Intl.NumberFormat('en-SL',{style:'currency',currency:currency(),maximumFractionDigits:2}).format(Number(v||0))}catch(e){return currency()+' '+Number(v||0).toLocaleString()}};
var dateOnly=function(v){if(!v)return '—';var d=new Date(v+'T00:00:00');return isNaN(d.getTime())?'—':d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})};
var dateTime=function(v){if(!v)return '—';var d=new Date(v);return isNaN(d.getTime())?'—':d.toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})};
var localDate=function(){var d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10)};
var token=function(){return window.crypto&&window.crypto.randomUUID?window.crypto.randomUUID():'klt-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12)};
var title=function(v){return String(v||'').replaceAll('_',' ').replace(/\b\w/g,function(x){return x.toUpperCase()})};
function notify(message,bad){var t=document.getElementById('toast');if(t){t.textContent=message;t.style.background=bad?'#8f2936':'#123b2b';t.classList.add('show');window.setTimeout(function(){t.classList.remove('show')},4200)}else alert(message)}
function addStyles(){
 if(document.getElementById('kps-v1-css'))return;
 var s=document.createElement('style');s.id='kps-v1-css';
 s.textContent=[
 '.kve-shortcut{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:4px 0}.kve-shortcut>div{min-width:0}.kve-shortcut .kps-sub{max-width:700px}.kve-shortcut .kps-btn{flex-shrink:0}@media(max-width:600px){.kve-shortcut{align-items:stretch;flex-direction:column}.kve-shortcut .kps-btn{width:100%}}','.kps{max-width:1500px;margin:auto;color:var(--ink,#17243a)}.kps *{box-sizing:border-box}.kps-head{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;margin:4px 0 20px}.kps-brand{display:flex;align-items:center;gap:13px}.kps-mark{width:48px;height:48px;border-radius:15px;display:grid;place-items:center;background:linear-gradient(145deg,#0e765a,#12b88b);color:#fff;font-size:24px;box-shadow:0 9px 24px #0c8b662c}.kps-head h1{margin:0;font-size:clamp(23px,3vw,31px);letter-spacing:-.6px}.kps-head p{margin:5px 0 0;color:var(--muted,#748197);font-size:13px}.kps-badge{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line,#dbe3e9);background:var(--surface,#fff);border-radius:30px;padding:8px 12px;color:var(--muted,#718095);font-size:11px;font-weight:750;white-space:nowrap}.kps-badge i{width:7px;height:7px;border-radius:50%;background:#16a77b}.kps-tabs{display:flex;gap:6px;overflow:auto;padding:6px;background:var(--surface-2,#f0f4f6);border:1px solid var(--line,#dce4e9);border-radius:15px;margin:0 0 18px}.kps-tab{border:0;background:transparent;color:var(--muted,#718095);border-radius:10px;padding:10px 14px;font:700 12px system-ui;white-space:nowrap;cursor:pointer}.kps-tab.active{background:linear-gradient(110deg,#087b5d,#11b68a);color:#fff;box-shadow:0 5px 14px #0c8b6625}.kps-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:13px;margin:0 0 17px}.kps-stat,.kps-panel{background:var(--surface,#fff);border:1px solid var(--line,#e1e7ec);border-radius:17px;box-shadow:0 7px 24px #1d344008}.kps-stat{padding:16px}.kps-stat small{display:block;color:var(--muted,#728094);font-size:11px;font-weight:700}.kps-stat strong{display:block;font-size:25px;margin-top:8px;letter-spacing:-.6px;color:var(--ink,#17243a)}.kps-stat em{display:block;margin-top:5px;color:var(--muted,#8792a2);font-style:normal;font-size:10px}.kps-panel{padding:18px;margin-bottom:15px;min-width:0}.kps-panel-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px}.kps-panel h2,.kps-panel h3{margin:0;color:var(--ink,#17243a);letter-spacing:-.2px}.kps-panel h2{font-size:18px}.kps-panel h3{font-size:15px}.kps-sub{margin:5px 0 0;color:var(--muted,#748197);font-size:12px;line-height:1.6}.kps-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;border:1px solid var(--line,#dbe3e9);background:var(--surface,#fff);color:var(--ink,#223047);border-radius:10px;padding:10px 13px;font:700 11px system-ui;cursor:pointer;text-decoration:none}.kps-btn.primary{border-color:#0b936c;background:linear-gradient(110deg,#087d5e,#11b789);color:#fff}.kps-btn.soft{background:var(--surface-2,#f4f7f8)}.kps-btn:disabled{opacity:.5;cursor:not-allowed}.kps-actions{display:flex;flex-wrap:wrap;gap:8px}.kps-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}.kps-field{display:grid;gap:6px;min-width:0}.kps-field.wide{grid-column:1/-1}.kps-field span{font-size:10px;font-weight:800;color:var(--muted,#6e7c91);letter-spacing:.25px;text-transform:uppercase}.kps-field input,.kps-field select,.kps-field textarea{width:100%;min-width:0;border:1px solid var(--line,#dce4e9);background:var(--surface,#fff);color:var(--ink,#17243a);border-radius:10px;padding:11px 12px;font:13px system-ui;outline:none}.kps-field textarea{resize:vertical;min-height:74px}.kps-field input:focus,.kps-field select:focus,.kps-field textarea:focus{border-color:#0ba67b;box-shadow:0 0 0 3px #0ba67b18}.kps-form-actions{grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px;margin-top:4px}.kps-table-wrap{width:100%;overflow:auto;border:1px solid var(--line,#e0e6eb);border-radius:12px}.kps-table{border-collapse:collapse;width:100%;min-width:720px}.kps-table th{text-align:left;padding:11px 12px;background:var(--surface-2,#f3f6f8);color:var(--muted,#78869a);font-size:9px;text-transform:uppercase;letter-spacing:.4px;white-space:nowrap}.kps-table td{padding:11px 12px;border-top:1px solid var(--line,#edf0f3);font-size:11px;vertical-align:middle}.kps-table td b{font-size:11px}.kps-table select{max-width:160px;padding:7px 8px;border:1px solid var(--line,#dce4e9);border-radius:8px;background:var(--surface,#fff);color:var(--ink,#223047);font-size:10px}.kps-empty{padding:25px;text-align:center;color:var(--muted,#7e8a9b);font-size:12px}.kps-note{padding:11px 13px;border-radius:11px;border:1px solid #e8dfc6;background:#fff9e9;color:#765a24;font-size:11px;line-height:1.6;margin:12px 0}.kps-pill{display:inline-block;border-radius:30px;padding:5px 8px;background:#e9f6f1;color:#117453;font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:.2px}.kps-pill.muted{background:#eef1f4;color:#657386}.kps-pill.warn{background:#fff1d8;color:#98641a}.kps-two{display:grid;grid-template-columns:minmax(300px,.85fr) minmax(0,1.5fr);gap:15px;align-items:start}.kps-quick{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.kps-quick button{min-height:84px;text-align:left;border:1px solid var(--line,#e0e6eb);background:var(--surface,#fff);border-radius:13px;padding:13px;cursor:pointer;color:var(--ink,#17243a)}.kps-quick span{display:block;font-size:20px;margin-bottom:7px}.kps-quick b{display:block;font-size:11px}.kps-quick small{display:block;color:var(--muted,#7b8796);font-size:10px;margin-top:3px}.kps-gallery{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.kps-image{border:1px solid var(--line,#e0e6eb);border-radius:13px;overflow:hidden;background:var(--surface-2,#f5f7f8)}.kps-image img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;background:#e8edf0}.kps-image-info{padding:9px}.kps-image-info b{display:block;font-size:10px;overflow-wrap:anywhere}.kps-image-info small{display:block;color:var(--muted,#7d8998);font-size:9px;margin:4px 0}.kps-editor-grid{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(270px,.8fr);gap:15px;align-items:start}.kps-editor-stage{min-height:330px;display:grid;place-items:center;border:1px dashed var(--line,#ccd7df);border-radius:14px;background:repeating-conic-gradient(#edf1f3 0% 25%,#f8fafb 0% 50%) 50%/22px 22px;padding:14px;overflow:hidden}.kps-editor-stage canvas{display:block;max-width:100%;max-height:640px;width:auto;height:auto;object-fit:contain;box-shadow:0 8px 28px #0002}.kps-editor-layer{position:relative;display:inline-block;max-width:100%;max-height:640px;line-height:0;touch-action:none}.kps-editor-layer #kpsMaskOverlay{position:absolute;inset:0;width:100%;height:100%;max-width:100%;max-height:640px;box-shadow:none;cursor:crosshair;touch-action:none}.kps-mask-note{padding:9px 11px;border-radius:10px;background:#fff1ef;color:#8b3830;font-size:10px;line-height:1.5;margin:8px 0}.kps-ai-form{display:grid;gap:10px}.kps-ai-status{font-size:11px;color:var(--muted,#718095);line-height:1.5;min-height:18px}.kps-ai-video-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:9px}.kps-editor-toolbar{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0}.kps-editor-controls{display:grid;grid-template-columns:1fr 1fr;gap:10px}.kps-slider{width:100%;accent-color:#07966e}.kps-editor-source{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.kps-editor-source input[type=file]{max-width:100%;font-size:11px}.kps-ai-note{border:1px solid #cfe8df;background:#effaf5;color:#185c47;border-radius:10px;padding:10px 12px;font-size:10px;line-height:1.55;margin:10px 0}.kps-editor-preview-note{font-size:10px;color:var(--muted,#7d8998);line-height:1.5;margin-top:7px}.kps-progress{height:7px;border-radius:9px;background:var(--surface-2,#edf1f3);overflow:hidden}.kps-progress i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,#087d5e,#17b88d)}.kps-footer{font-size:10px;color:var(--muted,#8a95a4);text-align:right;padding:4px 2px 10px}.kps-loading{padding:30px;border:1px solid var(--line,#e2e8ed);border-radius:14px;background:var(--surface,#fff);color:var(--muted,#738195);font-size:13px}@media(max-width:1000px){.kps-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.kps-gallery{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:700px){.kps-head{align-items:flex-start;flex-direction:column}.kps-two{grid-template-columns:1fr}.kps-editor-grid{grid-template-columns:1fr}.kps-editor-stage{min-height:250px}.kps-gallery{grid-template-columns:repeat(2,minmax(0,1fr))}.kps-panel{padding:14px}.kps-quick{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:480px){.kps-grid{gap:8px}.kps-stat{padding:12px}.kps-stat strong{font-size:20px}.kps-form{grid-template-columns:1fr}.kps-field.wide,.kps-form-actions{grid-column:1}.kps-table{min-width:680px}.kps-tab{padding:9px 11px}.kps-gallery{gap:8px}}'
  ,'.kps-gemini-note{padding:11px 12px;border:1px solid #cfe8df;background:#effaf5;color:#185c47;border-radius:10px;font-size:10px;line-height:1.55;margin:8px 0}.kps-gemini-pricing{font-size:10px;color:var(--muted,#778497);line-height:1.55;margin:12px 0;padding:10px 11px;border:1px solid var(--line,#dce4e9);border-radius:10px;background:var(--surface-2,#f5f7f8)}.kps-gemini-result{margin-top:12px;padding:11px;border:1px solid var(--line,#dce4e9);border-radius:13px;background:var(--surface-2,#f5f7f8)}.kps-gemini-result[hidden]{display:none}.kps-gemini-result img{display:block;max-width:100%;max-height:520px;width:auto;height:auto;object-fit:contain;margin:0 auto 10px;border-radius:8px;background:#e9edf0}.kps-gemini-result .kps-actions{justify-content:flex-end}@media(max-width:700px){.kps-gemini-result .kps-actions .kps-btn{flex:1}}','.kps-gemini-steps{margin:13px 0;padding:12px 14px;border:1px solid var(--line,#dce4e9);border-radius:12px;background:var(--surface-2,#f5f7f8);font-size:11px;color:var(--ink,#203047);line-height:1.6}.kps-gemini-steps ol{margin:7px 0 0;padding-left:20px}.kps-gemini-steps li{margin:5px 0}.kps-gemini-import{margin-top:12px;padding:12px;border:1px dashed #9ab7aa;border-radius:12px;background:var(--surface,#fff)}.kps-gemini-import input[type=file]{max-width:100%}','.kps-retouch-console{margin-top:13px;border:1px solid var(--line,#dfe7ec);border-radius:15px;background:linear-gradient(145deg,var(--surface,#fff),var(--surface-2,#f6f8fa));padding:13px}.kps-retouch-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:11px}.kps-retouch-head b{display:block;font-size:12px;color:var(--ink,#1c2d42)}.kps-retouch-head small{display:block;margin-top:4px;color:var(--muted,#7b8797);font-size:10px;line-height:1.45}.kps-retouch-tools{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}.kps-retouch-tool{min-width:0;min-height:67px;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:4px;padding:9px;border:1px solid var(--line,#dfe6eb);border-radius:11px;background:var(--surface,#fff);color:var(--ink,#21324a);text-align:left;cursor:pointer}.kps-retouch-tool span{font-size:17px;line-height:1}.kps-retouch-tool b{font-size:10px}.kps-retouch-tool small{font-size:9px;color:var(--muted,#8090a0);line-height:1.2}.kps-retouch-tool.active{border-color:#0b9d75;background:#eaf8f2;box-shadow:0 0 0 2px #0b9d7517;color:#075d47}.kps-retouch-settings{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin-top:11px}.kps-retouch-settings .kps-field span{font-size:9px}.kps-retouch-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}.kps-retouch-actions .kps-btn{flex:1 1 auto}.kps-retouch-status{margin-top:9px;padding:9px 10px;border-radius:9px;background:#eff7f4;color:#245c4b;font-size:10px;line-height:1.5;min-height:34px}.kps-retouch-source{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:9px}.kps-retouch-source small{font-size:9px;color:var(--muted,#7c8998)}.kps-editor-layer #kpsMaskOverlay{z-index:4}.kps-retouch-cursor{position:absolute;z-index:7;display:none;pointer-events:none;transform:translate(-50%,-50%);border:1.5px solid #fff;outline:1px solid #173b35;border-radius:50%;box-shadow:0 0 0 1px #ffffffa6}.kps-editor-toolbar .kps-btn{min-height:38px}.kps-slider{touch-action:pan-y}@media(max-width:700px){.kps-retouch-tools{grid-template-columns:repeat(3,minmax(0,1fr))}.kps-retouch-settings{grid-template-columns:1fr 1fr}.kps-retouch-tool{min-height:62px;padding:8px}}@media(max-width:390px){.kps-retouch-tools{grid-template-columns:repeat(2,minmax(0,1fr))}}'
 ].join('');
 s.textContent += '.kps-edit-history-tools{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:9px;align-items:end}.kps-edit-history-tools .kps-field{min-width:0}.kps-edit-history-list{display:grid;gap:12px;margin-top:13px}.kps-history-session{border:1px solid var(--line,#dce4e9);border-radius:13px;background:var(--surface,#fff);overflow:hidden}.kps-history-session>summary{cursor:pointer;padding:12px 14px;font-size:11px;font-weight:800;color:var(--ink,#17243a);background:var(--surface-2,#f4f7f8)}.kps-history-session-body{padding:10px;display:grid;gap:9px}.kps-history-version{display:grid;grid-template-columns:94px minmax(0,1fr) auto;gap:11px;align-items:center;padding:9px;border:1px solid var(--line,#e5eaee);border-radius:11px;min-width:0}.kps-history-thumb{width:94px;height:76px;object-fit:cover;border-radius:8px;background:#edf1f3}.kps-history-meta{min-width:0}.kps-history-meta b{display:block;font-size:11px;overflow-wrap:anywhere}.kps-history-meta small{display:block;color:var(--muted,#7d8998);font-size:9px;line-height:1.45;margin-top:4px}.kps-history-actions{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}.kps-history-actions .kps-btn{padding:8px 9px}.kps-history-empty{padding:18px;border:1px dashed var(--line,#dce4e9);border-radius:11px;color:var(--muted,#7d8998);font-size:11px;line-height:1.55}.kps-history-status{font-size:10px;color:var(--muted,#718095);margin-top:8px;min-height:16px}.kps-history-compare{margin-top:15px;padding:12px;border:1px solid var(--line,#dce4e9);border-radius:13px;background:var(--surface-2,#f5f7f8)}.kps-history-compare[hidden]{display:none}.kps-history-compare-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.kps-history-compare figure{margin:0;min-width:0}.kps-history-compare figcaption{font-size:10px;font-weight:800;margin-bottom:6px;color:var(--muted,#708094)}.kps-history-compare img{display:block;width:100%;max-height:430px;object-fit:contain;background:#e9edf0;border-radius:9px}.kps-history-compare-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}.kps-history-compare-head b{font-size:12px}@media(max-width:700px){.kps-edit-history-tools{grid-template-columns:1fr 1fr}.kps-edit-history-tools .kps-field{grid-column:1/-1}.kps-history-version{grid-template-columns:72px minmax(0,1fr)}.kps-history-thumb{width:72px;height:64px}.kps-history-actions{grid-column:1/-1;justify-content:flex-start}.kps-history-compare-grid{grid-template-columns:1fr}}';
 document.head.appendChild(s);
}
function selectOptions(rows,value,label,includeBlank){var out=includeBlank===false?'':'<option value="">Select '+esc(label||'option')+'</option>';return rows.map(function(r){return '<option value="'+esc(r.id)+'" '+(r.id===value?'selected':'')+'>'+esc(r.name||r.booking_reference||r.equipment_name)+'</option>'}).join('')+out}
function statusOptions(values,current){return values.map(function(v){return '<option value="'+v+'" '+(v===current?'selected':'')+'>'+esc(title(v))+'</option>'}).join('')}
function memberName(){return session()&&session().user&&session().user.email?session().user.email:'Studio team'}
async function loadContext(){
 var b=business(),s=session(),c=client();
 if(!b||!b.id||!s||!s.user||!c)throw new Error('Sign in and select a Photo Studio workspace first.');
 if(activeBusinessId!==b.id){if(editor.imageUrl)URL.revokeObjectURL(editor.imageUrl);if(editor.bgUrl)URL.revokeObjectURL(editor.bgUrl);editor.image=null;editor.imageUrl='';editor.fileName='';editor.cutout=null;editor.bgImage=null;editor.bgUrl='';editor.outputCanvas=null;editor.aiReference=null;editor.aiReferenceUrl='';editor.maskCanvas=null;editor.maskHasEdits=false;editor.painting=false;editor.maskLastPoint=null;editor.aiHistory=[];editor.editSessionId='';editor.editSessionFileName='';editor.editVersions=[];editor.editHistorySaving=false;editor.editHistoryPromise=null;editor.activeVideoJob=null;activeBusinessId=b.id;activeTab='overview';D={packages:[],bookings:[],payments:[],equipment:[],gallery:[],audit:[],aiUsage:[]};}
 var results=await Promise.all([
  c.from('business_members').select('role,is_active').eq('business_id',b.id).eq('user_id',s.user.id).maybeSingle(),
  c.from('business_industry_modules').select('is_enabled').eq('business_id',b.id).eq('module_key','photo_studio').maybeSingle()
 ]);
 if(results[0].error)throw results[0].error;
 if(!results[0].data||!results[0].data.is_active)throw new Error('Your account does not have active access to this business workspace.');
 membershipRole=results[0].data.role||'viewer';
 if(results[1].error)throw results[1].error;
 if(!results[1].data||!results[1].data.is_enabled)throw new Error('Photo Studio is not enabled for this workspace. Choose Photography studio when creating the business workspace.');
 var names=['packages','bookings','payments','equipment','gallery','audit'];
 var tables=['photo_studio_packages','photo_studio_bookings','photo_studio_payments','photo_studio_equipment','photo_studio_gallery_items','photo_studio_audit_events'];
 var order=['sort_order','shoot_date','paid_at','equipment_name','created_at','happened_at'];
 var loaded=await Promise.all(tables.map(function(t,i){var req=c.from(t).select('*').eq('business_id',b.id);if(order[i])req=req.order(order[i],{ascending:i===0||i===1?true:false});return req.limit(500)}));
 loaded.forEach(function(r,i){if(r.error)throw r.error;D[names[i]]=r.data||[];});
 D.aiUsage=[];
 if(manager()){
  var monthStart=new Date();monthStart.setUTCDate(1);monthStart.setUTCHours(0,0,0,0);
  var usage=await c.from('photo_studio_ai_usage').select('user_id,operation,created_at,client_consent,client_consent_at,consent_notice_version').eq('business_id',b.id).gte('created_at',monthStart.toISOString()).order('created_at',{ascending:false}).limit(500);
  if(usage.error)throw usage.error;
  D.aiUsage=usage.data||[];
 }
}
function header(){
 var tabs=[['overview','▦','Overview'],['bookings','◷','Bookings'],['shoots','◈','Shoots & Editing'],['editor','✦','Editor & Retouch'],['video','▶','Video Editor'],['packages','▣','Packages & Pricing'],['gallery','▧','Client Gallery'],['equipment','📷','Equipment'],['reports','▤','Reports'],['audit','⌁','Audit Trail']].filter(function(t){return t[0]!=='audit'||financeViewer()});
 return '<div class="kps-head"><div class="kps-brand"><div class="kps-mark">📸</div><div><h1>Photo Studio</h1><p>'+esc(business().name)+' · Studio bookings, production and client delivery</p></div></div><span class="kps-badge"><i></i> Private business workspace</span></div>'+
 '<nav class="kps-tabs" aria-label="Photo Studio sections">'+tabs.map(function(t){return '<button class="kps-tab '+(activeTab===t[0]?'active':'')+'" type="button" data-kps-tab="'+t[0]+'"><span>'+t[1]+'</span> '+t[2]+'</button>'}).join('')+'</nav>';
}
function panel(name,sub,body,actions){return '<section class="kps-panel"><div class="kps-panel-head"><div><h2>'+name+'</h2><p class="kps-sub">'+(sub||'')+'</p></div>'+(actions||'')+'</div>'+body+'</section>'}
function stat(label,value,sub){return '<div class="kps-stat"><small>'+label+'</small><strong>'+value+'</strong><em>'+sub+'</em></div>'}
function table(headers,rows,empty){return '<div class="kps-table-wrap"><table class="kps-table"><thead><tr>'+headers.map(function(h){return '<th>'+h+'</th>'}).join('')+'</tr></thead><tbody>'+(rows||'<tr><td colspan="'+headers.length+'" class="kps-empty">'+(empty||'No records yet.')+'</td></tr>')+'</tbody></table></div>'}
function paidFor(bookingId){return D.payments.filter(function(p){return p.booking_id===bookingId}).reduce(function(n,p){return n+Number(p.amount||0)},0)}
function netTotal(b){return Math.max(0,Number(b.quoted_total||0)-Number(b.discount_amount||0))}
function balanceFor(b){return Math.max(0,netTotal(b)-paidFor(b.id))}
function bookingName(id){var b=D.bookings.find(function(x){return x.id===id});return b?b.client_name+' · '+b.booking_reference:'Unknown booking'}
function renderOverview(){
 var total=D.bookings.reduce(function(n,b){return n+netTotal(b)},0),paid=D.payments.reduce(function(n,p){return n+Number(p.amount||0)},0),outstanding=Math.max(0,total-paid);
 var upcoming=D.bookings.filter(function(b){return b.shoot_date&&b.shoot_date>=localDate()&&b.booking_status!=='cancelled'&&b.booking_status!=='completed'}).sort(function(a,b){return (a.shoot_date||'').localeCompare(b.shoot_date||'')}).slice(0,6);
 var active=D.bookings.filter(function(b){return ['photographed','editing','client_review','approved'].indexOf(b.shoot_status)>=0}).length;
 var rows=upcoming.map(function(b){return '<tr><td><b>'+esc(b.client_name)+'</b><br><small>'+esc(b.booking_reference)+'</small></td><td>'+esc(b.session_type)+'</td><td>'+dateOnly(b.shoot_date)+' '+esc(b.shoot_time||'')+'</td><td>'+esc(b.photographer_name||'—')+'</td><td><span class="kps-pill">'+esc(title(b.shoot_status))+'</span></td><td>'+money(balanceFor(b))+'</td></tr>'}).join('');
 return '<div class="kps-grid">'+stat('Bookings',D.bookings.length,'All studio bookings')+stat('Upcoming shoots',upcoming.length,'Scheduled from today')+stat('Revenue received',money(paid),'Recorded studio payments')+stat('Outstanding balance',money(outstanding),'Across all bookings')+'</div>'+
 '<div class="kps-two"><div>'+panel('Studio shortcuts','Go directly to the work you need to complete.','<div class="kps-quick"><button data-kps-tab="bookings"><span>🗓️</span><b>New booking</b><small>Register a client session</small></button><button data-kps-tab="packages"><span>💎</span><b>Packages</b><small>Set prices and deliverables</small></button><button data-kps-tab="shoots"><span>🎬</span><b>Production board</b><small>Track editing progress</small></button><button data-kps-tab="gallery"><span>🖼️</span><b>Client gallery</b><small>Upload finished photographs</small></button><button data-kps-tab="equipment"><span>📷</span><b>Equipment</b><small>Track cameras and studio gear</small></button><button data-kps-tab="reports"><span>📈</span><b>Studio reports</b><small>Review bookings and revenue</small></button></div>')+'</div><div>'+panel('Production health','Current work moving through the studio.','<div style="display:grid;gap:14px">'+[['To be photographed',D.bookings.filter(function(b){return ['scheduled','unscheduled'].includes(b.shoot_status)}).length],['In editing',D.bookings.filter(function(b){return b.shoot_status==='editing'}).length],['Awaiting client review',D.bookings.filter(function(b){return b.shoot_status==='client_review'}).length],['Ready / delivered',D.bookings.filter(function(b){return ['approved','delivered'].includes(b.shoot_status)}).length]].map(function(x){return '<div><div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:6px"><b>'+x[0]+'</b><span>'+x[1]+'</span></div><div class="kps-progress"><i style="width:'+Math.min(100,D.bookings.length?x[1]/D.bookings.length*100:0)+'%"></i></div></div>'}).join('')+'</div>')+'</div></div>'+
 panel('Next scheduled shoots','Upcoming client sessions and assigned photographers.',table(['Client / Reference','Session','Shoot date','Photographer','Production status','Balance'],rows,'No shoots scheduled. Add a new booking to get started.'));
}
function bookingForm(){
 var opts='<option value="">No package selected</option>'+D.packages.filter(function(p){return p.is_active}).map(function(p){return '<option value="'+esc(p.id)+'" data-price="'+esc(p.price)+'" data-type="'+esc(p.session_type)+'">'+esc(p.name)+' · '+money(p.price)+'</option>'}).join('');
 return '<form class="kps-form" data-kps-form="booking">'+
 '<label class="kps-field"><span>Client name *</span><input name="client_name" required maxlength="160" placeholder="Client full name"></label>'+
 '<label class="kps-field"><span>Phone number</span><input name="client_phone" type="tel" maxlength="40" placeholder="+232…"></label>'+
 '<label class="kps-field"><span>Email address</span><input name="client_email" type="email" maxlength="160" placeholder="client@example.com"></label>'+
 '<label class="kps-field"><span>Session type</span><select name="session_type">'+['Portrait','Wedding','Graduation','Birthday','Family','Corporate','Product','Event','Passport / ID','Other'].map(function(x){return '<option>'+x+'</option>'}).join('')+'</select></label>'+
 '<label class="kps-field wide"><span>Studio package</span><select name="package_id" id="kpsBookingPackage">'+opts+'</select></label>'+
 '<label class="kps-field"><span>Quoted total ('+esc(currency())+')</span><input name="quoted_total" id="kpsQuotedTotal" type="number" min="0" step="0.01" value="0" required></label>'+ 
 '<label class="kps-field"><span>Discount ('+esc(currency())+')</span><input name="discount_amount" type="number" min="0" step="0.01" value="0" required></label>'+
 '<label class="kps-field"><span>Deposit required ('+esc(currency())+')</span><input name="deposit_required" type="number" min="0" step="0.01" value="0" required></label>'+
 '<label class="kps-field"><span>Shoot date</span><input name="shoot_date" type="date" min="'+localDate()+'"></label>'+
 '<label class="kps-field"><span>Shoot time</span><input name="shoot_time" type="time"></label>'+
 '<label class="kps-field"><span>Shoot location</span><input name="shoot_location" placeholder="Studio / client location"></label>'+
 '<label class="kps-field"><span>Assigned photographer</span><input name="photographer_name" placeholder="Photographer name"></label>'+
 '<label class="kps-field"><span>Booking status</span><select name="booking_status">'+statusOptions(['inquiry','confirmed','completed','cancelled','no_show'],'confirmed')+'</select></label>'+
 '<label class="kps-field"><span>Production status</span><select name="shoot_status">'+statusOptions(['unscheduled','scheduled','photographed','editing','client_review','approved','delivered'],'scheduled')+'</select></label>'+ 
 '<label class="kps-field"><span>Public portfolio permission</span><select name="client_image_consent">'+statusOptions(['not_requested','pending','granted','declined','withdrawn'],'not_requested')+'</select></label>'+ 
 '<label class="kps-field"><span>Consent method</span><select name="consent_method"><option value="">Not recorded</option><option>Signed form</option><option>Digital consent</option><option>Email confirmation</option><option>Verbal confirmation</option><option>Guardian consent</option></select></label>'+ 
 '<label class="kps-field wide"><span>Consent notes / guardian details</span><input name="consent_notes" maxlength="500" placeholder="Record consent reference or guardian details"></label>'+
 '<label class="kps-field wide"><span>Client brief / notes</span><textarea name="notes" placeholder="Shot list, special requests or delivery instructions"></textarea></label>'+
 '<div class="kps-form-actions"><button class="kps-btn primary" type="submit">＋ Create booking</button></div></form>';
}
function renderBookings(){
 var rows=D.bookings.map(function(b){
  return '<tr><td><b>'+esc(b.booking_reference)+'</b><br><small>'+dateOnly(b.created_at&&b.created_at.slice(0,10))+'</small></td><td><b>'+esc(b.client_name)+'</b><br><small>'+esc(b.client_phone||b.client_email||'No contact details')+'</small></td><td>'+esc(b.session_type)+'</td><td>'+dateOnly(b.shoot_date)+' '+esc(b.shoot_time||'')+'</td><td>'+money(b.quoted_total)+'</td><td>'+money(paidFor(b.id))+'<br><small>Due '+money(balanceFor(b))+'</small></td><td><select data-kps-booking-status="'+esc(b.id)+'" '+(!manager()?'disabled':'')+'>'+statusOptions(['inquiry','confirmed','completed','cancelled','no_show'],b.booking_status)+'</select></td><td><button class="kps-btn soft" data-kps-invoice="'+esc(b.id)+'" type="button">Invoice</button></td></tr>';
 }).join('');
 var form=manager()?bookingForm():'<p class="kps-sub">Your role is view-only for booking changes. An owner or studio manager can create or update bookings.</p>';
 return '<div class="kps-two"><div>'+panel('Create a client booking','Capture client details, selected package, shoot schedule and agreed fee.',form)+'</div><div>'+panel('Booking register','All client sessions in this business workspace. Use invoices to print a payment statement.',table(['Reference','Client','Session','Shoot date','Quoted fee','Paid / balance','Booking status','Invoice'],rows,'No client bookings have been added yet.'))+
 panel('Payment capture','Record money received against a confirmed booking. The system prevents payments above the remaining balance.',manager()?paymentForm():'<p class="kps-sub">Only the studio owner or an authorised manager can record payments.</p>')+'</div></div>';
}
function paymentForm(){
 var outstanding=D.bookings.filter(function(b){return b.booking_status!=='cancelled'&&balanceFor(b)>0});
 return '<form class="kps-form" data-kps-form="payment"><label class="kps-field wide"><span>Booking *</span><select name="booking_id" required><option value="">Choose a booking</option>'+outstanding.map(function(b){return '<option value="'+esc(b.id)+'">'+esc(b.booking_reference+' · '+b.client_name+' · Balance '+money(balanceFor(b)))+'</option>'}).join('')+'</select></label>'+
 '<label class="kps-field"><span>Amount received ('+esc(currency())+') *</span><input name="amount" type="number" min="0.01" step="0.01" required></label>'+
 '<label class="kps-field"><span>Payment method *</span><select name="payment_method"><option value="cash">Cash</option><option value="mobile_money">Mobile money received and verified</option><option value="bank_transfer">Bank transfer verified</option><option value="card">Card</option><option value="other">Other</option></select></label>'+
 '<label class="kps-field"><span>Transaction reference</span><input name="transaction_reference" maxlength="120"></label>'+
 '<label class="kps-field"><span>Payment note</span><input name="notes" maxlength="250" placeholder="Optional reference"></label>'+
 '<div class="kps-form-actions"><button class="kps-btn primary" type="submit">Record payment &amp; issue receipt</button></div></form>'+
 '<div style="margin-top:12px">'+table(['Receipt','Booking','Amount','Method','Date'],D.payments.slice(0,12).map(function(p){return '<tr><td><b>'+esc(p.receipt_number)+'</b></td><td>'+esc(bookingName(p.booking_id))+'</td><td>'+money(p.amount)+'</td><td>'+esc(title(p.payment_method))+'</td><td>'+dateTime(p.paid_at)+'</td></tr>'}).join(''),'No payments have been recorded yet.')+'</div>';
}
function renderPackages(){
 var rows=D.packages.map(function(p){return '<tr><td><b>'+esc(p.name)+'</b><br><small>'+esc(p.description||'')+'</small></td><td>'+esc(p.session_type)+'</td><td>'+esc(p.duration_minutes)+' min</td><td>'+money(p.price)+'</td><td>'+esc((p.deliverables||[]).join(', ')||'—')+'</td><td><span class="kps-pill '+(p.is_active?'':'muted')+'">'+(p.is_active?'Active':'Inactive')+'</span></td><td>'+(manager()?'<button class="kps-btn soft" type="button" data-kps-package-toggle="'+esc(p.id)+'" data-active="'+(!p.is_active)+'">'+(p.is_active?'Deactivate':'Activate')+'</button>':'—')+'</td></tr>'}).join('');
 var form=manager()?'<form class="kps-form" data-kps-form="package">'+
 '<label class="kps-field"><span>Package name *</span><input name="name" required maxlength="100" placeholder="Premium portrait session"></label>'+
 '<label class="kps-field"><span>Session type</span><select name="session_type">'+['Portrait','Wedding','Graduation','Birthday','Family','Corporate','Product','Event','Passport / ID','Other'].map(function(x){return '<option>'+x+'</option>'}).join('')+'</select></label>'+
 '<label class="kps-field"><span>Package price ('+esc(currency())+') *</span><input name="price" type="number" min="0" step="0.01" required></label>'+
 '<label class="kps-field"><span>Duration (minutes)</span><input name="duration_minutes" type="number" min="15" max="1440" step="15" value="60"></label>'+
 '<label class="kps-field wide"><span>Description</span><textarea name="description" placeholder="What is included in this package?"></textarea></label>'+
 '<label class="kps-field wide"><span>Deliverables (separate with commas)</span><input name="deliverables" placeholder="10 edited photos, 2 prints, digital gallery"></label>'+
 '<div class="kps-form-actions"><button class="kps-btn primary" type="submit">Save package</button></div></form>':'<p class="kps-sub">Your role is view-only for package pricing.</p>';
 return '<div class="kps-two"><div>'+panel('Create a studio package','Define session pricing, duration and the deliverables included.',form)+'</div><div>'+panel('Package catalogue','Packages marked inactive remain on previous bookings but are hidden from new booking selection.',table(['Package','Session','Duration','Price','Deliverables','Status','Action'],rows,'No packages configured. Create your first package to standardise studio pricing.'))+'</div></div>';
}
function renderShoots(){
 var rows=D.bookings.filter(function(b){return b.booking_status!=='cancelled'}).sort(function(a,b){return String(a.shoot_date||'9999').localeCompare(String(b.shoot_date||'9999'))}).map(function(b){
  return '<tr><td><b>'+esc(b.client_name)+'</b><br><small>'+esc(b.booking_reference)+'</small></td><td>'+esc(b.session_type)+'</td><td>'+dateOnly(b.shoot_date)+' '+esc(b.shoot_time||'')+'</td><td>'+esc(b.photographer_name||'—')+'</td><td><select data-kps-shoot-status="'+esc(b.id)+'" '+(!manager()?'disabled':'')+'>'+statusOptions(['unscheduled','scheduled','photographed','editing','client_review','approved','delivered'],b.shoot_status)+'</select></td><td>'+money(balanceFor(b))+'</td><td><button class="kps-btn soft" data-kps-invoice="'+esc(b.id)+'">View invoice</button></td></tr>';
 }).join('');
 return panel('Shoot & editing pipeline','Move each booking from scheduled shoot through photography, editing, client review and final delivery.',table(['Client','Session','Shoot date','Photographer','Production stage','Balance','Document'],rows,'No production jobs yet.'));
}
async function signedGalleryUrls(){
 var paths=D.gallery.map(function(g){return g.storage_path}).filter(Boolean),out={};
 if(!paths.length)return out;
 for(var i=0;i<paths.length;i+=50){
  var batch=paths.slice(i,i+50),res=await client().storage.from('klt-photo-studio').createSignedUrls(batch,3600);
  if(res.error)continue;
  (res.data||[]).forEach(function(x){if(x.path&&x.signedUrl)out[x.path]=x.signedUrl});
 }
 return out;
}
async function renderGallery(){
 var urls={};try{urls=await signedGalleryUrls()}catch(e){}
 var cards=D.gallery.map(function(g){
  var url=urls[g.storage_path]||'',caption=g.caption||g.file_name,booking=bookingName(g.booking_id);
  return '<article class="kps-image">'+(url?'<a href="'+esc(url)+'" target="_blank" rel="noopener"><img src="'+esc(url)+'" alt="'+esc(caption)+'" loading="lazy"></a>':'<div class="kps-empty">Image preview unavailable</div>')+
  '<div class="kps-image-info"><b>'+esc(caption)+'</b><small>'+esc(booking)+' · '+esc((g.file_size_bytes/1048576).toFixed(1))+' MB</small>'+
  '<select data-kps-gallery-stage="'+esc(g.id)+'" '+(!manager()?'disabled':'')+'>'+statusOptions(['proof','approved','final'],g.image_stage)+'</select>'+
  '<button class="kps-btn soft" style="margin-top:7px;width:100%" type="button" data-kps-edit-gallery="'+esc(g.id)+'">Edit photo</button>'+
  (manager()?'<button class="kps-btn soft" style="margin-top:7px;width:100%" type="button" data-kps-gallery-delete="'+esc(g.id)+'">Remove image</button>':'')+'</div></article>';
 }).join('');
 var form='<form class="kps-form" data-kps-form="gallery"><label class="kps-field wide"><span>Booking / client album *</span><select name="booking_id" required><option value="">Select a booking</option>'+D.bookings.map(function(b){return '<option value="'+esc(b.id)+'">'+esc(b.booking_reference+' · '+b.client_name)+'</option>'}).join('')+'</select></label><label class="kps-field wide"><span>Photographs (JPG, PNG, WebP or AVIF · maximum 20 MB each)</span><input name="files" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple required></label><label class="kps-field wide"><span>Caption (optional)</span><input name="caption" maxlength="160" placeholder="Describe this image set"></label><div class="kps-form-actions"><button class="kps-btn primary" type="submit">Upload to private gallery</button></div></form>';
 return '<div class="kps-two"><div>'+panel('Add photographs','Upload proof or final photographs to the selected booking. Gallery files are kept in private business storage.',form)+'<div class="kps-note">Only signed-in members of this studio workspace can view private gallery images. This release does not publish galleries to the public internet.</div></div><div>'+panel('Private client galleries','Review images, mark client-approved files and track final selections.', '<div class="kps-gallery">'+(cards||'<div class="kps-empty" style="grid-column:1/-1">No photographs uploaded yet. Select a booking and add the first images.</div>')+'</div>')+'</div></div>';
}
function renderEquipment(){
 var rows=D.equipment.map(function(e){return '<tr><td><b>'+esc(e.equipment_name)+'</b><br><small>'+esc(e.asset_tag||e.serial_number||'No asset reference')+'</small></td><td>'+esc(e.equipment_type)+'</td><td>'+esc([e.brand,e.model].filter(Boolean).join(' ' )||'—')+'</td><td>'+esc(title(e.condition_status))+'</td><td><select data-kps-equipment-status="'+esc(e.id)+'" '+(!manager()?'disabled':'')+'>'+statusOptions(['available','in_use','maintenance','retired'],e.availability_status)+'</select></td></tr>'}).join('');
 var form=manager()?'<form class="kps-form" data-kps-form="equipment"><label class="kps-field"><span>Equipment name *</span><input name="equipment_name" required placeholder="Canon EOS R6"></label><label class="kps-field"><span>Category</span><select name="equipment_type">'+['Camera','Lens','Lighting','Backdrop','Tripod','Audio','Computer','Printer','Accessory','Other'].map(function(x){return '<option>'+x+'</option>'}).join('')+'</select></label><label class="kps-field"><span>Asset tag</span><input name="asset_tag" maxlength="60"></label><label class="kps-field"><span>Brand</span><input name="brand" maxlength="80"></label><label class="kps-field"><span>Model</span><input name="model" maxlength="80"></label><label class="kps-field"><span>Serial number</span><input name="serial_number" maxlength="100"></label><label class="kps-field"><span>Condition</span><select name="condition_status">'+statusOptions(['new','good','fair','needs_repair'],'good')+'</select></label><label class="kps-field"><span>Availability</span><select name="availability_status">'+statusOptions(['available','in_use','maintenance','retired'],'available')+'</select></label><label class="kps-field wide"><span>Notes</span><textarea name="notes"></textarea></label><div class="kps-form-actions"><button class="kps-btn primary" type="submit">Add equipment</button></div></form>':'<p class="kps-sub">Your role is view-only for studio equipment.</p>';
 return '<div class="kps-two"><div>'+panel('Register studio equipment','Keep camera bodies, lenses, lights, backdrops and editing equipment on one register.',form)+'</div><div>'+panel('Equipment register','Update availability after use, servicing or retirement.',table(['Equipment','Category','Brand / model','Condition','Availability'],rows,'No equipment has been registered.'))+'</div></div>';
}
function renderAudit(){
 var rows=D.audit.slice(0,250).map(function(a){return '<tr><td>'+dateTime(a.happened_at)+'</td><td><b>'+esc(a.action)+'</b></td><td>'+esc(title(a.entity_table))+'</td><td><small>'+esc(a.entity_id)+'</small></td><td>'+esc((a.changed_fields||[]).join(', ')||'Record created')+'</td><td>'+esc(a.actor_user_id||'System')+'</td></tr>'}).join('');
 var auditPanel=panel('Photo Studio audit trail','Time-stamped record of changes made to studio bookings, packages, payments, equipment and gallery metadata. Private image contents are not copied into the audit record.',table(['Date / time','Action','Area','Record ID','Changed fields','Actor'],rows,'No studio changes have been logged yet.'));
 if(!manager())return auditPanel;
 var consentRows=(D.aiUsage||[]).slice(0,250).map(function(a){
  return '<tr><td>'+dateTime(a.client_consent_at||a.created_at)+'</td><td>'+esc(title(a.operation))+'</td><td>'+esc(a.user_id)+'</td><td><span class="kps-pill">'+(a.client_consent?'Recorded':'Not recorded')+'</span></td><td>'+esc(a.consent_notice_version||'—')+'</td><td>'+dateTime(a.created_at)+'</td></tr>';
 }).join('');
 return auditPanel+panel('AI image-processing consent ledger','Records the consent flag, notice version, authorised studio user, requested AI task and request time. The system stores no source photograph or prompt in this ledger.',table(['Consent time','AI task','Studio user','Permission','Notice version','Request time'],consentRows,'No AI image-processing requests have been recorded in this workspace this month.'));
}
function renderReports(){
 var gross=D.bookings.reduce(function(n,b){return n+netTotal(b)},0),received=D.payments.reduce(function(n,p){return n+Number(p.amount||0)},0),outstanding=Math.max(0,gross-received);
 var types={};D.bookings.forEach(function(b){types[b.session_type]=(types[b.session_type]||0)+1});
 var typeRows=Object.keys(types).sort().map(function(k){return '<tr><td>'+esc(k)+'</td><td>'+types[k]+'</td></tr>'}).join('');
 var methodTotals={};D.payments.forEach(function(p){methodTotals[p.payment_method]=(methodTotals[p.payment_method]||0)+Number(p.amount||0)});
 var methodRows=Object.keys(methodTotals).map(function(k){return '<tr><td>'+esc(title(k))+'</td><td>'+money(methodTotals[k])+'</td></tr>'}).join('');
 return '<div class="kps-grid">'+stat('Quoted studio value',money(gross),'Total booking value')+stat('Payments received',money(received),'Recorded receipts')+stat('Outstanding',money(outstanding),'Remaining customer balances')+stat('Average booking',money(D.bookings.length?gross/D.bookings.length:0),'Average quoted fee')+'</div>'+
 '<div class="kps-two"><div>'+panel('Bookings by session type','Understand what clients are booking.',table(['Session type','Bookings'],typeRows,'No booking data available.'))+'</div><div>'+panel('Collections by payment method','Based on recorded payment receipts.',table(['Payment method','Total received'],methodRows,'No payment data available.'))+'</div></div>'+
 '<section class="kps-panel"><div class="kps-panel-head"><div><h2>Export studio register</h2><p class="kps-sub">Download the bookings and financial summary for this workspace.</p></div><button type="button" class="kps-btn primary" data-kps-export>Export bookings CSV</button></div><p class="kps-sub">Export contains client contact information and financial fields. Store downloaded copies securely.</p></section>';
}
function invoice(bookingId){
 var b=D.bookings.find(function(x){return x.id===bookingId});if(!b)return notify('Booking record not found.',true);
 var rows=D.payments.filter(function(p){return p.booking_id===bookingId});
 var paid=rows.reduce(function(n,p){return n+Number(p.amount||0)},0),due=Math.max(0,netTotal(b)-paid);
 var w=window.open('','_blank');if(!w)return notify('Allow pop-ups to print this invoice.',true);
 var html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Studio Invoice '+esc(b.booking_reference)+'</title><style>body{font:14px Arial,sans-serif;color:#1e293b;max-width:850px;margin:35px auto;padding:0 22px}header{display:flex;justify-content:space-between;gap:20px;border-bottom:3px solid #0d8a65;padding-bottom:20px}h1{margin:0;color:#0d7658}small{color:#64748b}.box{border:1px solid #dbe3e9;border-radius:12px;padding:17px;margin:22px 0}.row{display:flex;justify-content:space-between;gap:15px;padding:9px 0;border-bottom:1px solid #edf1f4}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{text-align:left;padding:11px;border-bottom:1px solid #e6ebef}.total{font-size:21px;font-weight:800;color:#087956}.actions{margin:18px 0}@media print{.actions{display:none}body{margin:0;padding:0}}</style></head><body><header><div><h1>'+esc(business().name)+'</h1><p>Photography / Studio Invoice</p></div><div style="text-align:right"><b>INVOICE</b><br>'+esc(b.booking_reference)+'<br><small>Issued '+dateOnly(localDate())+'</small></div></header><section class="box"><b>Bill to</b><p>'+esc(b.client_name)+'<br>'+esc(b.client_phone||'')+'<br>'+esc(b.client_email||'')+'</p><small>Session: '+esc(b.session_type)+' · Shoot: '+dateOnly(b.shoot_date)+' '+esc(b.shoot_time||'')+'</small></section><table><thead><tr><th>Description</th><th>Amount</th></tr></thead><tbody><tr><td>'+esc(b.package_name_snapshot||b.session_type)+' session</td><td>'+money(b.quoted_total)+'</td></tr><tr><td>Discount</td><td>- '+money(b.discount_amount)+'</td></tr></tbody></table><section class="box"><div class="row"><span>Agreed total</span><b>'+money(Number(b.quoted_total)-Number(b.discount_amount||0))+'</b></div><div class="row"><span>Payments recorded</span><b>'+money(paid)+'</b></div><div class="row total"><span>Outstanding balance</span><span>'+money(due)+'</span></div></section><h3>Payment receipts</h3><table><thead><tr><th>Receipt</th><th>Date</th><th>Method</th><th>Amount</th></tr></thead><tbody>'+rows.map(function(p){return '<tr><td>'+esc(p.receipt_number)+'</td><td>'+dateTime(p.paid_at)+'</td><td>'+esc(title(p.payment_method))+'</td><td>'+money(p.amount)+'</td></tr>'}).join('')+'</tbody></table><p><small>Generated by Koroma Leone Tech SME Business OS · Payment records are limited to entries saved in this workspace.</small></p><div class="actions"><button onclick="window.print()">Print / Save PDF</button></div></body></html>';
 w.document.open();w.document.write(html);w.document.close();
}
function exportBookings(){
 var headers=['Reference','Client','Phone','Email','Session','Package','Shoot date','Shoot time','Photographer','Booking status','Production status','Quoted total','Paid','Balance'];
 var rows=D.bookings.map(function(b){return [b.booking_reference,b.client_name,b.client_phone,b.client_email,b.session_type,b.package_name_snapshot,b.shoot_date,b.shoot_time,b.photographer_name,b.booking_status,b.shoot_status,b.quoted_total,paidFor(b.id),balanceFor(b)]});
 var csv=[headers].concat(rows).map(function(row){return row.map(function(v){return '"'+String(v==null?'':v).replace(/"/g,'""')+'"'}).join(',')}).join('\r\n');
 var blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='photo-studio-bookings-'+localDate()+'.csv';document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
}

function aiQuotaSummary(){
 if(!manager())return 'AI editing is restricted to the studio owner and authorised managers.';
 if(AI_EDITING_PAUSED)return 'AI editing is paused because the connected API account currently has no available credits. Local editing remains available; no AI image upload or provider request will be made.';
 var now=new Date(),dayStart=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())).getTime(),monthStart=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1)).getTime();
 var rows=D.aiUsage||[],today=rows.filter(function(x){return new Date(x.created_at).getTime()>=dayStart});
 var own=today.filter(function(x){return x.user_id===(session()&&session().user&&session().user.id)}).length;
 return 'Usage allowance · '+own+'/10 edits for your account today · '+today.length+'/40 for this studio today · '+rows.filter(function(x){return new Date(x.created_at).getTime()>=monthStart}).length+'/500 this month. Limits reset using Sierra Leone time.';
}
function setFreeGeminiStatus(message,bad){
 var e=document.getElementById('kpsFreeGeminiStatus');
 if(e){e.textContent=message;e.style.color=bad?'#b33b43':''}
}
async function refreshFreePhotoStudioQuota(){
 var box=document.getElementById('kpsFreeImageQuota'),state=document.getElementById('kpsQuotaState'),bar=document.getElementById('kpsQuotaProgress'),reset=document.getElementById('kpsQuotaReset'),button=document.getElementById('kpsFreeImageGenerate');
 if(!box)return;
 try{
  var result=await client().rpc('photo_studio_cloudflare_image_quota',{p_business_id:business().id});
  if(result.error)throw result.error;
  var q=result.data||{},remaining=Number(q.remaining_today||0),userRemaining=Number(q.user_remaining||0),workspaceRemaining=Number(q.workspace_remaining||0),platformRemaining=Number(q.platform_remaining||0);
  box.textContent='You: '+(5-userRemaining)+'/5 used · This workspace: '+(5-workspaceRemaining)+'/5 used · Platform: '+(10-platformRemaining)+'/10 used. '+remaining+' generation(s) available to you now.';
  if(state){state.textContent=remaining>0?'Available today':'Daily limit reached';state.className='kps-pill'+(remaining>0?'':' warn')}
  if(bar)bar.style.width=Math.min(100,Math.max(0,((10-platformRemaining)/10)*100))+'%';
  if(reset){
   var when=q.reset_at?new Date(q.reset_at):null;
   reset.textContent='Allowance resets '+(when&&!isNaN(when.getTime())?'at '+when.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Freetown'})+' Freetown time':'at midnight')+'. Local photo editing and exports remain available.';
  }
  if(button){button.disabled=remaining<=0||busy;button.textContent=remaining<=0?'Daily allowance used':'✦ Generate AI Image'}
 }catch(error){
  box.textContent='Could not load the live allowance. The server will still enforce the daily limit when you generate.';
  if(state){state.textContent='Status unavailable';state.className='kps-pill muted'}
  if(bar)bar.style.width='0%';
  if(button&& !busy){button.disabled=false;button.textContent='✦ Generate AI Image'}
 }
}
function buildFreeGeminiPrompt(){
 var brief=(document.getElementById('kpsFreeGeminiBrief')||{}).value||'';
 brief=brief.trim();
 if(brief.length<4)throw new Error('Describe the image you want to create first.');
 var style=(document.getElementById('kpsFreeGeminiStyle')||{}).value||'photorealistic commercial photography';
 var ratio=(document.getElementById('kpsFreeGeminiRatio')||{}).value||'1:1 square composition';
 var prompt='Create an original, high-quality '+style+' image.\n\n'+
 'SUBJECT AND SCENE: '+brief+'\n\n'+
 'COMPOSITION: Use a clear focal subject, balanced framing, deliberate visual hierarchy and a professional '+ratio+' layout. Keep important subjects comfortably inside the frame.\n\n'+
 'LIGHTING AND COLOUR: Use believable, well-controlled lighting, natural shadows, a cohesive colour palette and accurate material textures.\n\n'+
 'DETAIL AND FINISH: Produce crisp, coherent details, realistic anatomy and perspective where applicable, clean edges and a polished professional finish suitable for publication.\n\n'+
 'QUALITY CONTROLS: Follow the brief closely. Avoid distorted faces or hands, duplicated objects, random lettering, misspellings, unintended logos, borders and watermarks. Do not add text unless it is explicitly requested in the brief.';
 var output=document.getElementById('kpsFreeGeminiPrompt');
 if(output){output.value=prompt;output.focus()}
 setFreeGeminiStatus('Your prompt is ready. Tap Generate AI Image to create it directly inside Photo Studio.');
 return prompt;
}
async function copyFreeGeminiPrompt(){
 var output=document.getElementById('kpsFreeGeminiPrompt');
 if(!output||!output.value.trim())throw new Error('Build your image prompt first.');
 try{
  if(navigator.clipboard&&navigator.clipboard.writeText){
   await navigator.clipboard.writeText(output.value);
   setFreeGeminiStatus('Prompt copied. You can paste it anywhere or edit it before generating.');
   return;
  }
 }catch(e){}
 output.focus();output.select();
 setFreeGeminiStatus('The prompt is selected. Use Copy from your phone menu, then paste it into Gemini.');
}
function renderGeminiStudio(){
 return panel('Free AI Image Generator','Generate an image directly inside Photo Studio with FLUX. No separate image app is needed.',
  '<div class="kps-gemini-note"><b>In-system AI image generation.</b> This uses Cloudflare Workers AI with FLUX.1 Schnell. Usage is limited to 5 generations per user, 5 per workspace and 10 across the platform each day. Local editing tools remain available when the AI allowance is exhausted.</div>'+
  '<div class="kps-panel" style="padding:12px;margin:0 0 14px"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><b style="font-size:12px">Your free daily allowance</b><span class="kps-pill" id="kpsQuotaState">Checking allowance…</span></div><div id="kpsFreeImageQuota" class="kps-sub" aria-live="polite" style="margin-top:8px">Checking today’s remaining image generations…</div><div class="kps-progress" style="margin-top:10px"><i id="kpsQuotaProgress" style="width:0%"></i></div><div class="kps-sub" id="kpsQuotaReset" style="margin-top:7px">Daily allowance resets at midnight Sierra Leone time.</div></div>'+
  '<div class="kps-form">'+
   '<label class="kps-field wide"><span>Describe the image you want *</span><textarea id="kpsFreeGeminiBrief" minlength="4" maxlength="2000" placeholder="Example: A premium advertising photograph of a Sierra Leonean coffee brand, with a beautifully packaged coffee bag on a wooden table, green hills in the background and warm morning light."></textarea></label>'+
   '<label class="kps-field"><span>Visual style</span><select id="kpsFreeGeminiStyle"><option value="photorealistic commercial photography">Photorealistic commercial photography</option><option value="luxury editorial photography">Luxury editorial photography</option><option value="cinematic photography">Cinematic photography</option><option value="professional product advertising">Product advertising</option><option value="clean corporate illustration">Corporate illustration</option><option value="high-quality 3D illustration">3D illustration</option><option value="watercolour fine-art illustration">Watercolour illustration</option><option value="architectural visualisation">Architectural visualisation</option><option value="fashion editorial photography">Fashion photography</option><option value="minimalist poster design">Poster design</option></select></label>'+
   '<label class="kps-field"><span>Composition</span><select id="kpsFreeGeminiRatio"><option value="1:1 square">Square · 1:1</option><option value="4:5 portrait">Portrait post · 4:5</option><option value="3:2 landscape">Landscape · 3:2</option><option value="2:3 portrait">Portrait · 2:3</option><option value="16:9 widescreen">Widescreen · 16:9</option><option value="9:16 vertical story">Vertical story · 9:16</option><option value="4:3 landscape">Landscape · 4:3</option></select></label>'+
  '</div>'+
  '<details class="kps-gemini-steps"><summary><b>Advanced prompt (optional)</b></summary><label class="kps-field" style="margin-top:10px"><span>Edit the prompt before generation</span><textarea id="kpsFreeGeminiPrompt" rows="7" maxlength="2048" placeholder="A detailed prompt will be prepared from your description."></textarea></label><div class="kps-actions"><button class="kps-btn soft" type="button" id="kpsFreeGeminiBuild">Build / refresh prompt</button><button class="kps-btn soft" type="button" id="kpsFreeGeminiCopy">Copy prompt</button></div></details>'+
  '<div class="kps-actions" style="margin-top:13px"><button class="kps-btn primary" type="button" id="kpsFreeImageGenerate">✦ Generate AI Image</button></div>'+
  '<div class="kps-ai-status" id="kpsFreeGeminiStatus" aria-live="polite">Enter an image description and tap Generate AI Image. The result will appear here.</div>'+
  '<div id="kpsFreeImageResult" class="kps-gemini-result" hidden><img id="kpsFreeImagePreview" alt="AI-generated Photo Studio image"><div class="kps-actions"><button class="kps-btn primary" type="button" id="kpsFreeImageUse">Open in Photo Editor</button><button class="kps-btn soft" type="button" id="kpsFreeImageDownload">Download image</button></div></div>'+
  '<details class="kps-gemini-steps"><summary><b>One-time free setup</b></summary><ol><li>Create or sign in to a free Cloudflare account.</li><li>Open Workers AI, create a Workers AI API token and copy your Account ID.</li><li>Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN under Supabase Edge Function Secrets.</li></ol><p class="kps-sub"><a href="https://developers.cloudflare.com/workers-ai/get-started/rest-api/" target="_blank" rel="noopener noreferrer">Cloudflare setup instructions</a> · <a href="https://supabase.com/dashboard/project/nclncqlgnxnijlumznnt/functions/secrets" target="_blank" rel="noopener noreferrer">Open Supabase Secrets</a></p></details>'
 );
}
function renderImageToImagePanel(){
 return panel('AI Edit My Photo','Upload a photo directly here, then describe the changes you want. The original stays available in Undo.',
  '<form id="kpsImageToImageForm" class="kps-ai-form">'+
  '<label class="kps-field"><span>Choose the photo to edit *</span><input type="file" id="kpsImageEditFile" accept="image/jpeg,image/png,image/webp,image/avif" required aria-label="Upload a photo for AI editing"><small class="kps-sub">JPG · PNG · WebP · AVIF · up to 20 MB</small></label>'+
  '<div id="kpsImageEditUploadStatus" class="kps-ai-status" aria-live="polite">No photo selected yet.</div>'+ 
  '<img id="kpsImageEditUploadPreview" alt="Photo selected for AI editing" hidden style="display:block;max-width:100%;max-height:260px;object-fit:contain;border:1px solid var(--line,#dce4e9);border-radius:12px;background:var(--surface-2,#f5f7f8);padding:5px">'+
  '<div id="kpsImageEditResult" class="kps-gemini-result" hidden><b style="display:block;margin:0 0 9px">Edited result</b><img id="kpsImageEditResultPreview" alt="AI-edited photograph"><div class="kps-actions"><button class="kps-btn soft" type="button" id="kpsImageEditUndo">↶ Undo edit</button><button class="kps-btn primary" type="button" id="kpsImageEditOpen">Open in Photo Editor</button><button class="kps-btn soft" type="button" id="kpsImageEditDownload">Download result</button></div></div>'+
  '<label class="kps-field"><span>What should change in your photo? *</span><textarea name="prompt" minlength="8" maxlength="1500" required placeholder="Example: Replace the background with a modern office, keep the person exactly as they are, preserve their face and clothing, and match the lighting naturally."></textarea></label>'+
  '<label class="kps-field"><span>How strongly should AI change the photo? <b id="kpsImageEditStrengthValue">55%</b></span><input type="range" name="strength" id="kpsImageEditStrength" min="25" max="85" value="55" class="kps-slider"><small class="kps-sub">Lower keeps more of the original. Higher allows more visible changes.</small></label>'+
  '<label class="kps-field" style="display:flex;grid-template-columns:auto 1fr;align-items:start;gap:9px"><input type="checkbox" name="permission" required style="width:18px;height:18px;margin:0"><span>I own this photo or have permission to send it for AI editing.</span></label>'+
  '<div class="kps-actions"><button class="kps-btn primary" type="submit" id="kpsRunImageEdit">✦ Apply AI edits to my photo</button></div>'+
  '<div class="kps-ai-status" id="kpsImageEditStatus" aria-live="polite">Choose a photo above, describe your changes, then apply the edit.</div>'+
  '</form>'+
  '<p class="kps-editor-preview-note">AI editing sends an optimised copy of the current canvas to Cloudflare Workers AI. Your original local file is not overwritten. Results depend on the model and may alter details; inspect the result before saving.</p>');
}
function renderEditor(){
 var choices=D.bookings.map(function(b){return '<option value="'+esc(b.id)+'">'+esc(b.booking_reference+' · '+b.client_name)+'</option>'}).join('');
 return '<div class="kps-ai-note"><b>Free local editing mode.</b> No subscription, API credits or per-photo fee is required for the on-device editor. Adjustments, retouch brushes, portrait cut-out, background presets, text, motion-photo export and PNG/JPG export run locally. Generate images directly in Photo Studio with FLUX. Cloudflare free daily usage limits apply; local retouching and export remain available.</div>'+
 '<div class="kps-editor-grid"><div>'+panel('Editing canvas','Upload a photo, edit a copy and export the finished result.','<div class="kps-editor-source"><input type="file" id="kpsEditorFile" accept="image/jpeg,image/png,image/webp,image/avif" aria-label="Choose a photograph"><span class="kps-sub">JPG · PNG · WebP · AVIF · up to 20 MB</span></div><p class="kps-editor-preview-note">Upload a photo, choose a retouch tool below, then paint directly on the image. All brush edits are reversible and stay on this device until export.</p><section class="kps-retouch-console" aria-label="Professional photo retouch tools"><div class="kps-retouch-head"><div><b>Professional retouch</b><small>Paint directly on the photograph. Healing and clone edits stay local to this device.</small></div><span class="kps-pill">Non-destructive</span></div><div class="kps-retouch-tools"><button type="button" class="kps-retouch-tool active" data-kps-tool="heal" aria-pressed="true"><span>✦</span><b>Spot heal</b><small>Auto repair blemishes</small></button><button type="button" class="kps-retouch-tool" data-kps-tool="heal-brush" aria-pressed="false"><span>✚</span><b>Healing brush</b><small>Sample and blend detail</small></button><button type="button" class="kps-retouch-tool" data-kps-tool="patch" aria-pressed="false"><span>▱</span><b>Patch</b><small>Repair larger areas</small></button><button type="button" class="kps-retouch-tool" data-kps-tool="clone" aria-pressed="false"><span>⊙</span><b>Clone stamp</b><small>Copy clean detail</small></button><button type="button" class="kps-retouch-tool" data-kps-tool="dodge" aria-pressed="false"><span>☼</span><b>Dodge</b><small>Lighten details</small></button><button type="button" class="kps-retouch-tool" data-kps-tool="burn" aria-pressed="false"><span>◐</span><b>Burn</b><small>Darken details</small></button><button type="button" class="kps-retouch-tool" data-kps-tool="blur" aria-pressed="false"><span>◌</span><b>Blur</b><small>Soften local areas</small></button><button type="button" class="kps-retouch-tool" data-kps-tool="sharpen" aria-pressed="false"><span>✧</span><b>Sharpen</b><small>Restore detail</small></button><button type="button" class="kps-retouch-tool" data-kps-tool="red-eye" aria-pressed="false"><span>◉</span><b>Red-eye</b><small>Correct red pupils</small></button><button type="button" class="kps-retouch-tool" data-kps-tool="smudge" aria-pressed="false"><span>↝</span><b>Smudge</b><small>Blend nearby pixels</small></button><button type="button" class="kps-retouch-tool" data-kps-tool="sponge" aria-pressed="false"><span>◉</span><b>Sponge</b><small>Boost local colour</small></button><button type="button" class="kps-retouch-tool" data-kps-tool="whiten" aria-pressed="false"><span>✧</span><b>Teeth whiten</b><small>Lighten and reduce yellow</small></button>'+(AI_EDITING_PAUSED?'<button type="button" class="kps-retouch-tool" disabled aria-disabled="true" title="AI selection is paused until API credits are available"><span>▧</span><b>AI selection</b><small>Paused · API credits required</small></button>':'<button type="button" class="kps-retouch-tool" data-kps-tool="ai-mask" aria-pressed="false"><span>▧</span><b>AI selection</b><small>Paint edit area</small></button>')+'</div><div class="kps-retouch-settings"><label class="kps-field"><span>Brush size <b id="kpsRetouchSizeValue">28 px</b></span><input type="range" id="kpsRetouchSize" min="6" max="110" value="28" class="kps-slider"></label><label class="kps-field"><span>Opacity <b id="kpsRetouchOpacityValue">85%</b></span><input type="range" id="kpsRetouchOpacity" min="10" max="100" value="85" class="kps-slider"></label><label class="kps-field"><span>Edge softness <b id="kpsRetouchHardnessValue">62%</b></span><input type="range" id="kpsRetouchHardness" min="10" max="100" value="62" class="kps-slider"></label></div><div class="kps-retouch-actions"><button class="kps-btn soft" type="button" id="kpsHealSourceMode">＋ Set healing source</button><button class="kps-btn soft" type="button" id="kpsCloneSourceMode">＋ Set clone source</button><button class="kps-btn soft" type="button" id="kpsRetouchUndo" disabled>↶ Undo brush</button><button class="kps-btn soft" type="button" id="kpsRetouchRedo" disabled>↷ Redo brush</button><button class="kps-btn soft" type="button" id="kpsClearRetouch">Clear retouch</button></div><div class="kps-retouch-status" id="kpsRetouchStatus" aria-live="polite">Spot Healing selected. Paint over dust, pimples and small distractions.</div><div class="kps-retouch-source"><small id="kpsCloneSourceStatus">Clone source: not set</small></div></section><div class="kps-editor-stage"><div class="kps-editor-layer" id="kpsEditorLayer"><canvas id="kpsEditorCanvas" width="800" height="520"></canvas><canvas id="kpsMaskOverlay" aria-label="Paint the area to change with AI"></canvas><div class="kps-retouch-cursor" id="kpsRetouchCursor" aria-hidden="true"></div></div></div><p class="kps-editor-preview-note" id="kpsEditorStatus">Choose a photograph to begin. Your original file will not be changed.</p><div class="kps-editor-toolbar"><button class="kps-btn soft" type="button" id="kpsCompareOriginal">◉ Hold to compare original</button><button class="kps-btn soft" type="button" data-kps-rotate="-90">↶ Rotate left</button><button class="kps-btn soft" type="button" data-kps-rotate="90">↷ Rotate right</button><button class="kps-btn soft" type="button" data-kps-flip>⇋ Flip</button><button class="kps-btn soft" type="button" id="kpsRemoveBackground">✂ Remove portrait background</button><button class="kps-btn soft" type="button" id="kpsResetEditor">Reset edits</button></div><div class="kps-actions"><button class="kps-btn primary" type="button" id="kpsExportPng">Export PNG</button><button class="kps-btn" type="button" id="kpsExportJpg">Export JPG</button><button class="kps-btn" type="button" id="kpsAnimatePhoto">Create photo animation</button></div>')+
 panel('Save finished photo','Save a new final image to a client booking.','<form id="kpsSaveEditedForm" class="kps-form"><label class="kps-field wide"><span>Client booking *</span><select name="booking_id" required><option value="">Select a booking</option>'+choices+'</select></label><label class="kps-field wide"><span>Caption</span><input name="caption" maxlength="160" placeholder="Final edited portrait"></label><div class="kps-form-actions"><button class="kps-btn primary" type="submit">Save to private gallery</button></div></form>')+
 '</div><div>'+panel('Polish & retouch','Adjust light, colour, warmth and soft focus.','<div class="kps-editor-controls">'+
 [['brightness','Brightness',50,160,100,'%'],['contrast','Contrast',50,160,100,'%'],['saturation','Colour',0,180,100,'%'],['warmth','Warmth',0,45,0,''],['smooth','Soft focus',0,4,0,''],['exposure','Exposure',-100,100,0,''],['vibrance','Vibrance',-100,100,0,''],['temperature','Temperature',-40,40,0,''],['tint','Tint',-40,40,0,'']].map(function(x){return '<label class="kps-field"><span>'+x[1]+' <b id="kpsVal'+x[0]+'">'+x[4]+x[5]+'</b></span><input type="range" class="kps-slider" data-kps-adjust="'+x[0]+'" min="'+x[2]+'" max="'+x[3]+'" value="'+x[4]+'"></label>'}).join('')+
 '<label class="kps-field"><span>Crop ratio</span><select id="kpsCropRatio"><option value="original">Original</option><option value="1:1">Square 1:1</option><option value="4:5">Portrait 4:5</option><option value="3:4">Portrait 3:4</option><option value="16:9">Landscape 16:9</option><option value="4:3">Landscape 4:3</option><option value="passport">Passport 35:45</option></select></label><label class="kps-field"><span>Straighten <b id="kpsValstraighten">0°</b></span><input type="range" class="kps-slider" data-kps-adjust="straighten" min="-10" max="10" value="0"></label><label class="kps-field"><span>Crop horizontal</span><input type="range" class="kps-slider" id="kpsCropX" min="-100" max="100" value="0"></label><label class="kps-field"><span>Crop vertical</span><input type="range" class="kps-slider" id="kpsCropY" min="-100" max="100" value="0"></label></div><div class="kps-editor-toolbar"><button class="kps-btn soft" type="button" data-kps-preset="natural">Natural</button><button class="kps-btn soft" type="button" data-kps-preset="vivid">Vivid</button><button class="kps-btn soft" type="button" data-kps-preset="portrait">Portrait soft</button><button class="kps-btn soft" type="button" data-kps-preset="mono">Black &amp; white</button></div><p class="kps-note">Soft focus affects the whole image; it is not face-aware beauty retouching. Review the result before saving.</p>')+
 panel('Change background / location','Remove a portrait background, then use a studio preset or upload a photo of any place.','<label class="kps-field"><span>Background scene</span><select id="kpsBgMode"><option value="original">Keep original</option><option value="transparent">Transparent</option><option value="blur">Blur original background</option><option value="white">Clean white studio</option><option value="warm">Warm studio</option><option value="cool">Cool grey studio</option><option value="navy">Midnight blue</option><option value="teal">Emerald studio</option><option value="sunset">Sunset gradient</option><option value="custom">Uploaded place / custom scene</option></select></label><label class="kps-field" style="margin-top:10px"><span>Upload any location photograph</span><input type="file" id="kpsBgFile" accept="image/jpeg,image/png,image/webp,image/avif"></label><p class="kps-sub">Upload a beach, city, landmark, office, garden, hotel, home or other scene image you have permission to use.</p><div class="kps-ai-note">AI cut-out is designed for portraits of people. Fine hair, transparent materials and complex edges may need manual professional retouching.</div>')+
 panel('Text & animation','Add a title and export a short motion-photo clip.','<label class="kps-field"><span>Text overlay</span><input id="kpsEditorText" maxlength="70" placeholder="Name / event title"></label><label class="kps-field" style="margin-top:9px"><span>Text colour</span><input type="color" id="kpsEditorTextColor" value="#ffffff"></label><button class="kps-btn soft" type="button" id="kpsApplyText" style="margin-top:9px">Apply text</button><label class="kps-field" style="margin-top:12px"><span>Motion style</span><select id="kpsLocalMotionStyle"><option value="cinematic">Cinematic zoom</option><option value="pan">Slow horizontal pan</option><option value="rise">Gentle vertical rise</option><option value="pulse">Soft breathing zoom</option><option value="fade">Elegant fade-in</option></select></label><p class="kps-sub" style="margin-top:8px">Create a five-second WebM motion-photo clip locally on this device. The original photograph is retained.</p><button class="kps-btn primary" type="button" id="kpsAnimatePhoto2">Create motion video</button>')+
 renderImageToImagePanel()+renderGeminiStudio()+'</div></div>'+renderEditHistoryPanel();
}
function editorStatus(t,bad){var e=document.getElementById('kpsEditorStatus');if(e){e.textContent=t;e.style.color=bad?'#b33b43':''}}
function imageFromFile(file){return new Promise(function(resolve,reject){var url=URL.createObjectURL(file),img=new Image();img.onload=function(){var scale=Math.min(1,2400/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);resolve({img:c,url:url})};img.onerror=function(){URL.revokeObjectURL(url);reject(new Error('Could not open that image file.'))};img.src=url})}
function oriented(source){
 var w=source.naturalWidth||source.width,h=source.naturalHeight||source.height,angle=(Number(editor.rotation||0)+Number(editor.straighten||0))*Math.PI/180,cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle)),c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(w*cos+h*sin));c.height=Math.max(1,Math.ceil(h*cos+w*sin));
 var x=c.getContext('2d');x.translate(c.width/2,c.height/2);x.rotate(angle);x.scale(editor.flip?-1:1,1);x.drawImage(source,-w/2,-h/2,w,h);return c
}
function drawEditor(){
 var visible=document.getElementById('kpsEditorCanvas');if(!visible)return;
 if(!editor.image){var empty=visible.getContext('2d');visible.width=800;visible.height=520;empty.fillStyle='#edf1f3';empty.fillRect(0,0,800,520);empty.fillStyle='#718095';empty.font='18px system-ui';empty.textAlign='center';empty.fillText('Choose a photograph to begin',400,260);return}
 if(editor.showOriginal){var original=oriented(editor.image),originalCrop=getEditorCrop(original.width,original.height),preview=document.createElement('canvas');preview.width=originalCrop.width;preview.height=originalCrop.height;preview.getContext('2d').drawImage(original,originalCrop.x,originalCrop.y,originalCrop.width,originalCrop.height,0,0,preview.width,preview.height);editor.outputCanvas=preview;var previewScale=Math.min(1,1400/Math.max(preview.width,preview.height));visible.width=Math.max(1,Math.round(preview.width*previewScale));visible.height=Math.max(1,Math.round(preview.height*previewScale));visible.getContext('2d').drawImage(preview,0,0,visible.width,visible.height);syncEditorMask(visible,preview);var cmp=document.getElementById('kpsMaskOverlay');if(cmp)cmp.style.opacity='0';return}
 var subject=oriented(editor.cutout||editor.image),w=subject.width,h=subject.height;
 if(!editor.retouchCanvas||editor.retouchCanvas.width!==w||editor.retouchCanvas.height!==h){editor.retouchCanvas=document.createElement('canvas');editor.retouchCanvas.width=w;editor.retouchCanvas.height=h;editor.retouchStrokes=[];editor.retouchRedo=[];}
 if(editor.retouchCanvas){subject.getContext('2d').drawImage(editor.retouchCanvas,0,0)}
 var full=document.createElement('canvas');full.width=w;full.height=h;var ctx=full.getContext('2d'),mode=document.getElementById('kpsBgMode')?.value||'original';
 if(editor.cutout&&mode!=='original'){
  if(mode==='transparent'){ctx.clearRect(0,0,w,h)}
  else if(mode==='blur'){var blurred=oriented(editor.image),sc=Math.max(w/blurred.width,h/blurred.height)*1.08,bw=blurred.width*sc,bh=blurred.height*sc;ctx.save();ctx.filter='blur(18px)';ctx.drawImage(blurred,(w-bw)/2,(h-bh)/2,bw,bh);ctx.restore()}
  else if(mode==='custom'&&editor.bgImage){var bg=oriented(editor.bgImage),scale=Math.max(w/bg.width,h/bg.height),bw=bg.width*scale,bh=bg.height*scale;ctx.drawImage(bg,(w-bw)/2,(h-bh)/2,bw,bh)}
  else if(mode==='sunset'){var g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,'#f5b56b');g.addColorStop(.5,'#d87575');g.addColorStop(1,'#36436c');ctx.fillStyle=g;ctx.fillRect(0,0,w,h)}
  else{var colors={white:'#fff',warm:'#d9c3ac',cool:'#cbd4df',navy:'#15233d',teal:'#0d725f'};ctx.fillStyle=colors[mode]||'#e9edf2';ctx.fillRect(0,0,w,h)}
  var layer=document.createElement('canvas');layer.width=w;layer.height=h;var l=layer.getContext('2d');l.filter='brightness('+(editor.brightness*Math.pow(2,editor.exposure/100))+'%) contrast('+editor.contrast+'%) saturate('+Math.max(0,editor.saturation+editor.vibrance)+'%) blur('+editor.smooth+'px)';l.drawImage(subject,0,0);ctx.drawImage(layer,0,0);
 }else{ctx.filter='brightness('+(editor.brightness*Math.pow(2,editor.exposure/100))+'%) contrast('+editor.contrast+'%) saturate('+Math.max(0,editor.saturation+editor.vibrance)+'%) blur('+editor.smooth+'px)';if(editor.cutout&&mode==='original'){var uncut=oriented(editor.image);if(editor.retouchCanvas)uncut.getContext('2d').drawImage(editor.retouchCanvas,0,0);ctx.drawImage(uncut,0,0)}else ctx.drawImage(subject,0,0)}
 if(editor.warmth){ctx.save();ctx.globalCompositeOperation='soft-light';ctx.fillStyle='rgba(255,153,70,'+(editor.warmth/100)+')';ctx.fillRect(0,0,w,h);ctx.restore()}
 if(editor.temperature){ctx.save();ctx.globalCompositeOperation='soft-light';ctx.fillStyle=editor.temperature>0?'rgba(255,139,68,'+(Math.abs(editor.temperature)/180)+')':'rgba(80,150,255,'+(Math.abs(editor.temperature)/180)+')';ctx.fillRect(0,0,w,h);ctx.restore()}
 if(editor.tint){ctx.save();ctx.globalCompositeOperation='soft-light';ctx.fillStyle=editor.tint>0?'rgba(210,90,180,'+(Math.abs(editor.tint)/190)+')':'rgba(65,190,120,'+(Math.abs(editor.tint)/190)+')';ctx.fillRect(0,0,w,h);ctx.restore()}
 var crop=getEditorCrop(w,h),cw=crop.width,ch=crop.height;
 var out=document.createElement('canvas');out.width=cw;out.height=ch;out.getContext('2d').drawImage(full,crop.x,crop.y,cw,ch,0,0,cw,ch);
 if(editor.text){var x=out.getContext('2d'),size=Math.max(20,Math.round(cw*.055));x.font='700 '+size+'px system-ui';x.textAlign='center';x.textBaseline='bottom';x.lineWidth=Math.max(2,size*.12);x.strokeStyle='rgba(0,0,0,.55)';x.fillStyle=editor.textColor;x.strokeText(editor.text,cw/2,ch-size*.45,cw*.9);x.fillText(editor.text,cw/2,ch-size*.45,cw*.9)}
 editor.outputCanvas=out;var scale=Math.min(1,1400/Math.max(cw,ch));visible.width=Math.max(1,Math.round(cw*scale));visible.height=Math.max(1,Math.round(ch*scale));visible.getContext('2d').drawImage(out,0,0,visible.width,visible.height);syncEditorMask(visible,out);var maskLayer=document.getElementById('kpsMaskOverlay');if(maskLayer)maskLayer.style.opacity='1';
}

function getEditorCrop(w,h){
 var ratio=editor.ratio==='passport'?35/45:editor.ratio==='original'?w/h:Number((editor.ratio||'1:1').split(':')[0])/Number((editor.ratio||'1:1').split(':')[1]),cw=w,ch=h;
 if(w/h>ratio)cw=Math.round(h*ratio);else ch=Math.round(w/ratio);
 return {x:clampNumber(Math.round((w-cw)/2+Number(editor.cropX||0)*(w-cw)/200),0,w-cw),y:clampNumber(Math.round((h-ch)/2+Number(editor.cropY||0)*(h-ch)/200),0,h-ch),width:cw,height:ch};
}
function clampNumber(v,min,max){return Math.max(min,Math.min(max,v))}
function cloneCanvas(source){var c=document.createElement('canvas');c.width=source.width;c.height=source.height;c.getContext('2d').drawImage(source,0,0);return c}
function retouchStatus(message){var el=document.getElementById('kpsRetouchStatus');if(el)el.textContent=message}
function updateRetouchToolUi(){
 var target=root();if(!target)return;
 target.querySelectorAll('[data-kps-tool]').forEach(function(button){var active=button.dataset.kpsTool===editor.activeTool;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active))});
 var clone=target.querySelector('#kpsCloneSourceMode');if(clone){clone.classList.toggle('primary',editor.cloneSourceMode);clone.textContent=editor.cloneSourceMode?'Tap photo to set source':'＋ Set clone source'}
 var cloneLabel=target.querySelector('#kpsCloneSourceStatus');if(cloneLabel)cloneLabel.textContent=editor.cloneSource?((editor.activeTool==='clone'?'Clone source ready':'Repair source ready')+' · '+Math.round(editor.cloneSource.x)+', '+Math.round(editor.cloneSource.y)):'Source point: not set';
 var undo=target.querySelector('#kpsRetouchUndo'),redo=target.querySelector('#kpsRetouchRedo');if(undo)undo.disabled=!editor.retouchStrokes.length;if(redo)redo.disabled=!editor.retouchRedo.length;
 var size=target.querySelector('#kpsRetouchSizeValue'),opacity=target.querySelector('#kpsRetouchOpacityValue'),hard=target.querySelector('#kpsRetouchHardnessValue');
 if(size)size.textContent=(editor.retouchSize*2)+' px';if(opacity)opacity.textContent=editor.retouchOpacity+'%';if(hard)hard.textContent=editor.retouchHardness+'%';
 var overlay=target.querySelector('#kpsMaskOverlay');if(overlay)overlay.style.cursor=editor.activeTool==='ai-mask'?'crosshair':'none';
 var cursor=target.querySelector('#kpsRetouchCursor');if(cursor){cursor.style.width=(editor.retouchSize*2)+'px';cursor.style.height=(editor.retouchSize*2)+'px';if(editor.activeTool==='ai-mask')cursor.style.display='none'}
 var healSource=target.querySelector('#kpsHealSourceMode');if(healSource){healSource.classList.toggle('primary',editor.cloneSourceMode&&editor.activeTool==='heal-brush');healSource.textContent=editor.cloneSourceMode&&editor.activeTool==='heal-brush'?'Tap photo to set source':'＋ Set healing source'}
}
function ensureRetouchCanvas(w,h){
 if(!editor.retouchCanvas||editor.retouchCanvas.width!==w||editor.retouchCanvas.height!==h){editor.retouchCanvas=document.createElement('canvas');editor.retouchCanvas.width=w;editor.retouchCanvas.height=h;editor.retouchStrokes=[];editor.retouchRedo=[];}
}
function rebuildRetouchCanvas(){
 if(!editor.image)return;
 var base=oriented(editor.cutout||editor.image);editor.retouchCanvas=document.createElement('canvas');editor.retouchCanvas.width=base.width;editor.retouchCanvas.height=base.height;
 var ctx=editor.retouchCanvas.getContext('2d');
 editor.retouchStrokes.forEach(function(stroke){stroke.forEach(function(op){ctx.drawImage(op.patch,op.x,op.y)})});
}
function clearRetouchHistory(){
 editor.retouchCanvas=null;editor.retouchWorking=null;editor.retouchPainting=false;editor.retouchLastPoint=null;editor.retouchCurrentStroke=[];editor.retouchStrokes=[];editor.retouchRedo=[];editor.cloneSource=null;editor.cloneSourceMode=false;editor.activeTool='heal';editor.cloneOffset=null;
 updateRetouchToolUi();
}
function beginRetouchWorking(){
 var base=oriented(editor.cutout||editor.image);ensureRetouchCanvas(base.width,base.height);
 editor.retouchWorking=cloneCanvas(base);editor.retouchWorking.getContext('2d').drawImage(editor.retouchCanvas,0,0);
}
function averageRing(canvas,x,y,r){
 var ctx=canvas.getContext('2d'),sum=[0,0,0],count=0,left=Math.max(0,Math.floor(x-r)),top=Math.max(0,Math.floor(y-r)),right=Math.min(canvas.width-1,Math.ceil(x+r)),bottom=Math.min(canvas.height-1,Math.ceil(y+r)),width=Math.max(1,right-left+1),height=Math.max(1,bottom-top+1),pixels=ctx.getImageData(left,top,width,height).data;
 for(var i=0;i<16;i++){var a=(Math.PI*2*i)/16,px=Math.round(x+Math.cos(a)*r),py=Math.round(y+Math.sin(a)*r);
  if(px<left||py<top||px>right||py>bottom)continue;
  var at=((py-top)*width+(px-left))*4;sum[0]+=pixels[at];sum[1]+=pixels[at+1];sum[2]+=pixels[at+2];count++;
 }
 return count?sum.map(function(v){return v/count}):[128,128,128];
}
function buildRetouchPatch(source,tool,x,y,radius,opacity,hardness,cloneOffset){
 var diameter=Math.max(8,Math.ceil(radius*2)),half=diameter/2,patch=document.createElement('canvas');patch.width=diameter;patch.height=diameter;
 var pctx=patch.getContext('2d'),sourceX=x,sourceY=y,needsHealing=(tool==='heal'||tool==='heal-brush'||tool==='patch');
 if(tool==='heal'){
  var targetRing=averageRing(source,x,y,radius*1.25),candidates=[[radius*2.8,0],[-radius*2.8,0],[0,radius*2.8],[0,-radius*2.8],[radius*2.1,radius*2.1],[-radius*2.1,radius*2.1],[radius*2.1,-radius*2.1],[-radius*2.1,-radius*2.1]],bestScore=Infinity;
  candidates.forEach(function(offset){var sx=x+offset[0],sy=y+offset[1];if(sx<half||sy<half||sx>=source.width-half||sy>=source.height-half)return;var sample=averageRing(source,sx,sy,radius*1.25),score=Math.abs(targetRing[0]-sample[0])+Math.abs(targetRing[1]-sample[1])+Math.abs(targetRing[2]-sample[2]);if(score<bestScore){bestScore=score;sourceX=sx;sourceY=sy}});
  if(bestScore===Infinity){sourceX=clampNumber(x+radius*2.5,half,source.width-half);sourceY=clampNumber(y,half,source.height-half)}
 }else if((tool==='clone'||tool==='heal-brush'||tool==='patch'||tool==='smudge')&&cloneOffset){
  sourceX=x+cloneOffset.x;sourceY=y+cloneOffset.y;
 }
 sourceX=clampNumber(sourceX,half,Math.max(half,source.width-half));sourceY=clampNumber(sourceY,half,Math.max(half,source.height-half));
 if(tool==='blur'){pctx.save();pctx.filter='blur('+Math.max(1,radius*.11)+'px)';pctx.drawImage(source,x-half-radius*.18,y-half-radius*.18,diameter+radius*.36,diameter+radius*.36,0,0,diameter,diameter);pctx.restore()}
 else{pctx.drawImage(source,sourceX-half,sourceY-half,diameter,diameter,0,0,diameter,diameter)}
 var image=pctx.getImageData(0,0,diameter,diameter),data=image.data;
 if(needsHealing){
  var ta=averageRing(source,x,y,radius*.95),sa=averageRing(source,sourceX,sourceY,radius*.95),delta=ta.map(function(v,i){return clampNumber(v-sa[i],-48,48)});
  for(var i=0;i<data.length;i+=4){data[i]=clampNumber(data[i]+delta[0],0,255);data[i+1]=clampNumber(data[i+1]+delta[1],0,255);data[i+2]=clampNumber(data[i+2]+delta[2],0,255)}
 }else if(tool==='dodge'||tool==='burn'||tool==='whiten'){
  var factor=tool==='dodge'?1.2:tool==='burn'?.82:1.13;
  for(var i=0;i<data.length;i+=4){if(tool==='whiten'){var grey=data[i]*.299+data[i+1]*.587+data[i+2]*.114;data[i]=clampNumber(grey+(data[i]-grey)*.42+15,0,255);data[i+1]=clampNumber(grey+(data[i+1]-grey)*.42+15,0,255);data[i+2]=clampNumber(grey+(data[i+2]-grey)*.42+15,0,255)}else{data[i]=clampNumber(data[i]*factor,0,255);data[i+1]=clampNumber(data[i+1]*factor,0,255);data[i+2]=clampNumber(data[i+2]*factor,0,255)}}
 }else if(tool==='sponge'){
  for(var i=0;i<data.length;i+=4){var grey=data[i]*.299+data[i+1]*.587+data[i+2]*.114;data[i]=clampNumber(grey+(data[i]-grey)*1.35,0,255);data[i+1]=clampNumber(grey+(data[i+1]-grey)*1.35,0,255);data[i+2]=clampNumber(grey+(data[i+2]-grey)*1.35,0,255)}
 }else if(tool==='red-eye'){
  for(var i=0;i<data.length;i+=4){var red=data[i],green=data[i+1],blue=data[i+2];if(red>green*1.16&&red>blue*1.14){var neutral=(green+blue)/2;data[i]=clampNumber(neutral*.82,0,255);data[i+1]=clampNumber(green*.88,0,255);data[i+2]=clampNumber(blue*.9,0,255)}}
 }else if(tool==='sharpen'){
  var copy=new Uint8ClampedArray(data);
  for(var py=1;py<diameter-1;py++)for(var px=1;px<diameter-1;px++){var index=(py*diameter+px)*4;for(var ch=0;ch<3;ch++){var avg=(copy[index-4+ch]+copy[index+4+ch]+copy[index-diameter*4+ch]+copy[index+diameter*4+ch])/4;data[index+ch]=clampNumber(copy[index+ch]+(copy[index+ch]-avg)*.82,0,255)}}
 }
 var softStart=clampNumber(hardness/100,.18,.96);
 for(var py=0;py<diameter;py++)for(var px=0;px<diameter;px++){var dx=(px+.5-half)/half,dy=(py+.5-half)/half,dist=Math.sqrt(dx*dx+dy*dy),fade=dist<=softStart?1:dist>=1?0:1-(function(t){return t*t*(3-2*t)})((dist-softStart)/(1-softStart));var index=(py*diameter+px)*4;data[index+3]=Math.round(data[index+3]*(opacity/100)*fade)}
 pctx.putImageData(image,0,0);
 return {patch:patch,x:Math.round(x-half),y:Math.round(y-half)};
}
function getRetouchPointerPoint(ev,overlay){
 var rect=overlay.getBoundingClientRect(),base=oriented(editor.cutout||editor.image),crop=getEditorCrop(base.width,base.height),sx=crop.width/Math.max(1,rect.width),sy=crop.height/Math.max(1,rect.height);
 var viewX=(ev.clientX-rect.left)*sx,viewY=(ev.clientY-rect.top)*sy;
 return {x:clampNumber(crop.x+viewX,0,base.width-1),y:clampNumber(crop.y+viewY,0,base.height-1),radius:clampNumber(editor.retouchSize*(sx+sy)/2,3,Math.min(base.width,base.height)/3)};
}
function updateRetouchCursor(ev,overlay){
 var cursor=document.getElementById('kpsRetouchCursor');if(!cursor||!overlay)return;
 if(ev.pointerType==='touch'||editor.activeTool==='ai-mask'||!editor.image){cursor.style.display='none';return}
 var rect=overlay.getBoundingClientRect();cursor.style.left=(ev.clientX-rect.left)+'px';cursor.style.top=(ev.clientY-rect.top)+'px';cursor.style.width=(editor.retouchSize*2)+'px';cursor.style.height=(editor.retouchSize*2)+'px';cursor.style.display='block';
}
function stampRetouch(point){
 if(!editor.retouchWorking||!editor.retouchCanvas)return;
 var tool=editor.activeTool,offset=tool==='smudge'&&point.smudgeOffset?point.smudgeOffset:editor.cloneOffset,op=buildRetouchPatch(editor.retouchWorking,tool,point.x,point.y,point.radius,editor.retouchOpacity,editor.retouchHardness,offset);
 editor.retouchCanvas.getContext('2d').drawImage(op.patch,op.x,op.y);editor.retouchWorking.getContext('2d').drawImage(op.patch,op.x,op.y);editor.retouchCurrentStroke.push(op);
}
function addRetouchAlongPath(point){
 var last=editor.retouchLastPoint,dx=last?point.x-last.x:0,dy=last?point.y-last.y:0,len=Math.hypot(dx,dy),spacing=Math.max(3,point.radius*.36),steps=last?Math.max(1,Math.ceil(len/spacing)):1;
 for(var i=1;i<=steps;i++){var t=i/steps,stamp={x:last?last.x+dx*t:point.x,y:last?last.y+dy*t:point.y,radius:point.radius};if(editor.activeTool==='smudge'){var ux=len?dx/len:1,uy=len?dy/len:0;stamp.smudgeOffset={x:-ux*point.radius*.85,y:-uy*point.radius*.85}}stampRetouch(stamp)}
 editor.retouchLastPoint=point;
}
function retouchUndo(){
 if(!editor.retouchStrokes.length)return;
 editor.retouchRedo.push(editor.retouchStrokes.pop());rebuildRetouchCanvas();drawEditor();updateRetouchToolUi();retouchStatus('Last retouch stroke undone.');
}
function retouchRedo(){
 if(!editor.retouchRedo.length)return;
 editor.retouchStrokes.push(editor.retouchRedo.pop());rebuildRetouchCanvas();drawEditor();updateRetouchToolUi();retouchStatus('Retouch stroke restored.');
}
function clearRetouch(){
 if(!editor.image)return;
 editor.retouchStrokes=[];editor.retouchRedo=[];rebuildRetouchCanvas();drawEditor();updateRetouchToolUi();retouchStatus('All local retouch strokes cleared. The source photograph is unchanged.');
}
function refreshMaskPreview(){
 var overlay=document.getElementById('kpsMaskOverlay');if(!overlay||!editor.maskCanvas)return;
 var ctx=overlay.getContext('2d'),mask=editor.maskCanvas.getContext('2d').getImageData(0,0,editor.maskCanvas.width,editor.maskCanvas.height),preview=ctx.createImageData(overlay.width,overlay.height);
 for(var i=0;i<mask.data.length;i+=4){var alpha=255-mask.data[i+3];preview.data[i]=227;preview.data[i+1]=49;preview.data[i+2]=49;preview.data[i+3]=Math.round(alpha*.38)}
 ctx.putImageData(preview,0,0);
}
function syncEditorControls(){
 var target=root();if(!target)return;
 target.querySelectorAll('[data-kps-adjust]').forEach(function(input){
  var key=input.dataset.kpsAdjust,value=Number(editor[key]||0);input.value=value;
  var label=target.querySelector('#kpsVal'+key);if(label)label.textContent=value+(key==='straighten'?'°':['brightness','contrast','saturation'].indexOf(key)>=0?'%':'');
 });
 var cropX=target.querySelector('#kpsCropX'),cropY=target.querySelector('#kpsCropY');if(cropX)cropX.value=editor.cropX||0;if(cropY)cropY.value=editor.cropY||0;
 var size=target.querySelector('#kpsRetouchSize'),opacity=target.querySelector('#kpsRetouchOpacity'),hard=target.querySelector('#kpsRetouchHardness');
 if(size)size.value=editor.retouchSize;if(opacity)opacity.value=editor.retouchOpacity;if(hard)hard.value=editor.retouchHardness;
 updateRetouchToolUi();
}
function syncEditorMask(visible,out){
 var layer=document.getElementById('kpsEditorLayer'),overlay=document.getElementById('kpsMaskOverlay');if(!layer||!overlay)return;
 if(!editor.maskCanvas||editor.maskCanvas.width!==out.width||editor.maskCanvas.height!==out.height){
  editor.maskCanvas=document.createElement('canvas');editor.maskCanvas.width=out.width;editor.maskCanvas.height=out.height;
  var maskCtx=editor.maskCanvas.getContext('2d');maskCtx.fillStyle='#ffffff';maskCtx.fillRect(0,0,out.width,out.height);editor.maskHasEdits=false;
 }
 if(overlay.width!==out.width||overlay.height!==out.height){overlay.width=out.width;overlay.height=out.height;}
 var rect=visible.getBoundingClientRect();layer.style.width=(rect.width||visible.width)+'px';layer.style.height=(rect.height||visible.height)+'px';
}
function resetEditorMask(){
 if(!editor.maskCanvas)return;
 var c=editor.maskCanvas.getContext('2d');c.save();c.globalCompositeOperation='source-over';c.clearRect(0,0,editor.maskCanvas.width,editor.maskCanvas.height);c.fillStyle='#ffffff';c.fillRect(0,0,editor.maskCanvas.width,editor.maskCanvas.height);c.restore();
 var overlay=document.getElementById('kpsMaskOverlay');if(overlay)overlay.getContext('2d').clearRect(0,0,overlay.width,overlay.height);
 editor.maskHasEdits=false;editorStatus('AI edit area cleared. The full photograph will be available for editing.');
}
function paintEditorMask(ev){
 if(AI_EDITING_PAUSED)return;
 var overlay=document.getElementById('kpsMaskOverlay');if(!overlay||!editor.maskCanvas||!editor.outputCanvas)return;
 var rect=overlay.getBoundingClientRect(),sx=editor.maskCanvas.width/Math.max(1,rect.width),sy=editor.maskCanvas.height/Math.max(1,rect.height);
 var point={x:(ev.clientX-rect.left)*sx,y:(ev.clientY-rect.top)*sy};
 var size=Number(document.getElementById('kpsMaskBrushSize')?.value||70),mask=editor.maskCanvas.getContext('2d'),display=overlay.getContext('2d');
 var last=editor.maskLastPoint||point;
 mask.save();mask.globalCompositeOperation='destination-out';mask.strokeStyle='rgba(0,0,0,1)';mask.lineCap='round';mask.lineJoin='round';mask.lineWidth=size;mask.beginPath();mask.moveTo(last.x,last.y);mask.lineTo(point.x,point.y);mask.stroke();mask.beginPath();mask.arc(point.x,point.y,size/2,0,Math.PI*2);mask.fill();mask.restore();
 display.save();display.strokeStyle='rgba(227,49,49,.38)';display.fillStyle='rgba(227,49,49,.38)';display.lineCap='round';display.lineJoin='round';display.lineWidth=size;display.beginPath();display.moveTo(last.x,last.y);display.lineTo(point.x,point.y);display.stroke();display.beginPath();display.arc(point.x,point.y,size/2,0,Math.PI*2);display.fill();display.restore();
 editor.maskLastPoint=point;editor.maskHasEdits=true;
}
async function invokeFreePhotoStudioImage(payload){
 var timeoutId=null;
 try{
  var invokePromise=client().functions.invoke('photo-studio-free-image',{body:payload,timeout:115000});
  var timeoutPromise=new Promise(function(resolve,reject){
   timeoutId=window.setTimeout(function(){reject(new Error('Image generation took too long. Check your connection and try again.'))},115000);
  });
  var result=await Promise.race([invokePromise,timeoutPromise]);
  if(result.error){
   var message=result.error.message||'Image generation failed.';
   if(result.error.context&&typeof result.error.context.json==='function'){
    try{var body=await result.error.context.json();if(body&&body.error)message=body.error}catch(e){}
   }
   throw new Error(message);
  }
  if(!result.data)throw new Error('The image service returned no result.');
  return result.data;
 }finally{if(timeoutId!==null)window.clearTimeout(timeoutId)}
}
async function generateFreePhotoStudioImage(){
 if(!manager())throw new Error('Only the studio owner or an authorised manager can generate images.');
 var brief=(document.getElementById('kpsFreeGeminiBrief')||{}).value||'';
 if(brief.trim().length<4)throw new Error('Describe the image you want first.');
 var promptField=document.getElementById('kpsFreeGeminiPrompt'),prompt=promptField&&promptField.value.trim();
 if(!prompt){prompt=buildFreeGeminiPrompt();if(promptField)promptField.value=prompt}
 if(prompt.length>2048)throw new Error('The image prompt must be 2,048 characters or fewer. Shorten it in Advanced prompt.');
 setFreeGeminiStatus('Generating your image with FLUX. Please keep this page open…');
 var result=await invokeFreePhotoStudioImage({business_id:business().id,prompt:prompt});
 if(!result.image_data_url)throw new Error('The image service returned no image.');
 freeImageResultDataUrl=result.image_data_url;
 var preview=document.getElementById('kpsFreeImagePreview'),box=document.getElementById('kpsFreeImageResult');
 if(preview)preview.src=freeImageResultDataUrl;
 if(box)box.hidden=false;
 var remaining=Number(result.remaining_today);
 setFreeGeminiStatus('Image created successfully. You can open it in the Photo Editor or download it.');
 await refreshFreePhotoStudioQuota();
}
async function useFreePhotoStudioImage(){
 if(!freeImageResultDataUrl)throw new Error('Generate an image first.');
 var response=await fetch(freeImageResultDataUrl),blob=await response.blob();
 var file=new File([blob],'photo-studio-ai-image.jpg',{type:blob.type||'image/jpeg'});
 await importPhotoStudioImage(file);
 setFreeGeminiStatus('Image opened in the Photo Editor. Retouch it, change its background, export or save it to the client gallery.');
}
async function importPhotoStudioImage(file){
 if(!file)throw new Error('Choose an image file to import.');
 if(!/^image\/(png|jpeg|webp|avif)$/i.test(file.type))throw new Error('Choose a PNG, JPG, WebP or AVIF image.');
 if(file.size>20*1024*1024)throw new Error('The selected image is larger than 20 MB. Download a smaller copy and try again.');
 setFreeGeminiStatus('Loading image into Photo Studio…');
 var loaded=await imageFromFile(file);
 if(editor.imageUrl)URL.revokeObjectURL(editor.imageUrl);
 editor.image=loaded.img;editor.imageUrl=loaded.url;editor.fileName=file.name||'gemini-image';editor.cutout=null;
 editor.rotation=0;editor.flip=false;editor.ratio='original';editor.straighten=0;editor.cropX=0;editor.cropY=0;
 editor.brightness=100;editor.contrast=100;editor.saturation=100;editor.warmth=0;editor.smooth=0;editor.exposure=0;editor.vibrance=0;editor.temperature=0;editor.tint=0;editor.text='';
 editor.maskCanvas=null;editor.maskHasEdits=false;editor.aiHistory=[];editor.editSessionId=makeEditUuid();editor.editSessionFileName=file.name||'Imported photo';editor.editVersions=[];editor.editHistoryPromise=null;clearRetouchHistory();
 drawEditor();
 beginEditHistorySession(editor.editSessionFileName);
 var undo=document.getElementById('kpsUndoAi');if(undo)undo.disabled=true;
 setFreeGeminiStatus('Image imported. Use the Photo Studio editing tools, then export or save it to your client gallery.');
}
async function invokePhotoStudioAi(payload){
 var timeoutId=null;
 try{
  var invokePromise=client().functions.invoke('photo-studio-ai-edit',{body:payload,timeout:115000});
  var timeoutPromise=new Promise(function(resolve,reject){
   timeoutId=window.setTimeout(function(){
    reject(new Error('The secure image upload or AI edit did not finish within 115 seconds. Your original photograph has not been changed. Check your connection and retry with a smaller image.'));
   },115000);
  });
  var result=await Promise.race([invokePromise,timeoutPromise]);
  if(result.error){
   var message=result.error.message||'AI editing could not be completed.';
   if(result.error.context&&typeof result.error.context.json==='function'){
    try{var body=await result.error.context.json();if(body&&body.error)message=body.error}catch(e){}
   }
   if(/timeout|timed out|abort|failed to fetch|network/i.test(message)){
    message='The secure image request was interrupted by the network. Your original photograph is unchanged. Retry on a steadier connection.';
   }
   throw new Error(message);
  }
  if(!result.data)throw new Error('The AI service returned no result.');
  return result.data;
 }finally{
  if(timeoutId!==null)window.clearTimeout(timeoutId);
 }
}
function setAiStatus(message,bad){
 var e=document.getElementById('kpsAiStatus');if(e){e.textContent=message;e.style.color=bad?'#b33b43':''}
}
function takeAiSnapshot(){
 editor.aiHistory.push({
  image:editor.image,imageUrl:editor.imageUrl,fileName:editor.fileName,cutout:editor.cutout,
  rotation:editor.rotation,flip:editor.flip,ratio:editor.ratio,brightness:editor.brightness,
  contrast:editor.contrast,saturation:editor.saturation,warmth:editor.warmth,smooth:editor.smooth,exposure:editor.exposure,vibrance:editor.vibrance,temperature:editor.temperature,tint:editor.tint,straighten:editor.straighten,cropX:editor.cropX,cropY:editor.cropY,retouchCanvas:editor.retouchCanvas,retouchStrokes:editor.retouchStrokes,retouchRedo:editor.retouchRedo,
  text:editor.text,textColor:editor.textColor,maskCanvas:editor.maskCanvas,maskHasEdits:editor.maskHasEdits
 });
}
function aiOptimisedImageDataUrl(source){
 var maxEdge=510,scale=Math.min(1,maxEdge/Math.max(source.width||1,source.height||1));
 var canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(source.width*scale));
 canvas.height=Math.max(1,Math.round(source.height*scale));
 var ctx=canvas.getContext('2d');
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(source,0,0,canvas.width,canvas.height);
 var quality=.74,data=canvas.toDataURL('image/jpeg',quality);
 while(data.length>2400000&&quality>.52){quality-=.06;data=canvas.toDataURL('image/jpeg',quality)}
 if(data.length>3200000)throw new Error('This photograph is too large for a reliable mobile AI upload. Choose a smaller image and try again.');
 return {dataUrl:data,width:canvas.width,height:canvas.height};
}
async function invokeCloudflarePhotoEdit(payload){
 var result=await client().functions.invoke('photo-studio-image-edit',{body:payload,timeout:115000});
 if(result.error){
  var message=result.error.message||'AI photo editing failed.';
  if(result.error.context&&typeof result.error.context.json==='function'){try{var body=await result.error.context.json();if(body&&body.error)message=body.error}catch(e){}}
  throw new Error(message);
 }
 if(!result.data||!result.data.image_data_url)throw new Error('The AI editor returned no edited image.');
 return result.data;
}
async function runCloudflarePhotoEdit(form){
 if(!manager())throw new Error('Only the studio owner or an authorised manager can use AI editing.');
 if(!editor.image)throw new Error('Upload a photograph in the AI Edit My Photo panel first.');
 var values=Object.fromEntries(new FormData(form).entries()),prompt=String(values.prompt||'').trim();
 if(prompt.length<8)throw new Error('Describe the changes you want in at least 8 characters.');
 if(values.permission!=='on')throw new Error('Confirm that you own the photo or have permission to edit it.');
 var button=form.querySelector('#kpsRunImageEdit');if(button){button.disabled=true;button.textContent='Preparing your photo…'}
 var status=document.getElementById('kpsImageEditStatus');
 function say(t,bad){if(status){status.textContent=t;status.style.color=bad?'#b33b43':''}}
 try{
  say('Preparing an optimised copy of your uploaded photo…');
  var sourceCanvas=editor.outputCanvas||oriented(editor.cutout||editor.image);
  var prepared=aiOptimisedImageDataUrl(sourceCanvas);
  say('Sending the photo securely for AI editing. Keep this page open…');
  var outputScale=1024/Math.max(prepared.width,prepared.height);
  function modelSize(n){return Math.max(256,Math.min(1920,Math.round((n*outputScale)/16)*16))}
  var result=await invokeCloudflarePhotoEdit({business_id:business().id,prompt:prompt,image_data_url:prepared.dataUrl,strength:Number(values.strength||55)/100,width:modelSize(prepared.width),height:modelSize(prepared.height)});
  var response=await fetch(result.image_data_url);
  if(!response.ok)throw new Error('The edited image could not be downloaded from the secure response.');
  var blob=await response.blob();
  if(!blob.type||!/^image\/(png|jpeg|webp)$/.test(blob.type))throw new Error('The AI editor returned an unsupported image format.');
  var ext=blob.type==='image/png'?'png':blob.type==='image/webp'?'webp':'jpg';
  var loaded=await imageFromFile(new File([blob],'koroma-ai-photo-edit.'+ext,{type:blob.type}));
  takeAiSnapshot();
  /* Keep the previous object URL alive: Undo still needs the original photo. */
  editor.image=loaded.img;editor.imageUrl=loaded.url;editor.fileName='koroma-ai-photo-edit.'+ext;editor.cutout=null;
  editor.rotation=0;editor.flip=false;editor.ratio='original';editor.straighten=0;editor.cropX=0;editor.cropY=0;
  editor.brightness=100;editor.contrast=100;editor.saturation=100;editor.warmth=0;editor.smooth=0;editor.exposure=0;editor.vibrance=0;editor.temperature=0;editor.tint=0;editor.text='';
  editor.maskCanvas=null;editor.maskHasEdits=false;clearRetouchHistory();editor.outputCanvas=null;
  var resultPreview=document.getElementById('kpsImageEditResultPreview'),resultBox=document.getElementById('kpsImageEditResult'),undoButton=document.getElementById('kpsImageEditUndo');
  if(resultPreview)resultPreview.src=editor.imageUrl;
  if(resultBox)resultBox.hidden=false;
  if(undoButton)undoButton.disabled=false;
  drawEditor();syncEditorControls();
  if(manager()){if(editor.editHistoryPromise)await editor.editHistoryPromise.catch(function(){return null});await saveEditVersion('AI edit',{canvas:editor.outputCanvas,summary:'Cloudflare AI photo edit',prompt:prompt,quiet:true}).catch(function(e){editHistoryStatus('AI edit applied, but its saved history copy failed: '+e.message,true)})}
  say('AI edit complete. Review the result below. Undo restores your original photo; Open in Photo Editor lets you continue retouching and export.');
 }catch(e){say(e.message||'AI photo editing failed.',true);throw e}
 finally{if(button){button.disabled=false;button.textContent='✦ Apply AI edits to my photo'}await refreshFreePhotoStudioQuota();}
}
async function runPhotoStudioAi(form){
 if(AI_EDITING_PAUSED)throw new Error('AI editing is temporarily paused because the connected API account has no available credits. Use the local Photo Studio tools instead.');
 if(!manager())throw new Error('Only the studio owner or an authorised manager can use AI editing.');
 if(!editor.outputCanvas)throw new Error('Choose a photograph first.');
 var values=Object.fromEntries(new FormData(form).entries());
 if(values.client_consent!=='on')throw new Error('Confirm client permission before sending this photograph to the AI provider.');
 var operation=String(values.operation||'generative_edit'),prompt=String(values.prompt||'').trim();
 if(['generative_edit','background_replacement','object_removal','photo_restoration','portrait_retouch','product_enhancement'].indexOf(operation)<0)throw new Error('Choose a supported AI photo-editing task.');
 if(prompt.length<8)throw new Error('Write a clear editing instruction.');
 var aiRunButton=form.querySelector('#kpsRunAi');
 if(aiRunButton)aiRunButton.textContent='Preparing image…';
 setAiStatus('Optimising photograph for a reliable mobile upload…');
 var preparedImage=aiOptimisedImageDataUrl(editor.outputCanvas);
 var referenceImage=editor.aiReference?aiOptimisedImageDataUrl(editor.aiReference):null;
 var maskUrl=null;
 if(editor.maskHasEdits&&editor.maskCanvas){
  var scaledMask=document.createElement('canvas');
  scaledMask.width=preparedImage.width;scaledMask.height=preparedImage.height;
  var maskContext=scaledMask.getContext('2d');
  maskContext.clearRect(0,0,scaledMask.width,scaledMask.height);
  maskContext.drawImage(editor.maskCanvas,0,0,scaledMask.width,scaledMask.height);
  maskUrl=scaledMask.toDataURL('image/png');
 }
 if(aiRunButton)aiRunButton.textContent='Uploading image…';
 setAiStatus('Uploading the optimised image securely…');
 var result=await invokePhotoStudioAi({
  action:'edit_image',business_id:business().id,operation:operation,prompt:prompt,
  image_data_url:preparedImage.dataUrl,
  mask_data_url:maskUrl,reference_image_data_url:referenceImage?referenceImage.dataUrl:null,quality:values.quality||'medium',client_consent:values.client_consent==='on'
 });
 if(aiRunButton)aiRunButton.textContent='Applying AI edit…';
 if(!result.image_data_url)throw new Error('The AI provider returned no edited photograph.');
 var response=await fetch(result.image_data_url);var blob=await response.blob();
 var loaded=await imageFromFile(new File([blob],'koroma-ai-edited.png',{type:'image/png'}));
 takeAiSnapshot();
 if(editor.imageUrl)URL.revokeObjectURL(editor.imageUrl);
 editor.image=loaded.img;editor.imageUrl=loaded.url;editor.fileName='koroma-ai-edited.png';editor.cutout=null;
 editor.rotation=0;editor.flip=false;editor.ratio='original';editor.straighten=0;editor.cropX=0;editor.cropY=0;editor.brightness=100;editor.contrast=100;editor.saturation=100;editor.warmth=0;editor.smooth=0;editor.exposure=0;editor.vibrance=0;editor.temperature=0;editor.tint=0;editor.straighten=0;editor.cropX=0;editor.cropY=0;editor.text='';
 editor.maskCanvas=null;editor.maskHasEdits=false;clearRetouchHistory();
 drawEditor();
 var undo=document.getElementById('kpsUndoAi');if(undo)undo.disabled=false;
 setAiStatus('AI edit completed. Review the result, then export it or save it to the private client gallery.');syncEditorControls();
}
function undoLastAiEdit(){
 var previous=editor.aiHistory.pop();if(!previous)return;
 var currentUrl=editor.imageUrl;
 if(currentUrl&&currentUrl!==previous.imageUrl){try{URL.revokeObjectURL(currentUrl)}catch(e){}}
 Object.assign(editor,previous);editor.outputCanvas=null;drawEditor();syncEditorControls();
 var undo=document.getElementById('kpsUndoAi');if(undo)undo.disabled=!editor.aiHistory.length;
 var preview=document.getElementById('kpsImageEditResultPreview'),box=document.getElementById('kpsImageEditResult');
 if(preview)preview.src=editor.imageUrl||'';
 if(box)box.hidden=!editor.aiHistory.length;
 var editUndo=document.getElementById('kpsImageEditUndo');if(editUndo)editUndo.disabled=!editor.aiHistory.length;
 var status=document.getElementById('kpsImageEditStatus');if(status)status.textContent='Undo complete. Your previous photograph has been restored.';
 setAiStatus('The previous photograph has been restored in the editor.');
}
async function loadSegmentation(){
 if(window.SelfieSegmentation)return;
 if(!window.__kpsSelfieSegmentation)window.__kpsSelfieSegmentation=new Promise(function(resolve,reject){var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/selfie_segmentation.js';s.crossOrigin='anonymous';s.onload=function(){window.SelfieSegmentation?resolve():reject(new Error('Portrait segmentation did not initialise.'))};s.onerror=function(){reject(new Error('Could not load the portrait cut-out model. Check your internet connection.'))};document.head.appendChild(s)});
 await window.__kpsSelfieSegmentation;
}
async function cutoutPortrait(){
 if(!editor.image)throw new Error('Choose a photograph first.');
 editorStatus('Loading the portrait cut-out model. First use may take a little time…');await loadSegmentation();
 if(!segmentationEngine){segmentationEngine=new SelfieSegmentation({locateFile:function(f){return 'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/'+f}});segmentationEngine.setOptions({modelSelection:1})}
 editorStatus('Separating the person from the background on this device…');
 var result=await new Promise(function(resolve,reject){var done=false;segmentationEngine.onResults(function(r){if(!done){done=true;resolve(r)}});Promise.resolve(segmentationEngine.send({image:editor.image})).catch(function(e){if(!done){done=true;reject(e)}})});
 if(!result||!result.segmentationMask)throw new Error('Could not create a usable portrait mask.');
 var w=editor.image.naturalWidth||editor.image.width,h=editor.image.naturalHeight||editor.image.height,c=document.createElement('canvas');c.width=w;c.height=h;var x=c.getContext('2d');x.drawImage(editor.image,0,0,w,h);x.globalCompositeOperation='destination-in';x.drawImage(result.segmentationMask,0,0,w,h);x.globalCompositeOperation='source-over';editor.cutout=c;
 var m=document.getElementById('kpsBgMode');if(m)m.value='white';drawEditor();editorStatus('Background removed. Choose a studio preset or upload any location photograph. Inspect hair and edges before saving.');
}
function toBlob(canvas,type,quality){return new Promise(function(resolve,reject){canvas.toBlob(function(b){b?resolve(b):reject(new Error('Could not export image.'))},type,quality)})}
function download(blob,name){var u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u)},10000)}
function makeEditUuid(){
 if(window.crypto&&window.crypto.randomUUID)return window.crypto.randomUUID();
 return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,function(c){var r=Math.random()*16|0;return(c==='x'?r:(r&3|8)).toString(16)});
}
function editHistoryStatus(message,bad){
 var el=document.getElementById('kpsEditHistoryStatus');
 if(el){el.textContent=message||'';el.style.color=bad?'#b33b43':''}
}
function renderEditHistoryPanel(){
 return panel('Editing history & saved versions','The original and saved revisions are kept in this private Photo Studio workspace. Restore a previous version, compare it with the version before it, reuse a saved prompt, or export it again.',
  '<div class="kps-edit-history-tools"><label class="kps-field"><span>Version name</span><input id="kpsEditVersionLabel" maxlength="100" placeholder="e.g. Warm portrait retouch" value="Saved edit"></label><button class="kps-btn primary" type="button" id="kpsSaveEditVersion" '+(!manager()||!editor.image?'disabled':'')+'>＋ Save current version</button><button class="kps-btn soft" type="button" id="kpsRefreshEditHistory">↻ Refresh</button></div>'+
  '<p class="kps-editor-preview-note">The original is archived when you load a photo. After local retouching or adjustments, save a named version. AI edits are recorded automatically. Versions remain private to this business workspace.</p>'+
  '<div class="kps-history-status" id="kpsEditHistoryStatus" aria-live="polite">Loading saved versions…</div>'+
  '<div class="kps-edit-history-list" id="kpsEditHistoryList"><div class="kps-history-empty">Loading your saved editing sessions…</div></div>'+
  '<div class="kps-history-compare" id="kpsEditCompare" hidden><div class="kps-history-compare-head"><b>Before-and-after comparison</b><button type="button" class="kps-btn soft" id="kpsCloseEditCompare">Close comparison</button></div><div class="kps-history-compare-grid"><figure><figcaption id="kpsEditCompareBeforeLabel">Previous version</figcaption><img id="kpsEditCompareBefore" alt="Previous saved photo version"></figure><figure><figcaption id="kpsEditCompareAfterLabel">Selected version</figcaption><img id="kpsEditCompareAfter" alt="Selected saved photo version"></figure></div></div>');
}
function beginEditHistorySession(fileName){
 editor.editSessionId=makeEditUuid();
 editor.editSessionFileName=String(fileName||editor.fileName||'Photo');
 editor.editVersions=[];
 editor.editHistoryPromise=null;
 var button=document.getElementById('kpsSaveEditVersion');if(button)button.disabled=!manager();
 if(!manager()){editHistoryStatus('The original is loaded locally. An owner or manager must save workspace history versions.');return}
 editHistoryStatus('Saving the original photograph to the private workspace history…');
 editor.editHistoryPromise=saveEditVersion('Original',{canvas:editor.image,isOriginal:true,summary:'Original uploaded photograph',quiet:true})
  .then(function(){editHistoryStatus('Original photograph saved privately. Save another named version after making edits.')})
  .catch(function(error){editHistoryStatus('Original loaded locally, but its private history copy could not be saved: '+(error.message||'Unknown error.'),true);editor.editHistoryPromise=null;throw error});
}
async function saveEditVersion(label,options){
 options=options||{};
 if(!manager())throw new Error('Only the studio owner or an authorised manager can save edit-history versions.');
 if(!editor.editSessionId)editor.editSessionId=makeEditUuid();
 var b=business(),u=session()&&session().user&&session().user.id;
 var sessionId=editor.editSessionId,sessionFileName=editor.editSessionFileName||editor.fileName||'photo';
 var canvas=options.canvas||editor.outputCanvas;
 if(!canvas||!canvas.width||!canvas.height)throw new Error('Choose a photo before saving a version.');
 if(editor.editHistorySaving)throw new Error('A version is already being saved. Wait for that upload to finish.');
 if(!b||!b.id||!u)throw new Error('Sign in and select a Photo Studio workspace first.');
 editor.editHistorySaving=true;
 var name=String(label||'Saved version').trim().slice(0,100)||'Saved version';
 var fullPath=null,previewPath=null;
 try{
  var last=await client().from('photo_studio_edit_versions').select('version_number').eq('business_id',b.id).eq('edit_session_id',sessionId).order('version_number',{ascending:false}).limit(1);
  if(last.error)throw last.error;
  var versionNumber=last.data&&last.data.length?Number(last.data[0].version_number)+1:1;
  var fullBlob=await toBlob(canvas,'image/png',1);
  if(fullBlob.size>19*1024*1024){
   var webpBlob=await toBlob(canvas,'image/webp',.96);
   if(webpBlob&&webpBlob.type==='image/webp'&&webpBlob.size<fullBlob.size)fullBlob=webpBlob;
  }
  if(fullBlob.size>20*1024*1024)throw new Error('This version is larger than the Photo Studio storage limit of 20 MB. Reduce the image dimensions before saving.');
  var preview=document.createElement('canvas'),scale=Math.min(1,360/Math.max(canvas.width,canvas.height));
  preview.width=Math.max(1,Math.round(canvas.width*scale));preview.height=Math.max(1,Math.round(canvas.height*scale));
  preview.getContext('2d').drawImage(canvas,0,0,preview.width,preview.height);
  var previewBlob=await toBlob(preview,'image/jpeg',.8);
  var uid=makeEditUuid(),folder=b.id+'/edit-history/'+sessionId+'/';
  var ext=fullBlob.type==='image/webp'?'webp':'png';
  fullPath=folder+'v'+String(versionNumber).padStart(4,'0')+'-'+uid+'.'+ext;
  previewPath=folder+'v'+String(versionNumber).padStart(4,'0')+'-'+uid+'-preview.jpg';
  var bucket=client().storage.from('klt-photo-studio');
  var fullUpload=await bucket.upload(fullPath,fullBlob,{cacheControl:'3600',upsert:false,contentType:fullBlob.type||'image/png'});
  if(fullUpload.error)throw fullUpload.error;
  var previewUpload=await bucket.upload(previewPath,previewBlob,{cacheControl:'3600',upsert:false,contentType:'image/jpeg'});
  if(previewUpload.error)throw previewUpload.error;
  var inserted=await client().from('photo_studio_edit_versions').insert({
   business_id:b.id,edit_session_id:sessionId,version_number:versionNumber,version_label:name,
   source_file_name:sessionFileName,storage_path:fullPath,preview_path:previewPath,
   mime_type:fullBlob.type||'image/png',file_size_bytes:fullBlob.size,width:canvas.width,height:canvas.height,
   change_summary:String(options.summary||'').slice(0,500)||null,edit_prompt:String(options.prompt||'').slice(0,1500)||null,
   is_original:options.isOriginal===true,created_by:u
  });
  if(inserted.error)throw inserted.error;
  if(!options.quiet)notify('Version '+versionNumber+' saved to private edit history.');
  await loadEditHistory();
  return {version_number:versionNumber};
 }catch(error){
  if(fullPath||previewPath){try{await client().storage.from('klt-photo-studio').remove([fullPath,previewPath].filter(Boolean))}catch(e){}}
  throw error;
 }finally{editor.editHistorySaving=false}
}
async function saveCurrentEditVersion(){
 if(!editor.image)throw new Error('Upload or open a photograph first.');
 if(editor.editHistoryPromise)await editor.editHistoryPromise;
 if(!editor.editSessionId)beginEditHistorySession(editor.fileName||'Photo');
 if(editor.editHistoryPromise)await editor.editHistoryPromise;
 var currentRows=(editor.editVersions||[]).filter(function(row){return row.edit_session_id===editor.editSessionId});
 if(!currentRows.some(function(row){return row.is_original})){
  await saveEditVersion('Original',{canvas:editor.image,isOriginal:true,summary:'Original photograph',quiet:true});
 }
 var label=(document.getElementById('kpsEditVersionLabel')||{}).value||'Saved edit';
 await saveEditVersion(label,{canvas:editor.outputCanvas,summary:'Saved editor result'});
 var input=document.getElementById('kpsEditVersionLabel');if(input)input.value='Saved edit';
}
async function loadEditHistory(){
 var list=document.getElementById('kpsEditHistoryList');
 if(!business()||!business().id||!client())return;
 if(list)list.innerHTML='<div class="kps-history-empty">Loading saved editing sessions…</div>';
 var result=await client().from('photo_studio_edit_versions').select('*').eq('business_id',business().id).order('created_at',{ascending:false}).limit(60);
 if(result.error)throw result.error;
 editor.editVersions=result.data||[];
 if(!list)return;
 if(!editor.editVersions.length){list.innerHTML='<div class="kps-history-empty">No saved editing versions yet. Load a photo to archive its original, then save named versions as you retouch it.</div>';return}
 var rows=editor.editVersions,groups={};
 rows.forEach(function(row){(groups[row.edit_session_id]||(groups[row.edit_session_id]=[])).push(row)});
 var html='';
 Object.keys(groups).forEach(function(sessionId){
  var group=groups[sessionId].slice().sort(function(a,b){return Number(b.version_number)-Number(a.version_number)});
  var first=group[0],label=first.source_file_name||'Photo editing session';
  html+='<details class="kps-history-session" '+(sessionId===editor.editSessionId?'open':'')+'><summary>'+esc(label)+' · '+group.length+' version(s) · '+esc(dateTime(first.created_at))+'</summary><div class="kps-history-session-body">';
  group.forEach(function(row){
   var thumb='<div class="kps-history-thumb" aria-hidden="true"></div>';
   html+='<div class="kps-history-version" data-kps-version-row="'+esc(row.id)+'">'+thumb+
    '<div class="kps-history-meta"><b>v'+esc(row.version_number)+' · '+esc(row.version_label)+(row.is_original?' · Original':'')+'</b><small>'+esc(dateTime(row.created_at))+' · '+esc(row.width)+' × '+esc(row.height)+' · '+esc((Number(row.file_size_bytes)/1024/1024).toFixed(1))+' MB'+(row.change_summary?' · '+esc(row.change_summary):'')+'</small></div>'+
    '<div class="kps-history-actions"><button class="kps-btn soft" type="button" data-kps-history-restore="'+esc(row.id)+'">Restore</button><button class="kps-btn soft" type="button" data-kps-history-compare="'+esc(row.id)+'" '+(Number(row.version_number)<=1?'disabled':'')+'>Compare</button><button class="kps-btn soft" type="button" data-kps-history-export="'+esc(row.id)+'">Export</button>'+(row.edit_prompt?'<button class="kps-btn soft" type="button" data-kps-history-prompt="'+esc(row.id)+'">Reuse prompt</button>':'')+'</div></div>';
  });
  html+='</div></details>';
 });
 list.innerHTML=html;
 await Promise.all(rows.slice(0,40).map(async function(row){
  var box=list.querySelector('[data-kps-version-row="'+row.id+'"] .kps-history-thumb');
  if(!box)return;
  try{
   var signed=await client().storage.from('klt-photo-studio').createSignedUrl(row.preview_path,900);
   if(signed.error||!signed.data||!signed.data.signedUrl)return;
   var img=document.createElement('img');img.className='kps-history-thumb';img.alt='Preview of '+(row.version_label||'saved edit');img.src=signed.data.signedUrl;box.replaceWith(img);
  }catch(e){}
 }));
 editHistoryStatus(rows.length+' saved version(s) in this private workspace.');
}
async function getEditVersionBlob(row){
 var result=await client().storage.from('klt-photo-studio').download(row.storage_path);
 if(result.error)throw result.error;
 return result.data;
}
async function restoreEditVersion(id){
 var row=(editor.editVersions||[]).find(function(item){return item.id===id});
 if(!row)throw new Error('That saved version is no longer in the loaded history list. Refresh and try again.');
 var blob=await getEditVersionBlob(row),file=new File([blob],row.source_file_name||('photo-version-'+row.version_number+'.png'),{type:row.mime_type||blob.type||'image/png'});
 var loaded=await imageFromFile(file);
 if(editor.imageUrl){try{URL.revokeObjectURL(editor.imageUrl)}catch(e){}}
 if(editor.bgUrl){try{URL.revokeObjectURL(editor.bgUrl)}catch(e){}}
 editor.image=loaded.img;editor.imageUrl=loaded.url;editor.fileName=row.source_file_name||file.name;editor.editSessionFileName=editor.fileName;
 editor.editSessionId=row.edit_session_id;editor.cutout=null;editor.bgImage=null;editor.bgUrl='';
 editor.rotation=0;editor.flip=false;editor.ratio='original';editor.brightness=100;editor.contrast=100;editor.saturation=100;
 editor.warmth=0;editor.smooth=0;editor.exposure=0;editor.vibrance=0;editor.temperature=0;editor.tint=0;editor.straighten=0;editor.cropX=0;editor.cropY=0;editor.text='';editor.textColor='#ffffff';
 editor.maskCanvas=null;editor.maskHasEdits=false;editor.aiHistory=[];editor.outputCanvas=null;editor.showOriginal=false;clearRetouchHistory();
 var bg=document.getElementById('kpsBgMode');if(bg)bg.value='original';
 var textField=document.getElementById('kpsEditorText');if(textField)textField.value='';
 drawEditor();syncEditorControls();
 editorStatus('Restored v'+row.version_number+' · '+row.version_label+'. Save as a new version after making further changes.');
 editHistoryStatus('Restored '+row.version_label+' from '+dateTime(row.created_at)+'. The saved history is unchanged.');
}
async function compareEditVersion(id){
 var row=(editor.editVersions||[]).find(function(item){return item.id===id});
 if(!row)throw new Error('That saved version could not be found.');
 var previous=(editor.editVersions||[]).filter(function(item){return item.edit_session_id===row.edit_session_id&&Number(item.version_number)<Number(row.version_number)}).sort(function(a,b){return Number(b.version_number)-Number(a.version_number)})[0];
 if(!previous)throw new Error('This is the first saved version. Save another edit before comparing.');
 var bucket=client().storage.from('klt-photo-studio');
 var urls=await Promise.all([previous,row].map(async function(item){var r=await bucket.createSignedUrl(item.preview_path,900);if(r.error)throw r.error;return r.data.signedUrl}));
 closeEditCompare();editCompareUrls=urls.slice();
 var box=document.getElementById('kpsEditCompare'),before=document.getElementById('kpsEditCompareBefore'),after=document.getElementById('kpsEditCompareAfter');
 if(before)before.src=urls[0];if(after)after.src=urls[1];
 var beforeLabel=document.getElementById('kpsEditCompareBeforeLabel'),afterLabel=document.getElementById('kpsEditCompareAfterLabel');
 if(beforeLabel)beforeLabel.textContent='Before · v'+previous.version_number+' · '+previous.version_label;
 if(afterLabel)afterLabel.textContent='After · v'+row.version_number+' · '+row.version_label;
 if(box){box.hidden=false;box.scrollIntoView({behavior:'smooth',block:'nearest'})}
}
function closeEditCompare(){
 var box=document.getElementById('kpsEditCompare');if(box)box.hidden=true;
 editCompareUrls=[];var a=document.getElementById('kpsEditCompareBefore'),b=document.getElementById('kpsEditCompareAfter');if(a)a.removeAttribute('src');if(b)b.removeAttribute('src');
}
async function exportEditVersion(id){
 var row=(editor.editVersions||[]).find(function(item){return item.id===id});
 if(!row)throw new Error('That saved version could not be found.');
 var blob=await getEditVersionBlob(row),ext=row.mime_type==='image/webp'?'webp':row.mime_type==='image/jpeg'?'jpg':'png';
 var base=(row.source_file_name||'photo').replace(/\.[^.]+$/,'').replace(/[^a-z0-9_-]+/gi,'-').slice(0,48)||'photo';
 download(blob,'koroma-leone-'+base+'-v'+row.version_number+'.'+ext);
}
async function exportEdit(type){if(!editor.outputCanvas)throw new Error('Choose a photograph first.');var png=type==='image/png',b=await toBlob(editor.outputCanvas,type,png?1:.94);download(b,'koroma-leone-photo-'+Date.now()+(png?'.png':'.jpg'))}
async function saveEdited(form){
 if(!editor.outputCanvas)throw new Error('Choose and edit a photo first.');var v=Object.fromEntries(new FormData(form).entries());if(!v.booking_id)throw new Error('Select a client booking.');
 var blob=await toBlob(editor.outputCanvas,'image/png',1),b=business(),path=b.id+'/'+v.booking_id+'/'+token().replace(/[^a-z0-9]/gi,'')+'.png';
 var up=await client().storage.from('klt-photo-studio').upload(path,blob,{cacheControl:'3600',upsert:false,contentType:'image/png'});if(up.error)throw up.error;
 var ins=await client().from('photo_studio_gallery_items').insert({business_id:b.id,booking_id:v.booking_id,storage_path:path,file_name:'edited-photo.png',mime_type:'image/png',file_size_bytes:blob.size,caption:v.caption.trim()||'Final edited photo',image_stage:'final',created_by:session().user.id});
 if(ins.error){await client().storage.from('klt-photo-studio').remove([path]);throw ins.error}
 notify('Edited photograph saved to the private client gallery.');activeTab='gallery';await render();
}
async function animateEdit(style){
 if(!editor.outputCanvas)throw new Error('Choose a photograph first.');
 if(!HTMLCanvasElement.prototype.captureStream||!window.MediaRecorder)throw new Error('Animated export is not supported by this browser. Export PNG or JPG instead.');
 var base=editor.outputCanvas,c=document.createElement('canvas');c.width=Math.min(1280,base.width);c.height=Math.round(c.width*base.height/base.width);
 var ctx=c.getContext('2d'),stream=c.captureStream(24),mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(function(m){return MediaRecorder.isTypeSupported(m)});
 if(!mime)throw new Error('This browser does not support WebM animation export.');
 var recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:4000000}),chunks=[];recorder.ondataavailable=function(e){if(e.data&&e.data.size)chunks.push(e.data)};
 var stopped=new Promise(function(resolve,reject){recorder.onstop=resolve;recorder.onerror=function(){reject(new Error('Animation export failed.'))}});
 recorder.start();var start=performance.now();
 await new Promise(function(resolve){function frame(now){
  var t=Math.min(1,(now-start)/5000),z=1,dx=0,dy=0,alpha=1;
  if(style==='pan'){z=1.10;dx=(.5-t)*c.width*.10}
  else if(style==='rise'){z=1.10;dy=(.5-t)*c.height*.10}
  else if(style==='pulse'){z=1+.025*Math.sin(t*Math.PI*2)}
  else if(style==='fade'){alpha=Math.min(1,t*2.8);z=1.025}
  else{z=1+.075*t;dx=-t*c.width*.025}
  var dw=c.width*z,dh=c.height*z;ctx.save();ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle='#101827';ctx.fillRect(0,0,c.width,c.height);ctx.globalAlpha=alpha;ctx.drawImage(base,(c.width-dw)/2+dx,(c.height-dh)/2+dy,dw,dh);ctx.restore();
  if(t<1)requestAnimationFrame(frame);else resolve();
 }requestAnimationFrame(frame)});
 recorder.stop();await stopped;stream.getTracks().forEach(function(t){t.stop()});download(new Blob(chunks,{type:mime}),'koroma-leone-photo-animation-'+Date.now()+'.webm');
}

async function render(){
 addStyles();var target=root();if(!target)return;
 if(window.KoromaVideoEditor&&window.KoromaVideoEditor.unmount)window.KoromaVideoEditor.unmount();
 target.innerHTML='<div class="kps-loading">Opening your private Photo Studio workspace…</div>';
 try{
  await loadContext();
  var body=activeTab==='overview'?renderOverview():activeTab==='bookings'?renderBookings():activeTab==='shoots'?renderShoots():activeTab==='editor'?renderEditor():activeTab==='video'?(window.KoromaVideoEditor?window.KoromaVideoEditor.render():'<div class="kps-empty">The Video Editor module could not be loaded. Refresh the page and try again.</div>'):activeTab==='packages'?renderPackages():activeTab==='gallery'?await renderGallery():activeTab==='equipment'?renderEquipment():activeTab==='audit'?renderAudit():renderReports();
  if(activeTab==='overview'||activeTab==='editor')body+=panel('Video Editor','Create, trim and combine videos, add music and captions, and export finished clips. Video files stay on this device.','<div class="kve-shortcut"><div><b>Video editing workspace</b><p class="kps-sub">Upload multiple clips, reorder the timeline, split or trim clips, add background music and titles, then export your video.</p></div><button class="kps-btn primary" type="button" id="kpsOpenVideoEditor">▶ Open Video Editor</button></div>');
  target.innerHTML='<div class="kps">'+header()+body+'<div class="kps-footer">Koroma Leone Tech · Photo Studio · Workspace data is separated by business</div></div>';
  var quotaNote=document.getElementById('kpsAiQuotaNote');if(quotaNote)quotaNote.textContent=aiQuotaSummary();
  if(activeTab==='editor'){
   var aiForm=target.querySelector('#kpsAiEditForm');
   if(aiForm&&(!manager()||AI_EDITING_PAUSED))aiForm.querySelectorAll('input,select,textarea,button').forEach(function(control){control.disabled=true});
   var aiStatus=target.querySelector('#kpsAiStatus');
   if(aiStatus&&!manager())aiStatus.textContent='AI editing is restricted to the studio owner and authorised managers. You can still use the local photo tools and export images.';
   else if(aiStatus&&AI_EDITING_PAUSED)aiStatus.textContent='AI editing is paused because the connected API account has no available credits. No image will be uploaded to the AI provider until this feature is re-enabled.';
   var aiSelection=target.querySelector('[data-kps-tool="ai-mask"]');
   if(aiSelection&&AI_EDITING_PAUSED){aiSelection.disabled=true;aiSelection.setAttribute('aria-disabled','true')}
  }
  wire(target);
  if(activeTab==='video'&&window.KoromaVideoEditor)window.KoromaVideoEditor.mount(target,business());
  if(activeTab==='editor'){refreshFreePhotoStudioQuota();}
  if(activeTab==='editor'){drawEditor();syncEditorControls();var saveHistoryButton=document.getElementById('kpsSaveEditVersion');if(saveHistoryButton)saveHistoryButton.disabled=!editor.image||!manager();loadEditHistory().catch(function(e){editHistoryStatus('Could not load saved edit history: '+(e.message||'Unknown error.'),true)})}
 }catch(e){
  target.innerHTML='<div class="kps-loading"><b>Photo Studio could not open</b><p>'+esc(e.message||'Unable to load this workspace.')+'</p><button class="kps-btn primary" type="button" id="kpsRetry">Retry</button></div>';
  var retry=document.getElementById('kpsRetry');if(retry)retry.onclick=render;
 }
}
function wire(target){
 if(target.dataset.kpsBound==='yes')return;
 target.dataset.kpsBound='yes';
 target.addEventListener('pointerdown',function(ev){var compare=ev.target.closest('#kpsCompareOriginal');if(compare){editor.showOriginal=true;try{compare.setPointerCapture(ev.pointerId)}catch(e){}drawEditor()}});
 target.addEventListener('pointerup',function(ev){if(editor.showOriginal){editor.showOriginal=false;drawEditor()}});
 target.addEventListener('pointercancel',function(){if(editor.showOriginal){editor.showOriginal=false;drawEditor()}});target.addEventListener('pointerleave',function(){if(editor.showOriginal){editor.showOriginal=false;drawEditor()}var cursor=document.getElementById('kpsRetouchCursor');if(cursor)cursor.style.display='none'});
 target.addEventListener('change',function(ev){
  if(ev.target&&ev.target.id==='kpsFreeImageImport'&&ev.target.files&&ev.target.files[0]){
   var importedFile=ev.target.files[0];
   importPhotoStudioImage(importedFile).catch(function(error){setFreeGeminiStatus(error.message||'Could not import the image.',true);notify(error.message||'Could not import the image.',true)});
  }
 });
 target.addEventListener('click',async function(ev){
  if(ev.target.closest('#kpsOpenVideoEditor')){ev.preventDefault();activeTab='video';await render();return}
  var generateFreeImage=ev.target.closest('#kpsFreeImageGenerate');
  if(generateFreeImage){ev.preventDefault();if(busy)return;busy=true;generateFreeImage.disabled=true;generateFreeImage.textContent='Generating image…';try{await generateFreePhotoStudioImage()}catch(error){setFreeGeminiStatus(error.message||'Image generation failed.',true);notify(error.message||'Image generation failed.',true)}finally{busy=false;await refreshFreePhotoStudioQuota();if(generateFreeImage.disabled!==true){generateFreeImage.disabled=false;generateFreeImage.textContent='✦ Generate AI Image'}}return}
  if(ev.target.closest('#kpsImageEditUndo')){ev.preventDefault();undoLastAiEdit();return}
  if(ev.target.closest('#kpsImageEditOpen')){ev.preventDefault();activeTab='editor';await render();notify('AI-edited photo opened in the Photo Editor.');return}
  if(ev.target.closest('#kpsImageEditDownload')){ev.preventDefault();if(editor.imageUrl){var editDownload=document.createElement('a');editDownload.href=editor.imageUrl;editDownload.download='koroma-leone-ai-edited-photo.'+(editor.fileName&&editor.fileName.endsWith('.png')?'png':editor.fileName&&editor.fileName.endsWith('.webp')?'webp':'jpg');document.body.appendChild(editDownload);editDownload.click();editDownload.remove()}return}
  var saveVersionButton=ev.target.closest('#kpsSaveEditVersion');
  if(saveVersionButton){ev.preventDefault();if(busy)return;busy=true;saveVersionButton.disabled=true;try{await saveCurrentEditVersion();notify('Photo version saved to private edit history.')}catch(error){editHistoryStatus(error.message||'Could not save this version.',true);notify(error.message||'Could not save this version.',true)}finally{busy=false;saveVersionButton.disabled=false}return}
  if(ev.target.closest('#kpsRefreshEditHistory')){ev.preventDefault();try{await loadEditHistory();editHistoryStatus('Saved edit history refreshed.')}catch(error){editHistoryStatus(error.message||'Could not refresh history.',true)}return}
  if(ev.target.closest('#kpsCloseEditCompare')){ev.preventDefault();closeEditCompare();return}
  var restoreVersionButton=ev.target.closest('[data-kps-history-restore]');
  if(restoreVersionButton){ev.preventDefault();if(busy)return;busy=true;restoreVersionButton.disabled=true;try{await restoreEditVersion(restoreVersionButton.dataset.kpsHistoryRestore);notify('Selected photo version restored in the editor.')}catch(error){notify(error.message||'Could not restore that version.',true)}finally{busy=false;restoreVersionButton.disabled=false}return}
  var compareVersionButton=ev.target.closest('[data-kps-history-compare]');
  if(compareVersionButton){ev.preventDefault();try{await compareEditVersion(compareVersionButton.dataset.kpsHistoryCompare)}catch(error){notify(error.message||'Could not compare those versions.',true)}return}
  var exportVersionButton=ev.target.closest('[data-kps-history-export]');
  if(exportVersionButton){ev.preventDefault();try{await exportEditVersion(exportVersionButton.dataset.kpsHistoryExport)}catch(error){notify(error.message||'Could not export that version.',true)}return}
  var reusePromptButton=ev.target.closest('[data-kps-history-prompt]');
  if(reusePromptButton){ev.preventDefault();var savedPromptRow=(editor.editVersions||[]).find(function(item){return item.id===reusePromptButton.dataset.kpsHistoryPrompt});var promptBox=document.querySelector('#kpsImageToImageForm textarea[name="prompt"]');if(savedPromptRow&&savedPromptRow.edit_prompt&&promptBox){promptBox.value=savedPromptRow.edit_prompt;promptBox.focus();notify('Saved AI prompt loaded into the Photo Studio editor.')}return}
  var useFreeImage=ev.target.closest('#kpsFreeImageUse');
  if(useFreeImage){ev.preventDefault();if(busy)return;busy=true;useFreeImage.disabled=true;try{await useFreePhotoStudioImage()}catch(error){setFreeGeminiStatus(error.message||'Could not open the generated image.',true);notify(error.message||'Could not open the generated image.',true)}finally{busy=false;useFreeImage.disabled=false}return}
  var downloadFreeImage=ev.target.closest('#kpsFreeImageDownload');
  if(downloadFreeImage){ev.preventDefault();if(!freeImageResultDataUrl)return;var downloadLink=document.createElement('a');downloadLink.href=freeImageResultDataUrl;downloadLink.download='koroma-leone-ai-image.jpg';document.body.appendChild(downloadLink);downloadLink.click();downloadLink.remove();return}
  var buildFreeGemini=ev.target.closest('#kpsFreeGeminiBuild');
  if(buildFreeGemini){ev.preventDefault();try{buildFreeGeminiPrompt()}catch(error){setFreeGeminiStatus(error.message||'Could not build the prompt.',true);notify(error.message||'Could not build the prompt.',true)}return}
  var copyFreeGemini=ev.target.closest('#kpsFreeGeminiCopy');
  if(copyFreeGemini){ev.preventDefault();copyFreeGeminiPrompt().catch(function(error){setFreeGeminiStatus(error.message||'Could not copy the prompt.',true)});return}
  var toolButton=ev.target.closest('[data-kps-tool]');if(toolButton){editor.activeTool=toolButton.dataset.kpsTool;editor.cloneSourceMode=false;if(editor.activeTool!=='ai-mask'){var mo=target.querySelector('#kpsMaskOverlay');if(mo&&editor.maskCanvas)mo.getContext('2d').clearRect(0,0,mo.width,mo.height)}updateRetouchToolUi();if(editor.activeTool==='ai-mask'){refreshMaskPreview();retouchStatus('AI selection active. Paint the area the AI should change, then submit the AI edit.')}else{var messages={heal:'Spot Healing selected. Paint over dust, pimples and small distractions.','heal-brush':'Healing Brush selected. Set a clean source point, then paint over the damaged area.',patch:'Patch tool selected. Set a clean source point, then brush over the larger area to repair.',clone:'Clone Stamp selected. Set a clean source point, then paint over the area to repair.',dodge:'Dodge selected. Paint to lighten a local area.',burn:'Burn selected. Paint to deepen shadows locally.',blur:'Blur selected. Paint to soften a distracting detail.',sharpen:'Sharpen selected. Paint to bring out local detail.','red-eye':'Red-eye correction selected. Paint over the affected pupil.',smudge:'Smudge selected. Drag gently to blend nearby pixels.',sponge:'Sponge selected. Paint to increase local colour saturation.',whiten:'Teeth Whitening selected. Use a small brush and low opacity over teeth only.'};retouchStatus(messages[editor.activeTool]||'Retouch tool selected.')}return}
  if(ev.target.closest('#kpsCloneSourceMode')){editor.activeTool='clone';editor.cloneSourceMode=true;updateRetouchToolUi();retouchStatus('Tap a clean area of the photo to choose the Clone Stamp source point.');return}
  if(ev.target.closest('#kpsHealSourceMode')){editor.activeTool='heal-brush';editor.cloneSourceMode=true;updateRetouchToolUi();retouchStatus('Tap a clean area of the photo to sample texture for the Healing Brush.');return}
  if(ev.target.closest('#kpsRetouchUndo')){retouchUndo();return}
  if(ev.target.closest('#kpsRetouchRedo')){retouchRedo();return}
  if(ev.target.closest('#kpsClearRetouch')){clearRetouch();return}
  var tab=ev.target.closest('[data-kps-tab]');if(tab){activeTab=tab.getAttribute('data-kps-tab');render();return}
  if(ev.target.closest('#kpsClearMask')){resetEditorMask();return}
  if(ev.target.closest('#kpsUndoAi')){undoLastAiEdit();return}
  if(ev.target.closest('[data-kps-rotate]')){editor.rotation=(editor.rotation+Number(ev.target.closest('[data-kps-rotate]').getAttribute('data-kps-rotate')||0)+360)%360;clearRetouchHistory();drawEditor();editorStatus('Photograph rotated. Brush edits were cleared to keep their positions accurate.');return}
  if(ev.target.closest('[data-kps-flip]')){editor.flip=!editor.flip;clearRetouchHistory();drawEditor();editorStatus('Photograph flipped. Brush edits were cleared to keep their positions accurate.');return}
  var editGallery=ev.target.closest('[data-kps-edit-gallery]');if(editGallery){var galleryItem=D.gallery.find(function(x){return x.id===editGallery.dataset.kpsEditGallery});if(!galleryItem)return;try{var dl=await client().storage.from('klt-photo-studio').download(galleryItem.storage_path);if(dl.error)throw dl.error;var loaded=await imageFromFile(dl.data);if(editor.imageUrl)URL.revokeObjectURL(editor.imageUrl);editor.image=loaded.img;editor.imageUrl=loaded.url;editor.fileName=galleryItem.file_name;editor.cutout=null;editor.rotation=0;editor.flip=false;editor.ratio='original';editor.straighten=0;editor.cropX=0;editor.cropY=0;editor.brightness=100;editor.contrast=100;editor.saturation=100;editor.warmth=0;editor.smooth=0;editor.exposure=0;editor.vibrance=0;editor.temperature=0;editor.tint=0;editor.text='';editor.showOriginal=false;editor.editSessionId=makeEditUuid();editor.editSessionFileName=galleryItem.file_name;editor.editVersions=[];editor.editHistoryPromise=null;clearRetouchHistory();activeTab='editor';await render();beginEditHistorySession(galleryItem.file_name);editorStatus('Gallery image loaded. Original version is being saved to edit history.')}catch(e){notify(e.message,true)}return}
  if(ev.target.closest('#kpsRemoveBackground')){try{await cutoutPortrait()}catch(e){editorStatus(e.message,true);notify(e.message,true)}return}
  if(ev.target.closest('#kpsResetEditor')){if(editor.image){editor.cutout=null;editor.rotation=0;editor.flip=false;editor.ratio='original';editor.straighten=0;editor.cropX=0;editor.cropY=0;editor.brightness=100;editor.contrast=100;editor.saturation=100;editor.warmth=0;editor.smooth=0;editor.exposure=0;editor.vibrance=0;editor.temperature=0;editor.tint=0;editor.straighten=0;editor.cropX=0;editor.cropY=0;editor.text='';editor.bgImage=null;editor.bgUrl='';clearRetouchHistory();target.querySelectorAll('[data-kps-adjust]').forEach(function(x){x.value=x.dataset.kpsAdjust==='brightness'||x.dataset.kpsAdjust==='contrast'||x.dataset.kpsAdjust==='saturation'?100:0});var crop=target.querySelector('#kpsCropRatio');if(crop)crop.value='original';['kpsRetouchSize','kpsRetouchOpacity','kpsRetouchHardness'].forEach(function(id){var input=target.querySelector('#'+id);if(input)input.value=id==='kpsRetouchSize'?28:id==='kpsRetouchOpacity'?85:62});updateRetouchToolUi();var bg=target.querySelector('#kpsBgMode');if(bg)bg.value='original';drawEditor();syncEditorControls();editorStatus('Edits reset. The original photograph is still unchanged.')}return}
  if(ev.target.closest('#kpsExportPng')){try{await exportEdit('image/png')}catch(e){notify(e.message,true)}return}
  if(ev.target.closest('#kpsExportJpg')){try{await exportEdit('image/jpeg')}catch(e){notify(e.message,true)}return}
  if(ev.target.closest('#kpsAnimatePhoto')||ev.target.closest('#kpsAnimatePhoto2')){try{editorStatus('Creating motion video locally…');await animateEdit(target.querySelector('#kpsLocalMotionStyle')?.value||'cinematic');editorStatus('Motion video exported.')}catch(e){notify(e.message,true);editorStatus(e.message,true)}return}
  var preset=ev.target.closest('[data-kps-preset]');if(preset){var p=preset.dataset.kpsPreset,config={natural:[100,100,100,0,0],vivid:[104,118,140,5,0],portrait:[105,105,112,10,.7],mono:[100,115,0,0,0]}[p];['brightness','contrast','saturation','warmth','smooth'].forEach(function(k,i){editor[k]=config[i];var input=target.querySelector('[data-kps-adjust="' + k + '"]');if(input)input.value=config[i];var label=target.querySelector('#kpsVal'+k);if(label)label.textContent=config[i]+(i<3?'%':'')});editor.exposure=0;editor.vibrance=0;editor.temperature=0;editor.tint=0;syncEditorControls();drawEditor();return}
  if(ev.target.closest('#kpsApplyText')){editor.text=target.querySelector('#kpsEditorText')?.value||'';editor.textColor=target.querySelector('#kpsEditorTextColor')?.value||'#ffffff';drawEditor();return}
  var inv=ev.target.closest('[data-kps-invoice]');if(inv){invoice(inv.getAttribute('data-kps-invoice'));return}
  var toggle=ev.target.closest('[data-kps-package-toggle]');if(toggle){try{var r=await client().from('photo_studio_packages').update({is_active:toggle.dataset.active==='true'}).eq('id',toggle.dataset.kpsPackageToggle).eq('business_id',business().id);if(r.error)throw r.error;notify('Package status updated.');await render()}catch(e){notify(e.message,true)}return}
  var del=ev.target.closest('[data-kps-gallery-delete]');if(del){if(!confirm('Remove this image from the private gallery?'))return;var item=D.gallery.find(function(x){return x.id===del.dataset.kpsGalleryDelete});if(!item)return;try{var rm=await client().storage.from('klt-photo-studio').remove([item.storage_path]);if(rm.error)throw rm.error;var dr=await client().from('photo_studio_gallery_items').delete().eq('id',item.id).eq('business_id',business().id);if(dr.error)throw dr.error;notify('Image removed from the gallery.');await render()}catch(e){notify(e.message,true)}return}
  if(ev.target.closest('[data-kps-export]')){exportBookings();return}
 });
 target.addEventListener('pointerdown',function(ev){
  var maskOverlay=ev.target&&ev.target.closest?ev.target.closest('#kpsMaskOverlay'):null;if(!maskOverlay)return;
  if(!editor.image||!editor.outputCanvas)return;
  ev.preventDefault();try{maskOverlay.setPointerCapture(ev.pointerId)}catch(e){}
  if(editor.activeTool==='ai-mask'){
   if(!editor.maskCanvas||editor.maskCanvas.width!==editor.outputCanvas.width||editor.maskCanvas.height!==editor.outputCanvas.height){editor.maskCanvas=document.createElement('canvas');editor.maskCanvas.width=editor.outputCanvas.width;editor.maskCanvas.height=editor.outputCanvas.height;var mc=editor.maskCanvas.getContext('2d');mc.fillStyle='#fff';mc.fillRect(0,0,editor.maskCanvas.width,editor.maskCanvas.height)}
   editor.painting=true;editor.maskLastPoint=null;paintEditorMask(ev);return;
  }
  if(['heal','heal-brush','patch','clone','dodge','burn','blur','sharpen','red-eye','smudge','sponge','whiten'].indexOf(editor.activeTool)<0)return;
  var point=getRetouchPointerPoint(ev,maskOverlay);
  if(editor.cloneSourceMode&&['clone','heal-brush','patch'].indexOf(editor.activeTool)>=0){editor.cloneSource={x:point.x,y:point.y};editor.cloneSourceMode=false;updateRetouchToolUi();retouchStatus(editor.activeTool==='clone'?'Clone source set. Paint over the area you want to repair.':'Repair source set. Paint over the damaged area to blend in the sampled detail.');return}
  if(['clone','heal-brush','patch'].indexOf(editor.activeTool)>=0&&!editor.cloneSource){retouchStatus('Set a clean source point before using this tool.');notify('Set a source point first.');return}
  beginRetouchWorking();editor.retouchPainting=true;editor.retouchLastPoint=null;editor.retouchCurrentStroke=[];editor.cloneOffset=editor.cloneSource?{x:editor.cloneSource.x-point.x,y:editor.cloneSource.y-point.y}:null;
  addRetouchAlongPath(point);drawEditor();
 });
 target.addEventListener('pointermove',function(ev){
  var maskOverlay=ev.target&&ev.target.closest?ev.target.closest('#kpsMaskOverlay'):null;
  if(maskOverlay)updateRetouchCursor(ev,maskOverlay);
  if(editor.painting&&editor.activeTool==='ai-mask'&&maskOverlay){ev.preventDefault();paintEditorMask(ev);return}
  if(!editor.retouchPainting||!maskOverlay)return;
  ev.preventDefault();addRetouchAlongPath(getRetouchPointerPoint(ev,maskOverlay));
  if(!editor.previewScheduled){editor.previewScheduled=true;requestAnimationFrame(function(){editor.previewScheduled=false;drawEditor()})}
 });
 var stopPainting=function(){
  if(editor.painting){editor.painting=false;editor.maskLastPoint=null;editor.maskHasEdits=true;editorStatus('AI edit area painted. Submit an AI edit to apply the change.');return}
  if(editor.retouchPainting){
   editor.retouchPainting=false;editor.retouchLastPoint=null;
   if(editor.retouchCurrentStroke.length){editor.retouchStrokes.push(editor.retouchCurrentStroke);editor.retouchRedo=[];editor.retouchCurrentStroke=[];}
   editor.retouchWorking=null;drawEditor();updateRetouchToolUi();retouchStatus('Retouch stroke applied locally. Use Undo brush to reverse it.');
  }
 };
 target.addEventListener('pointerup',stopPainting);
 target.addEventListener('pointercancel',stopPainting);
 target.addEventListener('lostpointercapture',stopPainting);
 target.addEventListener('input',function(ev){var el=ev.target;if(el.matches('[data-kps-adjust]')){var key=el.dataset.kpsAdjust;editor[key]=Number(el.value);var val=target.querySelector('#kpsVal'+key);if(val)val.textContent=el.value+(key==='straighten'?'°':['brightness','contrast','saturation'].indexOf(key)>=0?'%':'');drawEditor();return}if(el.id==='kpsRetouchSize'||el.id==='kpsRetouchOpacity'||el.id==='kpsRetouchHardness'){editor[el.id==='kpsRetouchSize'?'retouchSize':el.id==='kpsRetouchOpacity'?'retouchOpacity':'retouchHardness']=Number(el.value);updateRetouchToolUi();return}if(el.id==='kpsCropX'||el.id==='kpsCropY'){editor[el.id==='kpsCropX'?'cropX':'cropY']=Number(el.value);drawEditor();return}if(el.matches('[data-kps-adjust="straighten"]')){clearRetouchHistory();editor.straighten=Number(el.value);var angleLabel=target.querySelector('#kpsValstraighten');if(angleLabel)angleLabel.textContent=el.value+'°';drawEditor();return}});
 target.addEventListener('change',async function(ev){
  var el=ev.target;
  if(el.matches('#kpsAiOperation')){var mode=el.value;var help=target.querySelector('#kpsAiPrompt');if(help){var examples={generative_edit:'Describe the full image edit you need. State what must stay unchanged.',background_replacement:'Replace the background with a realistic location of your choice. Preserve the person, clothing, pose, lighting and proportions.',object_removal:'Remove the unwanted object cleanly and reconstruct the background naturally. Keep the rest of the image unchanged.',photo_restoration:'Restore fading, scratches, dust and age damage. Preserve the original person, facial features, clothing and historical character.',portrait_retouch:'Apply subtle professional portrait retouching: natural skin texture, balanced exposure, controlled highlights and realistic colour. Do not alter identity or facial structure.',product_enhancement:'Create a clean commercial product photograph with accurate shape, colour, material, natural shadows and a professional background.'};help.placeholder=examples[mode]||help.placeholder;}return}
  if(el.matches('#kpsEditorFile,#kpsImageEditFile')){try{var f=el.files&&el.files[0];if(!f)return;if(f.size>20*1024*1024)throw new Error('Choose an image smaller than 20 MB.');if(!/^image\/(jpeg|png|webp|avif)$/.test(f.type))throw new Error('Use a JPG, PNG, WebP or AVIF image.');var loaded=await imageFromFile(f);var oldImageUrls=[editor.imageUrl].concat(editor.aiHistory.map(function(snapshot){return snapshot.imageUrl})).filter(Boolean);if(editor.aiReferenceUrl)URL.revokeObjectURL(editor.aiReferenceUrl);oldImageUrls.forEach(function(url){try{URL.revokeObjectURL(url)}catch(e){}});editor.aiReference=null;editor.aiReferenceUrl='';editor.image=loaded.img;editor.imageUrl=loaded.url;editor.outputCanvas=null;editor.aiHistory=[];editor.fileName=f.name;var uploadStatus=document.getElementById('kpsImageEditUploadStatus');if(uploadStatus)uploadStatus.textContent='Photo ready: '+f.name+' · '+Math.round(f.size/1024)+' KB';var uploadPreview=document.getElementById('kpsImageEditUploadPreview');if(uploadPreview){uploadPreview.src=editor.imageUrl;uploadPreview.hidden=false;}editor.showOriginal=false;editor.cutout=null;editor.maskCanvas=null;editor.maskHasEdits=false;editor.maskLastPoint=null;editor.activeVideoJob=null;var editResultBox=document.getElementById('kpsImageEditResult');if(editResultBox)editResultBox.hidden=true;var editUndoButton=document.getElementById('kpsImageEditUndo');if(editUndoButton)editUndoButton.disabled=true;editor.rotation=0;editor.flip=false;editor.ratio='original';editor.straighten=0;editor.cropX=0;editor.cropY=0;editor.brightness=100;editor.contrast=100;editor.saturation=100;editor.warmth=0;editor.smooth=0;editor.exposure=0;editor.vibrance=0;editor.temperature=0;editor.tint=0;editor.straighten=0;editor.cropX=0;editor.cropY=0;editor.text='';clearRetouchHistory();drawEditor();syncEditorControls();beginEditHistorySession(f.name);editorStatus('Photo loaded locally. Original version is being saved privately to this workspace.');}catch(e){notify(e.message,true)}return}
  if(el.matches('#kpsAiReferenceFile')){try{var rf=el.files&&el.files[0];if(!rf)return;if(rf.size>20*1024*1024)throw new Error('Choose a reference photo smaller than 20 MB.');if(!/^image\/(jpeg|png|webp)$/.test(rf.type))throw new Error('Use a JPG, PNG or WebP reference photo.');var refLoaded=await imageFromFile(rf);if(editor.aiReferenceUrl)URL.revokeObjectURL(editor.aiReferenceUrl);editor.aiReference=refLoaded.img;editor.aiReferenceUrl=refLoaded.url;setAiStatus('Reference photograph loaded. AI edits can use it as a scene or style reference.');}catch(e){notify(e.message,true)}return}
  if(el.matches('#kpsBgFile')){try{var bf=el.files&&el.files[0];if(!bf)return;var bg=await imageFromFile(bf);if(editor.bgUrl)URL.revokeObjectURL(editor.bgUrl);editor.bgImage=bg.img;editor.bgUrl=bg.url;var mode=target.querySelector('#kpsBgMode');if(mode)mode.value='custom';drawEditor();editorStatus('Custom location background loaded. Remove the portrait background to composite it behind the subject.');}catch(e){notify(e.message,true)}return}
  if(el.matches('[data-kps-adjust]')){var key=el.dataset.kpsAdjust;editor[key]=Number(el.value);var val=target.querySelector('#kpsVal'+key);if(val)val.textContent=el.value+(key==='brightness'||key==='contrast'||key==='saturation'?'%':'');drawEditor();return}
  if(el.matches('#kpsCropRatio')){editor.ratio=el.value;drawEditor();return}
  if(el.matches('#kpsBgMode')){drawEditor();return}
  if(el.matches('#kpsBookingPackage')){var opt=el.selectedOptions[0];if(opt&&opt.dataset.price!==undefined){var total=target.querySelector('#kpsQuotedTotal');if(total)total.value=opt.dataset.price;var form=el.closest('form');var type=form&&form.querySelector('[name="session_type"]');if(type&&opt.dataset.type)type.value=opt.dataset.type;}return}
  var bstatus=el.getAttribute('data-kps-booking-status');if(bstatus){try{var br=await client().from('photo_studio_bookings').update({booking_status:el.value}).eq('id',bstatus).eq('business_id',business().id);if(br.error)throw br.error;notify('Booking status updated.');await loadContext();}catch(e){notify(e.message,true)}return}
  var sstatus=el.getAttribute('data-kps-shoot-status');if(sstatus){try{var sr=await client().from('photo_studio_bookings').update({shoot_status:el.value}).eq('id',sstatus).eq('business_id',business().id);if(sr.error)throw sr.error;notify('Production stage updated.');await loadContext();}catch(e){notify(e.message,true)}return}
  var estatus=el.getAttribute('data-kps-equipment-status');if(estatus){try{var er=await client().from('photo_studio_equipment').update({availability_status:el.value}).eq('id',estatus).eq('business_id',business().id);if(er.error)throw er.error;notify('Equipment availability updated.');await loadContext();}catch(e){notify(e.message,true)}return}
  var gst=el.getAttribute('data-kps-gallery-stage');if(gst){try{var gr=await client().from('photo_studio_gallery_items').update({image_stage:el.value}).eq('id',gst).eq('business_id',business().id);if(gr.error)throw gr.error;notify('Gallery status updated.');await loadContext();}catch(e){notify(e.message,true)}return}
 });
 target.addEventListener('submit',async function(ev){
  var form=ev.target.closest('form');
  if(form&&form.id==='kpsImageToImageForm'){ev.preventDefault();if(busy)return;busy=true;try{await runCloudflarePhotoEdit(form)}catch(e){notify(e.message||'AI photo editing failed.',true)}finally{busy=false}return}
  if(form&&form.id==='kpsSaveEditedForm'){ev.preventDefault();if(busy)return;busy=true;try{await saveEdited(form)}catch(e){notify(e.message,true)}finally{busy=false}return}
  if(form&&form.id==='kpsAiEditForm'){
   ev.preventDefault();if(AI_EDITING_PAUSED){setAiStatus('AI editing is paused because the connected API account has no available credits. Local editing and export are still available.',true);return}if(busy)return;busy=true;
   var aiButton=form.querySelector('#kpsRunAi');if(aiButton){aiButton.disabled=true;aiButton.textContent='Processing securely…'}
   try{await runPhotoStudioAi(form)}catch(e){setAiStatus(e.message||'AI editing failed.',true);notify(e.message||'AI editing failed.',true)}
   finally{busy=false;if(aiButton){aiButton.disabled=false;aiButton.textContent='Run AI edit'}}
   return;
  }
  if(!form||!form.matches('[data-kps-form]'))return;ev.preventDefault();if(busy)return;busy=true;
  var submit=form.querySelector('button[type="submit"]');if(submit)submit.disabled=true;
  try{
   var type=form.dataset.kpsForm,values=Object.fromEntries(new FormData(form).entries()),c=client(),b=business(),u=session().user.id;
   if(!manager()&&['booking','package','payment','equipment'].indexOf(type)>=0)throw new Error('An owner or authorised studio manager must perform this action.');
   if(type==='package'){
    var payload={business_id:b.id,name:values.name.trim(),session_type:values.session_type,description:values.description.trim()||null,duration_minutes:Number(values.duration_minutes||60),price:Number(values.price),deliverables:String(values.deliverables||'').split(',').map(function(x){return x.trim()}).filter(Boolean),created_by:u};
    var p=await c.from('photo_studio_packages').insert(payload);if(p.error)throw p.error;notify('Studio package saved.');
   }else if(type==='booking'){
    var pkg=D.packages.find(function(x){return x.id===values.package_id});
    var quoted=Number(values.quoted_total||0),deposit=Number(values.deposit_required||0),discount=Number(values.discount_amount||0);
    if(!values.client_name.trim())throw new Error('Enter the client name.');
    if(quoted<0||discount<0||discount>quoted||deposit<0||deposit>quoted-discount)throw new Error('Check the quoted fee, discount and deposit amounts.');
    if(values.client_image_consent==='granted'&&(!values.consent_method||!values.consent_notes.trim()))throw new Error('Record the consent method and a reference or note before marking public portfolio permission as granted.');
    var ref='KLT-PS-'+new Date().getFullYear()+'-'+token().replace(/[^a-z0-9]/gi,'').slice(-7).toUpperCase();
    var bp={business_id:b.id,booking_reference:ref,client_name:values.client_name.trim(),client_phone:values.client_phone.trim()||null,client_email:values.client_email.trim()||null,session_type:values.session_type,package_id:values.package_id||null,package_name_snapshot:pkg?pkg.name:null,booking_status:values.booking_status,shoot_status:values.shoot_status,shoot_date:values.shoot_date||null,shoot_time:values.shoot_time||null,shoot_location:values.shoot_location.trim()||null,photographer_name:values.photographer_name.trim()||null,quoted_total:quoted,discount_amount:discount,deposit_required:deposit,client_image_consent:values.client_image_consent||'not_requested',consent_recorded_at:values.client_image_consent&&values.client_image_consent!=='not_requested'?new Date().toISOString():null,consent_method:values.consent_method||null,consent_notes:values.consent_notes.trim()||null,notes:values.notes.trim()||null,created_by:u};
    var bs=await c.from('photo_studio_bookings').insert(bp);if(bs.error)throw bs.error;notify('Booking created: '+ref);
   }else if(type==='payment'){
    var amount=Number(values.amount),bid=values.booking_id;if(!bid||!(amount>0))throw new Error('Select a booking and enter a payment greater than zero.');
    var key=token();
    var pr=await c.rpc('photo_studio_record_payment',{p_business_id:b.id,p_booking_id:bid,p_amount:amount,p_payment_method:values.payment_method,p_transaction_reference:values.transaction_reference.trim()||null,p_notes:values.notes.trim()||null,p_idempotency_key:key});
    if(pr.error)throw pr.error;notify('Payment recorded. Receipt '+(pr.data&&pr.data.receipt_number||'created')+'.');
   }else if(type==='equipment'){
    var ep={business_id:b.id,equipment_name:values.equipment_name.trim(),equipment_type:values.equipment_type,asset_tag:values.asset_tag.trim()||null,brand:values.brand.trim()||null,model:values.model.trim()||null,serial_number:values.serial_number.trim()||null,condition_status:values.condition_status,availability_status:values.availability_status,notes:values.notes.trim()||null,created_by:u};
    var eq=await c.from('photo_studio_equipment').insert(ep);if(eq.error)throw eq.error;notify('Equipment added to the studio register.');
   }else if(type==='gallery'){
    var files=Array.from(form.querySelector('[name="files"]').files||[]),bookingId=values.booking_id;if(!bookingId||!files.length)throw new Error('Choose a booking and at least one photograph.');
    for(var i=0;i<files.length;i++){
     var file=files[i];if(['image/jpeg','image/png','image/webp','image/avif'].indexOf(file.type)<0)throw new Error(file.name+' is not a supported image format.');
     if(file.size>20*1024*1024)throw new Error(file.name+' exceeds the 20 MB upload limit.');
     var ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':file.type==='image/avif'?'avif':'jpg';
     var path=b.id+'/'+bookingId+'/'+token().replace(/[^a-z0-9]/gi,'')+'.'+ext;
     var up=await c.storage.from('klt-photo-studio').upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type});if(up.error)throw up.error;
     var row={business_id:b.id,booking_id:bookingId,storage_path:path,file_name:file.name,mime_type:file.type,file_size_bytes:file.size,caption:values.caption.trim()||null,created_by:u};
     var ins=await c.from('photo_studio_gallery_items').insert(row);
     if(ins.error){await c.storage.from('klt-photo-studio').remove([path]);throw ins.error}
    }
    notify(files.length+' photograph(s) uploaded to the private gallery.');
   }
   await render();
  }catch(e){notify(e.message||'The requested action could not be completed.',true);if(form.isConnected&&submit)submit.disabled=false}
  finally{busy=false}
 });
}
window.KoromaPhotoStudio={render:render};
})();