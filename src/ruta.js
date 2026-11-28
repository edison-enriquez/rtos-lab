/* Ruta de aprendizaje: temario, retos y pruebas verificables.
   Cada reto: diseño de inicio con una falla, lo que se puede cambiar, una predicción, pruebas y tres pistas.
   Las pruebas «live» se evalúan con el análisis en cada cambio; las «sim», al pulsar Verificar. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory;else root.createRuta=factory;})(this,function(R){
const mk=(nodes,edges,cfg)=>{const S={nodes:[],edges:[],cfg:Object.assign(R.clone(R.CFG0),cfg||{})},by={};let i=0,j=0;
  nodes.forEach(([kind,name,p])=>{const n={id:'n'+(++i),kind,name,x:0,y:0,p:Object.assign(R.clone(R.DEF[kind]),p||{})};S.nodes.push(n);by[name]=n;});
  (edges||[]).forEach(([a,b,x])=>S.edges.push(Object.assign({id:'e'+(++j),from:by[a].id,to:by[b].id},x||{})));return S;};
const tpl=k=>{const d=R.clone(R.TPL[k]);d.nodes.forEach(n=>n.p=Object.assign({},R.DEF[n.kind],n.p));return {nodes:d.nodes,edges:d.edges,cfg:Object.assign(R.clone(R.CFG0),d.cfg||{})};};
const r2=R.r2,TICK=['isr','SysTick',{T:1,C:0.005,nvic:15,tick:true}];

/* ---------- pruebas reutilizables ---------- */
const row=(c,name)=>c.A.rows.find(r=>r.t.name===name);
const nodeOf=(c,name)=>c.S.nodes.find(n=>n.name===name);
const issue=(c,re,sts)=>c.A.issues.find(i=>(sts||['fail','warn']).includes(i.st)&&re.test(i.title));
const T={
  Rall:()=>({kind:'live',label:'Todas las tareas cumplen su plazo (R ≤ D) en el análisis',check:c=>{const bad=c.A.rows.filter(r=>!r.ok);
    return {ok:c.A.rows.length>0&&!bad.length,detail:bad.map(r=>r.t.name+': R '+r2(r.R)+' > D '+r2(r.D)+' ms').join(' · ')||c.A.rows.length+' tareas cumplen'};}}),
  R:(name,max)=>({kind:'live',label:name+' cumple su plazo'+(max!=null?' de '+max+' ms':''),check:c=>{const r=row(c,name);if(!r)return {ok:false,detail:'No existe la tarea '+name};
    const lim=max!=null?max:r.D;return {ok:r.R<=lim+1e-9,detail:'R '+r2(r.R)+' ms · límite '+r2(lim)+' ms'};}}),
  no:(re,label,sts)=>({kind:'live',label,check:c=>{const i=issue(c,re,sts);return {ok:!i,detail:i?i.title:'Sin ese hallazgo'};}}),
  noFail:()=>({kind:'live',label:'El análisis no tiene errores',check:c=>{const f=c.A.issues.filter(i=>i.st==='fail');return {ok:!f.length,detail:f.map(i=>i.title).join(' · ')||'Sin errores'};}}),
  U:()=>({kind:'live',label:'La CPU no está sobrecargada (U < 100 %)',check:c=>({ok:c.A.U<1,detail:'U = '+(c.A.U*100).toFixed(1)+' %'})}),
  simDeadlines:()=>({kind:'sim',label:'Simulación: ninguna tarea supera su plazo',check:c=>{const bad=[];
    c.A.rows.forEach(r=>{let mx=0;c.sims.forEach(s=>{const x=s.m[r.t.name];if(x&&x.resp.length)mx=Math.max(mx,...x.resp);});if(mx/1000>r.D+1e-6)bad.push(r.t.name+': '+r2(mx/1000)+' > '+r2(r.D)+' ms');});
    return {ok:!bad.length,detail:bad.join(' · ')||c.sims.length+' simulaciones sin plazos perdidos'};}}),
  simNoLoss:()=>({kind:'sim',label:'Simulación: no se descartan datos ni se pierden eventos',check:c=>{let n=0,ex='';
    c.sims.forEach(s=>s.tr.events.forEach(e=>{if(e.type==='PRINT'&&/descart|perdido/.test(e.detail||'')){n++;ex=ex||e.detail;}}));return {ok:!n,detail:n?n+' pérdidas · '+ex:'Sin pérdidas'};}}),
  simJobs:(name,frac,label)=>({kind:'sim',label,check:c=>{const t=nodeOf(c,name);if(!t)return {ok:false,detail:'No existe '+name};const T0=c.C.Tof(t);let worst=1;
    c.sims.forEach(s=>{const x=s.m[name],exp=Math.floor(s.tr.meta.duration/1000/T0);if(exp>0)worst=Math.min(worst,(x?x.jobs:0)/exp);});return {ok:worst>=frac,detail:'Completa el '+Math.round(worst*100)+' % de sus activaciones'};}}),
  custom:(label,fn)=>({kind:'live',label,check:fn})
};
// ¿la tarea t es activada por la ISR i, directo o a través de un objeto?
const activatedBy=(c,t,i)=>c.S.edges.some(e=>e.to===t.id&&(e.from===i.id||c.S.edges.some(f=>f.from===i.id&&f.to===e.from)));

const LEVELS=[
 {id:0,name:'Hardware sin RTOS',desc:'Periféricos, interrupciones y el lazo principal; termina mostrando por qué hace falta un RTOS.'},
 {id:1,name:'Tareas y tiempo',desc:'Tareas periódicas, prioridades y cómo predecir el tiempo de respuesta.'},
 {id:2,name:'De la ISR a la tarea',desc:'La ISR solo avisa; el trabajo lo hace una tarea.'},
 {id:3,name:'Recursos compartidos',desc:'Mutex, inversión de prioridad y deadlock.'},
 {id:4,name:'Sincronización y cadenas',desc:'Eventos, timers, productor–consumidor y latencia de extremo a extremo.'},
 {id:5,name:'Del diseño al firmware real',desc:'Emulador, WCET medido y portar entre FreeRTOS y Zephyr.'},
 {id:6,name:'Avanzado (opcional)',desc:'Dos núcleos, watchdog, bajo consumo y Zephyr avanzado.'}];
const SOON={superloop:'Requiere el perfil «sin RTOS» (superloop) y periféricos que disparan ISR',ram:'Requiere el presupuesto de RAM',race:'Requiere variables compartidas en la simulación',crit:'Requiere el bloque «sección crítica»',debounce:'Requiere rebotes en la ISR simulada',trace:'Requiere la traza del emulador',calib:'Requiere calibrar C con la traza',board:'Requiere grabar y trazar la placa',smp:'Requiere análisis multinúcleo',model:'Requiere ampliar el modelo'};

const STEPS=[
 {id:'0.1',lvl:0,title:'GPIO y lazo principal',concept:'Un lazo con esperas bloqueantes no atiende nada más mientras espera.',soon:SOON.superloop},
 {id:'0.2',lvl:0,title:'Interrupción externa',concept:'La ISR responde al hardware en microsegundos y solo marca una bandera.',soon:SOON.superloop},
 {id:'0.3',lvl:0,title:'Timer de hardware',concept:'Una base de tiempo de 1 ms sin esperas bloqueantes.',soon:SOON.superloop},
 {id:'0.4',lvl:0,title:'UART y buffer circular',concept:'La ISR deposita bytes; el lazo los consume sin perderlos.',soon:SOON.superloop},
 {id:'0.5',lvl:0,title:'ADC con DMA',concept:'Interrupciones de mitad y fin de transferencia.',soon:SOON.superloop},
 {id:'0.6',lvl:0,title:'Prioridades NVIC',concept:'Anidamiento, latencia y secciones con interrupciones deshabilitadas.',soon:SOON.superloop},
 {id:'0.7',lvl:0,title:'El límite del superloop',concept:'Tres actividades con plazos distintos en un solo lazo.',soon:SOON.superloop},

 {id:'1.1',lvl:1,title:'Primeras tareas periódicas',
  concept:'Una tarea se bloquea esperando su activación, trabaja y vuelve a esperar. Si nada la activa, es periódica: espera su periodo con vTaskDelayUntil, que no acumula deriva.',
  goal:'Crea tres tareas periódicas: Sensor (T 5 ms, C 1 ms), Control (T 20 ms, C 4 ms) y Registro (T 100 ms, C 10 ms). Dales prioridades para que todas cumplan.',
  allow:['struct','name','task.*','steps'],start:()=>mk([TICK]),
  pred:{type:'choice',q:'Si las tres tuvieran la misma prioridad, ¿cuál correría más riesgo de perder su plazo?',options:['Sensor','Control','Registro'],answer:0},
  tests:[T.custom('Existen las tres tareas periódicas con esos T y C',c=>{const want=[[5,1],[20,4],[100,10]],ts=c.S.nodes.filter(n=>n.kind==='task'&&!n.p.daemon&&c.C.actLabel(n)==='periodic');
      const miss=want.filter(([t,cc])=>!ts.some(n=>+n.p.T===t&&+n.p.C===cc));return {ok:!miss.length,detail:miss.length?'Faltan: '+miss.map(([t,cc])=>'T '+t+' / C '+cc).join(', '):'Las tres existen'};}),
    T.Rall(),T.simDeadlines()],
  hints:['Agrega tareas desde el panel Bloques y ajusta T y C en el inspector.','Una tarea sin conexiones de entrada es periódica.','Monotónica por tasa: más prioridad a la de periodo más corto.'],
  solve:S=>{const ids=['a','b','c'];[['Sensor',5,1,3],['Control',20,4,2],['Registro',100,10,1]].forEach(([n,t,cc,p],i)=>S.nodes.push({id:'s'+ids[i],kind:'task',name:n,x:0,y:0,p:Object.assign(R.clone(R.DEF.task),{T:t,C:cc,prio:p,act:'periodic'})}));}},
 {id:'1.2',lvl:1,title:'Prioridades y expropiación',
  concept:'La tarea lista de mayor prioridad siempre corre y expropia a las demás. Con prioridades fijas, la regla monotónica por tasa (periodo más corto, prioridad más alta) es óptima.',
  goal:'Las tres tareas tienen las prioridades al revés. Ordénalas para que todas cumplan sus plazos.',
  allow:['task.prio'],start:()=>mk([TICK,['task','Sensor',{T:5,C:1,prio:1,act:'periodic'}],['task','Control',{T:20,C:4,prio:2,act:'periodic'}],['task','Registro',{T:100,C:10,prio:3,act:'periodic'}]]),
  pred:{type:'choice',q:'Con estas prioridades, ¿qué tarea pierde su plazo?',options:['Sensor','Control','Registro','Ninguna'],answer:0},
  tests:[T.Rall(),T.no(/fuera del orden RM/,'Prioridades en orden monotónico por tasa'),T.simDeadlines()],
  hints:['¿Quién tiene el plazo más corto?','Mientras corre una tarea de mayor prioridad, Sensor espera.','Periodo más corto → prioridad más alta.'],
  solve:S=>{const b=n=>S.nodes.find(x=>x.name===n);b('Sensor').p.prio=3;b('Control').p.prio=2;b('Registro').p.prio=1;}},
 {id:'1.3',lvl:1,title:'Predecir el tiempo de respuesta',
  concept:'El peor tiempo de respuesta es R = C + B + Σ ⌈R / Tj⌉ · Cj sobre las tareas e ISR más prioritarias. Se resuelve iterando desde R = C hasta que no cambie.',
  goal:'No cambies nada: calcula a mano el peor tiempo de respuesta de Registro y escríbelo como predicción.',
  allow:[],start:()=>mk([['task','Sensor',{T:5,C:1,prio:3,act:'periodic'}],['task','Control',{T:20,C:4,prio:2,act:'periodic'}],['task','Registro',{T:100,C:10,prio:1,act:'periodic'}]]),
  pred:{type:'num',q:'¿Cuál es el peor tiempo de respuesta de Registro?',unit:'ms',tol:0.1,required:true,answer:c=>row(c,'Registro').R},
  tests:[T.Rall(),T.simDeadlines()],
  hints:['Empieza con R = 10 ms, el C de Registro.','En R = 10 caben ⌈10/5⌉ = 2 trabajos de Sensor y ⌈10/20⌉ = 1 de Control: R = 10 + 2 + 4.','Sigue iterando: 16 → 18 → … hasta que R no cambie.'],
  solve:()=>{}},
 {id:'1.4',lvl:1,title:'Pila y presupuesto de RAM',concept:'Cada tarea tiene su pila; todo debe caber en la RAM.',soon:SOON.ram},

 {id:'2.1',lvl:2,title:'Procesamiento diferido',
  concept:'Una ISR interrumpe a cualquier tarea, sin importar su prioridad. Por eso debe ser corta: avisa y una tarea hace el trabajo.',
  goal:'La ISR del botón hace 2 ms de trabajo y Control pierde su plazo. Deja en la ISR solo una señal y mueve el trabajo a una tarea nueva.',
  allow:['struct','name','isr.C','task.*','edge.*','steps'],
  start:()=>mk([['isr','BOTON',{T:50,C:2,nvic:6,yield:true}],['task','Control',{T:5,C:2,D:3,prio:3,act:'periodic'}]]),
  pred:{type:'choice',q:'¿Por qué Control pierde su plazo?',options:['La ISR del botón la interrumpe durante 2 ms','Control tiene poca prioridad','El tick es demasiado lento'],answer:0},
  tests:[T.custom('La ISR BOTON dura como máximo 20 µs',c=>{const i=nodeOf(c,'BOTON');return {ok:!!i&&+i.p.C<=0.02,detail:i?'C = '+r2(+i.p.C*1000)+' µs':'No existe BOTON'};}),
    T.custom('Una tarea activada por BOTON hace el trabajo (C ≥ 2 ms)',c=>{const i=nodeOf(c,'BOTON');const t=i&&c.S.nodes.find(n=>n.kind==='task'&&activatedBy(c,n,i)&&+n.p.C>=2-1e-9);return {ok:!!t,detail:t?t.name+' hace el trabajo':'Ninguna tarea activada por BOTON con C ≥ 2 ms'};}),
    T.R('Control'),T.noFail(),T.simDeadlines()],
  hints:['Una ISR interrumpe a cualquier tarea.','Deja la ISR en microsegundos y crea una tarea que haga los 2 ms.','Notificación directa BOTON → tarea nueva (C 2 ms) con menos prioridad que Control.'],
  solve:S=>{const b=S.nodes.find(n=>n.name==='BOTON');b.p.C=0.01;S.nodes.push({id:'nb',kind:'task',name:'TaskBoton',x:0,y:0,p:Object.assign(R.clone(R.DEF.task),{C:2,prio:1,D:50})});S.edges.push({id:'eb',from:b.id,to:'nb',mode:'binary'});}},
 {id:'2.2',lvl:2,title:'Semáforo binario o contador',
  concept:'Un semáforo binario recuerda un solo evento: si llegan dos antes de que la tarea lo tome, uno se pierde. Uno contador los acumula hasta su máximo.',
  goal:'La ISR PULSOS da un semáforo binario y se pierden pulsos. Cámbialo para no perder ninguno, sin malgastar memoria.',
  allow:['sem.*'],start:()=>mk([['isr','PULSOS',{T:4,C:0.005,nvic:6,yield:true}],['sem','pulsosSem',{type:'binary'}],['task','TaskConteo',{C:1.5,prio:1,D:20}],['task','Control',{T:10,C:4,prio:2,act:'periodic'}]],[['PULSOS','pulsosSem'],['pulsosSem','TaskConteo']]),
  pred:{type:'num',q:'¿Cuántos pulsos pueden acumularse como máximo mientras TaskConteo responde?',unit:'pulsos',tolAbs:0,answer:c=>{const i=issue(c,/Se pierden eventos/);const m=i&&i.text.match(/máx ≥ (\d+)/);return m?+m[1]:2;}},
  tests:[T.no(/Se pierden eventos|Semáforo contador corto/,'El semáforo no pierde eventos (análisis)'),
    T.custom('El máximo no sobra (≤ lo necesario + 2)',c=>{const s=nodeOf(c,'pulsosSem');return {ok:s.p.type!=='counting'||+s.p.max<=(c.need||2)+2,detail:s.p.type==='counting'?'máx '+s.p.max:'binario'};}),
    T.simNoLoss()],
  hints:['Un binario solo recuerda un evento.','Un semáforo contador acumula hasta su máximo.','El máximo debe cubrir los pulsos que llegan durante R de TaskConteo.'],
  solve:S=>{const s=S.nodes.find(n=>n.name==='pulsosSem');s.p.type='counting';s.p.max=2;}},
 {id:'2.3',lvl:2,title:'Dimensionar una cola',
  concept:'Una cola guarda los datos que llegan mientras la tarea consumidora no los atiende. Desde una ISR, si está llena, el dato se descarta.',
  goal:'El ADC deposita una muestra por milisegundo en una cola de 2 posiciones y se pierden muestras. Calcula la longitud mínima y ajústala.',
  allow:['queue.len'],start:()=>mk([['isr','ADC',{T:1,C:0.005,nvic:6,yield:true}],['queue','muestrasQ',{len:2,size:4}],['task','TaskProceso',{C:0.3,prio:1,D:10}],['task','Control',{T:10,C:3,prio:2,act:'periodic'}]],[['ADC','muestrasQ'],['muestrasQ','TaskProceso']]),
  pred:{type:'num',q:'¿Cuántas posiciones necesita la cola como mínimo?',unit:'posiciones',tolAbs:1,answer:c=>{const i=issue(c,/La cola puede desbordarse/);const m=i&&i.text.match(/≥ (\d+) posiciones/);return m?+m[1]:6;}},
  tests:[T.no(/La cola puede desbordarse/,'La cola no se desborda (análisis)'),T.custom('Sin desperdiciar RAM (≤ lo necesario + 4)',c=>{const q=nodeOf(c,'muestrasQ');return {ok:+q.p.len<=(c.need||6)+4,detail:q.p.len+' posiciones'};}),T.simNoLoss()],
  hints:['Cuenta cuántas muestras llegan mientras TaskProceso está esperando a Control.','Llegan R / T muestras durante el peor tiempo de respuesta.','Longitud ≥ ⌈R / 1 ms⌉ + 1.'],
  solve:(S,c0)=>{S.nodes.find(n=>n.name==='muestrasQ').p.len=c0.need;}},
 {id:'2.4',lvl:2,title:'Comandos por UART',
  concept:'Un stream buffer recibe bytes de la ISR y despierta a la tarea al llegar al nivel de disparo. Si la tarea tarda más de lo que el buffer tarda en llenarse, se pierden bytes.',
  goal:'Los comandos llegan a 115200 baudios (un byte cada 87 µs) y el buffer de 16 B se desborda. Haz que no se pierda ningún byte y que TaskRx responda en menos de 5 ms.',
  allow:['sbuf.size','sbuf.trigger','task.prio'],start:()=>mk([['isr','UART_RX',{T:0.087,C:0.005,nvic:6,yield:true}],['sbuf','rxStream',{size:16,trigger:16,chunk:1}],['task','TaskRx',{C:0.2,prio:2,D:5}],['task','Control',{T:10,C:3,prio:3,act:'periodic'}]],[['UART_RX','rxStream'],['rxStream','TaskRx']]),
  pred:{type:'choice',q:'¿Qué pasa si TaskRx tarda más de lo que el buffer tarda en llenarse?',options:['Se pierden bytes','La ISR espera a que haya espacio','La UART se detiene sola'],answer:0},
  tests:[T.no(/El buffer puede desbordarse/,'El buffer no se desborda (análisis)'),T.R('TaskRx'),T.custom('Buffer de 128 B como máximo',c=>{const b=nodeOf(c,'rxStream');return {ok:+b.p.size<=128,detail:b.p.size+' B'};}),T.simNoLoss()],
  hints:['El buffer se llena en 16 × 87 µs ≈ 1.4 ms.','Mientras corre Control (3 ms), TaskRx no lee.','Sube la prioridad de TaskRx o agranda el buffer.'],
  solve:S=>{S.nodes.find(n=>n.name==='rxStream').p.size=64;}},
 {id:'2.5',lvl:2,title:'Despertar a tiempo',
  concept:'En FreeRTOS, una ISR que despierta a una tarea debe llamar portYIELD_FROM_ISR; si no, la tarea espera al siguiente tick. Y solo las ISR con prioridad NVIC ≥ configMAX_SYSCALL_INTERRUPT_PRIORITY pueden usar el RTOS.',
  goal:'Hay dos ISR mal configuradas: una despierta tarde a su tarea y otra llama al RTOS con una prioridad ilegal. Corrige ambas sin el arreglo rápido.',
  allow:['isr.nvic','isr.yield'],start:()=>mk([['isr','ENCODER',{T:0.5,C:0.003,nvic:3,yield:true}],['isr','BOTON',{T:20,C:0.01,nvic:7,yield:false}],['task','TaskEncoder',{C:0.05,prio:3,D:0.5}],['sem','btnSem',{type:'binary'}],['task','TaskBoton',{C:0.2,prio:2,D:1}]],[['ENCODER','TaskEncoder',{mode:'count'}],['BOTON','btnSem'],['btnSem','TaskBoton']],{rtos:'freertos',maxSys:5}),
  pred:{type:'choice',q:'¿Qué ISR no puede llamar a funciones FromISR?',options:['ENCODER (NVIC 3)','BOTON (NVIC 7)','Ninguna'],answer:0},
  tests:[T.no(/configMAX_SYSCALL/,'Ninguna ISR por encima de configMAX_SYSCALL_INTERRUPT_PRIORITY'),T.no(/Sin portYIELD/,'Las ISR despiertan a sus tareas sin esperar al tick'),T.R('TaskBoton'),T.R('TaskEncoder')],
  hints:['En Cortex-M, un número NVIC menor es más urgente.','Las ISR con número NVIC menor que 5 no pueden llamar al RTOS.','Sin yield, la tarea espera hasta 1 ms al siguiente tick.'],
  solve:S=>{S.nodes.find(n=>n.name==='ENCODER').p.nvic=5;S.nodes.find(n=>n.name==='BOTON').p.yield=true;}},

 {id:'3.1',lvl:3,title:'Condición de carrera',concept:'Dos tareas modifican la misma variable y un incremento se pierde.',soon:SOON.race},
 {id:'3.2',lvl:3,title:'Proteger un bus compartido',
  concept:'Si dos tareas usan el mismo bus sin protección, sus transacciones se mezclan. Un mutex garantiza que solo una lo use a la vez; su sección crítica debe ser corta.',
  goal:'TaskTemp y TaskPantalla usan el I2C directamente. Protégelo con un mutex con herencia de prioridad, con secciones críticas de 1 ms como máximo.',
  allow:['struct','name','edge.*','mutex.*','steps'],start:()=>mk([['task','TaskTemp',{T:20,C:1,prio:2,act:'periodic'}],['task','TaskPantalla',{T:50,C:4,prio:1,act:'periodic'}],['periph','I2C',{bus:'I2C'}]],[['TaskTemp','I2C'],['TaskPantalla','I2C']]),
  pred:{type:'choice',q:'¿Qué puede pasar si dos tareas usan el I2C sin protección?',options:['Una transacción se mezcla con la otra','El RTOS las ordena solo','Nada: el I2C es atómico'],answer:0},
  tests:[T.custom('Ninguna tarea usa el I2C directamente',c=>{const p=nodeOf(c,'I2C');const d=p?c.S.edges.filter(e=>e.to===p.id&&c.S.nodes.find(n=>n.id===e.from).kind!=='mutex'):[];return {ok:!!p&&!d.length,detail:d.length?d.length+' acceso(s) directo(s)':'Solo a través de un mutex'};}),
    T.custom('Ambas tareas toman un mutex con herencia que protege el I2C',c=>{const p=nodeOf(c,'I2C');const ms=c.S.edges.filter(e=>p&&e.to===p.id).map(e=>c.S.nodes.find(n=>n.id===e.from)).filter(n=>n&&n.kind==='mutex');
      const ok=['TaskTemp','TaskPantalla'].every(tn=>{const t=nodeOf(c,tn);return t&&ms.some(m=>m.p.type==='mutex'&&c.S.edges.some(e=>e.from===t.id&&e.to===m.id));});return {ok,detail:ok?'Protegido':ms.length?'Revisa el tipo del mutex y quién lo toma':'No hay mutex delante del I2C'};}),
    T.custom('Secciones críticas de 1 ms como máximo',c=>{const ls=c.S.edges.filter(e=>{const b=c.S.nodes.find(n=>n.id===e.to);return b&&b.kind==='mutex';});const big=ls.filter(e=>+(e.cs||0)>1+1e-9);return {ok:ls.length>0&&!big.length,detail:big.length?big.length+' sección(es) de más de 1 ms':ls.length+' secciones cortas'};}),
    T.Rall()],
  hints:['Agrega un bloque Mutex.','Conecta cada tarea → mutex (toma) y mutex → I2C (usa).','Borra las conexiones directas tarea → I2C y ajusta la sección crítica en la conexión.'],
  solve:S=>{S.edges=[];S.nodes.push({id:'m1',kind:'mutex',name:'i2cMtx',x:0,y:0,p:Object.assign(R.clone(R.DEF.mutex),{type:'mutex'})});const t=n=>S.nodes.find(x=>x.name===n).id;
    S.edges.push({id:'x1',from:t('TaskTemp'),to:'m1',cs:0.5},{id:'x2',from:t('TaskPantalla'),to:'m1',cs:1},{id:'x3',from:'m1',to:t('I2C')});}},
 {id:'3.3',lvl:3,title:'Inversión de prioridad',
  concept:'Si una tarea baja tiene el candado y una intermedia la expropia, la tarea alta espera sin límite. Es lo que pasó en el Mars Pathfinder en 1997. Un mutex con herencia sube temporalmente la prioridad de quien lo tiene.',
  goal:'TaskHigh pierde su plazo aunque es la más prioritaria. Corrígelo sin que otra tarea pierda el suyo.',
  allow:['mutex.type','task.prio','edge.cs'],start:()=>tpl('inv'),
  pred:{type:'choice',q:'¿Qué tarea pierde su plazo?',options:['TaskHigh','TaskMed','TaskLow'],answer:0},
  tests:[T.R('TaskHigh'),T.no(/Inversión de prioridad/,'Sin inversión de prioridad no acotada'),T.noFail(),T.simDeadlines()],
  hints:['Mira qué tarea corre mientras TaskHigh espera el candado.','El candado es un semáforo binario: cámbialo por un mutex con herencia.','Con herencia, TaskLow corre su sección crítica con la prioridad de TaskHigh y retrasa a TaskMed (bloqueo push-through): acorta esa sección.'],
  solve:S=>{S.nodes.find(n=>n.kind==='mutex').p.type='mutex';const lo=S.nodes.find(n=>n.name==='TaskLow').id;S.edges.find(e=>e.from===lo).cs=3;}},
 {id:'3.4',lvl:3,title:'Deadlock por orden de toma',
  concept:'Si una tarea toma A y luego B, y otra toma B y luego A, cada una puede quedarse esperando a la otra para siempre. La regla: todas toman los mutex en el mismo orden.',
  goal:'TaskA y TaskB toman lockSPI y lockFlash en orden cruzado. Reordena los pasos de una de ellas.',
  allow:['steps'],start:()=>tpl('dead'),
  pred:{type:'choice',q:'¿Por qué pueden bloquearse para siempre?',options:['Toman los mutex en orden distinto','lockSPI no tiene herencia','TaskB tiene poca prioridad'],answer:0},
  tests:[T.no(/Deadlock/,'Sin deadlock posible (análisis)'),T.Rall(),T.simJobs('TaskB',0.9,'Simulación: TaskB sigue trabajando (≥ 90 % de sus activaciones)'),T.simJobs('TaskA',0.9,'Simulación: TaskA sigue trabajando (≥ 90 % de sus activaciones)')],
  hints:['Abre el detalle de TaskB (doble clic) y mira el orden de sus pasos.','TaskA toma lockSPI primero.','Haz que TaskB también tome lockSPI antes que lockFlash.'],
  solve:S=>{const b=S.nodes.find(n=>n.name==='TaskB'),spi=S.nodes.find(n=>n.name==='lockSPI').id,fl=S.nodes.find(n=>n.name==='lockFlash').id;
    b.p.steps=[{k:'wait'},{k:'lock',m:spi},{k:'lock',m:fl},{k:'run',C:3},{k:'unlock',m:fl},{k:'unlock',m:spi},{k:'run',C:1}];}},
 {id:'3.5',lvl:3,title:'¿Mutex, sección crítica o deshabilitar interrupciones?',concept:'Cada recurso pide una herramienta distinta.',soon:SOON.crit},

 {id:'4.1',lvl:4,title:'Grupos de eventos y la daemon',
  concept:'En FreeRTOS, los bits que pone una ISR no se aplican en la ISR: se encolan a la tarea daemon de timers (Tmr Svc). Si la daemon tiene poca prioridad, el evento espera.',
  goal:'TaskControl espera un bit que pone el ADC, pero la daemon tiene menos prioridad que TaskLog. Haz que el evento llegue sin esperar.',
  allow:['task.prio'],start:()=>mk([['isr','ADC_DMA',{T:10,C:0.008,nvic:6,yield:true}],['evgroup','ctrlEventos',{bits:1}],['task','TaskControl',{C:2,prio:3,D:5}],['task','TaskLog',{T:20,C:6,prio:2,act:'periodic'}],['task','Tmr Svc',{prio:1,C:0.05,D:10,daemon:true}]],[['ADC_DMA','ctrlEventos',{bits:'0x01'}],['ctrlEventos','TaskControl']],{rtos:'freertos'}),
  pred:{type:'choice',q:'¿Quién aplica de verdad los bits que pone la ISR?',options:['La tarea daemon (Tmr Svc)','La propia ISR','TaskControl al despertar'],answer:0},
  tests:[T.no(/daemon de timers tiene menor prioridad/,'La daemon no tiene menos prioridad que quien espera'),T.no(/Latencia extremo a extremo/,'Latencia ADC → TaskControl dentro de su plazo'),T.Rall(),T.simDeadlines()],
  hints:['Abre Tmr Svc en el inspector: su prioridad es configTIMER_TASK_PRIORITY.','Mientras corre TaskLog (6 ms), la daemon no aplica los bits.','Sube la daemon al menos a la prioridad de TaskControl.'],
  solve:S=>{S.nodes.find(n=>n.p.daemon).p.prio=3;}},
 {id:'4.2',lvl:4,title:'Antirrebote con timer',concept:'Un timer de un disparo filtra los rebotes del botón.',soon:SOON.debounce},
 {id:'4.3',lvl:4,title:'Productor–consumidor por lotes',
  concept:'Si el consumidor tarda más por dato que lo que tarda en llegar el siguiente, la cola crece sin fin. Cuando el costo es fijo por envío, procesar por lotes lo resuelve: una tarea periódica vacía la cola entera cada vez.',
  goal:'Consumidor envía cada dato por radio y tarda 4.2 ms por envío, pero llega un dato cada 3 ms. Haz que envíe por lotes sin perder datos.',
  allow:['task.prio','task.act','task.T','task.D','queue.len'],start:()=>tpl('queue'),
  pred:{type:'choice',q:'¿Por qué no basta con agrandar la cola?',options:['Llegan datos más rápido de lo que se consumen: la cola crece sin fin','La cola es demasiado lenta','El productor tiene poca prioridad'],answer:0},
  tests:[T.U(),T.noFail(),T.no(/La cola puede desbordarse/,'La cola no se desborda (análisis)'),T.simNoLoss(),T.simJobs('Productor',0.95,'Simulación: el productor no se bloquea (≥ 95 % de sus activaciones)')],
  hints:['Calcula la utilización de Consumidor: 4.2 / 3.','Si Consumidor fuera periódica, cada envío llevaría varios datos.','Activación periódica (por ejemplo, T 30 ms) y una cola que cubra lo que llega en ese tiempo.'],
  solve:S=>{const c=S.nodes.find(n=>n.name==='Consumidor');c.p.act='periodic';c.p.T=30;c.p.D=30;S.nodes.find(n=>n.name==='muestras').p.len=16;const l=S.nodes.find(n=>n.name==='Logger'),p=S.nodes.find(n=>n.name==='Productor');l.p.prio=2;p.p.prio=3;}},
 {id:'4.4',lvl:4,title:'Latencia de extremo a extremo',
  concept:'El plazo que importa al usuario es el de la cadena completa: desde la interrupción hasta que la última tarea termina. Se suma la latencia de cada eslabón.',
  goal:'Desde que se pulsa BOTON hasta que TaskBoton termina deben pasar como máximo 5 ms. Hoy la cadena tarda más.',
  allow:['task.prio','isr.yield'],start:()=>mk([['isr','BOTON',{T:50,C:0.01,nvic:7,yield:false,E:5}],['sem','btnSem',{type:'binary'}],['task','TaskBoton',{C:2,prio:1,D:50}],['task','Control',{T:10,C:6,prio:2,act:'periodic'}]],[['BOTON','btnSem'],['btnSem','TaskBoton']],{rtos:'freertos'}),
  pred:{type:'num',q:'¿Cuánto tarda hoy la cadena BOTON → TaskBoton en el peor caso?',unit:'ms',tol:0.1,answer:c=>{const i=issue(c,/Latencia extremo a extremo/);const m=i&&i.text.match(/^([\d.]+) ms/);return m?+m[1]:9;}},
  tests:[T.no(/Latencia extremo a extremo/,'La cadena cumple 5 ms'),T.Rall(),T.simDeadlines()],
  hints:['La cadena suma: espera al tick + espera a Control + C de TaskBoton.','Sin yield, la tarea espera hasta 1 ms.','TaskBoton necesita más prioridad que Control, y la ISR debe hacer yield.'],
  solve:S=>{S.nodes.find(n=>n.name==='BOTON').p.yield=true;S.nodes.find(n=>n.name==='TaskBoton').p.prio=3;}},

 {id:'5.1',lvl:5,title:'Del diagrama al emulador',concept:'El código generado corre en un ESP32-C3 emulado y su traza se compara con el diseño.',soon:SOON.trace},
 {id:'5.2',lvl:5,title:'WCET medido frente a estimado',concept:'Calibrar C con lo que mide la traza real.',soon:SOON.calib},
 {id:'5.3',lvl:5,title:'Portar a Zephyr',
  concept:'El mismo diseño cambia al pasar a Zephyr: no hay tarea daemon (k_timer y k_event actúan desde la ISR), siempre se re-planifica al salir de una ISR, k_mutex es recursivo y en el código un número de prioridad menor es más urgente.',
  goal:'Pasa el nodo sensor con MQTT al perfil Zephyr y comprueba que sigue cumpliendo. Mira el código generado antes y después.',
  allow:['cfg.rtos','task.prio'],start:()=>mk([['isr','ADC_DMA',{T:10,C:0.01,nvic:6,yield:true}],['isr','UART_IDLE',{T:20,C:0.02,nvic:6,yield:true}],['isr','BOTON',{T:50,C:0.005,nvic:7,yield:true}],
     ['task','TaskWdt',{prio:5,T:500,C:0.02,act:'periodic'}],['task','TaskFiltro',{prio:4,C:1.2,D:10}],['task','TaskComandos',{prio:3,C:0.5,D:20}],['task','TaskMqtt',{prio:2,C:8,T:1000,D:1000,act:'periodic',stack:1024}],['task','TaskBoton',{prio:2,C:0.3,D:50}],['task','TaskDisplay',{prio:1,C:4,D:100,stack:512}],
     ['queue','medidasQ',{len:103,size:16}],['sbuf','cmdStream',{size:128,trigger:1}],['sem','btnSem',{type:'binary'}],['mutex','i2cMtx',{type:'mutex'}],['mutex','cfgMtx',{type:'mutex'}],['timer','dispTmr',{T:100,auto:true}],['periph','I2C1',{bus:'I2C'}],['periph','WiFi',{bus:'SPI'}],['task','Tmr Svc',{prio:5,C:0.05,D:10,daemon:true}]],
    [['ADC_DMA','TaskFiltro',{mode:'count'}],['TaskFiltro','cfgMtx',{cs:0.05}],['TaskFiltro','i2cMtx',{cs:0.4}],['TaskFiltro','medidasQ'],['medidasQ','TaskMqtt'],['TaskMqtt','WiFi'],['UART_IDLE','cmdStream'],['cmdStream','TaskComandos'],['TaskComandos','cfgMtx',{cs:0.1}],['BOTON','btnSem'],['btnSem','TaskBoton'],['TaskBoton','TaskDisplay',{mode:'count'}],['dispTmr','TaskDisplay'],['TaskDisplay','i2cMtx',{cs:3}],['i2cMtx','I2C1']],{rtos:'freertos'}),
  pred:{type:'choice',q:'En Zephyr, ¿dónde corre el callback de un k_timer?',options:['En contexto de interrupción (el reloj del sistema)','En una tarea daemon, como en FreeRTOS','En la tarea que arrancó el timer'],answer:0},
  tests:[T.custom('El diseño usa el perfil Zephyr',c=>({ok:c.S.cfg.rtos==='zephyr',detail:c.S.cfg.rtos==='zephyr'?'Zephyr':'Sigue en FreeRTOS'})),T.custom('Sin tarea daemon en el diseño',c=>{const d=c.S.nodes.some(n=>n.p.daemon);return {ok:!d,detail:d?'Tmr Svc sigue en el diagrama':'Sin daemon'};}),T.noFail(),T.simDeadlines()],
  hints:['El RTOS se elige en la barra superior, junto al nombre del diseño.','Al cambiar a Zephyr, la daemon desaparece sola.','Compara el código antes y después con la vista Código.'],
  solve:S=>{S.cfg.rtos='zephyr';S.nodes=S.nodes.filter(n=>!n.p.daemon);}},
 {id:'5.4',lvl:5,title:'Proyecto integrador en placa',concept:'El nodo completo en un ESP32-C3 durante 10 minutos.',soon:SOON.board},
 {id:'6.1',lvl:6,title:'Dos núcleos y afinidad',concept:'Repartir tareas entre los dos núcleos del ESP32.',soon:SOON.smp},
 {id:'6.2',lvl:6,title:'Watchdog y recuperación',concept:'Detectar una tarea colgada y reiniciar.',soon:SOON.model},
 {id:'6.3',lvl:6,title:'Bajo consumo sin tick',concept:'Dormir entre eventos sin perder plazos.',soon:SOON.model},
 {id:'6.4',lvl:6,title:'Colas de trabajo y k_poll',concept:'Esperar varias fuentes en Zephyr sin combinarlas a mano.',soon:SOON.model}];

/* contexto de evaluación de un diseño */
function context(S,sims){const C=R.createCore(S);const A=C.analyze();return {S,C,A,sims:sims||[]};}
function runSims(S,n,durMs){const C=R.createCore(S);C.analyze();const out=[];for(let i=0;i<n;i++){const tr=C.simulateDesign({exec:i===n-1?'wcet':'var',seed:i+1,durMs:durMs||0});out.push({tr,m:R.measure(tr)});}return out;}
function evaluate(step,S,sims,extra){const c=Object.assign(context(S,sims),extra||{});return step.tests.map(t=>{if(t.kind==='sim'&&!sims)return {t,pending:true};try{return Object.assign({t},t.check(c));}catch(e){return {t,ok:false,detail:'Error: '+e.message};}});}
// datos que dependen del diseño de inicio (la respuesta de la predicción, lo necesario)
function startInfo(step){const S=step.start();const c=context(S);const info={};if(step.pred&&step.pred.type==='num')info.answer=step.pred.answer(c);if(step.id==='2.2'||step.id==='2.3')info.need=step.pred.answer(c);return info;}
function checkPred(step,info,v){const p=step.pred;if(!p)return true;if(p.type==='choice')return +v===p.answer;const a=info.answer,x=+v;if(!isFinite(x))return false;return p.tolAbs!=null?Math.abs(x-a)<=p.tolAbs+1e-9:Math.abs(x-a)<=Math.abs(a)*(p.tol||0.1)+1e-9;}
function score(st){return 70+(st.predOk?20:0)+Math.max(0,10-4*(st.hints||0));}
return {LEVELS,STEPS,context,runSims,evaluate,startInfo,checkPred,score,playable:STEPS.filter(s=>!s.soon)};
});
