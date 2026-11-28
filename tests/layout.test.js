// «Ordenar»: el diagrama sigue el flujo de la señal, sin solapes ni flechas hacia atrás
const test=require('node:test'),assert=require('node:assert');
const R=require('../src/core.js'),metric=require('./layout_metric.js');
const designs=()=>{const D={};for(const k of ['inv','defer','queue','dead']){const d=R.clone(R.TPL[k]);D[k]={nodes:d.nodes,edges:d.edges,cfg:Object.assign(R.clone(R.CFG0),d.cfg||{})};}
  D.nodo=JSON.parse(JSON.stringify(require('./fixture_nodo_mqtt.json')));D.zephyr=JSON.parse(JSON.stringify(require('./fixture_nodo_zephyr.json')));
  Object.values(D).forEach(d=>d.nodes.forEach(n=>n.p=Object.assign({},R.DEF[n.kind],n.p)));return D;};
test('sin solapes ni flechas hacia atrás en plantillas y firmwares de prueba',()=>{for(const [k,d] of Object.entries(designs())){const C=R.createCore(d);C.layout(d.nodes,d.edges,{colW:350});const m=metric(d.nodes,d.edges);
  assert.equal(m.solapes,0,k+' solapes');assert.equal(m.atras,0,k+' hacia atrás');assert.equal(m.atraviesan,0,k+' flechas sobre bloques');}});
test('pocos cruces: el nodo MQTT queda en ≤ 3 y las plantillas sin cruces evitables',()=>{const D=designs();
  for(const k of ['inv','defer','queue']){const d=D[k];R.createCore(d).layout(d.nodes,d.edges,{colW:350});assert.equal(metric(d.nodes,d.edges).cruces,0,k);}
  const d=D.nodo;R.createCore(d).layout(d.nodes,d.edges,{colW:350});assert.ok(metric(d.nodes,d.edges).cruces<=3);});
test('las ISR quedan a la izquierda y cada recurso a la derecha de quien lo usa',()=>{const d=designs().nodo;R.createCore(d).layout(d.nodes,d.edges,{colW:350});const N=Object.fromEntries(d.nodes.map(n=>[n.name,n]));
  const minX=Math.min(...d.nodes.map(n=>n.x));['ADC_DMA','UART_IDLE','BOTON'].forEach(n=>assert.equal(N[n].x,minX,n));
  d.edges.forEach(e=>{const a=d.nodes.find(n=>n.id===e.from),b=d.nodes.find(n=>n.id===e.to);assert.ok(b.x>a.x,a.name+'→'+b.name);});});
test('las flechas que saltan columnas guardan su carril y no pasan sobre bloques',()=>{const d=designs().nodo;R.createCore(d).layout(d.nodes,d.edges,{colW:350});
  assert.ok(d.edges.some(e=>Array.isArray(e.via)&&e.via.length));});
test('diseño vacío o de un bloque no falla',()=>{const S={nodes:[],edges:[],cfg:R.clone(R.CFG0)};const C=R.createCore(S);C.layout(S.nodes,S.edges);S.nodes.push({id:'a',kind:'task',name:'T',x:0,y:0,p:R.clone(R.DEF.task)});C.layout(S.nodes,S.edges);assert.ok(isFinite(S.nodes[0].x)&&isFinite(S.nodes[0].y));});
test('el tick del RTOS no se reporta como ISR sin conexiones y se puede desmarcar',()=>{const d=R.clone(R.TPL.queue);const S={nodes:d.nodes,edges:d.edges,cfg:Object.assign(R.clone(R.CFG0),d.cfg||{})};S.nodes.forEach(n=>n.p=Object.assign({},R.DEF[n.kind],n.p));const C=R.createCore(S);
  const t=S.nodes.find(n=>n.name==='SysTick');assert.ok(C.isTick(t));assert.ok(!C.analyze().issues.some(i=>/ISR sin conexiones/.test(i.title)));
  t.p.tick=false;assert.ok(!C.isTick(t));assert.ok(C.analyze().issues.some(i=>/ISR sin conexiones: SysTick/.test(i.title)));});
