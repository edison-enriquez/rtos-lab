/* Visor de trazas de RTOS Lab, al estilo de SEGGER SystemView: un solo visor para la simulación del modelo, la corrida real en el
   emulador y las grabaciones de SystemView (.SVDat) que se abren desde un archivo.
   La lógica (decodificar el .SVDat, estados de cada contexto, estadísticas, carga de CPU) es del emulador: vendor/emulador-circuito/
   emulador-traza.js (global EmuladorTraza). Aquí van las vistas: línea de tiempo (canvas), lista de eventos (virtualizada), contextos,
   carga de CPU, terminal y sistema. Tiempos internos en nanosegundos.
   En el navegador deja window.RTOSVisor; en Node exporta las funciones puras (formatos y filtros) para las pruebas. */
(function(root){
'use strict';

/* ---------- formatos ---------- */
/** Segundos con 9 decimales agrupados: «1.234 567 890». */
function fmtSec(ns){const s=(Math.max(0,ns)/1e9).toFixed(9),i=s.indexOf('.');return s.slice(0,i)+'.'+s.slice(i+1,i+4)+' '+s.slice(i+4,i+7)+' '+s.slice(i+7);}
/** Duración legible: ns, µs, ms o s. */
function fmtDur(ns){const a=Math.abs(ns);if(a<1000)return Math.round(ns)+' ns';if(a<1e6)return (ns/1e3).toFixed(a<1e4?3:a<1e5?2:1)+' µs';if(a<1e9)return (ns/1e6).toFixed(a<1e7?3:a<1e8?2:1)+' ms';return (ns/1e9).toFixed(a<1e10?6:3)+' s';}
/** Miles con espacio fino («35 106»): el punto ya es el separador decimal. */
const grp=n=>String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,'\u202f');
const pct=v=>(v*100).toFixed(v<0.001&&v>0?3:v<0.1?2:1)+' %';
const fmtHz=v=>!v?'—':v>=1e6?(v/1e6).toFixed(v%1e6?3:0)+' MHz':v>=1e3?(v/1e3).toFixed(v%1e3?3:0)+' kHz':v+' Hz';
const KIND={task:'Tarea',idle:'Idle',isr:'ISR',timer:'Timer',sched:'Planificador'};
/** Grupos del filtro por tipo de evento. */
const GROUPS=[['all','Todos los eventos',null],['task','Tareas',/^(task-|idle$)/],['isr','Interrupciones',/^isr-/],['api','Llamadas a la API',/^api/],['print','Mensajes',/^print$/],['mark','Marcas',/^mark/],['timer','Timers',/^timer-/],['sys','Sistema',/^(start|stop|init|sysdesc|systime|task-info|stack-info|module|name|overflow|data|heap|other)$/]];
/** Índices de los eventos que pasan el filtro (contexto, grupo y texto). */
function filterEvents(rec,f){const E=rec.events,C=rec.contexts,g=GROUPS.find(x=>x[0]===f.group),re=g&&g[2],q=(f.q||'').trim().toLowerCase(),ci=f.ctx==null||f.ctx===''?-1:+f.ctx;
  const out=new Int32Array(E.length);let n=0;
  for(let i=0;i<E.length;i++){const e=E[i];
    if(ci>=0&&e.ctx!==ci&&e.target!==ci)continue;
    if(re&&!re.test(e.type))continue;
    if(q&&(e.name+'\u0001'+e.res+'\u0001'+e.detail+'\u0001'+(C[e.ctx]?C[e.ctx].name:'')).toLowerCase().indexOf(q)<0)continue;
    out[n++]=i;}
  return out.subarray(0,n);}
/** Paso del eje de tiempo (1-2-5) para unos `px` píxeles entre marcas. */
function niceStep(span,W,px){const raw=span/Math.max(1,W/(px||90)),p=Math.pow(10,Math.floor(Math.log10(raw))),m=raw/p;return (m<=1?1:m<=2?2:m<=5?5:10)*p;}
function axisLabel(t,step){const a=Math.abs(step);if(a<1e3)return t.toFixed(0)+' ns';if(a<1e6)return (t/1e3).toFixed(a<1e4?(a<2e3?1:0):0).replace(/\.0$/,'')+' µs';if(a<1e9)return +(t/1e6).toFixed(a<1e7?(a<1e6*2?1:0):0)+' ms';return +(t/1e9).toFixed(a<1e10?1:0)+' s';}

/* ---------- colores ---------- */
const TCOL={dark:['#8AB4F8','#81C995','#FDD663','#F28B82','#FCAD70','#78D9C6','#FF8BCB','#A8C7FA','#E6C46A','#B3E28D'],light:['#1A73E8','#188038','#B06000','#C5221F','#C26401','#00796B','#C2185B','#3367D6','#8A6D00','#4E8A1E']};
const ICOL={dark:['#C58AF9','#D7AEFB','#AF5CF7','#E3B8FF'],light:['#9334E6','#7627BB','#A142F4','#681DA8']};

function createVisor(o){
  const $=s=>document.querySelector(s),esc=o.esc,T=o.T;
  const cssv=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const theme=()=>document.documentElement.dataset.theme==='light'?'light':'dark';
  let D=null;                  // {rec, an, label, kind, src, color[], names[]}
  const V={t0:0,t1:1};         // ventana visible (ns)
  let cursor=null,meas=null,sel=-1,view='tl',allIsr=false,hover=null,drag=null,raf=0,ctxSel=-1,cpuMode='ctx';
  let FL=null,flt={ctx:'',group:'all',q:''};
  const RH=20,AX=26;
  const el={cv:$('#tl'),wrap:$('#tlWrap'),bar:$('#tvBar'),views:$('#tvViews'),src:$('#tvSrc'),read:$('#tvRead'),zoom:$('#tvZoom'),fit:$('#tvFit'),all:$('#tvAllIsr'),
    list:$('#tvList'),listIn:$('#tvListIn'),cnt:$('#tvCount'),fCtx:$('#tvFCtx'),fType:$('#tvFType'),fQ:$('#tvFQ'),ctx:$('#tvCtxBox'),cpu:$('#tvCpuCv'),cpuWrap:$('#tvCpuWrap'),cpuLeg:$('#tvCpuLeg'),term:$('#tvTermBox'),sys:$('#tvSysBox')};

  /* ---------- carga ---------- */
  function colors(rec){const th=theme(),tc=TCOL[th],ic=ICOL[th];let k=0,j=0;
    return rec.contexts.map(c=>c.kind==='idle'?cssv('--faint'):c.kind==='sched'?cssv('--muted'):c.kind==='isr'||c.kind==='timer'?(c.color&&th==='dark'?c.color:ic[j++%ic.length]):(c.color&&th==='dark'?c.color:tc[k++%tc.length]));}
  /** Carga una grabación ya decodificada ({rec, an}) o una traza classbots-trace v1. */
  function load(src,label,kind){
    if(!src){D=null;cursor=meas=null;sel=-1;FL=null;renderAll();return;}
    let rec,an;
    if(src.rec){rec=src.rec;an=src.an||T.analyzeRecording(rec);}
    else{rec=T.recordingFromTrace(src);an=T.analyzeRecording(rec);}
    const same=D&&D.src===src;
    // la tarea con más prioridad recibe el primer color: se asignan en el orden de las filas
    const ord=an.rows.map(i=>rec.contexts[i]),tmp=Object.assign({},rec,{contexts:ord});const cs=colors(tmp),color=[];ord.forEach((c,k)=>color[c.i]=cs[k]);
    rec.contexts.forEach(c=>{if(!color[c.i])color[c.i]=cssv('--faint');});
    D={rec,an,label:label||'',kind:kind||'file',src,color};
    if(!same){const Dur=Math.max(1,rec.duration);V.t0=0;V.t1=kind==='file'?Dur:Math.min(Dur,Math.max(20e6,Dur/4));cursor=meas=null;sel=-1;ctxSel=-1;FL=null;
      if(el.fCtx)el.fCtx.innerHTML='<option value="">Todos los contextos</option>'+an.rows.filter(i=>an.used[i]).map(i=>'<option value="'+i+'">'+esc(rec.contexts[i].name)+'</option>').join('');
      flt.ctx='';if(el.fCtx)el.fCtx.value='';}
    renderAll();}
  function recolor(){if(D){const ord=D.an.rows.map(i=>D.rec.contexts[i]),cs=colors(Object.assign({},D.rec,{contexts:ord}));ord.forEach((c,k)=>D.color[c.i]=cs[k]);}renderAll();}

  /* ---------- línea de tiempo ---------- */
  const visRows=()=>!D?[]:D.an.rows.filter(i=>{const c=D.rec.contexts[i];return allIsr||D.an.used[i]||c.kind==='task';});
  const LWof=W=>Math.max(96,Math.min(160,Math.round(W*0.14)));
  const geo=()=>{const W=el.wrap.clientWidth||600,LW=LWof(W);return {W,LW,X:t=>LW+(t-V.t0)/(V.t1-V.t0)*(W-LW-10),tAt:x=>V.t0+(x-LW)/(W-LW-10)*(V.t1-V.t0)};};
  const patterns={};
  function hatch(cx,color){const k=color+theme();if(patterns[k])return patterns[k];const c=document.createElement('canvas');c.width=c.height=6;const g=c.getContext('2d');g.strokeStyle=color;g.globalAlpha=.55;g.lineWidth=1.2;g.beginPath();g.moveTo(0,6);g.lineTo(6,0);g.moveTo(-1,1);g.lineTo(1,-1);g.moveTo(5,7);g.lineTo(7,5);g.stroke();return patterns[k]=cx.createPattern(c,'repeat');}
  /** Dibuja los intervalos visibles de una lista [s,e,…]. Los anchos se funden con los vecinos; los de menos de un píxel suman
      cobertura por columna y se pintan con más o menos opacidad (así una ISR de cada milisegundo no parece una barra continua). */
  let cov=new Float32Array(0);
  const LEV=[.3,.5,.75,1];
  function spans(cx,sp,X,LW,W,y,h){if(!sp.length)return 0;let k=T.spanFrom(sp,V.t0),a0=-1,a1=-1,n=0,any=false;const R=W-10;
    if(cov.length<W+2)cov=new Float32Array(W+2);else cov.fill(0,0,W+2);
    for(;k<sp.length;k+=2){const s=sp[k];if(s>=V.t1)break;let a=X(s),b=X(sp[k+1]);if(b<LW)continue;if(a<LW)a=LW;if(b>R)b=R;
      if(b-a<1.5){let x=a;while(x<b){const px=Math.floor(x),nx=Math.min(b,px+1);cov[px]+=nx-x;x=nx;}if(b<=a)cov[Math.floor(a)]+=0.05;any=true;continue;}
      if(a1>=0&&a<=a1+0.5){if(b>a1)a1=b;}else{if(a1>=0){cx.fillRect(a0,y,a1-a0,h);n++;}a0=a;a1=b;}}
    if(a1>=0){cx.fillRect(a0,y,a1-a0,h);n++;}
    if(any){const ga=cx.globalAlpha;for(let l=0;l<LEV.length;l++){const lo=l?LEV[l-1]:0,hi=LEV[l];cx.globalAlpha=ga*Math.max(.35,hi);cx.beginPath();let m=0;
        for(let px=Math.floor(LW);px<=R;px++){const c=cov[px];if(!c)continue;const v=Math.min(1,.25+c);if(v>lo&&v<=hi){cx.rect(px,y,1,h);m++;}}
        if(m){cx.fill();n+=m;}}cx.globalAlpha=ga;}
    return n;}
  function stateAt(i,t){const A=D.an,f=(sp)=>{const k=T.spanFrom(sp,t);return k<sp.length&&sp[k]<=t;};if(f(A.run[i]))return 'corre';if(f(A.ready[i]))return 'lista';if(f(A.blocked[i]))return 'bloqueada';return '';}
  function drawTl(){
    const cv=el.cv,wrap=el.wrap;if(!cv||!cv.offsetParent)return;const t0=performance.now();
    const {W,LW,X}=geo(),dpr=window.devicePixelRatio||1,cx=cv.getContext('2d');
    const ink=cssv('--ink'),muted=cssv('--muted'),faint=cssv('--faint'),line=cssv('--line'),raised=cssv('--raised'),accent=cssv('--accent');
    if(!D){cv.style.height='60px';cv.width=W*dpr;cv.height=60*dpr;cx.setTransform(dpr,0,0,dpr,0,0);cx.fillStyle=muted;cx.font='12px Inter,system-ui,sans-serif';cx.fillText(o.emptyText?o.emptyText():'Sin traza.',16,34);return;}
    const rows=visRows(),H=AX+rows.length*RH+8;
    if(cv.style.height!==H+'px')cv.style.height=H+'px';
    if(cv.width!==Math.round(W*dpr)||cv.height!==Math.round(H*dpr)){cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);}
    cx.setTransform(dpr,0,0,dpr,0,0);cx.clearRect(0,0,W,H);
    const sc=wrap.scrollTop,vh=wrap.clientHeight||H,r0=Math.max(0,Math.floor((sc-AX)/RH)-1),r1=Math.min(rows.length,Math.ceil((sc+vh)/RH)+1);
    const span=V.t1-V.t0,step=niceStep(span,W-LW,90);
    // rejilla
    cx.fillStyle=line;for(let t=Math.ceil(V.t0/step)*step;t<=V.t1;t+=step){const x=Math.round(X(t))+.5;if(x>=LW)cx.fillRect(x,AX,1,H-AX);}
    const A=D.an,C=D.rec.contexts;let drawn=0;
    for(let r=r0;r<r1;r++){const i=rows[r],c=C[i],y=AX+r*RH,col=D.color[i],used=A.used[i];
      if(r%2){cx.fillStyle=line;cx.globalAlpha=.5;cx.fillRect(0,y,W,RH);cx.globalAlpha=1;}
      if(i===ctxSel){cx.fillStyle=cssv('--accentTint');cx.fillRect(0,y,W,RH);}
      cx.fillStyle=col;cx.globalAlpha=used?1:.35;cx.fillRect(8,y+6,3,RH-12);cx.globalAlpha=1;
      cx.font=(c.kind==='task'?'500 ':'')+'11.5px Inter,system-ui,sans-serif';cx.fillStyle=used?ink:faint;cx.textAlign='left';
      const pr=c.kind==='task'&&c.prio!=null?String(c.prio):'',pw=pr?cx.measureText(pr).width+6:0;let nm=c.name;while(nm.length>3&&cx.measureText(nm).width>LW-22-pw)nm=nm.slice(0,-2)+'…';
      cx.fillText(nm,16,y+RH/2+4);if(pr){cx.fillStyle=faint;cx.font='10.5px Inter,system-ui,sans-serif';cx.textAlign='right';cx.fillText(pr,LW-6,y+RH/2+4);cx.textAlign='left';}
      // bloqueada: vacía (una línea fina); lista: rayada; corre: sólida
      cx.fillStyle=faint;cx.globalAlpha=.45;drawn+=spans(cx,A.blocked[i],X,LW,W,y+RH/2,1);cx.globalAlpha=1;
      cx.fillStyle=hatch(cx,col);drawn+=spans(cx,A.ready[i],X,LW,W,y+4,RH-8);
      cx.fillStyle=col;drawn+=spans(cx,A.run[i],X,LW,W,y+3,RH-6);}
    // eventos de la API, mensajes y marcas: marcas pequeñas en la fila de su contexto
    const rowOf=new Int32Array(C.length).fill(-1);rows.forEach((i,r)=>rowOf[i]=r);
    const E=D.rec.events,k0=T.eventAt(A,V.t0),k1=T.eventAt(A,V.t1),last=new Float64Array(C.length).fill(-9);
    for(let k=k0;k<k1;k++){const e=E[k],ty=e.type;if(ty!=='api'&&ty!=='print'&&ty!=='mark'&&ty!=='task-ready'&&ty!=='task-block'&&ty!=='heap'&&ty!=='data')continue;
      const r=rowOf[ty==='task-ready'||ty==='task-block'?e.target:e.ctx];if(r<r0||r>=r1)continue;const x=Math.round(X(e.t));const ci=ty==='task-ready'||ty==='task-block'?e.target:e.ctx;if(last[ci]===x)continue;last[ci]=x;
      const y=AX+r*RH;cx.fillStyle=ty==='print'?accent:ty==='task-block'?cssv('--bad'):ty==='task-ready'?cssv('--ok'):ink;cx.globalAlpha=ty==='api'?.55:.9;cx.fillRect(x,y+RH-5,1,4);}
    cx.globalAlpha=1;
    // marcas con duración: una franja sobre la fila
    A.marks.forEach(m=>{const r=rowOf[m.ctx];if(r<r0||r>=r1||m.e<V.t0||m.s>V.t1)return;const a=Math.max(LW,X(m.s)),b=Math.min(W-10,X(m.e));cx.fillStyle=cssv('--sim');cx.fillRect(a,AX+r*RH+1,Math.max(1,b-a),2);});
    if(sel>=0&&E[sel]){const e=E[sel],ci=(e.type==='task-ready'||e.type==='task-block'||e.type==='task-run')&&e.target!=null?e.target:e.ctx,r=rowOf[ci],x=X(e.t);if(r>=0&&x>=LW&&x<=W-10){cx.strokeStyle=accent;cx.lineWidth=1.5;cx.beginPath();cx.arc(x,AX+r*RH+RH/2,5,0,7);cx.stroke();}}
    // medida (Mayús + arrastrar)
    if(meas){const a=X(Math.min(meas.a,meas.b)),b=X(Math.max(meas.a,meas.b));cx.fillStyle=cssv('--accentTint');cx.fillRect(Math.max(LW,a),AX,Math.max(0,Math.min(W-10,b)-Math.max(LW,a)),H-AX);cx.fillStyle=accent;[a,b].forEach(x=>{if(x>=LW&&x<=W-10)cx.fillRect(Math.round(x),AX,1,H-AX);});}
    // cursor
    if(cursor!=null){const x=Math.round(X(cursor));if(x>=LW&&x<=W-10){cx.fillStyle=accent;cx.fillRect(x-1,AX,2,H-AX);}}
    if(hover&&!drag){const x=Math.round(hover.x);if(x>=LW&&x<=W-10){cx.fillStyle=muted;cx.globalAlpha=.5;cx.fillRect(x,AX,1,H-AX);cx.globalAlpha=1;}}
    if(o.overlay)o.overlay(cx,t=>X(t),AX+sc,H,LW,W);
    // eje (fijo arriba aunque se desplacen las filas)
    cx.fillStyle=raised;cx.fillRect(0,sc,W,AX);cx.fillStyle=line;cx.fillRect(LW,sc+AX-1,W-LW,1);
    cx.font='10.5px Inter,system-ui,sans-serif';cx.textAlign='center';
    for(let t=Math.ceil(V.t0/step)*step;t<=V.t1;t+=step){const x=X(t);if(x<LW+12||x>W-24)continue;cx.fillStyle=line;cx.fillRect(Math.round(x),sc+AX-6,1,5);cx.fillStyle=faint;cx.fillText(axisLabel(t,step),x,sc+15);}
    cx.textAlign='left';cx.font='600 10.5px Inter,system-ui,sans-serif';cx.fillStyle=D.kind==='real'?cssv('--accentInk'):faint;cx.fillText(o.kindLabel?o.kindLabel(D.kind):'',12,sc+15);
    const tag=(x,txt,c)=>{cx.font='600 10.5px Inter,system-ui,sans-serif';const w=cx.measureText(txt).width+10;let a=Math.round(x-w/2);a=Math.max(LW,Math.min(W-10-w,a));cx.fillStyle=c;cx.beginPath();cx.roundRect?cx.roundRect(a,sc+3,w,17,6):cx.rect(a,sc+3,w,17);cx.fill();cx.fillStyle=cssv('--onAccent');cx.fillText(txt,a+5,sc+15);};
    if(meas&&meas.a!==meas.b){const a=X(Math.min(meas.a,meas.b)),b=X(Math.max(meas.a,meas.b));tag((a+b)/2,'Δt '+fmtDur(Math.abs(meas.b-meas.a)),accent);}
    else if(cursor!=null){const x=X(cursor);if(x>=LW&&x<=W-10)tag(x,fmtSec(cursor)+' s',accent);}
    drawTl.ms=performance.now()-t0;drawTl.spans=drawn;
    readout();}
  function readout(){if(!el.read)return;if(!D){el.read.textContent='';return;}const p=[];
    if(hover){const rows=visRows(),i=rows[hover.r],t=geo().tAt(hover.x);p.push(fmtSec(t)+' s');if(i!=null){const st=stateAt(i,t);p.push(D.rec.contexts[i].name+(st?': '+st:''));}}
    else if(cursor!=null)p.push('Cursor '+fmtSec(cursor)+' s');
    if(meas&&meas.a!==meas.b)p.push('Δt '+fmtDur(Math.abs(meas.b-meas.a)));
    p.push('Vista '+fmtDur(V.t1-V.t0));
    el.read.textContent=p.join(' · ');}
  const req=()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;drawView();});};
  function setView(a,b,quiet){if(!D)return;const Dur=Math.max(1,D.rec.duration),min=Math.max(200,Dur/2e7);let s=Math.max(min,Math.min(Dur,b-a));a=Math.max(0,Math.min(Dur-s,a));V.t0=a;V.t1=a+s;syncZoom();if(!quiet)req();}
  function zoomAt(f,tc){const s=V.t1-V.t0,ns=s*f,k=(tc-V.t0)/s;setView(tc-k*ns,tc-k*ns+ns);}
  function syncZoom(){if(!el.zoom||!D)return;const Dur=Math.max(1,D.rec.duration),min=Math.max(200,Dur/2e7),v=Math.log((V.t1-V.t0)/Dur)/Math.log(min/Dur);el.zoom.value=String(Math.round(1000*Math.max(0,Math.min(1,v))));}
  function fit(){if(D)setView(0,D.rec.duration);}
  function center(t){const s=V.t1-V.t0;if(t<V.t0+s*0.05||t>V.t1-s*0.05)setView(t-s/2,t+s/2);}
  function setCursor(t,fromList){cursor=t;if(D&&!fromList){const k=T.eventAt(D.an,t);let best=k;if(k>0&&(k>=D.rec.events.length||Math.abs(D.rec.events[k-1].t-t)<=Math.abs(D.rec.events[k].t-t)))best=k-1;sel=Math.min(best,D.rec.events.length-1);if(view==='ev')scrollToSel();}req();}

  const cv=el.cv;
  if(cv){cv.tabIndex=0;
    cv.addEventListener('wheel',e=>{if(!D)return;const r=cv.getBoundingClientRect(),{LW,tAt}=geo(),x=e.clientX-r.left;
      if(x<LW&&el.wrap.scrollHeight>el.wrap.clientHeight+1)return;                         // sobre los nombres: desplaza las filas
      e.preventDefault();if(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)){const d=(e.deltaX||e.deltaY)/(r.width-LW)*(V.t1-V.t0);setView(V.t0+d,V.t1+d);return;}
      zoomAt(Math.exp(Math.max(-60,Math.min(60,e.deltaY*(e.deltaMode===1?20:1)))*0.0025),tAt(Math.max(LW,x)));},{passive:false});
    cv.addEventListener('pointerdown',e=>{if(!D||e.button!==0)return;const r=cv.getBoundingClientRect(),{LW,tAt}=geo(),x=e.clientX-r.left;if(x<LW){const rr=Math.floor((e.clientY-r.top-AX)/RH),i=visRows()[rr];if(i!=null){ctxSel=i;if(o.onContext)o.onContext(i);req();}return;}
      cv.setPointerCapture(e.pointerId);drag={x:e.clientX,v0:V.t0,v1:V.t1,shift:e.shiftKey,ta:tAt(x),moved:false};if(e.shiftKey)meas={a:drag.ta,b:drag.ta};cv.style.cursor=e.shiftKey?'col-resize':'grabbing';});
    cv.addEventListener('pointermove',e=>{if(!D)return;const r=cv.getBoundingClientRect(),{LW,tAt,W}=geo(),x=e.clientX-r.left;
      if(drag){if(Math.abs(e.clientX-drag.x)>3)drag.moved=true;if(drag.shift){meas.b=tAt(Math.max(LW,Math.min(W-10,x)));req();return;}
        const d=-(e.clientX-drag.x)/(r.width-LW-10)*(drag.v1-drag.v0);setView(drag.v0+d,drag.v1+d);return;}
      hover=x>=LW?{x,r:Math.floor((e.clientY-r.top-AX)/RH)}:null;req();});
    cv.addEventListener('pointerleave',()=>{hover=null;req();});
    cv.addEventListener('pointerup',e=>{if(!drag)return;const r=cv.getBoundingClientRect(),{tAt}=geo(),d=drag;drag=null;cv.style.cursor='';
      if(d.shift){if(!d.moved)meas=null;req();return;}
      if(!d.moved){const t=tAt(e.clientX-r.left);meas=null;setCursor(t);if(o.onPick)o.onPick(t);}});
    cv.addEventListener('dblclick',e=>{if(!D)return;const r=cv.getBoundingClientRect();if(e.clientX-r.left<geo().LW)return;fit();});
    cv.addEventListener('keydown',e=>{if(!D)return;const s=V.t1-V.t0;let h=true;
      if(e.key==='ArrowLeft')setView(V.t0-s*.1,V.t1-s*.1);else if(e.key==='ArrowRight')setView(V.t0+s*.1,V.t1+s*.1);else if(e.key==='+'||e.key==='=')zoomAt(1/1.5,cursor!=null?cursor:(V.t0+V.t1)/2);else if(e.key==='-')zoomAt(1.5,cursor!=null?cursor:(V.t0+V.t1)/2);else if(e.key==='Home'||e.key==='0')fit();else if(e.key==='Escape'){meas=null;req();}else h=false;if(h)e.preventDefault();});
  }
  if(el.wrap)el.wrap.addEventListener('scroll',()=>req());
  if(el.zoom)el.zoom.addEventListener('input',()=>{if(!D)return;const Dur=Math.max(1,D.rec.duration),min=Math.max(200,Dur/2e7),s=Dur*Math.pow(min/Dur,+el.zoom.value/1000),c=cursor!=null&&cursor>=V.t0&&cursor<=V.t1?cursor:(V.t0+V.t1)/2,k=(c-V.t0)/(V.t1-V.t0);setView(c-k*s,c-k*s+s);});
  if(el.fit)el.fit.addEventListener('click',fit);
  if(el.all)el.all.addEventListener('change',()=>{allIsr=el.all.checked;req();});

  /* ---------- lista de eventos (virtualizada) ---------- */
  const LH=24;
  function evFilter(){if(!D)return;FL=filterEvents(D.rec,flt);if(el.listIn)el.listIn.style.height=(FL.length*LH)+'px';el.cnt.textContent=FL.length===D.rec.events.length?grp(D.rec.events.length)+' eventos':grp(FL.length)+' de '+grp(D.rec.events.length)+' eventos';drawList();}
  function drawList(){if(!el.list||!el.list.offsetParent||!D)return;if(!FL)return evFilter();
    const top=el.list.scrollTop,h=el.list.clientHeight,a=Math.max(0,Math.floor(top/LH)-6),b=Math.min(FL.length,Math.ceil((top+h)/LH)+6),E=D.rec.events,C=D.rec.contexts;let s='';
    for(let k=a;k<b;k++){const i=FL[k],e=E[i],c=C[e.ctx];
      s+='<div class="tvr'+(i===sel?' sel':'')+(e.type==='print'?' pr':e.type==='overflow'?' ov':'')+'" role="row" aria-selected="'+(i===sel)+'" data-i="'+i+'" style="top:'+(k*LH)+'px"><span class="n">'+i+'</span><span class="t">'+fmtSec(e.t)+'</span><span class="c"><i style="background:'+(D.color[e.ctx]||'')+'"></i>'+esc(c?c.name:'')+'</span><span class="e">'+esc(e.name)+'</span><span class="r">'+esc(e.res)+'</span><span class="d" title="'+esc(e.detail)+'">'+esc(e.detail)+'</span></div>';}
    el.listIn.innerHTML=s;}
  function scrollToSel(){if(!FL||sel<0||!el.list)return;let lo=0,hi=FL.length;while(lo<hi){const m=(lo+hi)>>1;if(FL[m]<sel)lo=m+1;else hi=m;}const k=Math.min(lo,FL.length-1);if(k<0)return;
    const y=k*LH,top=el.list.scrollTop,h=el.list.clientHeight;if(y<top||y+LH>top+h)el.list.scrollTop=Math.max(0,y-h/2);drawList();}
  function selectEvent(i,keepView){if(!D||i<0||i>=D.rec.events.length)return;sel=i;cursor=D.rec.events[i].t;meas=null;if(!keepView)center(cursor);drawList();req();if(o.onSelect)o.onSelect(i);}
  if(el.list){el.list.addEventListener('scroll',()=>drawList());
    el.list.addEventListener('click',e=>{const r=e.target.closest('.tvr');if(r)selectEvent(+r.dataset.i);});
    el.list.addEventListener('dblclick',e=>{const r=e.target.closest('.tvr');if(r){selectEvent(+r.dataset.i);setViewName('tl');}});
    el.list.addEventListener('keydown',e=>{if(!FL||!FL.length)return;let lo=0,hi=FL.length;while(lo<hi){const m=(lo+hi)>>1;if(FL[m]<sel)lo=m+1;else hi=m;}
      const k=e.key==='ArrowDown'?lo+(FL[lo]===sel?1:0):e.key==='ArrowUp'?lo-1:e.key==='PageDown'?lo+10:e.key==='PageUp'?lo-10:null;if(k==null)return;e.preventDefault();selectEvent(FL[Math.max(0,Math.min(FL.length-1,k))]);scrollToSel();});}
  let qT=0;
  if(el.fCtx)el.fCtx.addEventListener('change',()=>{flt.ctx=el.fCtx.value;evFilter();});
  if(el.fType){el.fType.innerHTML=GROUPS.map(g=>'<option value="'+g[0]+'">'+g[1]+'</option>').join('');el.fType.addEventListener('change',()=>{flt.group=el.fType.value;evFilter();});}
  if(el.fQ)el.fQ.addEventListener('input',()=>{clearTimeout(qT);qT=setTimeout(()=>{flt.q=el.fQ.value;evFilter();},120);});

  /* ---------- contextos ---------- */
  function drawCtx(){if(!el.ctx)return;if(!D){el.ctx.innerHTML='';return;}const A=D.an,C=D.rec.contexts,rows=A.rows.filter(i=>A.used[i]);
    if(ctxSel<0||!A.used[ctxSel])ctxSel=rows.find(i=>C[i].kind==='task')??rows[0]??-1;
    const d=v=>v==null||!isFinite(v)?'—':fmtDur(v);
    let h='<div class="tvctx"><div class="scroll"><table class="tvt"><thead><tr><th>Contexto</th><th>Tipo</th><th class="r">Prioridad</th><th class="r" title="De lista (o de la primera vez que corre) hasta que se bloquea; en una ISR, cada entrada">Activaciones</th><th class="r opt" title="Veces que recibe la CPU">Corre</th><th class="r">Tiempo total</th><th class="r opt">Mín</th><th class="r">Máx</th><th class="r">Prom.</th><th class="r">CPU</th><th class="r opt" title="De lista hasta que corre">Latencia máx.</th><th class="r opt">Pila</th></tr></thead><tbody>';
    rows.forEach(i=>{const c=C[i],s=A.stats[i];h+='<tr data-ci="'+i+'"'+(i===ctxSel?' class="on" aria-selected="true"':'')+'><td><i class="sw" style="background:'+D.color[i]+'"></i>'+esc(c.name)+'</td><td>'+KIND[c.kind]+'</td><td class="r mono">'+(c.prio!=null&&c.kind==='task'?c.prio:'—')+'</td><td class="r mono">'+s.activations+'</td><td class="r mono opt">'+s.runs+'</td><td class="r mono">'+d(s.runTotal)+'</td><td class="r mono opt">'+d(s.runMin)+'</td><td class="r mono">'+d(s.runMax)+'</td><td class="r mono">'+d(s.runAvg)+'</td><td class="r mono">'+pct(s.cpu)+'</td><td class="r mono opt">'+(c.kind==='task'?d(s.latMax):'—')+'</td><td class="r mono opt">'+(c.stack?c.stack.size+' B':'—')+'</td></tr>';});
    h+='</tbody></table></div>';
    if(ctxSel>=0){const c=C[ctxSel],s=A.stats[ctxSel],tot=Math.max(1,D.rec.duration);
      const by=k=>[...s.blockedBy].filter(([j,v])=>v>0&&(k==='task'?C[j].kind==='task':k==='isr'?C[j].kind==='isr':k==='sched'?C[j].kind==='sched':k==='timer'?C[j].kind==='timer':C[j].kind==='idle')).sort((a,b)=>b[1]-a[1]);
      const sum=L=>L.reduce((a,x)=>a+x[1],0),bar=(v,ref)=>'<i class="bar"><b style="width:'+Math.min(100,100*v/Math.max(1,ref))+'%"></b></i>';
      const line=(lbl,v,ref,sub)=>'<div class="tvl'+(sub?' sub':'')+'"><span>'+lbl+'</span>'+bar(v,ref)+'<span class="mono">'+fmtDur(v)+'</span></div>';
      const grpL=(lbl,L)=>{const v=sum(L);return line(lbl,v,s.readyTotal)+L.slice(0,8).map(([j,x])=>line(esc(C[j].name),x,s.readyTotal,true)).join('');};
      h+='<div class="tvdet"><h3><i class="sw" style="background:'+D.color[ctxSel]+'"></i>'+esc(c.name)+'<small>'+KIND[c.kind]+(c.kind==='task'&&c.prio!=null?' · prioridad '+c.prio:'')+'</small></h3>';
      h+=line('Tiempo activo ('+s.runs+' '+(s.runs===1?'vez':'veces')+')',s.runTotal,tot);
      if(c.kind==='task'){h+='<div class="tvsec">Lista sin la CPU: '+fmtDur(s.readyTotal)+'</div>'+grpL('por tareas',by('task'))+grpL('por interrupciones',by('isr'))+line('por el planificador',sum(by('sched')),s.readyTotal)+line('por timers',sum(by('timer')),s.readyTotal)+(sum(by('idle'))?line('por Idle',sum(by('idle')),s.readyTotal):'');
        h+='<div class="tvsec">Sin estar lista: '+fmtDur(s.delayed+s.suspended)+'</div>'+line('en retardo',s.delayed,tot)+line('suspendida o en espera',s.suspended,tot);
        h+='<div class="tvsec">Por activación</div><dl class="tvdl"><dt>Respuesta máx. / prom.</dt><dd class="mono">'+d(s.respMax)+' / '+d(s.respAvg)+'</dd><dt>Latencia máx. / prom.</dt><dd class="mono">'+d(s.latMax)+' / '+d(s.latAvg)+'</dd><dt>CPU máx. / prom.</dt><dd class="mono">'+d(s.runMax)+' / '+d(s.runAvg)+'</dd></dl>';}
      else h+='<dl class="tvdl"><dt>Entradas</dt><dd class="mono">'+s.runs+'</dd><dt>Duración máx. / prom.</dt><dd class="mono">'+d(s.runMax)+' / '+d(s.runAvg)+'</dd><dt>CPU</dt><dd class="mono">'+pct(s.cpu)+'</dd></dl>';
      h+='</div>';}
    el.ctx.innerHTML=h+'</div>';}
  if(el.ctx)el.ctx.addEventListener('click',e=>{const r=e.target.closest('tr[data-ci]');if(r){ctxSel=+r.dataset.ci;drawCtx();req();}});

  /* ---------- carga de CPU ---------- */
  function drawCpu(){const cv=el.cpu;if(!cv||!cv.offsetParent)return;const W=el.cpuWrap.clientWidth||600,H=Math.max(140,el.cpuWrap.clientHeight||200),dpr=window.devicePixelRatio||1,cx=cv.getContext('2d');
    cv.width=W*dpr;cv.height=H*dpr;cv.style.height=H+'px';cx.setTransform(dpr,0,0,dpr,0,0);cx.clearRect(0,0,W,H);
    const faint=cssv('--faint'),line=cssv('--line'),L=44,R=W-10,Tp=10,B=H-22;if(!D){el.cpuLeg.innerHTML='';return;}
    const bins=Math.max(10,Math.floor((R-L)/3)),load=T.cpuLoad(D.an,V.t0,V.t1,bins),C=D.rec.contexts,bw=(R-L)/bins;
    // escala: hasta el máximo de la ventana redondeado (10 %, 20 %, 50 %, 100 %), para que una carga baja se lea
    const order=D.an.rows.filter(i=>load[i]&&C[i].kind!=='idle');let mx=0;for(let b=0;b<bins;b++){let v=0;order.forEach(i=>v+=load[i][b]);if(v>mx)mx=v;}
    const top=[.01,.02,.05,.1,.2,.5,1].find(x=>x>=mx*1.02)||1,Y=v=>B-(B-Tp)*Math.min(1,v/top);
    cx.font='10.5px Inter,system-ui,sans-serif';cx.fillStyle=faint;cx.textAlign='right';
    [0,.25,.5,.75,1].forEach(f=>{const y=Y(f*top);cx.fillStyle=line;cx.fillRect(L,Math.round(y),R-L,1);cx.fillStyle=faint;cx.fillText(+(f*top*100).toFixed(2)+' %',L-6,y+4);});
    const step=niceStep(V.t1-V.t0,R-L,110);cx.textAlign='center';for(let t=Math.ceil(V.t0/step)*step;t<=V.t1;t+=step){const x=L+(t-V.t0)/(V.t1-V.t0)*(R-L);cx.fillText(axisLabel(t,step),x,H-6);}
    const acc=new Float64Array(bins);
    if(cpuMode==='total'){cx.fillStyle=cssv('--accent');cx.globalAlpha=.85;for(let b=0;b<bins;b++){let v=0;order.forEach(i=>v+=load[i][b]);v=Math.min(1,v);cx.fillRect(L+b*bw,Y(v),Math.max(1,bw-0.5),B-Y(v));}cx.globalAlpha=1;
      el.cpuLeg.innerHTML='<span><i style="background:'+cssv('--accent')+'"></i>CPU ocupada (todo menos Idle)</span>';}
    else{order.forEach(i=>{cx.fillStyle=D.color[i];const l=load[i];for(let b=0;b<bins;b++){const v=l[b];if(!v)continue;const y0=acc[b];cx.fillRect(L+b*bw,Y(y0+v),Math.max(1,bw-0.5),Y(y0)-Y(y0+v));acc[b]=y0+v;}});
      el.cpuLeg.innerHTML=order.map(i=>'<span><i style="background:'+D.color[i]+'"></i>'+esc(C[i].name)+' '+pct(D.an.stats[i].cpu)+'</span>').join('');}
    el.cpuLeg.insertAdjacentHTML('beforeend','<span class="note">Ventana de la línea de tiempo: '+fmtDur(V.t1-V.t0)+' en tramos de '+fmtDur((V.t1-V.t0)/bins)+(top<1?' · escala hasta '+Math.round(top*100)+' %':'')+'</span>');}
  document.querySelectorAll('#tvCpuMode [data-cpu]').forEach(b=>b.addEventListener('click',()=>{cpuMode=b.dataset.cpu;document.querySelectorAll('#tvCpuMode [data-cpu]').forEach(x=>x.setAttribute('aria-pressed',x===b));drawCpu();}));

  /* ---------- terminal ---------- */
  function drawTerm(){if(!el.term)return;if(!D){el.term.innerHTML='';return;}const E=D.rec.events,C=D.rec.contexts,P=[];for(let i=0;i<E.length&&P.length<5000;i++)if(E[i].type==='print')P.push(i);
    el.term.innerHTML=P.length?P.map(i=>{const e=E[i];return '<div class="tvp'+(e.level===1?' warn':e.level===2?' bad':'')+(i===sel?' sel':'')+'" data-i="'+i+'"><span class="t">'+fmtSec(e.t)+'</span><span class="c"><i style="background:'+D.color[e.ctx]+'"></i>'+esc(C[e.ctx].name)+'</span><span class="m">'+esc(e.detail)+'</span></div>';}).join(''):'<p class="note">La traza no tiene mensajes (SEGGER_SYSVIEW_Print, printk o printf del firmware).</p>';}
  if(el.term)el.term.addEventListener('click',e=>{const r=e.target.closest('.tvp');if(r){selectEvent(+r.dataset.i);drawTerm();}});

  /* ---------- sistema ---------- */
  function drawSys(){if(!el.sys)return;if(!D){el.sys.innerHTML='';return;}const r=D.rec,t=r.target,s=D.an.summary,h=r.header||{},dur=Math.max(1,r.duration),C=r.contexts;
    const kv=(L)=>'<dl class="tvdl">'+L.filter(x=>x).map(([k,v])=>'<dt>'+k+'</dt><dd>'+v+'</dd>').join('')+'</dl>';
    const card=(tt,L)=>'<section class="tvcard"><h3>'+tt+'</h3>'+kv(L)+'</section>';
    const tasksT=C.filter(c=>c.kind==='task').reduce((a,c)=>a+D.an.stats[c.i].runTotal,0),isSv=D.kind==='file'&&r.bytes>0;
    el.sys.innerHTML='<div class="tvsys">'+
      card('Sistema objetivo',[['Nombre',esc(t.name||'—')],['Sistema operativo',esc(t.os||'—')],['Dispositivo',esc(t.device||'—')],['Núcleo',esc(t.core||'—')],['Frecuencia de CPU',fmtHz(t.cpuFreq)],isSv&&['Frecuencia de ciclos',fmtHz(t.cycleFreq)],isSv&&['Periodo de ciclo',fmtDur(1e9/t.cycleFreq)],isSv&&['Base de ids',esc('0x'+(t.ramBase>>>0).toString(16).toUpperCase())+' · corrimiento '+t.idShift],t.timeOffset!=null&&['Hora al inicio',fmtSec(t.timeOffset)+' s']])+
      card('Grabación',[['Origen',esc(D.label||'—')],h.Title&&['Título',esc(h.Title)],h.Author&&['Autor',esc(h.Author)],h.Description&&['Descripción',esc(h.Description)],(h.Date||h['Host time'])&&['Hora del equipo',esc(h.Date||h['Host time'])],['Duración',fmtSec(r.duration)+' s'],['Número de eventos',grp(s.events)],['Frecuencia de eventos',grp(Math.round(s.events/(dur/1e9)))+' eventos/s'],['Desbordamientos',s.overflows?s.overflows+' ('+s.lost+' paquetes perdidos)':'0'],isSv&&['Fin de la grabación',r.stopped?'sí':'no: el archivo termina sin «Stop» (búfer volcado o captura cortada)']])+
      card('Análisis',[isSv&&['Tamaño',grp(r.bytes)+' bytes'],isSv&&['Flujo',grp(Math.round(r.bytes/(dur/1e9)))+' bytes/s'],isSv&&['Tabla de la API',{'freertos-legacy':'FreeRTOS (API legacy, ESP-IDF)','freertos-v11':'FreeRTOS V11',zephyr:'Zephyr',none:'—'}[t.api]],['Carga de CPU',pct(s.cpuLoad)],['Tiempo en Idle',fmtDur(s.idleTime)],s.schedTime&&['Tiempo en el planificador',fmtDur(s.schedTime)],s.inferredBlocks&&['Bloqueos deducidos',s.inferredBlocks+' (el puerto no avisa cuando una tarea se bloquea)']])+
      card('Tareas',[['Número de tareas',s.tasks],['Cambios de tarea',grp(s.taskSwitches)],['Tiempo de tareas',fmtDur(tasksT)+' · '+pct(tasksT/dur)]])+
      card('Interrupciones',[['Número de ISR',s.isrs+(s.isrs!==s.isrsUsed?' ('+s.isrsUsed+' usadas)':'')],['Interrupciones',grp(s.interrupts)],['Tiempo en interrupciones',fmtDur(s.interruptTime)+' · '+pct(s.interruptTime/dur)]])+
      card('Timers, marcas y mensajes',[['Timers',s.timers],['Ejecuciones de timers',s.timerRuns],['Tiempo en timers',fmtDur(s.timerTime)],['Marcas',s.markers],['Mensajes',s.prints]])+'</div>';}

  /* ---------- vistas ---------- */
  function setViewName(v){view=v;document.querySelectorAll('#tvViews [data-tv]').forEach(b=>b.setAttribute('aria-selected',b.dataset.tv===v));document.querySelectorAll('.tvview').forEach(p=>p.hidden=p.dataset.view!==v);
    const r=document.querySelector('#tv');if(r)r.dataset.view=v;drawView();if(v==='ev')scrollToSel();}
  function drawView(){if(view==='tl')drawTl();else if(view==='ev'){if(!FL)evFilter();else drawList();}else if(view==='ctx')drawCtx();else if(view==='cpu')drawCpu();else if(view==='term')drawTerm();else if(view==='sys')drawSys();
    if(el.src)el.src.textContent=D?D.label:'';}
  function renderAll(){FL=null;if(el.listIn)el.listIn.innerHTML='';drawView();if(view!=='ev'&&D)evFilter();}
  document.querySelectorAll('#tvViews [data-tv]').forEach(b=>b.addEventListener('click',()=>setViewName(b.dataset.tv)));
  if(typeof ResizeObserver!=='undefined'){const ro=new ResizeObserver(()=>drawView());['#tlWrap','#tvList','#tvCpuWrap'].forEach(s=>{const e=$(s);if(e)ro.observe(e);});}

  /* ---------- exportar ---------- */
  function png(){return new Promise(res=>{if(!el.cv)return res(null);el.cv.toBlob(b=>res(b),'image/png');});}
  function csv(){if(!D)return '';if(!FL)FL=filterEvents(D.rec,flt);return T.eventsCsv(D.rec,FL);}

  const api={load,recolor,draw:drawView,setView:(a,b)=>setView(a,b),getView:()=>({t0:V.t0,t1:V.t1}),fit,setCursor,selectEvent,setViewName,png,csv,
    get data(){return D;},get view(){return view;},
    /** Estado para las pruebas (no hay otra forma de mirar adentro desde la página). */
    state:()=>({view,t0:V.t0,t1:V.t1,cursor,sel,meas:meas&&{a:meas.a,b:meas.b},ctxSel,allIsr,rows:D?visRows().map(i=>D.rec.contexts[i].name):[],filtered:FL?FL.length:null,events:D?D.rec.events.length:0,drawMs:drawTl.ms||0,spans:drawTl.spans||0,label:D?D.label:'',kind:D?D.kind:''})};
  // el último visor creado queda a mano para las pruebas de la página (la app no expone su estado)
  API.active=api;
  return api;
}

const API={createVisor,fmtSec,fmtDur,filterEvents,niceStep,axisLabel,GROUPS};
if(typeof module!=='undefined'&&module.exports)module.exports=API;
else root.RTOSVisor=API;
})(typeof window!=='undefined'?window:globalThis);
