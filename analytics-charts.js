/* Koroma Leone Tech — responsive SVG charts for Business Intelligence. */
(function(){
'use strict';
const palette=['#087a43','#2878c7','#d39b36','#8059b8','#d65a63','#269b9a','#64748b','#a56d42'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const short=v=>{const s=String(v??'');return s.length>24?s.slice(0,21)+'…':s;};
const fmt=(v,f)=>typeof f==='function'?f(v):new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(v);
function styles(){
 if(document.getElementById('klt-analytics-chart-styles'))return;
 const s=document.createElement('style');s.id='klt-analytics-chart-styles';
 s.textContent='.klt-chart-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px;margin:14px 0}.klt-chart-card{min-width:0;padding:15px;border:1px solid var(--line,#e5eaf0);border-radius:15px;background:var(--white,#fff);box-shadow:var(--shadow,0 5px 18px rgba(20,40,30,.05))}.klt-chart-head h3{margin:0 0 4px;font-size:14px;color:var(--ink,#17243a)}.klt-chart-head p{margin:0;color:var(--muted,#718078);font-size:10px;line-height:1.45}.klt-chart-scroll{width:100%;overflow-x:auto;margin-top:9px}.klt-chart-scroll svg{display:block;width:100%;min-width:420px;height:auto;max-height:340px;overflow:visible}.klt-gridline{stroke:var(--line,#e7ecf0);stroke-width:1;stroke-dasharray:3 4}.klt-axis{fill:var(--muted,#718078);font-size:10px}.klt-label{fill:var(--ink,#344054);font-size:11px}.klt-value{fill:var(--ink,#344054);font-size:10px;font-weight:700}.klt-pie-total{fill:var(--ink,#17243a);font-size:15px;font-weight:800}.klt-pie-caption{fill:var(--muted,#718078);font-size:10px}.klt-chart-legend{display:flex;gap:12px;flex-wrap:wrap;margin-top:5px;color:var(--muted,#718078);font-size:10px}.klt-chart-legend span{display:inline-flex;gap:5px;align-items:center}.klt-chart-legend i{display:inline-block;width:9px;height:9px;border-radius:3px}.klt-chart-foot{font-size:10px;color:var(--muted,#718078);margin-top:4px}.klt-chart-empty{display:grid;place-items:center;min-height:170px;color:var(--muted,#718078);font-size:11px;text-align:center;background:var(--bg,#f7f9fb);border-radius:10px;padding:16px}html[data-theme=dark] .klt-chart-card{background:#172235;border-color:#2a374a}html[data-theme=dark] .klt-label,html[data-theme=dark] .klt-value,html[data-theme=dark] .klt-pie-total{fill:#e6edf7}@media(max-width:820px){.klt-chart-grid{grid-template-columns:1fr}.klt-chart-card{padding:12px}.klt-chart-scroll svg{min-width:390px}}@media print{.klt-chart-card{break-inside:avoid;box-shadow:none}}';
 document.head.appendChild(s);
}
function wrap(title,subtitle,svg,extra){styles();return '<section class="klt-chart-card"><div class="klt-chart-head"><h3>'+esc(title)+'</h3><p>'+esc(subtitle||'Based on recorded workspace data')+'</p></div><div class="klt-chart-scroll">'+svg+'</div>'+(extra||'')+'</section>';}
function empty(title,subtitle){return wrap(title,subtitle,'<div class="klt-chart-empty">Not enough recorded data to draw this chart yet.</div>','');}
function grid(charts){return '<div class="klt-chart-grid">'+(charts||[]).filter(Boolean).join('')+'</div>';}
function bar(title,subtitle,items,format){
 const rows=(items||[]).map(x=>({label:String(x.label??'Unnamed'),value:Math.max(0,num(x.value))})).sort((a,b)=>b.value-a.value).slice(0,10);
 if(!rows.length||!rows.some(x=>x.value>0))return empty(title,subtitle);
 const w=720,left=188,right=100,plot=w-left-right,rowH=34,top=20,h=Math.max(150,top+rows.length*rowH+24),max=Math.max(1,...rows.map(x=>x.value));
 let svg='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(title)+' bar chart">';
 for(let i=0;i<=4;i++){const x=left+plot*i/4;svg+='<line x1="'+x+'" y1="12" x2="'+x+'" y2="'+(h-28)+'" class="klt-gridline"/><text x="'+x+'" y="'+(h-7)+'" text-anchor="middle" class="klt-axis">'+esc(fmt(max*i/4,format))+'</text>';}
 rows.forEach((r,i)=>{const y=top+i*rowH,bw=plot*r.value/max;svg+='<text x="'+(left-11)+'" y="'+(y+17)+'" text-anchor="end" class="klt-label">'+esc(short(r.label))+'</text><rect x="'+left+'" y="'+(y+3)+'" width="'+Math.max(1,bw)+'" height="19" rx="5" fill="'+palette[i%palette.length]+'"><title>'+esc(r.label)+': '+esc(fmt(r.value,format))+'</title></rect><text x="'+(left+bw+7)+'" y="'+(y+18)+'" class="klt-value">'+esc(fmt(r.value,format))+'</text>';});
 svg+='</svg>';return wrap(title,subtitle,svg,'');
}
function pie(title,subtitle,items,format){
 const rows=(items||[]).map(x=>({label:String(x.label??'Other'),value:Math.max(0,num(x.value))})).filter(x=>x.value>0);
 const total=rows.reduce((a,x)=>a+x.value,0);if(!rows.length||!total)return empty(title,subtitle);
 const cx=145,cy=116,r=76,c=2*Math.PI*r;let used=0;
 let svg='<svg viewBox="0 0 720 245" role="img" aria-label="'+esc(title)+' pie chart"><circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="none" stroke="#e8edf1" stroke-width="27"/>';
 rows.forEach((x,i)=>{const len=c*x.value/total,offset=-used;svg+='<circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="none" stroke="'+palette[i%palette.length]+'" stroke-width="27" stroke-dasharray="'+len+' '+(c-len)+'" stroke-dashoffset="'+offset+'" transform="rotate(-90 '+cx+' '+cy+')"><title>'+esc(x.label)+': '+esc(fmt(x.value,format))+' ('+(x.value/total*100).toFixed(1)+'%)</title></circle>';used+=len;});
 svg+='<text x="'+cx+'" y="'+(cy-2)+'" text-anchor="middle" class="klt-pie-total">'+esc(fmt(total,format))+'</text><text x="'+cx+'" y="'+(cy+17)+'" text-anchor="middle" class="klt-pie-caption">Total</text>';
 rows.slice(0,6).forEach((x,i)=>{const y=31+i*32;svg+='<rect x="300" y="'+(y-10)+'" width="12" height="12" rx="3" fill="'+palette[i%palette.length]+'"/><text x="322" y="'+y+'" class="klt-label">'+esc(short(x.label))+'</text><text x="680" y="'+y+'" text-anchor="end" class="klt-value">'+(x.value/total*100).toFixed(1)+'% · '+esc(fmt(x.value,format))+'</text>';});
 svg+='</svg>';return wrap(title,subtitle,svg,'');
}
function line(title,subtitle,series,format){
 const sets=(series||[]).map(s=>({name:String(s.name||'Series'),values:(s.values||[]).map(x=>({label:String(x.label??''),value:Math.max(0,num(x.value))}))})).filter(s=>s.values.length);
 const count=Math.max(0,...sets.map(s=>s.values.length));if(!count||!sets.length||!sets.some(s=>s.values.some(x=>x.value>0)))return empty(title,subtitle);
 const w=720,h=270,l=70,r=22,t=22,b=51,pw=w-l-r,ph=h-t-b,max=Math.max(1,...sets.flatMap(s=>s.values.map(x=>x.value)));
 let svg='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(title)+' line graph">';
 for(let i=0;i<=4;i++){const y=t+ph*i/4,val=max*(1-i/4);svg+='<line x1="'+l+'" y1="'+y+'" x2="'+(w-r)+'" y2="'+y+'" class="klt-gridline"/><text x="'+(l-9)+'" y="'+(y+4)+'" text-anchor="end" class="klt-axis">'+esc(fmt(val,format))+'</text>';}
 sets.forEach((s,si)=>{const pts=s.values.map((x,i)=>({x:count===1?l+pw/2:l+pw*i/(count-1),y:t+ph*(1-x.value/max),...x}));svg+='<polyline fill="none" stroke="'+palette[si%palette.length]+'" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" points="'+pts.map(p=>p.x+','+p.y).join(' ')+'"/>';pts.forEach(p=>{svg+='<circle cx="'+p.x+'" cy="'+p.y+'" r="4.5" fill="'+palette[si%palette.length]+'" stroke="#fff" stroke-width="2"><title>'+esc(s.name)+' · '+esc(p.label)+': '+esc(fmt(p.value,format))+'</title></circle>';});});
 const labels=sets[0].values;labels.forEach((x,i)=>{if(i%Math.max(1,Math.ceil(count/7))===0||i===count-1){const xx=count===1?l+pw/2:l+pw*i/(count-1);svg+='<text x="'+xx+'" y="'+(h-20)+'" text-anchor="middle" class="klt-axis">'+esc(short(x.label))+'</text>';}});svg+='</svg>';
 const legend='<div class="klt-chart-legend">'+sets.map((s,i)=>'<span><i style="background:'+palette[i%palette.length]+'"></i>'+esc(s.name)+'</span>').join('')+'</div>';
 return wrap(title,subtitle,svg,legend);
}
function histogram(title,subtitle,values,format){
 const data=(values||[]).map(num).filter(x=>Number.isFinite(x)&&x>=0);if(data.length<2)return empty(title,subtitle);
 const min=Math.min(...data),max=Math.max(...data);if(max===min)return bar(title,subtitle,[{label:'Identical values · record count',value:data.length}],v=>String(v)+' records');
 const bins=Math.min(10,Math.max(4,Math.ceil(Math.log2(data.length)+1))),step=(max-min)/bins,counts=Array.from({length:bins},()=>0);
 data.forEach(v=>counts[Math.min(bins-1,Math.floor((v-min)/step))]++);
 const w=720,h=260,l=62,r=18,t=22,b=58,pw=w-l-r,ph=h-t-b,maxCount=Math.max(1,...counts);
 let svg='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(title)+' histogram">';
 for(let i=0;i<=4;i++){const y=t+ph*i/4,val=maxCount*(1-i/4);svg+='<line x1="'+l+'" y1="'+y+'" x2="'+(w-r)+'" y2="'+y+'" class="klt-gridline"/><text x="'+(l-9)+'" y="'+(y+4)+'" text-anchor="end" class="klt-axis">'+Math.round(val)+'</text>';}
 counts.forEach((v,i)=>{const bw=pw/bins-5,x=l+i*pw/bins+2.5,bh=ph*v/maxCount,y=t+ph-bh,lo=min+step*i,hi=lo+step;svg+='<rect x="'+x+'" y="'+y+'" width="'+bw+'" height="'+Math.max(1,bh)+'" rx="4" fill="'+palette[0]+'"><title>'+esc(fmt(lo,format))+' – '+esc(fmt(hi,format))+': '+v+' records</title></rect><text x="'+(x+bw/2)+'" y="'+(h-31)+'" text-anchor="middle" class="klt-axis">'+esc(fmt(lo,format))+'</text>';});
 svg+='<text x="'+(w/2)+'" y="'+(h-8)+'" text-anchor="middle" class="klt-axis">Transaction value range</text></svg>';
 return wrap(title,subtitle,svg,'<div class="klt-chart-foot">'+data.length+' records · '+bins+' value ranges · bars show record frequency</div>');
}
window.KLTAnalyticsCharts={grid,bar,pie,line,histogram,styles};
})();