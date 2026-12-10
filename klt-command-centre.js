/* Koroma Leone Tech — premium command centre.
   Additive navigation layer: indexes existing permitted navigation only.
   It does not read business records, change permissions, or alter workflows. */
(function(){
 'use strict';
 if(window.__kltCommandCentreLoaded)return;
 window.__kltCommandCentreLoaded=true;
 const style=document.createElement('style');
 style.textContent=`
 #kltCommandTrigger{display:inline-flex;align-items:center;gap:9px;min-height:39px;padding:7px 12px;border:1px solid #dce8df;border-radius:12px;background:linear-gradient(145deg,#fff,#f5faf6);color:#234333;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 4px 13px rgba(13,67,40,.045)}
 #kltCommandTrigger .klt-search-icon{width:22px;height:22px;display:grid;place-items:center;border-radius:7px;background:#eaf4ed;color:#087346;font-size:14px}
 #kltCommandTrigger kbd{padding:2px 5px;border:1px solid #dce6df;border-radius:5px;background:#fff;color:#77877d;font:9px ui-monospace,monospace}
 #kltCommandOverlay{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:start center;padding: min(15vh,110px) 14px 20px;background:rgba(6,25,17,.58);backdrop-filter:blur(8px)}
 #kltCommandOverlay[hidden]{display:none}
 .klt-command-dialog{width:min(620px,100%);max-height:min(680px,78dvh);display:flex;flex-direction:column;overflow:hidden;border:1px solid rgba(255,255,255,.7);border-radius:20px;background:#fff;box-shadow:0 30px 100px rgba(0,0,0,.3);color:#1c3528}
 .klt-command-head{padding:17px 18px 13px;border-bottom:1px solid #e9f0eb}
 .klt-command-head small{display:block;margin-bottom:8px;color:#8b9b90;font-size:9px;font-weight:900;letter-spacing:1.7px}
 .klt-command-inputrow{display:flex;align-items:center;gap:11px}
 .klt-command-inputrow>span{color:#0b7047;font-size:21px}
 #kltCommandInput{width:100%;min-width:0;border:0!important;outline:0!important;box-shadow:none!important;background:transparent!important;color:#183b2b!important;font-size:17px!important;padding:8px 0!important}
 #kltCommandInput::placeholder{color:#9aa99f}
 .klt-command-hint{margin-top:7px;color:#93a096;font-size:10px}
 .klt-command-results{padding:9px;overflow:auto;overscroll-behavior:contain}
 .klt-command-section{padding:7px 9px 5px;color:#92a197;font-size:9px;font-weight:900;letter-spacing:1.5px;text-transform:uppercase}
 .klt-command-item{width:100%;display:flex;align-items:center;gap:12px;padding:10px 11px;border:1px solid transparent;border-radius:12px;background:#fff;color:#294535;text-align:left;cursor:pointer}
 .klt-command-item:hover,.klt-command-item[aria-selected="true"]{border-color:#d9eadf;background:linear-gradient(100deg,#f0f8f2,#fff);box-shadow:0 3px 12px rgba(16,80,46,.055)}
 .klt-command-glyph{width:34px;height:34px;flex:0 0 34px;display:grid;place-items:center;border:1px solid #e2eee5;border-radius:10px;background:#f2f8f3;color:#087346;font-size:15px}
 .klt-command-copy{min-width:0;flex:1}
 .klt-command-copy b{display:block;font-size:12px;font-weight:800}
 .klt-command-copy small{display:block;margin-top:2px;color:#89988e;font-size:10px}
 .klt-command-enter{color:#9aa99f;font-size:10px}
 .klt-command-empty{padding:30px 15px;text-align:center;color:#829287;font-size:12px}
 .klt-command-foot{display:flex;justify-content:space-between;gap:8px;padding:10px 15px;border-top:1px solid #edf2ee;background:#fbfdfb;color:#89988e;font-size:9px}
 .klt-command-foot span{display:flex;align-items:center;gap:5px}
 .klt-command-foot kbd{padding:2px 5px;border:1px solid #dce6df;border-radius:5px;background:#fff;font:9px ui-monospace,monospace}
 @media(max-width:720px){#kltCommandTrigger{width:39px;min-width:39px;justify-content:center;padding:6px}#kltCommandTrigger .klt-command-label,#kltCommandTrigger kbd{display:none}#kltCommandOverlay{padding:8vh 9px 12px}.klt-command-dialog{border-radius:16px;max-height:84dvh}.klt-command-head{padding:14px}.klt-command-inputrow{gap:8px}#kltCommandInput{font-size:15px!important}}
 @media(prefers-reduced-motion:no-preference){.klt-command-dialog{animation:kltCommandIn .16s ease-out}@keyframes kltCommandIn{from{opacity:0;transform:translateY(-7px) scale(.99)}to{opacity:1;transform:none}}}
 html[data-theme="dark"] .klt-command-dialog{background:#17251e;color:#e5efe8;border-color:#34483b}
 html[data-theme="dark"] .klt-command-head,html[data-theme="dark"] .klt-command-foot{border-color:#314338;background:#1b2c22}
 html[data-theme="dark"] #kltCommandInput{color:#edf6ef!important}
 html[data-theme="dark"] .klt-command-item{background:#17251e;color:#e1ece4}
 html[data-theme="dark"] .klt-command-item:hover,html[data-theme="dark"] .klt-command-item[aria-selected="true"]{background:#22382a;border-color:#42634b}
 html[data-theme="dark"] .klt-command-glyph{background:#233c2d;border-color:#3b5844;color:#a9d8b6}
 html[data-theme="dark"] #kltCommandTrigger{background:#1b2c22;border-color:#395443;color:#e5efe8}
 html[data-theme="dark"] #kltCommandTrigger .klt-search-icon{background:#294b36;color:#b6e0c0}
 `;
 document.head.appendChild(style);
 const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const glyphs={dashboard:'⌂',sales:'▣',inventory:'▤',products:'◇',customers:'♙',reports:'▥',settings:'⚙',school:'▦',finance:'◈',employees:'♧'};
 let overlay,input,list,active=0,items=[];
 function collect(){
  const seen=new Set(),out=[];
  document.querySelectorAll('#nav [data-page],#sidebar [data-page]').forEach(b=>{
   const page=b.dataset.page,label=(b.innerText||b.textContent||'').replace(/\s+/g,' ').trim();
   if(!page||!label||seen.has(page)||b.closest('[hidden]')||getComputedStyle(b).display==='none'||getComputedStyle(b).visibility==='hidden')return;
   seen.add(page);out.push({page,label,glyph:glyphs[page]||'↗',kind:'Workspace'});
  });
  return out;
 }
 function render(){
  const q=input.value.trim().toLowerCase();
  const filtered=items.filter(x=>!q||(x.label+' '+x.page+' '+x.kind).toLowerCase().includes(q)).slice(0,30);
  active=Math.min(active,Math.max(0,filtered.length-1));
  if(!filtered.length){list.innerHTML='<div class="klt-command-empty">No matching workspace found. Try another term.</div>';return}
  list.innerHTML='<div class="klt-command-section">Navigate workspace</div>'+filtered.map((x,i)=>'<button type="button" class="klt-command-item" role="option" aria-selected="'+(i===active)+'" data-index="'+i+'"><span class="klt-command-glyph" aria-hidden="true">'+esc(x.glyph)+'</span><span class="klt-command-copy"><b>'+esc(x.label)+'</b><small>'+esc(x.kind)+' · '+esc(x.page)+'</small></span><span class="klt-command-enter">↵</span></button>').join('');
  list.querySelectorAll('[data-index]').forEach(b=>b.addEventListener('click',()=>choose(Number(b.dataset.index),filtered)));
 }
 function choose(index,filtered){
  const item=filtered[index];if(!item)return;
  close();
  if(typeof window.setPage==='function')window.setPage(item.page);
  else document.querySelector('#nav [data-page="'+CSS.escape(item.page)+'"]')?.click();
 }
 function open(){
  items=collect();active=0;input.value='';render();overlay.hidden=false;document.body.style.overflow='hidden';
  requestAnimationFrame(()=>input.focus());
 }
 function close(){overlay.hidden=true;document.body.style.overflow=''}
 function setup(){
  const host=document.querySelector('.top-actions');
  if(!host||document.getElementById('kltCommandTrigger'))return;
  const trigger=document.createElement('button');trigger.type='button';trigger.id='kltCommandTrigger';trigger.innerHTML='<span class="klt-search-icon" aria-hidden="true">⌕</span><span class="klt-command-label">Find a workspace</span><kbd>Ctrl K</kbd>';trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls','kltCommandOverlay');trigger.addEventListener('click',open);
  const anchor=document.getElementById('wlWorkspaceToolsToggle');if(anchor)anchor.insertAdjacentElement('afterend',trigger);else host.insertBefore(trigger,host.firstChild);
  overlay=document.createElement('div');overlay.id='kltCommandOverlay';overlay.hidden=true;overlay.innerHTML='<section class="klt-command-dialog" role="dialog" aria-modal="true" aria-labelledby="kltCommandTitle"><div class="klt-command-head"><small id="kltCommandTitle">KOROMA LEONE TECH · COMMAND CENTRE</small><div class="klt-command-inputrow"><span aria-hidden="true">⌕</span><input id="kltCommandInput" type="search" autocomplete="off" placeholder="Search your available workspaces…" aria-label="Search available workspaces"></div><div class="klt-command-hint">Find and open a workspace you already have access to.</div></div><div class="klt-command-results" id="kltCommandResults" role="listbox" aria-label="Workspace results"></div><div class="klt-command-foot"><span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> Open</span><span><kbd>Esc</kbd> Close</span></div></section>';
  document.body.appendChild(overlay);input=overlay.querySelector('#kltCommandInput');list=overlay.querySelector('#kltCommandResults');
  input.addEventListener('input',()=>{active=0;render()});
  input.addEventListener('keydown',e=>{
   const filtered=items.filter(x=>!input.value.trim()||(x.label+' '+x.page+' '+x.kind).toLowerCase().includes(input.value.trim().toLowerCase())).slice(0,30);
   if(e.key==='ArrowDown'){e.preventDefault();active=Math.min(active+1,filtered.length-1);render();list.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'})}
   if(e.key==='ArrowUp'){e.preventDefault();active=Math.max(0,active-1);render();list.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'})}
   if(e.key==='Enter'){e.preventDefault();choose(active,filtered)}
   if(e.key==='Escape'){e.preventDefault();close();trigger.focus()}
  });
  overlay.addEventListener('click',e=>{if(e.target===overlay){close();trigger.focus()}});
  document.addEventListener('keydown',e=>{
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(overlay.hidden)open();else close()}
   if(e.key==='Escape'&&!overlay.hidden){close();trigger.focus()}
  });
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();
