// Pruebas del núcleo compartido: node --test tests/*.test.js
const test=require('node:test'),assert=require('node:assert/strict'),R=require('../src/core.js');
function load(tpl,mod){const d=R.clone(R.TPL[tpl]),S={nodes:d.nodes,edges:d.edges,cfg:R.clone(R.CFG0)};S.nodes.forEach(n=>n.p=Object.assign({},R.DEF[n.kind],n.p));if(mod)mod(S);return {S,C:R.createCore(S)};}
const node=(S,name)=>S.nodes.find(n=>n.name===name);
const row=(A,name)=>A.rows.find(r=>r.t.name===name);
const traceFindings=tr=>R.traceAnalyze(R.traceDerive(tr,null),tr);
const asMutex=S=>{S.nodes.find(n=>n.kind==='mutex').p.type='mutex';};

test('reglas de conexión: una ISR no puede tomar un mutex y sí notificar a una tarea',()=>{
  const isr={kind:'isr',p:{}},task={kind:'task',p:{}},mx={kind:'mutex',p:{}};
  assert.equal(R.edgeKind(isr,mx),null);assert.equal(R.edgeKind(isr,task),'notify');assert.equal(R.edgeKind(task,mx),'lock');assert.equal(R.edgeKind(mx,task),null);});

test('análisis: el semáforo binario hace perder el plazo a TaskHigh y el mutex lo corrige',()=>{
  let {C}=load('inv');let A=C.analyze();
  assert.ok(row(A,'TaskHigh').R>25);assert.ok(A.issues.some(i=>/Inversión de prioridad no acotada/.test(i.title)));
  ({C}=load('inv',asMutex));A=C.analyze();
  assert.ok(Math.abs(row(A,'TaskHigh').R-9.07)<0.01);assert.ok(!A.issues.some(i=>/Inversión/.test(i.title)));});

test('análisis: ISR por encima de configMAX_SYSCALL y daemon de baja prioridad',()=>{
  const {C}=load('defer');const A=C.analyze();
  assert.ok(A.issues.some(i=>/configMAX_SYSCALL/.test(i.title)&&/ENCODER/.test(i.title)));
  assert.ok(A.issues.some(i=>/daemon de timers tiene menor prioridad/.test(i.title)));});

test('pasos automáticos: la sección crítica va antes del resto del cálculo',()=>{
  const {S,C}=load('inv');const st=C.stepsOf(node(S,'TaskHigh'));
  assert.deepEqual(st.map(s=>s.k),['wait','lock','run','unlock','run']);assert.equal(st[2].C,0.7);assert.equal(st[4].C,0.3);});

test('pasos editados: C y la sección crítica salen de los pasos',()=>{
  const {S,C}=load('inv');const t=node(S,'TaskLow');t.p.steps=[{k:'wait'},{k:'run',C:2},{k:'lock',m:'n6'},{k:'run',C:3},{k:'unlock',m:'n6'}];
  C.analyze();assert.equal(t.p.C,5);assert.equal(S.edges.find(e=>e.from===t.id&&e.to==='n6').cs,3);});

test('deadlock por el orden real de toma de los mutex',()=>{
  const {C}=load('dead');const A=C.analyze();
  assert.ok(A.issues.some(i=>/Deadlock posible/.test(i.title)&&/lockSPI/.test(i.text)));
  const tr=C.simulateDesign({seed:1});assert.ok(traceFindings(tr).some(f=>f.st==='fail'&&/Deadlock/.test(f.title)),'la simulación debe terminar en deadlock');});

test('mutex que nunca se libera',()=>{
  const {S,C}=load('inv');node(S,'TaskLow').p.steps=[{k:'wait'},{k:'lock',m:'n6'},{k:'run',C:1}];
  assert.ok(C.analyze().issues.some(i=>/nunca se libera/.test(i.title)));});

test('simulación: reproduce la inversión con semáforo binario y no con mutex',()=>{
  const bin=load('inv').C.simulateDesign({seed:1}),mut=load('inv',asMutex).C.simulateDesign({seed:1});
  assert.ok(traceFindings(bin).some(f=>f.st==='fail'&&/Inversión de prioridad/.test(f.title)));
  assert.ok(traceFindings(mut).some(f=>f.st==='ok'&&/Sin inversión/.test(f.title)));
  const rb=Math.max(...R.measure(bin).TaskHigh.resp),rm=Math.max(...R.measure(mut).TaskHigh.resp);
  assert.ok(rb>2*rm,'respuesta binario '+rb+' vs mutex '+rm);});

test('simulación: sin portYIELD_FROM_ISR la tarea espera al siguiente tick',()=>{
  const {S,C}=load('defer');const tr=C.simulateDesign({seed:1,durMs:600});const r=R.measure(tr).TaskBoton.resp;
  assert.ok(Math.max(...r)>500,'debe llegar cerca de un tick (1 ms)');
  node(S,'BOTON').p.yield=true;const r2=R.measure(C.simulateDesign({seed:1,durMs:600})).TaskBoton.resp;assert.ok(Math.max(...r2)<Math.max(...r));});

test('simulación: una tarea con dos fuentes de activación atiende ambas',()=>{
  const {S,C}=load('empty');
  S.nodes.push({id:'i1',kind:'isr',name:'IRQ_A',x:0,y:0,p:Object.assign({},R.DEF.isr,{T:10})},{id:'i2',kind:'isr',name:'IRQ_B',x:0,y:0,p:Object.assign({},R.DEF.isr,{T:15})},
    {id:'q',kind:'queue',name:'cola',x:0,y:0,p:Object.assign({},R.DEF.queue)},{id:'t',kind:'task',name:'Tarea',x:0,y:0,p:Object.assign({},R.DEF.task,{prio:2,C:0.5})});
  S.edges.push({id:'a',from:'i1',to:'t',mode:'count'},{id:'b',from:'i2',to:'q'},{id:'c',from:'q',to:'t'});
  C.analyze();assert.ok(Math.abs(C.TM.t-6)<1e-9,'T combinada = 1/(1/10+1/15) = 6 ms');
  const tr=C.simulateDesign({seed:1,durMs:600});const acts=tr.events.filter(e=>e.type==='ACT'&&e.ctx==='t');
  assert.ok(acts.some(e=>e.detail==='notificación')&&acts.some(e=>e.detail==='cola'));
  assert.ok(Math.abs(acts.length-100)<=4,'≈ 60 + 40 activaciones en 600 ms, hubo '+acts.length);});

test('simulación del diseño: la respuesta simulada no supera la calculada en las plantillas',()=>{
  for(const [tpl,mod] of [['inv'],['inv',asMutex],['defer']]){const {C}=load(tpl,mod);const A=C.analyze(),m=R.measure(C.simulateDesign({seed:3}));
    A.rows.forEach(r=>{const s=m[r.t.name];if(!s||!s.resp.length)return;assert.ok(Math.max(...s.resp)/1000<=r.R+0.01,tpl+' '+r.t.name+': simulada '+Math.max(...s.resp)/1000+' > calculada '+r.R);});}});

test('extractor: lee el firmware de ejemplo con pasos en orden',()=>{
  const {S,C}=load('empty');const r=C.parseC(R.SAMPLE);S.nodes=r.nodes;S.edges=r.edges;
  const hi=node(S,'TaskHigh'),lk=node(S,'i2cLock');assert.equal(lk.kind,'mutex');assert.equal(lk.p.type,'binary');
  assert.deepEqual(hi.p.steps.map(s=>s.k),['wait','lock','run','unlock']);
  assert.ok(C.analyze().issues.some(i=>/Inversión de prioridad no acotada/.test(i.title)));
  const r2=C.parseC(R.SAMPLE2);assert.ok(r2.nodes.some(n=>n.kind==='sbuf')&&r2.nodes.some(n=>n.kind==='evgroup')&&r2.nodes.some(n=>n.kind==='timer'));});

test('generador: las secciones críticas anidadas salen indentadas y en orden',()=>{
  const code=load('dead').C.genCode();const a=code.slice(code.indexOf('static void TaskA'));
  assert.ok(a.indexOf('xSemaphoreTake(lockSPI')<a.indexOf('xSemaphoreTake(lockFlash')&&a.indexOf('xSemaphoreGive(lockFlash')<a.indexOf('xSemaphoreGive(lockSPI'));
  assert.match(a,/\n {12}xSemaphoreTake\(lockFlash/);});
