(function(){
const DEF={lat:44.3932,lon:-73.8588},TTL=30*60*1000,KEY='wfw-fc4',ARCH='wfw-fca',AKEY='wfw-al1',KEEP=48*36e5;
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function icon(s,night){s=(s||'').toLowerCase();
 if(/thunder/.test(s))return'⛈️';if(/snow|flurr|sleet|ice/.test(s))return'🌨️';
 if(/rain|shower|drizzle/.test(s))return/chance|slight|scattered|isolated/.test(s)?'🌦️':'🌧️';
 if(/fog|haze|mist/.test(s))return'🌫️';if(/wind|breez/.test(s)&&!/cloud/.test(s))return'💨';
 if(/mostly cloudy|cloudy|overcast/.test(s))return/partly|mostly sunny|mostly clear/.test(s)?'⛅':'☁️';
 if(/partly/.test(s))return night?'☁️':'⛅';return night?'🌙':'☀️';}
async function j(u){const r=await fetch(u,{headers:{Accept:'application/geo+json'}});if(!r.ok)throw new Error(r.status+' '+u.split('/').slice(-2).join('/'));return r.json();}
function dur(s){const m=/P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(s)||[];return((+m[1]||0)*24+(+m[2]||0)+(+m[3]||0)/60)*36e5;}
function gridHours(g,k){const o={};(g?.properties?.[k]?.values||[]).forEach(v=>{const[a,b]=v.validTime.split('/'),t0=Date.parse(a),n=Math.max(1,Math.round(dur(b)/36e5));
 for(let q=0;q<n;q++)o[t0+q*36e5]=v.value;});return o;}
const skyHours=g=>gridHours(g,'skyCover');
function toInches(v,uom){if(v==null||!isFinite(+v))return 0;const u=String(uom||'');if(/\bin\b|inch/.test(u)&&!/min/.test(u))return +v;return +v/25.4;}
function gridAmt(g,k){const layer=g?.properties?.[k],uom=layer?.uom;return (layer?.values||[]).map(v=>{
 const [a,b]=String(v.validTime||'').split('/'),t0=Date.parse(a),ms=dur(b||'PT1H');
 return {t0,t1:t0+ms,v:toInches(v.value,uom)};}).filter(x=>isFinite(x.t0)&&x.t1>x.t0);}
function sumAmt(iv,t0,t1){if(!iv||!iv.length||!(t1>t0))return 0;let s=0;
 for(const x of iv){const a=Math.max(x.t0,t0),b=Math.min(x.t1,t1);if(b>a)s+=x.v*(b-a)/(x.t1-x.t0);}
 return s;}
window.WFPrecipSum=function(fc,t0,t1){return{rain:sumAmt(fc?.qpfIv,t0,t1),snow:sumAmt(fc?.snowIv,t0,t1),ice:sumAmt(fc?.iceIv,t0,t1)};};
function fmtRain(inches){if(!(inches>=0.01))return'';return inches.toFixed(2)+'"';}
function fmtSnow(inches){if(!(inches>=0.05))return'';return (Math.round(inches*10)/10).toFixed(1)+'"';}
// Snow depth and QPF are different units. Block ratio is snowfall/QPF; leftover
// liquid is QPF minus snow/ratio so a snowy block does not also paint as rain.
function splitPrecip(qpf,snow){
 const q=Math.max(0,+qpf||0),s=Math.max(0,+snow||0);
 if(!(s>=0.05))return{rain:q,snow:0,ratio:null,qpf:q,snowAmt:s};
 if(!(q>0))return{rain:0,snow:s,ratio:null,qpf:q,snowAmt:s};
 const ratio=s/q;
 return{rain:Math.max(0,q-s/ratio),snow:s,ratio,qpf:q,snowAmt:s};
}
window.WFSplitPrecip=splitPrecip;
function precipHasAmt(p){return p&&((p.rain||0)>=0.01||(p.snow||0)>=0.05);}
function splitWindow(fc,t0,t1){
 if(!fc||!(t1>t0))return{rain:0,snow:0,qpf:0,snowAmt:0};
 const edges=[t0,t1];
 [...(fc.qpfIv||[]),...(fc.snowIv||[])].forEach(iv=>{
  if(!iv)return;
  if(iv.t0>t0&&iv.t0<t1)edges.push(iv.t0);
  if(iv.t1>t0&&iv.t1<t1)edges.push(iv.t1);
 });
 edges.sort((a,b)=>a-b);
 let rain=0,snow=0,qpf=0,snowAmt=0;
 for(let i=0;i<edges.length-1;i++){
  const a=edges[i],b=edges[i+1];if(!(b>a+1))continue;
  const amt=window.WFPrecipSum(fc,a,b),sp=splitPrecip(amt.rain,amt.snow);
  rain+=sp.rain;snow+=sp.snow;qpf+=amt.rain;snowAmt+=amt.snow;
 }
 return{rain,snow,qpf,snowAmt};
}
function precipBins(fc,rg){
 if(!fc||!rg)return[];
 // NWS QPF and snowfall arrive as multi-hour blocks. Draw those blocks so a
 // 6 h snowfall total stays readable; hourly slices would flatten the bars.
 const edges=[rg.now,rg.t1];
 [...(fc.qpfIv||[]),...(fc.snowIv||[])].forEach(iv=>{
  if(!iv||iv.t1<=rg.now||iv.t0>=rg.t1)return;
  edges.push(Math.max(rg.now,iv.t0),Math.min(rg.t1,iv.t1));
 });
 edges.sort((a,b)=>a-b);
 const out=[];
 for(let i=0;i<edges.length-1;i++){
  const a=edges[i],b=edges[i+1];if(!(b>a+1e3))continue;
  const sp=splitWindow(fc,a,b);
  out.push({t0:a,t1:b,rain:sp.rain,snow:sp.snow,qpf:sp.qpf,snowAmt:sp.snowAmt});
 }
 return out;
}
window.WFPrecipBins=precipBins;
function precipTotals(fc,t0,t1){
 const sp=splitWindow(fc,t0,t1);
 return{rain:sp.rain,snow:sp.snow};
}
window.WFPrecipTotals=precipTotals;
function snowMetersToInches(m){
 if(m==null||m===''||!isFinite(+m)||+m<0)return null;
 return +m/0.0254;
}
window.WFSnowMetersToInches=snowMetersToInches;
function snowDepthNow(){
 const n=window.WFSnowDepthNow;
 if(n!=null&&isFinite(+n)&&+n>=0)return +n;
 const obs=window.WFSnowDepthObs||[];
 for(let i=obs.length-1;i>=0;i--)if(obs[i]&&obs[i].v!=null&&isFinite(obs[i].v)&&obs[i].v>=0)return +obs[i].v;
 return null;
}
window.WFSnowDepthNowIn=snowDepthNow;
function snowDepthAtHour(t){
 const obs=window.WFSnowDepthObs||[];
 let inHour=null,before=null;
 for(const o of obs){
  if(!o||o.v==null||!isFinite(o.v)||o.v<0||!isFinite(o.t))continue;
  if(o.t>=t&&o.t<t+36e5)inHour=o.v;
  else if(o.t<t+36e5&&(before==null||o.t>before.t))before=o;
 }
 if(inHour!=null)return inHour;
 return before?before.v:null;
}
window.WFSnowDepthAtHour=snowDepthAtHour;
function fmtDepth(inches){
 const r=Math.round((+inches||0)*10)/10;
 return r.toFixed(1)+'"';
}
function precipTotalsLabel(fc,rg){
 if(!fc||!rg)return'';
 const tot=precipTotals(fc,rg.now,rg.t1),bits=[];
 const depth=snowDepthNow();
 if(depth!=null){
  let s='On the ground '+fmtDepth(depth);
  if(tot.snow>=0.05)s+=' · +'+fmtSnowAmt(tot.snow)+' new in '+(rg.mode==='48h'?'24 h':'8 days');
  if(tot.rain>=0.01)s+=' · '+fmtRain(tot.rain)+' rain';
  return s;
 }
 if(tot.snow>=0.05){
  const head=rg.mode==='48h'?'Snow next 24 h: ':'Snow next 8 days: ';
  let s=head+fmtSnowAmt(tot.snow);
  if(tot.rain>=0.01)s+=' · '+fmtRain(tot.rain)+' rain';
  return s;
 }
 if(tot.rain>=0.01)bits.push(fmtRain(tot.rain)+' rain');
 if(!bits.length)return'';
 return(rg.mode==='48h'?'Next 24 h: ':'8 day: ')+bits.join(' · ');
}
window.WFPrecipTotalsLabel=precipTotalsLabel;
const DAY=864e5,SNOW_BANNER=2,SNOW_GAP_H=12,SNOW_GAP_AMT=0.1,SNOW_DAY_MIN=0.5,ROSE_TZ='America/New_York';
function fmtSnowAmt(inches){
 const r=Math.round((+inches||0)*10)/10;
 if(!(r>=0.05))return'0"';
 return(Math.abs(r-Math.round(r))<1e-9?String(Math.round(r)):r.toFixed(1))+'"';
}
function snowAmt(fc,t0,t1){return sumAmt(fc?.snowIv,t0,t1);}
function hourlySnow(fc,t0,t1){
 const out=[],start=Math.floor(t0/HOUR)*HOUR;
 for(let t=start;t<t1;t+=HOUR){
  const a=Math.max(t,t0),b=Math.min(t+HOUR,t1);
  if(b>a+1)out.push({t0:a,t1:b,snow:snowAmt(fc,a,b)});
 }
 return out;
}
function heaviestStretch(fc,t0,t1){
 const win=12*HOUR;let best=null;
 const consider=(a,b)=>{
  if(!(b>a+HOUR/2))return;
  const snow=snowAmt(fc,a,b),hrs=(b-a)/HOUR,rate=hrs?snow/hrs:0;
  if(!best||snow>best.snow+1e-9)best={t0:a,t1:b,snow,rate};
 };
 if(t1-t0<=win){consider(t0,t1);return best;}
 for(let t=t0;t+6*HOUR<=t1+1;t+=HOUR)consider(t,Math.min(t+win,t1));
 return best;
}
function groupSnowStorms(fc,now,tEnd){
 now=now??Date.now();tEnd=tEnd??now+8*DAY;
 const hours=hourlySnow(fc,now,tEnd),storms=[];
 let i=0;
 while(i<hours.length){
  while(i<hours.length&&hours[i].snow<0.05)i++;
  if(i>=hours.length)break;
  let lastWet=i,j=i+1;
  while(j<hours.length){
   if(hours[j].snow>=0.05){lastWet=j;j++;continue;}
   let k=j,drySnow=0;
   while(k<hours.length&&hours[k].snow<0.05){drySnow+=hours[k].snow;k++;}
   const dryMs=hours[k-1].t1-hours[j].t0;
   if(k>=hours.length||(dryMs>=SNOW_GAP_H*HOUR&&drySnow<SNOW_GAP_AMT))break;
   j=k;
  }
  const t0=hours[i].t0,t1=hours[lastWet].t1,snow=snowAmt(fc,t0,t1);
  if(snow>=0.05)storms.push({t0,t1,snow,heaviest:heaviestStretch(fc,t0,t1)});
  i=lastWet+1;
 }
 return storms;
}
window.WFSnowStorms=groupSnowStorms;
function etWeekday(t,len){return new Date(t).toLocaleString('en-US',{timeZone:ROSE_TZ,weekday:len||'short'});}
function shortPeriodName(name,t){
 const n=String(name||'').trim();
 if(/^(today|tonight|overnight|this afternoon|this morning|this evening)$/i.test(n))return n.toLowerCase();
 const m=/^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)(\s+Night)?$/i.exec(n);
 if(m)return m[1].slice(0,3)+(m[2]?' night':'');
 if(n)return n;
 const hh=+new Date(t).toLocaleString('en-US',{timeZone:ROSE_TZ,hour:'numeric',hour12:false})%24;
 return etWeekday(t)+(hh<6||hh>=18?' night':'');
}
function periodAt(daily,t){
 return(daily||[]).find(p=>{const a=Date.parse(p.startTime),b=Date.parse(p.endTime);return isFinite(a)&&isFinite(b)&&t>=a&&t<b;})||null;
}
function stormWindowLabel(storm,daily){
 if(!storm)return'';
 const p0=periodAt(daily,storm.t0),p1=periodAt(daily,Math.max(storm.t0,storm.t1-1));
 const a=shortPeriodName(p0&&p0.name,storm.t0),b=shortPeriodName(p1&&p1.name,storm.t1-1);
 if(!a)return'';
 return!b||a===b?a:a+' – '+b;
}
window.WFStormWindowLabel=stormWindowLabel;
function stretchWhen(t0,t1){
 const clk=t=>{const hh=+new Date(t).toLocaleString('en-US',{timeZone:ROSE_TZ,hour:'numeric',hour12:false})%24;return(hh%12||12)+(hh<12?'a':'p');};
 const d0=etWeekday(t0),d1=etWeekday(t1-1);
 const a=clk(t0),b=clk(t1);
 return d0===d1?d0+' '+a+'–'+b:d0+' '+a+'–'+d1+' '+b;
}
function heaviestLabel(h){
 if(!h||!(h.snow>=1.5))return'';
 const rate=h.rate>=0.25?'~'+(Math.round(h.rate*10)/10).toFixed(1).replace(/\.0$/,'')+'"/hr':'';
 return'heaviest '+stretchWhen(h.t0,h.t1)+(rate?', '+rate:'');
}
function featuredSnowStorms(storms){
 if(!storms||!storms.length)return{main:null,extra:null};
 const ranked=storms.slice().sort((a,b)=>b.snow-a.snow||a.t0-b.t0);
 const main=ranked[0];
 const extra=storms.find(s=>s!==main&&s.snow>=0.5)||null;
 return{main,extra};
}
function snowBannerModel(fc,now){
 now=now??Date.now();
 if(!fc)return null;
 const tEnd=now+8*DAY,tot=snowAmt(fc,now,tEnd);
 if(!(tot>=SNOW_BANNER))return null;
 const storms=groupSnowStorms(fc,now,tEnd),pick=featuredSnowStorms(storms);
 const main=pick.main||{t0:now,t1:tEnd,snow:tot,heaviest:heaviestStretch(fc,now,tEnd)};
 return{tot,main,extra:pick.extra,window:stormWindowLabel(main,fc.daily),heaviest:heaviestLabel(main.heaviest)};
}
window.WFSnowBanner=snowBannerModel;
function snowBannerHtml(model){
 if(!model)return'';
 const n=fmtSnowAmt(model.tot);
 let s=`<span class="sbn">❄️ ${n} snow</span>`;
 if(model.window)s+=`<span class="sbw">${esc(model.window)}</span>`;
 if(model.heaviest)s+=`<span class="sbh">${esc(model.heaviest)}</span>`;
 if(model.extra)s+=`<span class="sbx">+ ${fmtSnowAmt(model.extra.snow)} ${esc(etWeekday(model.extra.t0))}</span>`;
 return s;
}
function renderSnowBanner(fc){
 const el=$('snowban');if(!el)return;
 const model=snowBannerModel(fc,window.WFAxis?WFAxis.range().now:Date.now());
 if(!model){el.hidden=true;el.innerHTML='';return;}
 el.hidden=false;el.innerHTML=snowBannerHtml(model);
 el.setAttribute('aria-label',fmtSnowAmt(model.tot)+' snow'+(model.window?', '+model.window:'')+'. Show snow chart.');
}
window.renderSnowBanner=renderSnowBanner;
function snowCumulative(fc,rg,start){
 if(!fc||!rg)return{pts:[],total:0,newSnow:0,start:0,rainPts:[],rainTotal:0};
 const base=start!=null&&isFinite(+start)&&+start>=0?+start:0;
 const bins=precipBins(fc,rg).filter(b=>b.t1>rg.now+1);
 let snow=base,rain=0;
 const pts=[{t:rg.now,v:base}],rainPts=[{t:rg.now,v:0}];
 bins.forEach(b=>{
  const t0=Math.max(b.t0,rg.now),t1=Math.min(b.t1,rg.t1);
  if(!(t1>t0))return;
  if(b.snow>0){if(pts[pts.length-1].t<t0-1)pts.push({t:t0,v:snow});snow+=b.snow;pts.push({t:t1,v:snow});}
  if(b.rain>0){if(rainPts[rainPts.length-1].t<t0-1)rainPts.push({t:t0,v:rain});rain+=b.rain;rainPts.push({t:t1,v:rain});}
 });
 if(pts[pts.length-1].t<rg.t1-1)pts.push({t:rg.t1,v:snow});
 return{pts,total:snow,newSnow:snow-base,start:base,rainPts,rainTotal:rain};
}
window.WFSnowCumulative=snowCumulative;
function etDayKey(t){
 const p=new Intl.DateTimeFormat('en-US',{timeZone:ROSE_TZ,year:'numeric',month:'2-digit',day:'2-digit',weekday:'short'}).formatToParts(new Date(t));
 const g=k=>p.find(x=>x.type===k).value;
 return{key:g('year')+'-'+g('month')+'-'+g('day'),wd:g('weekday')};
}
function dailySnowTotals(fc,rg){
 if(!fc||!rg)return[];
 const out=[];
 if(rg.mode==='48h'){
  [[rg.now,Math.min(rg.t1,rg.now+12*HOUR),'12 h'],[rg.now+12*HOUR,Math.min(rg.t1,rg.now+24*HOUR),'24 h']].forEach(([a,b,lab])=>{
   if(!(b>a))return;
   const snow=snowAmt(fc,a,b);if(snow>=SNOW_DAY_MIN)out.push({t0:a,t1:b,snow,wd:lab,label:lab+' '+fmtSnowAmt(snow)});
  });
  return out;
 }
 const seen=new Map();
 hourlySnow(fc,rg.now,rg.t1).forEach(h=>{
  const d=etDayKey(h.t0);let rec=seen.get(d.key);
  if(!rec){rec={key:d.key,wd:d.wd,t0:h.t0,t1:h.t1,snow:0};seen.set(d.key,rec);out.push(rec);}
  rec.t1=h.t1;rec.snow+=h.snow;
 });
 return out.filter(d=>d.snow>=SNOW_DAY_MIN).map(d=>({t0:d.t0,t1:d.t1,snow:d.snow,wd:d.wd,label:d.wd+' '+fmtSnowAmt(d.snow)}));
}
window.WFDailySnowTotals=dailySnowTotals;
function niceRainMax(v){v=Math.max(0.25,+v||0);const steps=[0.25,0.5,0.75,1,1.5,2,2.5,3,4,5,6,8];for(const s of steps)if(v<=s+1e-9)return s;return Math.ceil(v);}
function niceSnowMax(v){v=Math.max(2,+v||0);const steps=[2,3,4,6,8,10,12,16,20,24,30,36,40,48,60,72,96];for(const s of steps)if(v<=s+1e-9)return s;return Math.ceil(v/2)*2;}
function precipStripHtml(fc,rg){
 const A=window.WFAxis;if(!A||!fc||!rg)return'';
 const bins=precipBins(fc,rg),wet=bins.filter(precipHasAmt);
 const depth=snowDepthNow(),hasDepth=depth!=null;
 if(!wet.length&&!hasDepth)return'<p class="pnone">No rain or snow forecast</p>';
 const cum=snowCumulative(fc,rg,hasDepth?depth:0),days=dailySnowTotals(fc,rg);
 const snowWin=snowAmt(fc,rg.now,rg.t1),tall=snowWin>=SNOW_BANNER||(hasDepth&&depth>=2);
 const W=A.W,L=A.L,R=A.R,Ts=tall?16:12,plotH=tall?104:52,Bs=8,Hs=Ts+plotH+Bs,yb=Ts+plotH,ph=plotH;
 const x=t=>A.x(t,rg),xn=x(rg.now);
 const obs=(window.WFSnowDepthObs||[]).filter(o=>o&&o.t>=rg.t0-6e4&&o.t<=rg.now+6e4&&o.v!=null&&isFinite(o.v)&&o.v>=0);
 const rainMax=niceRainMax(Math.max(0,cum.rainTotal,...wet.map(b=>b.rain),0));
 const snowMax=niceSnowMax(Math.max(hasDepth?depth:0,cum.total,0,...obs.map(o=>o.v),...(hasDepth?[]:wet.map(b=>b.snow))));
 const barMax=hasDepth?niceSnowMax(Math.max(0.5,snowWin,...wet.map(b=>b.snow),0)):snowMax;
 const yR=v=>yb-Math.max(0,v)/rainMax*ph,yS=v=>yb-Math.max(0,v)/snowMax*ph;
 const barPh=hasDepth?Math.max(22,ph*0.38):ph,yBar=v=>yb-Math.max(0,v)/barMax*barPh;
 const minBar=hasDepth?10:1.2;
 let s=`<rect class="plotbox" x="${L}" y="${Ts}" width="${W-L-R}" height="${ph}" fill="none"/>`;
 s+=`<rect class="pastshade" x="${L}" y="${Ts}" width="${Math.max(0,xn-L).toFixed(1)}" height="${ph}" fill="rgba(255,255,255,0.10)"/>`;
 s+=`<text x="${L-3}" y="${tall?12:9}" fill="#7eb6ea" font-size="${tall?10:8}" text-anchor="end">${rainMax>=1?rainMax.toFixed(1):rainMax.toFixed(2)}"</text>`;
 s+=`<text x="${W-R+3}" y="${tall?12:9}" fill="#e8f4ff" font-size="${tall?10:8}">${snowMax}"</text>`;
 s+=`<line x1="${L}" x2="${W-R}" y1="${yb}" y2="${yb}" stroke="#ffffff3a" stroke-width="1"/>`;
 wet.forEach(b=>{
  const x0=x(b.t0),x1=x(b.t1),gap=Math.min(1.1,(x1-x0)*0.12),w=Math.max(hasDepth?4.5:0.8,x1-x0-gap),left=x0+gap/2;
  const hasR=b.rain>=0.01,hasS=b.snow>=0.05;
  if(hasR&&hasS){
   const hw=Math.max(0.6,(w-0.6)/2);
   const rh=Math.max(1.2,yb-yR(b.rain)),sh=Math.max(minBar,yb-yBar(b.snow));
   s+=`<rect x="${left.toFixed(1)}" y="${(yb-rh).toFixed(1)}" width="${hw.toFixed(1)}" height="${rh.toFixed(1)}" fill="#2b7bd6"/>`;
   s+=`<rect class="snowbar" x="${(left+hw+0.6).toFixed(1)}" y="${(yb-sh).toFixed(1)}" width="${hw.toFixed(1)}" height="${sh.toFixed(1)}" fill="#e8f4ff" fill-opacity=".9"/>`;
  }else if(hasS){
   const sh=Math.max(minBar,yb-yBar(b.snow));
   s+=`<rect class="snowbar" x="${left.toFixed(1)}" y="${(yb-sh).toFixed(1)}" width="${w.toFixed(1)}" height="${sh.toFixed(1)}" fill="#e8f4ff" fill-opacity=".9"/>`;
  }else if(hasR){
   const rh=Math.max(1.2,yb-yR(b.rain));
   s+=`<rect x="${left.toFixed(1)}" y="${(yb-rh).toFixed(1)}" width="${w.toFixed(1)}" height="${rh.toFixed(1)}" fill="#2b7bd6"/>`;
  }
 });
 if(cum.rainTotal>=0.1&&cum.rainPts.length>1){
  const rpts=cum.rainPts.map(p=>`${x(p.t).toFixed(1)},${yR(p.v).toFixed(1)}`);
  s+=`<polyline class="raincum" points="${rpts.join(' ')}" fill="none" stroke="#7eb6ea" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>`;
 }
 if(hasDepth&&obs.length){
  const mpts=obs.map(o=>`${x(Math.min(o.t,rg.now)).toFixed(1)},${yS(o.v).toFixed(1)}`);
  mpts.push(`${xn.toFixed(1)},${yS(depth).toFixed(1)}`);
  s+=`<polyline class="snowmeas" points="${mpts.join(' ')}" fill="none" stroke="#083044" stroke-width="3.6" stroke-linejoin="round" stroke-opacity=".75"/>`;
  s+=`<polyline class="snowmeas" points="${mpts.join(' ')}" fill="none" stroke="#5ff2ff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
 }
 if((hasDepth&&cum.pts.length)||(!hasDepth&&cum.total>=0.05&&cum.pts.length>1)){
  const line=cum.pts.map(p=>`${x(p.t).toFixed(1)},${yS(p.v).toFixed(1)}`);
  const x0=x(cum.pts[0].t),x1=x(cum.pts[cum.pts.length-1].t);
  s+=`<polygon class="snowcumfill" points="${x0.toFixed(1)},${yb} ${line.join(' ')} ${x1.toFixed(1)},${yb}" fill="rgba(232,244,255,0.22)"/>`;
  s+=`<polyline class="snowcum" points="${line.join(' ')}" fill="none" stroke="#ffffff" stroke-width="${tall?2.6:2}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const last=cum.pts[cum.pts.length-1],lx=Math.min(W-R-2,x(last.t)),ly=Math.max(Ts+12,yS(last.v)-6);
  const lab=hasDepth?fmtDepth(cum.total):fmtSnowAmt(cum.total),fs=tall?16:11;
  s+=`<text class="snowcumlab" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" fill="#fff" font-size="${fs}" font-weight="800" text-anchor="end">${lab}</text>`;
 }
 s+=`<line class="nowline" x1="${xn.toFixed(1)}" x2="${xn.toFixed(1)}" y1="2" y2="${yb}" stroke="#f4f8ff" stroke-width="1.25" stroke-dasharray="3 2.5"/>`;
 const placed=[];
 days.forEach(d=>{
  const x0=x(Math.max(d.t0,rg.now)),x1=x(Math.min(d.t1,rg.t1)),xx=(x0+x1)/2;
  if(xx<L+6||xx>W-R-6)return;
  let row=0;while(placed.some(p=>p.row===row&&Math.abs(p.xx-xx)<34))row++;
  placed.push({d,xx,row});
 });
 const two=placed.some(p=>p.row>0);
 const dayHtml=placed.length?`<div class="pdays${two?' two':''}">${placed.map(p=>{
  const wd=p.d.wd||p.d.label.split(' ')[0],amt=p.d.snow>=10?Math.round(p.d.snow)+'"':fmtSnowAmt(p.d.snow);
  return `<span style="left:${(p.xx/W*100).toFixed(2)}%;top:${p.row*26}px"><b>${esc(wd)}</b><i>${esc(amt)}</i></span>`;
 }).join('')}</div>`:'';
 const label=precipTotalsLabel(fc,rg).replace(' · +','<br>+'),snowy=snowWin>=0.05||hasDepth;
 const aria=hasDepth
  ?'Snow on the ground and forecast precipitation on the same clock as the temperature chart. The cyan line is measured snow depth. White bars are new snow. The white line is projected snow on the ground. The dashed line is now.'
  :'Forecast precipitation amounts on the same clock as the temperature chart. Blue bars are rain in inches of water. White bars are snow in inches of snow depth. The white line is the running snow total from now. The dashed line is now.';
 const how=hasDepth
  ?'<p>Snow depth comes from NWS\'s snow-to-liquid ratio (~10:1 typical).</p><p>Depth is measured at the Mesonet station, and new snow settles, so the projected depth is an upper estimate.</p>'
  :'<p>Snow depth comes from NWS\'s snow-to-liquid ratio (~10:1 typical).</p>';
 return `<div class="pamt" id="snowchart"><div class="pamthd${snowy?' snowy':''}">${label}</div><div class="wplot" id="pplot"><svg class="axis" viewBox="0 0 ${W} ${Hs}" preserveAspectRatio="xMinYMin meet" role="img" aria-label="${aria}">${s}</svg><div class="wcross" id="pcross" hidden></div></div>${dayHtml}<div class="lg">Rain, inches of water · Snow, inches of snow${hasDepth?' · Snow on ground':(cum.total>=0.05?' · running snow total':'')}</div><details class="phow"><summary>How this works</summary>${how}</details></div>`;
}
window.WFPrecipStripHtml=precipStripHtml;
function amtBit(p){if(!p)return'';
 const snow=p.snow||0,rain=p.qpf||0,ice=p.ice||0,txt=String(p.shortForecast||'').toLowerCase();
 const snowy=snow>=0.1,rainy=rain>=0.01,mixed=snowy&&/rain|shower|drizzle|thunder/.test(txt),bits=[];
 if(snowy)bits.push('❄️ '+snow.toFixed(1)+'"');
 if(rainy&&(!snowy||mixed))bits.push(rain.toFixed(2)+'"');
 if(ice>0.01)bits.push('🧊 '+ice.toFixed(2)+'"');
 return bits.length?`<div class="amt">${bits.join(' · ')}</div>`:'';}
const WDIR={N:0,NNE:22.5,NE:45,ENE:67.5,E:90,ESE:112.5,SE:135,SSE:157.5,S:180,SSW:202.5,SW:225,WSW:247.5,W:270,WNW:292.5,NW:315,NNW:337.5};
const OPP={N:'S',NNE:'SSW',NE:'SW',ENE:'WSW',E:'W',ESE:'WNW',SE:'NW',SSE:'NNW',S:'N',SSW:'NNE',SW:'NE',WSW:'ENE',W:'E',WNW:'ESE',NW:'SE',NNW:'SSE'};
function windBit(p){
 const dir=String(p.windDirection||'').trim(),raw=String(p.windSpeed||'').trim();
 if(!dir&&!raw)return'';
 const sp=raw.replace(/\s+to\s+/gi,'–'),deg=WDIR[dir];
 const arrow=deg==null?'':`<svg class="darr" viewBox="-8 -8 16 16" aria-hidden="true"><g transform="rotate(${(deg+180)%360})"><path d="M0,-6.2 L3.15,2.8 L0,.9 L-3.15,2.8 Z" fill="#e7eef6"/></g></svg>`;
 const tip=dir?`From ${dir}${OPP[dir]?', blowing toward '+OPP[dir]:''}${raw?', '+raw:''}. Arrow points downwind.`:raw;
 return `<div class="wd" title="${esc(tip)}">${arrow}<span>${esc([dir,sp].filter(Boolean).join(' '))}</span></div>`;
}
async function getFc(){
 const ll=window.STN||DEF,pt=await j(`https://api.weather.gov/points/${ll.lat.toFixed(4)},${ll.lon.toFixed(4)}`);
 const [d,h,g]=await Promise.all([j(pt.properties.forecast),j(pt.properties.forecastHourly),
  pt.properties.forecastGridData?j(pt.properties.forecastGridData).catch(()=>null):Promise.resolve(null)]);
 const sk=skyHours(g),gu=gridHours(g,'windGust'),wsR=gridHours(g,'windSpeed');
 const gk=String(g?.properties?.windGust?.uom||'km_h'),wk=String(g?.properties?.windSpeed?.uom||gk);
 const wcU=String(g?.properties?.windChill?.uom||'degC'),wcR=gridHours(g,'windChill');
 const mphOf=(v,u)=>v==null||!isFinite(+v)?null:/km_h/.test(u)?+v*0.621371:/m_s/.test(u)?+v*2.23694:/kt/.test(u)?+v*1.15078:+v;
 const chillF=v=>v==null||!isFinite(+v)?null:Math.round(/degF/.test(wcU)?+v:+v*9/5+32);
 const hourly=h.properties.periods.slice(0,168).map(p=>{const t=Date.parse(p.startTime),v=sk[t];return Object.assign(p,{sky:v==null?null:v,gust:mphOf(gu[t]??null,gk),chill:chillF(wcR[t])});});
 const gtU=String(g?.properties?.temperature?.uom||'degC'),gtR=gridHours(g,'temperature'),gridT={},gridW={},gridG={};
 for(const k in gtR)if(gtR[k]!=null)gridT[k]=Math.round(/degF/.test(gtU)?gtR[k]:gtR[k]*9/5+32);
 for(const k in wsR){const v=mphOf(wsR[k],wk);if(v!=null)gridW[k]=v;}
 for(const k in gu){const v=mphOf(gu[k],gk);if(v!=null)gridG[k]=v;}
 const qpfIv=gridAmt(g,'quantitativePrecipitation'),snowIv=gridAmt(g,'snowfallAmount'),iceIv=gridAmt(g,'iceAccumulation');
 (d.properties.periods||[]).forEach(p=>{const t0=Date.parse(p.startTime),t1=Date.parse(p.endTime);
  p.qpf=sumAmt(qpfIv,t0,t1);p.snow=sumAmt(snowIv,t0,t1);p.ice=sumAmt(iceIv,t0,t1);});
 return{at:Date.now(),daily:d.properties.periods,hourly,gridT,gridW,gridG,qpfIv,snowIv,iceIv,hasSky:!!g&&Object.keys(sk).length>0};}
// NWS only keeps the current cycle, so each hour's forecast is saved here until it
// starts, then left alone. Measurements are never written. Oldest hours fall off.
const num=v=>v==null||!isFinite(+v)?null:+v;
const spdOf=w=>{const m=String(w||'').match(/\d+/g);return m?Math.max(...m.map(Number)):null;};
function loadArch(){try{const a=JSON.parse(localStorage.getItem(ARCH));if(a&&typeof a==='object'&&!Array.isArray(a))return a;}catch(e){}return {};}
function remember(fc){
 const a=loadArch(),now=Date.now(),hours=new Map();
 const put=(t,field,v)=>{v=num(v);if(v==null||!isFinite(t))return;let h=hours.get(t);if(!h){h={t};hours.set(t,h);}h[field]=v;};
 if(fc.gridT)for(const k in fc.gridT)put(+k,'tf',fc.gridT[k]);
 if(fc.gridW)for(const k in fc.gridW)put(+k,'ws',fc.gridW[k]);
 if(fc.gridG)for(const k in fc.gridG)put(+k,'wg',fc.gridG[k]);
 (fc.hourly||[]).forEach(h=>{const t=Date.parse(h.startTime);put(t,'tf',h.temperature);put(t,'ws',spdOf(h.windSpeed));put(t,'wg',h.gust);});
 hours.forEach(h=>{
  const k=String(h.t),frozen=!!(a[k]&&h.t<=now);
  const rec=frozen?Object.assign({},a[k]):{};
  const set=(field,v)=>{if(v==null||!isFinite(+v)||(frozen&&rec[field]!=null))return;rec[field]=field==='tf'?Math.round(v):Math.round(+v*10)/10;};
  set('tf',h.tf);set('ws',h.ws);set('wg',h.wg);
  if(Object.keys(rec).length)a[k]=rec;
 });
 const cut=now-KEEP;for(const k of Object.keys(a))if(!(+k>=cut))delete a[k];
 try{localStorage.setItem(ARCH,JSON.stringify(a));}catch(e){}
 window.WFForecastArchive=a;
}
window.WFForecastAt=function(t){const a=window.WFForecastArchive;if(!a||!isFinite(t))return null;return a[String(Math.floor(t/36e5)*36e5)]||null;};
window.WFForecastHours=function(t0,t1){const a=window.WFForecastArchive;if(!a)return [];const out=[];
 for(const k in a){const t=+k;if(t>=t0&&t<t1)out.push(Object.assign({t},a[k]));}
 out.sort((p,q)=>p.t-q.t);return out;};
try{window.WFForecastArchive=loadArch();}catch(e){window.WFForecastArchive={};}
function part(p,lbl){if(!p)return`<div class="pt"><div class="pl">${lbl}</div><div class="t">—</div></div>`;
 const pp=p.probabilityOfPrecipitation?.value||0;
 return`<div class="pt"><div class="pl">${esc(p.name)}</div><div class="i">${icon(p.shortForecast,!p.isDaytime)}</div>
  <div class="hl${p.isDaytime?'':' lo'}">${p.temperature}°</div><div class="pp">💧 ${pp}%</div>${amtBit(p)}${windBit(p)}<div class="t">${esc(p.shortForecast)}</div></div>`;}
function days(per){
 const out=[];let i=0;
 while(i<per.length){const p=per[i];
  if(p.isDaytime){const n=per[i+1]&&!per[i+1].isDaytime?per[i+1]:null;out.push({day:p,night:n});i+=n?2:1;}
  else{out.push({day:null,night:p});i++;}}
 return out.map((o,k)=>{const m=o.day||o.night,d=new Date(m.startTime);
  const name=k===0?'Today':d.toLocaleString('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric'});
  return`<div class="day"><div class="n">${esc(name)}</div><div class="dn">${part(o.day,'Day')}${part(o.night,'Night')}</div></div>`;}).join('');}
const pill=(x,y,t,fill,fs,anc,fw)=>{const w=String(t).length*fs*0.6+6,h=fs+4,x0=anc==='end'?x-w+3:anc==='start'?x-3:x-w/2;return`<rect x="${x0.toFixed(1)}" y="${(y-fs*0.82-2).toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="3.5" fill="#0b3d5c" fill-opacity=".88"/><text x="${x}" y="${y}" fill="${fill}" font-size="${fs}" font-weight="${fw||700}" text-anchor="${anc||'middle'}">${t}</text>`;};
let lastFc=null;
function chart(hr){
 const A=window.WFAxis;if(!A||!hr||!hr.length)return'';
 const {W,H,T,B,L,R}=A,rg=A.range(),x=t=>A.x(t,rg),yb=H-B,ph=yb-T;
 const tOf=h=>Date.parse(h.startTime),endOf=h=>h.endTime?Date.parse(h.endTime):tOf(h)+36e5;
 const fhr=hr.filter(h=>{const t=tOf(h);return isFinite(t)&&endOf(h)>rg.now&&t<rg.t1+36e5;});
 const obs=(window.WFTempObs||[]).filter(o=>o&&o.t>=rg.t0-6e4&&o.t<=rg.now+6e4&&o.v!=null&&isFinite(o.v));
 const pastFc=(window.WFForecastHours?WFForecastHours(rg.t0,rg.now):[]).filter(h=>h.tf!=null&&isFinite(+h.tf)&&h.t+36e5<=rg.now);
 const ts=fhr.map(h=>h.temperature).filter(v=>v!=null&&isFinite(v)).concat(obs.map(o=>o.v),pastFc.map(h=>h.tf));
 if(!ts.length)return'<div class="nod">No temperature data</div>';
 const mn=Math.min(Math.floor(Math.min(...ts)/5)*5-2,28),mx=Math.max(Math.ceil(Math.max(...ts)/5)*5+2,36);
 const y=t=>T+(mx-t)*ph/(mx-mn),xf=t=>x(Math.max(t,rg.now)),xm=t=>x(Math.min(t,rg.now));
 let s=A.back(rg);
 const step=(mx-mn)>52?10:5;
 for(let t=Math.ceil(mn/step)*step;t<=mx;t+=step)s+=`<line x1="${L}" x2="${W-R}" y1="${y(t)}" y2="${y(t)}" stroke="#ffffff22"/><text x="${L-4}" y="${y(t)+3}" fill="#ffffffaa" font-size="9" text-anchor="end">${t}</text>`;
 s+=A.grid(rg);
 const y32=y(32);
 if(y32>T&&y32<yb)s+=`<rect x="${L}" y="${y32}" width="${W-L-R}" height="${yb-y32}" fill="rgba(127,216,255,0.12)"/>`;
 // cloud, then rain — same stacking as before, forecast hours only
 if(fhr.some(h=>h.sky!=null)){let seg=[];const flush=()=>{
  if(seg.length){const pts=seg.map(h=>`${xf(tOf(h)).toFixed(1)},${(yb-h.sky/100*ph).toFixed(1)}`);
   const x0=+pts[0].split(',')[0],x1=+pts[pts.length-1].split(',')[0];
   if(x1-x0>0.5)s+=`<polygon points="${x0},${yb} ${pts.join(' ')} ${x1},${yb}" fill="rgba(160,140,200,0.25)"/><polyline points="${pts.join(' ')}" fill="none" stroke="#8f78d0" stroke-width="1.5" stroke-dasharray="4 3"/>`;}
  seg=[];};
  fhr.forEach(h=>h.sky==null?flush():seg.push(h));flush();}
 fhr.forEach(h=>{const p=h.probabilityOfPrecipitation?.value||0;if(!p)return;const t=tOf(h),e=endOf(h);if(e<=rg.now||t>=rg.t1)return;
  const x0=xf(t),x1=x(Math.min(e,rg.t1));if(x1-x0<0.4)return;const bh=p/100*ph;
  s+=`<rect x="${x0.toFixed(1)}" y="${(yb-bh).toFixed(1)}" width="${(x1-x0).toFixed(1)}" height="${bh.toFixed(1)}" fill="#2b7bd6"/>`;});
 if(y32>T&&y32<yb)s+=`<line x1="${L}" x2="${W-R}" y1="${y32}" y2="${y32}" stroke="#7fd8ff" stroke-width="1.2" stroke-dasharray="6 3"/>`+pill(Math.min(W-R-36,L+4),y32+11,'32°F','#7fd8ff',9,'start');
 [0,50,100].forEach(p=>s+=`<text x="${W-R+3}" y="${yb-p/100*ph+3}" fill="#ffffff88" font-size="8">${p}%</text>`);
 const fpts=fhr.filter(h=>h.temperature!=null&&isFinite(h.temperature));
 if(fpts.length){
  const pts=fpts.map(h=>`${xf(tOf(h)).toFixed(1)},${y(h.temperature).toFixed(1)}`).join(' ');
  const x0=xf(tOf(fpts[0])),x1=xf(tOf(fpts[fpts.length-1]));
  s+=`<polygon points="${x0},${yb} ${pts} ${x1},${yb}" fill="url(#tgf)"/><polyline points="${pts}" fill="none" stroke="#ffd166" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const vals=fpts.map(h=>h.temperature),iM=vals.indexOf(Math.max(...vals)),im=vals.indexOf(Math.min(...vals));
  [[iM,-7],[im,13]].forEach(([i,dy])=>{const h=fpts[i],xx=xf(tOf(h));let yy=y(h.temperature)+dy;
   if(yy>yb-4)yy=yb-4;if(yy<T+10)yy=T+10;
   const anc=xx>W-R-18?'end':xx<L+18?'start':'middle';
   s+=`<text x="${xx.toFixed(1)}" y="${yy.toFixed(1)}" fill="#ffd166" font-size="10" font-weight="700" text-anchor="${anc}">${h.temperature}°</text>`;});
 }
 if(obs.length>1){
  const pts=obs.map(o=>`${xm(o.t).toFixed(1)},${y(o.v).toFixed(1)}`).join(' ');
  const x0=xm(obs[0].t),x1=xm(obs[obs.length-1].t);
  s+=`<polygon points="${x0},${yb} ${pts} ${x1},${yb}" fill="url(#tgm)"/>`;
  s+=`<polyline points="${pts}" fill="none" stroke="#083044" stroke-width="4.2" stroke-linejoin="round" stroke-opacity=".75"/>`;
  s+=`<polyline points="${pts}" fill="none" stroke="#5ff2ff" stroke-width="2.15" stroke-linejoin="round" stroke-linecap="round"/>`;
 }
 if(pastFc.length){
  const seq=pastFc.map(h=>({x:x(h.t),v:h.tf}));
  if(fpts.length)seq.push({x:xf(tOf(fpts[0])),v:fpts[0].temperature});
  if(seq.length>1){const pts=seq.map(p=>`${p.x.toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
   s+=`<polyline points="${pts}" fill="none" stroke="#083044" stroke-width="3.8" stroke-linejoin="round" stroke-linecap="round" stroke-opacity=".8"/>`;
   s+=`<polyline points="${pts}" fill="none" stroke="#ffd166" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;}
 }
 if(obs.length>1){
  const lo=obs[obs.length-1],xx=xm(lo.t),yy=y(lo.v),lab=Math.round(lo.v)+'°';
  s+=`<circle cx="${xx.toFixed(1)}" cy="${yy.toFixed(1)}" r="2.8" fill="#5ff2ff" stroke="#083044" stroke-width="1"/>`;
  const fs=9,pw=lab.length*fs*0.6+6,ph=fs+4,xLeft=(xx-3)-pw+3;
  const crosses=(base)=>{const top=base-fs*0.82-2,Lft=xLeft-2,Rt=xLeft+pw+2,Tp=top-2,Bt=top+ph+2;
   for(let i=1;i<obs.length;i++){const x1=xm(obs[i-1].t),y1=y(obs[i-1].v),x2=xm(obs[i].t),y2=y(obs[i].v);
    if(Math.max(x1,x2)<Lft||Math.min(x1,x2)>Rt)continue;
    if((y1>=Tp&&y1<=Bt)||(y2>=Tp&&y2<=Bt))return true;
    const dx=x2-x1;if(!dx)continue;
    for(const edge of [Lft,Rt]){const t=(edge-x1)/dx;if(t<0||t>1)continue;const cy=y1+t*(y2-y1);if(cy>=Tp&&cy<=Bt)return true;}}
   return false;};
  const base=[yy-18,yy+22,yy-32,yy+36].find(b=>b>T+14&&b<yb-6&&!crosses(b))??(yy> (T+yb)/2?yy-18:yy+22);
  s+=pill(xx-3,base,lab,'#5ff2ff',9,'end');
 }
 s+=A.front(rg);
 const aria='Temperature, precip and cloud on a shared clock from 24 hours ago through the NWS forecast. Cyan is measured at Whiteface Mountain Base. Gold is the forecast, including earlier hours kept on this device. The dashed line is now. Drag sideways or hover for an hour.';
 return `<svg class="axis" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMin meet" role="img" aria-label="${aria}"><defs><linearGradient id="tgf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd16655"/><stop offset="1" stop-color="#ffd16600"/></linearGradient><linearGradient id="tgm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ff2ff40"/><stop offset="1" stop-color="#5ff2ff00"/></linearGradient></defs>${s}</svg>`;}
const HOUR=36e5,TZL='America/New_York';
const hhOf=t=>+new Date(t).toLocaleString('en-US',{timeZone:TZL,hour:'numeric',hour12:false})%24;
const wdOf=t=>new Date(t).toLocaleString('en-US',{timeZone:TZL,weekday:'short'});
function hourLabel(t){const hh=hhOf(t);return wdOf(t)+' '+(hh%12||12)+(hh<12?' AM':' PM');}
function hourMeanTemp(t){
 const obs=(window.WFTempObs||[]).filter(o=>o&&o.t>=t&&o.t<t+HOUR&&o.v!=null&&isFinite(o.v));
 if(!obs.length)return null;
 return obs.reduce((a,o)=>a+o.v,0)/obs.length;
}
function buildTempRows(fc,rg){
 const A=window.WFAxis;if(!A||!A.hourX||!rg)return [];
 const out=[],seen=new Set();
 for(let t=Math.floor(rg.t0/HOUR)*HOUR;t<=Math.floor(rg.now/HOUR)*HOUR;t+=HOUR){
  const tf=hourMeanTemp(t);if(tf==null)continue;
  out.push({t,kind:'measured',tf,snowDepth:snowDepthAtHour(t),x:A.hourX('measured',t,rg)});
 }
 (fc&&fc.hourly||[]).forEach(h=>{
  const t=Math.floor(Date.parse(h.startTime)/HOUR)*HOUR,key=t+'|f';
  if(!isFinite(t)||t+HOUR<=rg.now||t>rg.t1+1000||seen.has(key))return;
  seen.add(key);
  const amt=window.WFPrecipSum?WFPrecipSum(fc,t,t+HOUR):{rain:0,snow:0,ice:0};
  const sp=splitWindow(fc,t,t+HOUR);
  const soFar=splitWindow(fc,rg.now,t+HOUR);
  const pop=h.probabilityOfPrecipitation&&h.probabilityOfPrecipitation.value;
  out.push({t,kind:'forecast',tf:h.temperature,pop:pop==null||!isFinite(+pop)?null:+pop,
   sky:h.sky,rain:sp.rain,snow:sp.snow,ice:amt.ice,rainSoFar:soFar.rain,snowSoFar:soFar.snow,shortForecast:h.shortForecast||'',x:A.hourX('forecast',t,rg)});
 });
 (window.WFForecastHours?WFForecastHours(rg.t0,rg.now):[]).forEach(h=>{
  if(h.tf==null||!isFinite(+h.tf)||h.t+HOUR>rg.now)return;
  if(out.some(r=>r.t===h.t&&r.kind==='measured'))return;
  if(out.some(r=>r.t===h.t))return;
  out.push({t:h.t,kind:'forecast',tf:+h.tf,x:A.hourX('measured',h.t,rg)});
 });
 out.sort((a,b)=>a.t-b.t||(a.kind==='measured'?-1:1));
 return out;
}
function amtTxt(row){
 const snow=row.snow||0,rain=row.rain||0,ice=row.ice||0,snowSoFar=row.snowSoFar!=null?+row.snowSoFar:snow,rainSoFar=row.rainSoFar!=null?+row.rainSoFar:rain,bits=[];
 const depth=snowDepthNow();
 if(depth!=null){
  const on=depth+Math.max(0,snowSoFar);
  if(snow>=0.05)bits.push(snow.toFixed(1)+'" new this hour · ~'+fmtDepth(on)+' on ground');
  else bits.push('~'+fmtDepth(on)+' on ground');
 }else if(snow>=0.05)bits.push('❄️ '+snow.toFixed(1)+'" this hour · '+snowSoFar.toFixed(1)+'" so far');
 else if(snowSoFar>=0.05)bits.push('❄️ '+snowSoFar.toFixed(1)+'" so far');
 if(rain>=0.01)bits.push(fmtRain(rain)+' this hour · '+rainSoFar.toFixed(2)+'" so far');
 else if(rainSoFar>=0.01&&snow<0.05)bits.push(rainSoFar.toFixed(2)+'" rain so far');
 if(ice>0.01)bits.push(ice.toFixed(2)+'" ice');
 return bits.join(' · ');
}
// PoP is not always rain. snow and rain are inches for this hour; tf is °F.
function precipWord(row){
 const snow=Math.max(0,+row?.snow||0),rain=Math.max(0,+row?.rain||0);
 const raw=row?(row.tf!=null?row.tf:row.temperature):null;
 const tf=raw!=null&&isFinite(+raw)?+raw:null;
 const txt=String(row?.shortForecast||'').toLowerCase();
 const mixTxt=/sleet|freezing rain|wintry mix/.test(txt)||(/rain/.test(txt)&&/snow/.test(txt));
 if((snow>0&&rain>0)||mixTxt)return'mix';
 const snowTxt=/snow|flurr|blizzard/.test(txt);
 const liquidOnly=/rain|shower|drizzle|thunder/.test(txt)&&!/sleet|freezing|wintry|snow|flurr|blizzard/.test(txt);
 if(snow>0||snowTxt||(tf!=null&&tf<=32&&!liquidOnly))return'snow';
 return'rain';
}
window.WFPrecipWord=precipWord;
function tempReadoutHtml(row){
 if(!row)return '';
 const tf=row.tf!=null&&isFinite(+row.tf)?Math.round(+row.tf)+'°':'--';
 let bits=`<span>${tf}</span>`;
 if(row.kind==='forecast'){
  if(row.pop!=null&&isFinite(+row.pop))bits+=`<span>·</span><span>${precipWord(row)} ${Math.round(+row.pop)}%</span>`;
  if(row.sky!=null&&isFinite(+row.sky))bits+=`<span>·</span><span>cloud ${Math.round(+row.sky)}%</span>`;
  const amt=amtTxt(row);if(amt)bits+=`<span>·</span><span>${amt}</span>`;
 }else{
  const d=row.snowDepth!=null&&isFinite(+row.snowDepth)?+row.snowDepth:snowDepthAtHour(row.t);
  if(d!=null)bits+=`<span>·</span><span>${fmtDepth(d)} on ground</span>`;
 }
 return `<div><span>${hourLabel(row.t)}</span> <span class="k">${row.kind}</span></div><div class="v">${bits}</div>`;
}
window.WFTempReadoutHtml=tempReadoutHtml;
window.WFBuildTempRows=buildTempRows;
function legend(fc){const obs=(window.WFTempObs||[]).length;
 return `<div class="lg">${obs?'<span><i class="ob"></i>Measured °F</span>':''}<span><i class="tp"></i>Forecast °F</span><span><i class="fz"></i>Freezing</span><span><i class="rn"></i>Precip %</span>${fc.hasSky?'<span><i class="cd"></i>Cloud %</span>':''}</div>`;}
function tempHint(rg){
 const hours=window.WFForecastHours?WFForecastHours(rg.t0,rg.now):[],obs=window.WFTempObs||[],errs=[];
 hours.forEach(h=>{if(h.tf==null||!isFinite(+h.tf)||h.t+36e5>rg.now)return;
  const s=obs.filter(o=>o.t>=h.t&&o.t<h.t+36e5&&o.v!=null&&isFinite(o.v));if(s.length<4)return;
  errs.push(Math.abs(h.tf-s.reduce((a,o)=>a+o.v,0)/s.length));});
 if(errs.length<3)return '';
 return `Avg miss ${Math.round(errs.reduce((a,b)=>a+b,0)/errs.length)}°F`;}
function drawChart(fc){const el=$('chart');if(!el||!fc||!window.WFAxis)return;const rg=WFAxis.range(),hint=tempHint(rg);
 const svg=chart(fc.hourly);
 if(!svg||svg.indexOf('<svg')<0){el.innerHTML=svg||'<div class="nod">No temperature data</div>';window.WFTempHourRows=[];return;}
 window.WFTempHourRows=buildTempRows(fc,rg);
 el.innerHTML=`<div class="wplot" id="tplot">${svg}<div class="wcross" id="tcross" hidden></div></div>`+precipStripHtml(fc,rg)+`<div class="wread" id="tread" aria-live="polite" hidden></div>`+legend(fc)+(hint?`<p class="whint">${hint}</p>`:'')+'<p class="whint">Drag sideways or hover for an hour.</p>';
 if(window.WFScrub)WFScrub.restore();}
window.redrawForecastChart=function(){if(lastFc)drawChart(lastFc);};
function render(fc,stale){lastFc=fc;try{remember(fc);}catch(e){}try{window.renderSummary&&renderSummary(fc);}catch(e){}try{renderSnowBanner(fc);}catch(e){}
 window.renderNext12&&renderNext12(fc.hourly,fc.gridT,fc);
 if(window.WFAxis){if(fc.hourly&&fc.hourly.length)WFAxis.setForecastEnd(Date.parse(fc.hourly[fc.hourly.length-1].startTime));WFAxis.syncNow();}
 window.renderWindFc&&renderWindFc(fc.hourly);
 $('days').innerHTML=days(fc.daily);drawChart(fc);
 $('ftime').textContent='Forecast updated '+new Date(fc.at).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'})+' ET'+(stale?' (saved copy)':'');}
let busy=false;
window.loadForecast=async function(force){
 let c=null;try{c=JSON.parse(localStorage.getItem(KEY));}catch{}
 if(c)render(c,false);if(busy||(!force&&c&&c.gridW&&c.qpfIv&&Date.now()-c.at<TTL))return;busy=true;
 try{let fc,err;for(let k=0;k<2&&!fc;k++){try{fc=await getFc();}catch(e){err=e;await new Promise(r=>setTimeout(r,1500));}}
  if(!fc)throw err;localStorage.setItem(KEY,JSON.stringify(fc));render(fc);$('ferr').textContent='';}
 catch(e){$('ferr').textContent='Forecast unavailable ('+e.message+')'+(c?' — showing last saved forecast.':'');if(c)render(c,true);}
 finally{busy=false;}};
const TZ='America/New_York';
const kindOf=ev=>{const e=String(ev||'');if(/warning/i.test(e))return'warn';if(/watch/i.test(e))return'watch';return'adv';};
const sevRank=k=>k==='warn'?3:k==='watch'?2:1;
function untilTxt(iso){const t=Date.parse(iso);if(!isFinite(t))return'';
 const d=new Date(t),dayKey=x=>x.toLocaleString('en-US',{timeZone:TZ,year:'numeric',month:'numeric',day:'numeric'});
 const hm=d.toLocaleString('en-US',{timeZone:TZ,hour:'numeric',minute:'2-digit'}).replace(':00','');
 if(dayKey(d)===dayKey(new Date()))return'until '+hm;
 return'until '+d.toLocaleString('en-US',{timeZone:TZ,weekday:'short'})+' '+hm;}
function alertWindow(a){return{t0:Date.parse(a.onset||a.effective||a.sent||0)||0,t1:Date.parse(a.ends||a.expires||'')||8e15};}
function overlaps(a,b){const A=alertWindow(a),B=alertWindow(b);return A.t0<B.t1&&B.t0<A.t1;}
function dedupeAlerts(list){
 const sorted=list.slice().sort((a,b)=>sevRank(b.kind)-sevRank(a.kind)||(Date.parse(b.sent)||0)-(Date.parse(a.sent)||0));
 const keep=[];
 sorted.forEach(a=>{if(keep.some(k=>k.event===a.event&&overlaps(k,a)))return;keep.push(a);});
 keep.sort((a,b)=>sevRank(b.kind)-sevRank(a.kind)||(Date.parse(a.onset||a.effective)||0)-(Date.parse(b.onset||b.effective)||0));
 return keep;}
function packAlerts(features){
 const raw=(features||[]).map(f=>{const p=f.properties||f;if(!p||!p.event)return null;
  if(p.status&&p.status!=='Actual')return null;
  return{id:p.id||f.id,event:p.event,headline:p.headline||'',description:p.description||'',onset:p.onset,ends:p.ends,expires:p.expires,effective:p.effective,sent:p.sent,kind:kindOf(p.event)};
 }).filter(Boolean);
 return dedupeAlerts(raw);}
function renderAlerts(items){
 const el=$('alerts');if(!el)return;
 if(!items||!items.length){el.hidden=true;el.innerHTML='';return;}
 el.hidden=false;
 el.innerHTML=items.map(a=>{
  const until=untilTxt(a.ends||a.expires);
  const line=`⚠️ ${a.event}${until?' · '+until:''}`;
  return `<details class="al al-${esc(a.kind)}"><summary>${esc(line)}</summary><div class="albody">${a.headline?`<div class="alh">${esc(a.headline)}</div>`:''}${a.description?`<div class="ald">${esc(a.description)}</div>`:''}</div></details>`;
 }).join('');}
async function getAlerts(){
 const ll=window.STN||DEF;
 const r=await fetch(`https://api.weather.gov/alerts/active?point=${ll.lat.toFixed(4)},${ll.lon.toFixed(4)}`,{headers:{Accept:'application/geo+json'}});
 if(!r.ok)throw new Error(r.status+' alerts');
 const data=await r.json();
 return packAlerts(data.features||[]);}
let alertBusy=false;
window.loadAlerts=async function(force){
 let c=null;try{c=JSON.parse(localStorage.getItem(AKEY));}catch{}
 if(c&&Array.isArray(c.items))renderAlerts(c.items);
 if(alertBusy||(!force&&c&&Date.now()-c.at<TTL))return;alertBusy=true;
 try{const items=await getAlerts();localStorage.setItem(AKEY,JSON.stringify({at:Date.now(),items}));renderAlerts(items);}
 catch(e){if(!(c&&c.items&&c.items.length))renderAlerts([]);}
 finally{alertBusy=false;}};
document.addEventListener('click',e=>{
 const b=e.target.closest&&e.target.closest('#snowban');if(!b||b.hidden)return;
 const el=$('snowchart')||$('pplot')||$('chart');
 if(el&&el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'center'});
});
setTimeout(()=>{loadForecast();loadAlerts();},300);setInterval(()=>{loadForecast();loadAlerts();},TTL);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){loadForecast();loadAlerts();}});
})();
