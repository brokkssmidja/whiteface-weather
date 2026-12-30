(function(){
const $=id=>document.getElementById(id);
const DIRS={N:0,NNE:22.5,NE:45,ENE:67.5,E:90,ESE:112.5,SE:135,SSE:157.5,S:180,SSW:202.5,SW:225,WSW:247.5,W:270,WNW:292.5,NW:315,NNW:337.5};
const TZ='America/New_York',HOUR=36e5,DAY=864e5;
const ok=v=>v!=null&&isFinite(v);
const BANDS=[{lo:30,hi:45,name:'Watch',lbl:'30–45 mph · 13–20 m/s',fill:'rgba(255,214,102,0.10)',c:'#ffd166'},
 {lo:45,hi:58,name:'Advisory',lbl:'45–58 mph · 20–26 m/s',fill:'rgba(255,159,67,0.14)',c:'#ff9f43'},
 {lo:58,hi:1e4,name:'Warning',lbl:'58+ mph · 26+ m/s',fill:'rgba(255,90,90,0.15)',c:'#ff6b6b'}];
const gcol=g=>g>=58?'#ff6b6b':g>=45?'#ff9f43':g>=30?'#ffd166':'#f78fb3';
const hhOf=t=>+new Date(t).toLocaleString('en-US',{timeZone:TZ,hour:'numeric',hour12:false})%24;
const wdOf=t=>new Date(t).toLocaleString('en-US',{timeZone:TZ,weekday:'short'});
const clk=hh=>(hh%12||12)+(hh<12?'a':'p');
const when=t=>new Date(t).toLocaleString('en-US',{timeZone:TZ,weekday:'short',hour:'numeric',minute:'2-digit'});
const CARD16=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
const fromName=d=>CARD16[Math.round((((d%360)+360)%360)/22.5)%16];
const DR=34;
// Hourly circular mean so 5-minute direction noise does not paint a new arrow every sample.
function hourDirs(pts,t0,t1){
 const buckets=new Map();
 pts.forEach(p=>{
  if(!ok(p.d)||p.t<t0||p.t>t1)return;
  const h=Math.floor(p.t/HOUR)*HOUR;
  let b=buckets.get(h);
  if(!b){b={sx:0,sy:0,n:0,s:0,ns:0,g:null};buckets.set(h,b);}
  const rad=p.d*Math.PI/180;
  b.sx+=Math.sin(rad);b.sy+=Math.cos(rad);b.n++;
  if(ok(p.s)){b.s+=p.s;b.ns++;}
  if(ok(p.g)&&(b.g==null||p.g>b.g))b.g=p.g;
 });
 const out=[];
 buckets.forEach((b,h)=>{
  if(!b.n)return;
  let d=Math.atan2(b.sx,b.sy)*180/Math.PI;if(d<0)d+=360;
  out.push({t:h+HOUR/2,d,s:b.ns?b.s/b.ns:null,g:b.g});
 });
 out.sort((a,c)=>a.t-c.t);
 return out;
}
// One measured hour from 5-minute samples: mean speed, max gust, speed-weighted vector-mean
// direction (unit-vector mean if that hour is calm). Wind chill from the hour's mean temperature.
function windChillF(tf,mph){
 if(!ok(tf)||!ok(mph)||tf>50||mph<=3)return null;
 const v=Math.pow(mph,0.16);
 return Math.round(35.74+0.6215*tf-35.75*v+0.4275*tf*v);
}
function aggregate(samples){
 let sSum=0,ns=0,g=null,tfSum=0,nt=0,sx=0,sy=0,nd=0,wx=0,wy=0,nvec=0;
 samples.forEach(p=>{
  if(ok(p.s)){sSum+=p.s;ns++;}
  if(ok(p.g)&&(g==null||p.g>g))g=p.g;
  if(ok(p.tf)){tfSum+=p.tf;nt++;}
  if(!ok(p.d))return;
  const rad=p.d*Math.PI/180,sn=Math.sin(rad),cs=Math.cos(rad);
  sx+=sn;sy+=cs;nd++;
  if(ok(p.s)&&p.s>0){wx+=p.s*sn;wy+=p.s*cs;nvec++;}
 });
 let d=null;
 const vx=nvec?wx:sx,vy=nvec?wy:sy;
 if((nvec||nd)&&(vx*vx+vy*vy)>1e-8){d=Math.atan2(vx,vy)*180/Math.PI;if(d<0)d+=360;}
 else if(nd&&(sx*sx+sy*sy)>1e-8){d=Math.atan2(sx,sy)*180/Math.PI;if(d<0)d+=360;}
 const s=ns?sSum/ns:null,tf=nt?tfSum/nt:null;
 return {s,g,d,chill:windChillF(tf,s)};
}
function hourX(kind,t,rg){
 rg=rg||range();
 const end=t+HOUR;
 if(kind==='measured')return xOf((t+Math.min(end,rg.now))/2,rg);
 return xOf((Math.max(t,rg.now)+end)/2,rg);
}
function buildRows(rg){
 const out=[],seen=new Set(),obs=obsPts||[];
 if(obs.length){
  for(let t=Math.floor(rg.t0/HOUR)*HOUR;t<=Math.floor(rg.now/HOUR)*HOUR;t+=HOUR){
   const samples=[];
   for(let i=0;i<obs.length;i++){const p=obs[i];if(p.t>=t&&p.t<t+HOUR&&p.t>=rg.t0-1000&&p.t<=rg.now+1000)samples.push(p);}
   if(!samples.length)continue;
   const a=aggregate(samples);
   if(a.s==null&&a.g==null)continue;
   out.push({t,kind:'measured',s:a.s,g:a.g,d:a.d,chill:a.chill,x:hourX('measured',t,rg)});
  }
 }
 (fcPts||[]).forEach(p=>{
  const t=Math.floor(p.t/HOUR)*HOUR,key=t+'|f';
  if(t+HOUR<=rg.now||t>rg.t1+1000||seen.has(key))return;
  if(p.s==null&&p.g==null&&p.d==null)return;
  seen.add(key);
  const chill=p.chill==null||!isFinite(+p.chill)?null:Math.round(+p.chill);
  out.push({t,kind:'forecast',s:p.s,g:p.g,d:p.d,chill,x:hourX('forecast',t,rg)});
 });
 out.sort((a,b)=>a.t-b.t||(a.kind==='measured'?-1:1));
 let nowRow=null;
 out.forEach(r=>{if(r.t<=rg.now&&rg.now<r.t+HOUR&&(!nowRow||r.kind==='forecast'))nowRow=r;});
 if(nowRow)nowRow.now=true;
 return out;
}
function arrowSvg(deg){
 const rot=((+deg+180)%360+360)%360;
 return `<svg class="darr" viewBox="-8 -8 16 16" aria-hidden="true"><g transform="rotate(${rot.toFixed(0)})"><path d="M0,-6.2 L3.15,2.8 L0,.9 L-3.15,2.8 Z" fill="currentColor"/></g></svg>`;
}
function hourLabel(t){const hh=hhOf(t);return wdOf(t)+' '+(hh%12||12)+(hh<12?' AM':' PM');}
function degTxt(v){const n=Math.round(v);return (n<0?'−'+Math.abs(n):String(n))+'°';}
function numTxt(v){return ok(v)?String(Math.round(v)):'--';}
function readoutHtml(row){
 const dir=row.d==null?'':arrowSvg(row.d)+`<span>${fromName(row.d)}</span>`;
 const chill=ok(row.chill)?`<span>·</span><span>chill ${degTxt(row.chill)}</span>`:'';
 let fc='';
 if(row.kind==='measured'&&window.WFForecastAt){
  const f=WFForecastAt(row.t);
  if(f&&(ok(f.ws)||ok(f.wg)))fc=`<span>·</span><span class="k">forecast ${numTxt(f.ws)} g ${numTxt(f.wg)}</span>`;
 }
 return `<div><span>${hourLabel(row.t)}</span> <span class="k">${row.kind}</span></div><div class="v"><span>${numTxt(row.s)} mph</span><span>·</span><span>gust ${numTxt(row.g)}</span>${fc}${dir?`<span>·</span>${dir}`:''}${chill}</div>`;
}
function tableHtml(rows){
 const fcHours=new Set(rows.filter(r=>r.kind==='forecast').map(r=>r.t));
 // One row per hour: the open hour is the forecast row. Earlier hours stay measured.
 rows=rows.filter(r=>!(r.kind==='measured'&&fcHours.has(r.t)));
 let s='<table><colgroup><col style="width:34%"><col style="width:14%"><col style="width:14%"><col style="width:22%"><col style="width:16%"></colgroup><thead><tr><th scope="col">Time</th><th scope="col">mph</th><th scope="col">Gust</th><th scope="col">Dir</th><th scope="col">Chill</th></tr></thead><tbody>';
 rows.forEach(r=>{
  const cls=((r.kind==='measured'?'meas ':'')+(r.now?'now':'')).trim();
  const dir=r.d==null?'--':arrowSvg(r.d)+`<span>${fromName(r.d)}</span>`;
  s+=`<tr class="${cls}"${r.now?' aria-current="true"':''}><td><span class="sr">${r.kind}</span>${hourLabel(r.t)}${r.now?' <span class="ntag">now</span>':''}</td><td>${numTxt(r.s)}</td><td>${numTxt(r.g)}</td><td><span class="wd">${dir}</span></td><td>${ok(r.chill)?degTxt(r.chill):'--'}</td></tr>`;
 });
 return s+'</tbody></table>';
}
function syncHourUi(rows){
 const tog=$('whourtog'),box=$('whours');if(!tog||!box)return;
 if(!rows.length){tog.hidden=true;box.hidden=true;box.innerHTML='';return;}
 tog.hidden=false;
 const st=box.scrollTop,open=tog.getAttribute('aria-expanded')==='true';
 box.innerHTML=tableHtml(rows);box.hidden=!open;if(open)box.scrollTop=st;
}
let hourRows=[],inspectKey=null,inspectX=null,gesture=null,touchAt=0;
function tempRows(){return window.WFTempHourRows||[];}
function hideBadge(crossId,readId){const c=$(crossId),rd=$(readId);if(c)c.hidden=true;if(rd)rd.hidden=true;}
function hideInspect(){inspectKey=null;inspectX=null;hideBadge('wcross','wread');hideBadge('tcross','tread');const pc=$('pcross');if(pc)pc.hidden=true;}
function pickRow(rows,vbX,rg){
 if(!rows||!rows.length)return null;
 rg=rg||range();
 const side=vbX<xOf(rg.now,rg)?'measured':'forecast';
 let pool=rows.filter(r=>r.kind===side);if(!pool.length)pool=rows;
 let best=pool[0],bd=Math.abs(pool[0].x-vbX);
 pool.forEach(r=>{const d=Math.abs(r.x-vbX);if(d<bd){best=r;bd=d;}});
 return best;
}
function rowForHour(rows,t,kind){
 if(!rows||!rows.length)return null;
 return rows.find(r=>r.t===t&&r.kind===kind)||rows.find(r=>r.t===t)||null;
}
function placeCross(plotId,crossId,vbX,kind){
 const plot=$(plotId),cross=$(crossId);if(!plot||!cross)return;
 const pr=plot.getBoundingClientRect();if(pr.width<10)return;
 cross.hidden=false;cross.style.left=((vbX/W)*pr.width)+'px';cross.classList.toggle('meas',kind==='measured');
}
function showRead(readId,html){
 const read=$(readId);if(!read)return;
 if(!html){read.hidden=true;read.innerHTML='';return;}
 read.hidden=false;read.innerHTML=html;
}
function showShared(t,kind,vbX){
 inspectKey=t+'|'+kind;inspectX=vbX;
 const wrow=rowForHour(hourRows,t,kind)||pickRow(hourRows,vbX);
 const trow=rowForHour(tempRows(),t,kind)||pickRow(tempRows(),vbX);
 placeCross('wplot','wcross',vbX,kind);
 placeCross('tplot','tcross',vbX,kind);
 placeCross('pplot','pcross',vbX,kind);
 showRead('wread',wrow?readoutHtml(wrow):'');
 showRead('tread',trow&&window.WFTempReadoutHtml?WFTempReadoutHtml(trow):'');
}
function restoreInspect(){
 if(!inspectKey)return;
 const cut=inspectKey.lastIndexOf('|'),t=+inspectKey.slice(0,cut),kind=inspectKey.slice(cut+1);
 if(!isFinite(t)){hideInspect();return;}
 const rg=range(),row=rowForHour(hourRows,t,kind)||rowForHour(tempRows(),t,kind);
 const side=kind==='measured'||t+HOUR<=rg.now?'measured':'forecast';
 showShared(t,kind,row?row.x:hourX(side,t,rg));
}
function showAtPlot(plot,clientX){
 if(!plot)return;
 const r=plot.getBoundingClientRect();if(r.width<10)return;
 const rel=Math.min(1,Math.max(0,(clientX-r.left)/r.width)),vbX=rel*W;
 const rows=plot.id==='tplot'||plot.id==='pplot'?tempRows():hourRows;
 const row=pickRow(rows.length?rows:(hourRows.length?hourRows:tempRows()),vbX);
 if(row)showShared(row.t,row.kind,row.x);
}
function linePx(vbX,plotWidth){return (vbX/W)*plotWidth;}
window.WFScrub={hourX,pickRow,rowForHour,showAtPlot,showShared,hide:hideInspect,restore:restoreInspect,linePx,hourLabel,
 get inspectKey(){return inspectKey;},get inspectX(){return inspectX;}};
// Arrows point downwind. The letter under each arrow is the direction the wind comes from.
function dirRibbon(obs,fc,rg,x){
 // Chips are ~14px wide, so arrows stay at least minGap apart. A letter is drawn only when it clears the previous one.
 const minGap=18,maxGap=rg.mode==='48h'?50:36;
 const xm=t=>x(Math.min(t,rg.now)),xf=t=>x(Math.max(t,rg.now));
 const raw=hourDirs(obs,rg.t0,rg.now).map(p=>({p,xx:xm(p.t)}))
  .concat((fc||[]).filter(p=>ok(p.d)&&p.t>=rg.now-HOUR&&p.t<=rg.t1+HOUR).map(p=>({p,xx:xf(p.t)})));
 raw.sort((a,b)=>a.xx-b.xx||a.p.t-b.p.t);
 const kept=[];
 raw.forEach(it=>{
  if(it.xx<L+10||it.xx>W-R-10)return;
  const name=fromName(it.p.d);
  if(!kept.length){kept.push(it);return;}
  const prev=kept[kept.length-1],gap=it.xx-prev.xx;
  if(gap<minGap)return;
  if(name===fromName(prev.p.d)&&gap<maxGap)return;
  kept.push(it);
 });
 if(!kept.length)return '';
 const xn=x(rg.now);
 let s=`<rect x="0" y="${H}" width="${W}" height="${DR}" fill="rgba(255,255,255,0.04)"/>`;
 s+=`<text x="2" y="${H+27}" fill="#ffffff99" font-size="7.5" font-weight="600" text-anchor="start">from</text>`;
 s+=`<line x1="${xn.toFixed(1)}" x2="${xn.toFixed(1)}" y1="${H}" y2="${H+DR-1}" stroke="#f4f8ff" stroke-width="1.15" stroke-dasharray="3 2.5"/>`;
 let lastLabX=22;
 kept.forEach(it=>{
  const name=fromName(it.p.d),to=fromName(it.p.d+180),rot=((it.p.d+180)%360+360)%360;
  const spd=ok(it.p.g)?it.p.g:ok(it.p.s)?it.p.s:0;
  const col=spd>=58?'#ff6b6b':spd>=45?'#ff9f43':spd>=30?'#ffd166':'#f4f8ff';
  const whenTxt=new Date(it.p.t).toLocaleString('en-US',{timeZone:TZ,weekday:'short',hour:'numeric'});
  s+=`<g transform="translate(${it.xx.toFixed(1)},${H+12})"><title>From ${name}, blowing toward ${to} · ${whenTxt}. Arrow points downwind.</title><circle r="6.6" fill="#0b3d5c"/><g transform="rotate(${rot.toFixed(0)})"><path d="M0,-5.6 L3.05,2.9 L0,1.05 L-3.05,2.9 Z" fill="${col}"/></g></g>`;
  const labW=name.length*6.4+2;
  const anc=it.xx<L+16?'start':it.xx>W-R-16?'end':'middle';
  const x0=anc==='start'?it.xx:anc==='end'?it.xx-labW:it.xx-labW/2;
  const onNow=x0<xn+2&&x0+labW>xn-2;
  if(!onNow&&x0>=lastLabX+3){
   s+=`<text x="${it.xx.toFixed(1)}" y="${H+28}" fill="${col}" font-size="8" font-weight="700" text-anchor="${anc}">${name}</text>`;
   lastLabX=x0+labW;
  }
 });
 return s;
}

// Shared time axis for the temperature and wind charts (and anything else still on it).
// Week view is piecewise: the last 24 h (PAST of the width) is stretched
// about 3× versus the following forecast days, so a phone can still show
// the measured trace and the week on one line. 48 h view is linear, 24 h
// either side of now, so "now" sits at the middle of the plot.
// Both charts use this same domain and x(t). Fixed gutters, wide enough
// for the widest tick ("100" on the left, "100%" on the right) so the
// charts share one plot box and the dashed now line lines up vertically.
const W=400,H=196,T=16,B=40,L=38,R=46,PAST=0.38;
let mode='week',fcEnd=0,synced=0;
try{const s=localStorage.getItem('wfw-span');if(s==='48h'||s==='week')mode=s;}catch(e){}
function syncNow(){synced=Math.floor(Date.now()/60000)*60000;return synced;}
function setForecastEnd(t){if(t>0&&isFinite(t)){fcEnd=t;syncChrome();}}
function range(){
 const now=synced||syncNow();
 if(mode==='48h')return{t0:now-24*HOUR,t1:now+24*HOUR,now,mode};
 const t1=fcEnd>now+36*HOUR?fcEnd:now+7*DAY;
 return{t0:now-24*HOUR,t1,now,mode};
}
function windRange(){return range();}
function stretch(rg){
 rg=rg||range();if(rg.mode!=='week')return 1;
 const pastH=(rg.now-rg.t0)/HOUR,futH=(rg.t1-rg.now)/HOUR,linear=pastH/(pastH+futH);
 return linear>0?PAST/linear:1;
}
function xOf(t,rg){
 const plot=W-L-R;
 if(rg.mode==='48h'){const u=(t-rg.t0)/(rg.t1-rg.t0||1);return L+Math.min(1,Math.max(0,u))*plot;}
 if(t<=rg.now){const u=(t-rg.t0)/(rg.now-rg.t0||1);return L+Math.min(1,Math.max(0,u))*plot*PAST;}
 const u=(t-rg.now)/(rg.t1-rg.now||1);return L+plot*PAST+Math.min(1,Math.max(0,u))*plot*(1-PAST);
}
function pill(x,y,t,fill,fs){
 const w=String(t).length*fs*0.62+8,h=fs+5,top=Math.max(1,y-fs*0.82-2);
 let x0=x-w/2;x0=Math.max(1,Math.min(x0,W-w-1));
 return `<rect x="${x0.toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="3.5" fill="#0b3d5c" fill-opacity=".92"/><text x="${(x0+w/2).toFixed(1)}" y="${(top+fs+0.6).toFixed(1)}" fill="${fill}" font-size="${fs}" font-weight="700" text-anchor="middle">${t}</text>`;
}
function ticks(rg){
 const out=[];let t=Math.ceil(rg.t0/HOUR)*HOUR;
 for(;t<=rg.t1+1000;t+=HOUR)out.push({t,hh:hhOf(t)});
 return out;
}
function back(rg){
 const xn=xOf(rg.now,rg),yb=H-B;
 return `<rect class="plotbox" x="${L}" y="${T}" width="${W-L-R}" height="${yb-T}" fill="none"/>`+
  `<line class="plotL" x1="${L}" x2="${L}" y1="0" y2="${H}" stroke="#fff" stroke-opacity="0" stroke-width="1"/>`+
  `<line class="plotR" x1="${W-R}" x2="${W-R}" y1="0" y2="${H}" stroke="#fff" stroke-opacity="0" stroke-width="1"/>`+
  `<rect class="pastshade" x="${L}" y="${T}" width="${(xn-L).toFixed(1)}" height="${yb-T}" fill="rgba(255,255,255,0.10)"/>`;
}
function grid(rg){
 const yb=H-B,xn=xOf(rg.now,rg);let s='';
 ticks(rg).forEach(tk=>{
  const xx=xOf(tk.t,rg);if(xx<L-1||xx>W-R+1||Math.abs(xx-xn)<3)return;
  const midnight=tk.hh===0,show=rg.mode==='48h'?tk.hh%6===0:tk.t<rg.now?tk.hh%6===0:midnight||tk.hh===12;
  if(!show)return;
  s+=`<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${T}" y2="${yb}" stroke="${midnight?'#ffffff55':'#ffffff1c'}" ${midnight?'stroke-dasharray="2 3"':''}/>`;
 });
 return s;
}
function front(rg){
 const yb=H-B,xn=xOf(rg.now,rg);let s='';
 s+=`<line x1="${L}" x2="${xn.toFixed(1)}" y1="${yb}" y2="${yb}" stroke="#9fd3ff" stroke-width="2.2"/>`;
 s+=`<line x1="${xn.toFixed(1)}" x2="${W-R}" y1="${yb}" y2="${yb}" stroke="#ffffff3a" stroke-width="1"/>`;
 s+=`<line class="nowline" x1="${xn.toFixed(1)}" x2="${xn.toFixed(1)}" y1="2" y2="${yb}" stroke="#f4f8ff" stroke-width="1.25" stroke-dasharray="3 2.5"/>`;
 s+=pill(xn,11,'now','#fff',8);
 // scale factor sits in the empty tick slot under "now", not on the data
 if(rg.mode==='week')s+=pill(xn,yb+14,Math.round(stretch(rg))+'×','#fff',8);
 // time labels — skip any that would collide, and anything sitting on "now"
 let last=-1e9;
 const labs=[],gap=26,nowClear=18,edge=14;
 ticks(rg).forEach(tk=>{
  const inPast=tk.t<rg.now-HOUR/2;
  let text=null;
  if(rg.mode==='48h'){if(tk.hh%6===0)text=tk.hh===0?wdOf(tk.t):clk(tk.hh);}
  else if(inPast){if(tk.hh%6===0)text=tk.hh===0?wdOf(tk.t):clk(tk.hh);}
  else if(tk.hh===0)text=wdOf(tk.t);
  if(!text)return;
  const xx=xOf(tk.t,rg);
  if(xx<L+edge||xx>W-R-edge||Math.abs(xx-xn)<nowClear||xx-last<gap)return;
  last=xx;labs.push({xx,text,strong:tk.hh===0});
 });
 // left edge: name the start of the axis when the first tick is inset
 if(!labs.length||labs[0].xx-L>36){
  const hh=hhOf(rg.t0);
  labs.unshift({xx:L+2,text:hh===0?wdOf(rg.t0):clk(hh),strong:false,edge:true});
 }
 labs.forEach(lb=>{
  const anc=lb.edge?'start':lb.xx>W-R-20?'end':'middle';
  s+=`<text x="${lb.xx.toFixed(1)}" y="${yb+13}" fill="${lb.strong?'#fff':'#ffffffaa'}" font-size="9" font-weight="${lb.strong?700:500}" text-anchor="${anc}">${lb.text}</text>`;
 });
 const pc=L+(xn-L)/2,fc=xn+(W-R-xn)/2;
 s+=`<text x="${pc.toFixed(1)}" y="${H-8}" fill="#9fd3ff" font-size="8.5" font-weight="600" text-anchor="middle">measured</text>`;
 s+=`<text x="${fc.toFixed(1)}" y="${H-8}" fill="#ffffffc4" font-size="8.5" font-weight="600" text-anchor="middle">forecast</text>`;
 return s;
}
window.WFAxis={W,H,T,B,L,R,padL:L,padR:R,get mode(){return mode;},syncNow,setForecastEnd,setMode,range,windRange,x:xOf,hourX,back,grid,front,stretch,pill};

function syncChrome(){
 document.querySelectorAll('#spant button, #wspant button').forEach(b=>{
  const on=b.dataset.span===mode;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');
 });
 const note=$('scalenote');if(!note)return;
 if(mode==='48h')note.textContent='Close-up, one even scale: 24 hours ago through 24 hours ahead. The dashed line is now.';
 else note.textContent='Shaded 24 h is stretched about '+Math.round(stretch())+'×; the dashed line is now.';
}
function setMode(m){
 if(m!=='48h'&&m!=='week')return;
 mode=m;try{localStorage.setItem('wfw-span',mode);}catch(e){}
 syncNow();syncChrome();
 window.redrawForecastChart&&window.redrawForecastChart();
 drawWind();
 window.renderNext12&&window.renderNext12();
 const box=$('whours'),tog=$('whourtog');
 if(!box||!tog||tog.getAttribute('aria-expanded')!=='true')return;
 const now=box.querySelector('tr.now');if(!now)return;
 const top=now.getBoundingClientRect().top-box.getBoundingClientRect().top+box.scrollTop;
 box.scrollTop=Math.max(0,top-box.clientHeight/2+now.offsetHeight/2);
}

let obsPts=null,fcPts=null,obsError='';
function windHint(rg){
 const hours=window.WFForecastHours?WFForecastHours(rg.t0,rg.now):[],se=[],ge=[];
 hours.forEach(h=>{
  if(h.t+HOUR>rg.now)return;
  const samples=(obsPts||[]).filter(p=>p.t>=h.t&&p.t<h.t+HOUR);
  const ss=samples.filter(p=>ok(p.s)),gs=samples.filter(p=>ok(p.g));
  if(ok(h.ws)&&ss.length>=4)se.push(Math.abs(h.ws-ss.reduce((a,p)=>a+p.s,0)/ss.length));
  if(ok(h.wg)&&gs.length>=4)ge.push(Math.abs(h.wg-Math.max(...gs.map(p=>p.g))));
 });
 const parts=[];
 if(se.length>=3)parts.push(Math.round(se.reduce((a,b)=>a+b,0)/se.length)+' mph');
 if(ge.length>=3)parts.push('gusts '+Math.round(ge.reduce((a,b)=>a+b,0)/ge.length)+' mph');
 if(!parts.length)return '';
 return 'Avg miss '+parts.join(' · ');
}
function windNotes(){
 const el=$('werr');if(!el)return;const parts=[];
 if(obsError)parts.push(obsError);
 if(fcPts&&fcPts.length&&!fcPts.some(p=>ok(p.g)))parts.push('Gust forecast unavailable; showing sustained speed only.');
 el.textContent=parts.join(' ');
}
function boxesOverlap(a,b){return a.x0<b.x0+b.w+4&&a.x0+a.w+4>b.x0&&a.top<b.top+b.h+3&&a.top+a.h+3>b.top;}
function drawWind(){
 const el=$('wchart');if(!el)return;
 if(!obsPts&&!fcPts){if(obsError)el.innerHTML='<div class="nod">No wind data available</div>';syncHourUi([]);return;}
 const rg=range(),x=t=>xOf(t,rg),yb=H-B;
 const obs=(obsPts||[]).filter(p=>p.t>=rg.t0-HOUR&&p.t<=rg.now+6e4);
 const fc=(fcPts||[]).filter(p=>p.t>=rg.now-HOUR&&p.t<=rg.t1+HOUR);
 // Archived hours are the forecast as issued; the live forecast covers the open hour and ahead.
 const track=new Map();
 (window.WFForecastHours?WFForecastHours(rg.t0,rg.t1+HOUR):[]).forEach(h=>{
  if(!ok(h.ws)&&!ok(h.wg))return;
  track.set(Math.floor(h.t/HOUR)*HOUR,{t:Math.floor(h.t/HOUR)*HOUR,s:ok(h.ws)?h.ws:null,g:ok(h.wg)?h.wg:null});
 });
 fc.forEach(p=>{const t=Math.floor(p.t/HOUR)*HOUR;const prev=track.get(t)||{t,s:null,g:null};
  track.set(t,{t,s:ok(p.s)?p.s:prev.s,g:ok(p.g)?p.g:prev.g});});
 const fcAll=[...track.values()].filter(p=>p.t>=rg.t0-1000&&p.t<=rg.t1+HOUR).sort((a,b)=>a.t-b.t);
 const all=obs.concat(fcAll);
 if(!all.some(p=>ok(p.s)||ok(p.g))){el.innerHTML='<div class="nod">No wind data available</div>';windNotes();syncHourUi([]);return;}
 const mxv=Math.max(0,...all.map(p=>Math.max(ok(p.s)?p.s:0,ok(p.g)?p.g:0)));
 const mx=Math.max(50,Math.ceil((mxv+4)/10)*10);
 const y=v=>T+(mx-v)*(yb-T)/mx;
 const xm=t=>x(Math.min(t,rg.now)),xf=t=>x(Math.max(t,rg.now)),xF=t=>t+HOUR<=rg.now?x(t):xf(t);
 let s=back(rg);
 const step=mx>60?20:10;
 for(let v=0;v<=mx;v+=step)s+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="#ffffff22"/><text x="${L-4}" y="${y(v)+3}" fill="#ffffffaa" font-size="9" text-anchor="end">${v}</text><text x="${W-R+3}" y="${y(v)+3}" fill="#ffffff77" font-size="8">${Math.round(v*0.44704)}</text>`;
 s+=`<text x="${L-4}" y="11" fill="#ffffffaa" font-size="8" text-anchor="end">mph</text><text x="${W-R+3}" y="11" fill="#ffffff77" font-size="8">m/s</text>`;
 s+=grid(rg);
 let pkObs=null,pkFc=null;
 obs.forEach(p=>{if(p.t>=rg.t0&&p.t<=rg.now+6e4&&ok(p.g)&&(!pkObs||p.g>pkObs.g))pkObs=p;});
 fc.forEach(p=>{if(p.t>=rg.now-6e4&&p.t<=rg.t1+1000&&ok(p.g)&&(!pkFc||p.g>pkFc.g))pkFc=p;});
 // band names stacked in the top-right corner, clear of the trace and of peak pills
 BANDS.forEach(b=>{const top=Math.min(b.hi,mx);if(b.lo>=mx)return;
  s+=`<rect x="${L}" y="${y(top)}" width="${W-L-R}" height="${y(b.lo)-y(top)}" fill="${b.fill}"/>`;
 });
 const poly=(pts,xfn,key,attrs)=>{let seg=[],out='';const fl=()=>{if(seg.length>1)out+=`<polyline points="${seg.join(' ')}" fill="none" ${attrs}/>`;seg=[];};
  pts.forEach(p=>{if(!ok(p[key]))fl();else seg.push(`${xfn(p.t).toFixed(1)},${y(p[key]).toFixed(1)}`);});fl();return out;};
 // measured gust, solid, colored by speed
 for(let i=1;i<obs.length;i++){const p=obs[i-1],q=obs[i];if(!ok(p.g)||!ok(q.g))continue;
  s+=`<line x1="${xm(p.t).toFixed(1)}" y1="${y(p.g).toFixed(1)}" x2="${xm(q.t).toFixed(1)}" y2="${y(q.g).toFixed(1)}" stroke="${gcol(Math.max(p.g,q.g))}" stroke-width="1.5" stroke-linecap="round"/>`;}
 s+=poly(obs,xm,'s','stroke="#6ee7b7" stroke-width="2.05" stroke-linejoin="round" stroke-linecap="round"');
 // dark edge under the past forecast only, so a close dashed line still reads on the solid trace
 const pastFc=fcAll.filter((p,i)=>p.t+HOUR<=rg.now||(fcAll[i-1]&&fcAll[i-1].t+HOUR<=rg.now));
 s+=poly(pastFc,xF,'g','stroke="#041e30" stroke-width="3.6" stroke-opacity=".95" stroke-dasharray="5 3" stroke-linejoin="round" stroke-linecap="round"');
 s+=poly(pastFc,xF,'s','stroke="#041e30" stroke-width="3.8" stroke-opacity=".95" stroke-dasharray="5 3.5" stroke-linejoin="round" stroke-linecap="round"');
 // forecast gust as color runs so the dash pattern can show across hours
 let run=[],col=null;const flush=()=>{if(run.length>1)s+=`<polyline points="${run.join(' ')}" fill="none" stroke="${col}" stroke-width="1.55" stroke-opacity=".9" stroke-dasharray="5 3" stroke-linejoin="round" stroke-linecap="round"/>`;run=[];};
 fcAll.forEach(p=>{if(!ok(p.g)){flush();col=null;return;}const c=gcol(p.g),pt=`${xF(p.t).toFixed(1)},${y(p.g).toFixed(1)}`;
  if(c!==col){if(run.length){run.push(pt);flush();}col=c;run=[pt];}else run.push(pt);});flush();
 s+=poly(fcAll,xF,'s','stroke="#6ee7b7" stroke-width="1.8" stroke-opacity=".8" stroke-dasharray="5 3.5" stroke-linejoin="round" stroke-linecap="round"');
 const xn=x(rg.now);
 const placed=[];
 const traces=traceSegs(obs,xm,'g').concat(traceSegs(obs,xm,'s'),traceSegs(fcAll,xF,'g'),traceSegs(fcAll,xF,'s'));
 // band names stay off the traces and off the dashed now line
 let ly=T+11;
 const crossesNow=box=>box.x0<xn+3&&box.x0+box.w>xn-3;
 for(let i=BANDS.length-1;i>=0;i--){const b=BANDS[i];if(b.lo>=mx)continue;
  const fs=8,th=fs+3;
  const candidates=[b.name+' '+b.lbl,b.name+' '+b.lo+'+'];
  let spot=null,text=candidates[0];
  for(const cand of candidates){
   const tw=cand.length*fs*0.56+2;
   for(let ybse=ly;ybse<yb-6&&!spot;ybse+=4){
    for(let xEnd=W-R-3;xEnd>L+tw+6&&!spot;xEnd-=8){
     const box={x0:xEnd-tw,top:ybse-fs-1,w:tw,h:th};
     if(box.top<T||crossesNow(box)||placed.some(p=>boxesOverlap(p,box))||coversLine(box,-1e4,-1e4))continue;
     spot={xEnd,ybse,box};text=cand;
    }
   }
   if(spot)break;
  }
  if(!spot)continue;
  s+=`<text x="${spot.xEnd}" y="${spot.ybse}" fill="${b.c}" font-size="${fs}" font-weight="600" text-anchor="end">${text}</text>`;
  placed.push(spot.box);ly=spot.ybse+12;}
 s+=front(rg);
 function traceSegs(pts,xfn,key){const out=[];let prev=null;
  pts.forEach(p=>{if(!ok(p[key])){prev=null;return;}const q={x:xfn(p.t),y:y(p[key])};if(prev)out.push([prev.x,prev.y,q.x,q.y]);prev=q;});
  return out;}
 function segHits(x1,y1,x2,y2,Lft,Tp,Rt,Bt){
  const inside=(x,y)=>x>=Lft&&x<=Rt&&y>=Tp&&y<=Bt;
  if(inside(x1,y1)||inside(x2,y2))return true;
  function cross(ax,ay,bx,by,cx,cy,dx,dy){
   const d=(bx-ax)*(dy-cy)-(by-ay)*(dx-cx);if(Math.abs(d)<1e-9)return false;
   const t=((cx-ax)*(dy-cy)-(cy-ay)*(dx-cx))/d,u=((cx-ax)*(by-ay)-(cy-ay)*(bx-ax))/d;
   return t>=0&&t<=1&&u>=0&&u<=1;}
  return cross(x1,y1,x2,y2,Lft,Tp,Rt,Tp)||cross(x1,y1,x2,y2,Rt,Tp,Rt,Bt)||cross(x1,y1,x2,y2,Rt,Bt,Lft,Bt)||cross(x1,y1,x2,y2,Lft,Bt,Lft,Tp);
 }
 function coversLine(box,px,py){
  const pad=3.5,Lft=box.x0-pad,Rt=box.x0+box.w+pad,Tp=box.top-pad,Bt=box.top+box.h+pad;
  if(px>=Lft&&px<=Rt&&py>=Tp&&py<=Bt)return true;
  for(let i=0;i<traces.length;i++){const g=traces[i];if(segHits(g[0],g[1],g[2],g[3],Lft,Tp,Rt,Bt))return true;}
  return false;
 }
 function placeBox(w,h,px,py){
  let best=null,bestD=1e9;
  const xLo=L+2,xHi=W-R-2-w,yLo=T+1,yHi=yb-2-h;
  if(xHi<xLo||yHi<yLo)return null;
  for(let top=yLo;top<=yHi;top+=5){
   for(let x0=xLo;x0<=xHi;x0+=5){
    const box={x0,top,w,h};
    if(box.x0<xn+3&&box.x0+box.w>xn-3)continue;
    if(placed.some(b=>boxesOverlap(b,box))||coversLine(box,px,py))continue;
    const cx=x0+w/2,cy=top+h/2;
    let d=Math.hypot(cx-px,cy-py);
    if((px<xn)!==(cx<xn))d+=64;
    if(cy>py)d+=16;
    if(d<bestD){bestD=d;best={x0,top};}
   }
  }
  return best;
 }
 function addPeak(p,kind,xfn){if(!p)return;
  const mph=Math.round(p.g),px=xfn(p.t),py=y(p.g),col=gcol(p.g);
  const sets=[
   [`Peak ${mph} mph (${Math.round(p.g*0.44704)} m/s)`,`${when(p.t)} · ${kind}`],
   [`${mph} mph · ${kind}`,when(p.t).replace(/:\d\d/,'')],
   [`${mph} mph · ${kind}`]
  ];
  let lines=sets[0],spot=null,fs=8,lh=fs+4,w=0,h=0;
  for(const cand of sets){
   fs=cand.length>1?8:9;lh=fs+4;
   w=Math.max(...cand.map(t=>t.length))*fs*0.54+14;h=cand.length*lh+4;
   spot=placeBox(w,h,px,py);
   if(spot){lines=cand;break;}
  }
  s+=`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.3" fill="#0b3d5c" stroke="${col}" stroke-width="1.6"/>`;
  if(!spot)return;
  const {x0,top}=spot;
  s+=`<rect x="${x0.toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="3.5" fill="#0b3d5c" fill-opacity=".93"/>`;
  lines.forEach((t,i)=>{s+=`<text x="${(x0+w/2).toFixed(1)}" y="${(top+fs+2+i*lh).toFixed(1)}" fill="${col}" font-size="${fs}" font-weight="700" text-anchor="middle">${t}</text>`;});
  placed.push({x0,top,w,h});
 }
 addPeak(pkObs,'measured',xm);
 addPeak(pkFc,'forecast',xf);
 const ribbon=dirRibbon(obs,fc,rg,x);
 const aria=(rg.mode==='48h'?'Wind from 24 hours ago through 24 hours ahead.':'Wind on a shared clock from 24 hours ago to the end of the forecast.')+' Solid lines are WFMB measurements. Dashed lines are the NWS forecast, including earlier hours kept on this device. Arrows point downwind and the letter under each one is where the wind comes from.'
  +(pkObs?` Measured peak ${Math.round(pkObs.g)} mph.`:'')+(pkFc?` Forecast peak ${Math.round(pkFc.g)} mph.`:'');
 const hint=windHint(rg);
 el.innerHTML=`<div class="wplot" id="wplot"><svg class="axis" viewBox="0 0 ${W} ${H+(ribbon?DR:0)}" preserveAspectRatio="xMinYMin meet" role="img" aria-label="${aria}">${s}${ribbon}</svg><div class="wcross" id="wcross" hidden></div></div><div class="wread" id="wread" aria-live="polite" hidden></div><div class="lg"><span><i class="ws"></i>Speed</span><span><i class="wg"></i>Gust</span><span><i class="fd"></i>Dashed = forecast</span><span><i class="bw"></i>Watch 30+</span><span><i class="ba"></i>Advisory 45+</span><span><i class="bx"></i>Warning 58+</span><span>Arrow points downwind</span></div>${hint?`<p class="whint">${hint}</p>`:''}<p class="whint">Drag sideways or hover for an hour.</p>`;
 hourRows=buildRows(rg);
 syncHourUi(hourRows);
 if(inspectKey)restoreInspect();
 windNotes();
}
window.redrawWind=drawWind;

const MS=v=>v*2.23694;
async function measured(){
 try{
  const start=new Date(Date.now()-25*HOUR).toISOString().replace('Z','');
  const r=await fetch('https://api.nysmesonet.org/data/dynserv/timeseries2',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({dataset:'nysm',variables:['wspd_sonic','wmax_sonic','wdir_sonic','tair','snow_depth'],start,end:'latest',stations:['wfmb']})});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const j=(await r.json()).response,tm=j.coords.time.data,dv=j.data_vars;
  const get=(k,i)=>{const v=dv[k]?.data?.[0]?.[i];if(v==null)return null;const sc=dv[k].attrs?.scale_factor??1;return v*sc;};
  const stamp=t=>Date.UTC(+t.slice(0,4),+t.slice(4,6)-1,+t.slice(6,8),+t.slice(9,11),+t.slice(11,13));
  obsPts=tm.map((t,i)=>{const sp=get('wspd_sonic',i),g=get('wmax_sonic',i),d=get('wdir_sonic',i),c=get('tair',i);
   return {t:stamp(t),s:sp==null?null:MS(sp),g:g==null?null:MS(g),d,tf:c==null?null:c*9/5+32};});
  // same 2 m tair series the Next 12 chart already uses, over the 24 h this request covers
  window.WFTempObs=tm.map((t,i)=>{const c=get('tair',i);return {t:stamp(t),v:c==null?null:c*9/5+32};}).filter(o=>ok(o.v));
  // snow_depth is meters after scale_factor (typically 0.01). Keep history in memory only.
  window.WFSnowDepthObs=tm.map((t,i)=>{const m=get('snow_depth',i);return {t:stamp(t),v:m==null||!isFinite(m)||m<0?null:m/0.0254};}).filter(o=>ok(o.v));
  if(window.WFSnowDepthNow==null&&window.WFSnowDepthObs.length)window.WFSnowDepthNow=window.WFSnowDepthObs[window.WFSnowDepthObs.length-1].v;
  obsError='';
 }catch(e){obsError='Measured wind unavailable ('+e.message+')';}
 syncNow();drawWind();window.redrawForecastChart&&window.redrawForecastChart();
}
window.loadWindObs=measured;

function badge(pts){const el=$('wbadge');if(!el)return;const now=Date.now()-HOUR;let pk=null;
 pts.forEach(p=>{if(p.t>=now&&p.t<=now+7*DAY&&ok(p.g)&&(!pk||p.g>pk.g))pk=p;});
 if(!pk||pk.g<30){el.className='';el.textContent='';el.hidden=true;return;}
 const mph=Math.round(pk.g),ms=Math.round(pk.g*0.44704),wh=new Date(pk.t).toLocaleString('en-US',{timeZone:TZ,weekday:'short',hour:'numeric'});
 el.hidden=false;if(pk.g>=45){el.className='wb '+(pk.g>=58?'red':'orange');el.textContent=`Wind advisory-level gusts: up to ${mph} mph (${ms} m/s) ${wh}`;}
 else{el.className='wb yellow small';el.textContent=`Gusty: up to ${mph} mph ${wh}`;}}
window.renderWindFc=function(hr){
 fcPts=(hr||[]).map(h=>{const m=String(h.windSpeed||'').match(/\d+/g);const sp=m?Math.max(...m.map(Number)):null;
  const chill=h.chill==null||!isFinite(+h.chill)?null:Math.round(+h.chill);
  return {t:Date.parse(h.startTime),s:sp,g:h.gust??null,d:DIRS[h.windDirection]??null,chill};}).filter(p=>isFinite(p.t));
 if(fcPts.length)setForecastEnd(fcPts[fcPts.length-1].t);
 badge(fcPts);drawWind();
};
document.addEventListener('click',e=>{const b=e.target.closest('#spant button, #wspant button');if(!b)return;setMode(b.dataset.span);});
function bindPlotHost(plotHost){
 if(!plotHost)return;
 plotHost.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='mouse')touchAt=Date.now();
  const plot=e.target.closest('.wplot');
  if(e.pointerType==='mouse'||!plot)return;
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,mode:null,plot};
 });
 plotHost.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse')touchAt=Date.now();
  if(e.pointerType==='mouse'){if(Date.now()-touchAt<900)return;const plot=e.target.closest('.wplot');if(plot)showAtPlot(plot,e.clientX);return;}
  if(!gesture||gesture.id!==e.pointerId)return;
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
  if(!gesture.mode){if(Math.hypot(dx,dy)<8)return;gesture.mode=Math.abs(dx)>=Math.abs(dy)?'x':'y';if(gesture.mode!=='x')return;}
  if(gesture.mode!=='x')return;
  const plot=gesture.plot;if(plot&&!plot.hasPointerCapture(e.pointerId)){try{plot.setPointerCapture(e.pointerId);}catch(err){}}
  e.preventDefault();showAtPlot(plot,e.clientX);
 },{passive:false});
 plotHost.addEventListener('pointerup',e=>{
  if(e.pointerType!=='mouse')touchAt=Date.now();
  if(e.pointerType==='mouse'||!gesture||gesture.id!==e.pointerId)return;
  if(gesture.mode==='x'||(gesture.mode!=='y'&&e.target.closest('.wplot')))showAtPlot(gesture.plot,e.clientX);
  gesture=null;
 });
 plotHost.addEventListener('pointercancel',e=>{if(gesture&&gesture.id===e.pointerId)gesture=null;});
 plotHost.addEventListener('pointerout',e=>{
  if(e.pointerType!=='mouse'||Date.now()-touchAt<900)return;
  const plot=plotHost.querySelector('.wplot'),rel=e.relatedTarget;
  if(plot&&(!rel||!plot.contains(rel)))hideInspect();
 });
}
bindPlotHost($('wchart'));
bindPlotHost($('chart'));
document.addEventListener('pointerdown',e=>{
 if(e.pointerType==='mouse')return;
 const plots=[$('wplot'),$('tplot'),$('pplot')].filter(Boolean);
 if(plots.length&&!plots.some(p=>p.contains(e.target)))hideInspect();
});
document.addEventListener('click',e=>{
 const b=e.target.closest('#whourtog');if(!b)return;
 const box=$('whours');if(!box)return;
 const open=b.getAttribute('aria-expanded')!=='true';
 b.setAttribute('aria-expanded',open?'true':'false');box.hidden=!open;if(!open)return;
 const now=box.querySelector('tr.now');if(!now)return;
 const top=now.getBoundingClientRect().top-box.getBoundingClientRect().top+box.scrollTop;
 box.scrollTop=Math.max(0,top-box.clientHeight/2+now.offsetHeight/2);
});
syncChrome();
setTimeout(measured,200);setInterval(measured,5*60*1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)measured();});
})();
