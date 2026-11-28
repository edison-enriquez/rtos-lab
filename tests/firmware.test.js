// Regresiones encontradas al diseñar un firmware real (nodo sensor + MQTT) y compilarlo contra FreeRTOS
const test=require('node:test'),assert=require('node:assert');
const R=require('../src/core.js');
const load=()=>{const d=JSON.parse(JSON.stringify(require('./fixture_nodo_mqtt.json')));const S={nodes:d.nodes,edges:d.edges,cfg:d.cfg};return {S,C:R.createCore(S),N:Object.fromEntries(d.nodes.map(n=>[n.name,n]))};};
test('tarea periódica que vacía una cola: el código la lee sin esperar',()=>{const {C}=load();C.analyze();const c=C.genCode();
  assert.match(c,/while \(xQueueReceive\(medidasQ, dato, 0\) == pdPASS\)/);});
test('los buffers del código tienen el tamaño del elemento de la cola',()=>{const {C}=load();C.analyze();const c=C.genCode();
  assert.match(c,/uint8_t salida\[16\]/);assert.match(c,/uint8_t dato\[16\]/);assert.doesNotMatch(c,/uint8_t dato;/);});
test('cola corta con consumidor periódico: avisa desborde con T + R',()=>{const {C,N}=load();N.medidasQ.p.len=4;const A=C.analyze();
  const i=A.issues.find(x=>x.title.startsWith('La cola puede desbordarse'));assert.ok(i);assert.match(i.text,/≥ 103 posiciones/);});
test('la simulación vacía la cola en la tarea periódica (el productor no se bloquea)',()=>{const {C}=load();C.analyze();const tr=C.simulateDesign({exec:'wcet',durMs:3000,seed:1});const m=R.measure(tr);
  assert.ok(m.TaskFiltro.jobs>=299,'TaskFiltro hizo '+m.TaskFiltro.jobs);assert.ok(tr.events.some(e=>e.type==='Q_RECV'&&/×100/.test(e.detail)));});
test('dos fuentes de activación: la cota cubre ráfagas (sim ≤ calc en 20 semillas)',()=>{const {C}=load();const A=C.analyze();const Rd=A.rows.find(r=>r.t.name==='TaskDisplay').R;
  for(let s=1;s<=20;s++){const m=R.measure(C.simulateDesign({exec:'var',durMs:3000,seed:s}));assert.ok(Math.max(...m.TaskDisplay.resp)/1000<=Rd+1e-6,'semilla '+s);}});
test('dos notificaciones a la misma tarea no piden combinar fuentes',()=>{const {C}=load();C.analyze();const c=C.genCode();assert.match(c,/todas son notificaciones a la misma tarea/);assert.doesNotMatch(c,/TODO: esta tarea tiene/);});
test('stream buffer: el lector se activa por nivel de disparo, no por byte (cota no inflada)',()=>{const d=R.clone(R.TPL.defer);const S={nodes:d.nodes,edges:d.edges,cfg:Object.assign(R.clone(R.CFG0),d.cfg||{})};S.nodes.forEach(n=>n.p=Object.assign({},R.DEF[n.kind],n.p));const C=R.createCore(S);const A=C.analyze();
  const rx=A.rows.find(r=>r.t.name==='TaskRx');assert.ok(rx.R<1,'TaskRx R='+rx.R);});
test('ISR sin yield: la cota incluye la espera al tick y cubre la simulación',()=>{const d=R.clone(R.TPL.defer);const S={nodes:d.nodes,edges:d.edges,cfg:Object.assign(R.clone(R.CFG0),d.cfg||{})};S.nodes.forEach(n=>n.p=Object.assign({},R.DEF[n.kind],n.p));const C=R.createCore(S);const A=C.analyze();
  const b=A.rows.find(r=>r.t.name==='TaskBoton');let mx=0;for(let s=1;s<=10;s++){const m=R.measure(C.simulateDesign({exec:'wcet',durMs:2000,seed:s}));mx=Math.max(mx,...m.TaskBoton.resp)/1;}
  assert.ok(mx/1000<=b.R+1e-6,'sim '+mx/1000+' > calc '+b.R);});
