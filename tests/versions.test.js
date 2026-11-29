// Proyectos y versiones: firma, diferencias y resumen de un diseño; almacén en memoria
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../src/core.js'),ST=require('../src/store.js');
const design=(tpl,mod)=>{const d=R.clone(R.TPL[tpl||'inv']),o={nodes:d.nodes,edges:d.edges,cfg:Object.assign(R.clone(R.CFG0),d.cfg||{})};o.nodes.forEach(n=>n.p=Object.assign({},R.DEF[n.kind],n.p));if(mod)mod(o);return o;};
const node=(d,name)=>d.nodes.find(n=>n.name===name);
const store=()=>ST.createStore(ST.memBackend());

test('firma: no cambia al mover bloques, reordenar ni trazar conexiones; sí al cambiar una propiedad',()=>{
  const a=design(),b=design('inv',d=>{d.nodes.reverse();d.edges.reverse();d.nodes.forEach(n=>{n.x+=120;n.y-=36;});d.edges[0].via=[{x:10,y:20}];d.edges.forEach((e,i)=>e.id='otro'+i);d.view={x:5,y:5,k:2};d.sel={type:'node',id:'n1'};});
  assert.equal(R.designSig(a),R.designSig(b));
  assert.notEqual(R.designSig(a),R.designSig(design('inv',d=>{node(d,'TaskHigh').p.prio=7;})));
  assert.notEqual(R.designSig(a),R.designSig(design('inv',d=>{d.cfg.tick=10;})));
  assert.notEqual(R.designSig(a),R.designSig(design('inv',d=>{d.edges.pop();})));
  const c=design('inv',d=>{const n=d.nodes[0],p={};Object.keys(n.p).reverse().forEach(k=>p[k]=n.p[k]);n.p=p;});
  assert.equal(R.designSig(a),R.designSig(c),'el orden de las propiedades no cuenta');
});
test('firma: las propiedades por defecto que faltan no cambian la firma',()=>{
  const a=design(),b=design('inv',d=>{delete node(d,'TaskHigh').p.stack;});
  assert.equal(R.designSig(a),R.designSig(b));
});

test('diferencias: nada cambia si solo se mueven los bloques',()=>{
  const d=R.designDiff(design(),design('inv',x=>{x.nodes.forEach(n=>{n.x+=300;n.y+=18;});x.nodes.reverse();}));
  assert.deepEqual(d,{added:[],removed:[],changed:[],edgesAdded:[],edgesRemoved:[],edgesChanged:[],cfg:[]});
});
test('diferencias: bloques agregados, quitados y cambiados con sus propiedades de → a',()=>{
  const a=design(),b=design('inv',d=>{const t=node(d,'TaskHigh');t.p.prio=5;t.name='TaskAlta';
    const g=node(d,'GPIO2');d.nodes=d.nodes.filter(n=>n!==g);d.edges=d.edges.filter(e=>e.from!==g.id&&e.to!==g.id);
    d.nodes.push({id:'z1',kind:'queue',name:'colaNueva',x:0,y:0,p:{len:8,size:4}});});
  const d=R.designDiff(a,b);
  assert.deepEqual(d.added,[{id:'z1',name:'colaNueva',kind:'queue'}]);
  assert.deepEqual(d.removed.map(n=>n.name),['GPIO2']);assert.equal(d.removed[0].kind,'isr');
  assert.equal(d.changed.length,1);const c=d.changed[0];
  assert.equal(c.name,'TaskAlta');assert.equal(c.kind,'task');
  assert.deepEqual(c.props.find(p=>p.k==='name'),{k:'name',from:'TaskHigh',to:'TaskAlta'});
  assert.equal(c.props.find(p=>p.k==='prio').to,5);
  assert.ok(!c.props.some(p=>p.k==='x'||p.k==='y'));
});
test('marcas para comparar diagramas: cada bloque y conexión de cada lado queda como agregado, quitado, cambiado o igual',()=>{
  const a=design(),b=design('inv',d=>{node(d,'TaskHigh').p.prio=5;node(d,'TaskMed').x+=40;
    const g=node(d,'GPIO2');d.nodes=d.nodes.filter(n=>n!==g);d.edges=d.edges.filter(e=>e.from!==g.id&&e.to!==g.id);
    d.nodes.push({id:'z1',kind:'queue',name:'colaNueva',x:0,y:0,p:{len:8,size:4}});d.edges.push({id:'ez',from:'n4',to:'z1'});
    const e3=d.edges.find(e=>e.id==='e3');e3.cs=2;e3.id='otro';});
  const m=R.diffMarks(a,b);
  assert.deepEqual(m.a.nodes,{n1:'del',n2:'same',n3:'chg',n4:'same',n5:'same',n6:'same',n7:'same'});
  assert.deepEqual(m.b.nodes,{n2:'same',n3:'chg',n4:'same',n5:'same',n6:'same',n7:'same',z1:'add'});
  assert.ok(!('z1' in m.a.nodes)&&!('n1' in m.b.nodes),'cada lado solo marca lo que tiene');
  assert.deepEqual(m.a.edges,{e1:'del',e2:'same',e3:'chg',e4:'same'});
  assert.deepEqual(m.b.edges,{e2:'same',otro:'chg',e4:'same',ez:'add'},'la conexión cambiada se empareja por origen y destino aunque cambie su id');
  assert.deepEqual(m.counts,{added:1,removed:1,changed:1,edgesAdded:1,edgesRemoved:1,edgesChanged:1,cfg:0});
  assert.equal(m.moved,1);assert.equal(m.same,false);
  const d=R.designDiff(a,b);assert.deepEqual(R.diffMarks(a,b,d),m,'acepta las diferencias ya calculadas');
  const cnt=(o,st)=>Object.values(o).filter(v=>v===st).length;
  assert.equal(cnt(m.b.nodes,'add'),d.added.length);assert.equal(cnt(m.a.nodes,'del'),d.removed.length);assert.equal(cnt(m.a.nodes,'chg'),d.changed.length);assert.equal(cnt(m.b.nodes,'chg'),d.changed.length);
});
test('marcas para comparar diagramas: misma estructura si solo cambian posiciones o la configuración',()=>{
  const a=design(),m0=R.diffMarks(a,design());
  assert.equal(m0.same,true);assert.equal(m0.moved,0);assert.ok(Object.values(m0.a.nodes).concat(Object.values(m0.b.edges)).every(v=>v==='same'));
  const m1=R.diffMarks(a,design('inv',d=>{d.nodes[0].x+=10;d.nodes[2].y-=5;d.edges[0].via=[{x:1,y:2}];}));
  assert.equal(m1.same,true);assert.equal(m1.moved,2);
  const m2=R.diffMarks(a,design('inv',d=>{d.cfg.tick=10;}));
  assert.equal(m2.same,true);assert.equal(m2.counts.cfg,1);
  const m3=R.diffMarks(null,a);
  assert.equal(m3.same,false);assert.deepEqual(m3.a,{nodes:{},edges:{}});assert.ok(Object.values(m3.b.nodes).every(v=>v==='add')&&Object.values(m3.b.edges).every(v=>v==='add'));
});
test('diferencias: conexiones con los nombres de sus extremos y cambios de configuración',()=>{
  const a=design(),lock=a.edges.find(e=>R.edgeKind(a.nodes.find(n=>n.id===e.from),a.nodes.find(n=>n.id===e.to))==='lock');
  const b=design('inv',d=>{const e=d.edges.find(x=>x.id===lock.id);e.cs=+e.cs+2;const gone=d.edges.find(x=>x!==e);d.edges=d.edges.filter(x=>x!==gone);
    d.nodes.push({id:'z2',kind:'task',name:'TaskNueva',x:0,y:0,p:{prio:1}});d.edges.push({id:'ez',from:'z2',to:e.to,cs:1});d.cfg.tick=10;d.cfg.rtos='zephyr';});
  const d=R.designDiff(a,b);
  assert.equal(d.edgesAdded.length,1);assert.equal(d.edgesAdded[0].fromName,'TaskNueva');assert.equal(d.edgesAdded[0].toName,a.nodes.find(n=>n.id===lock.to).name);assert.equal(d.edgesAdded[0].kind,'lock');
  assert.equal(d.edgesRemoved.length,1);assert.ok(d.edgesRemoved[0].fromName&&d.edgesRemoved[0].toName);
  assert.equal(d.edgesChanged.length,1);assert.deepEqual(d.edgesChanged[0].props,[{k:'cs',from:+lock.cs,to:+lock.cs+2}]);
  assert.deepEqual(d.cfg,[{k:'rtos',from:'freertos',to:'zephyr'},{k:'tick',from:1,to:10}]);
});

test('resumen: mismos números que la barra de estado y sin tocar el diseño',()=>{
  const d=design(),before=JSON.stringify(d),m=R.designMetrics(d);
  assert.deepEqual(Object.keys(m).sort(),['U','blocks','edges','errors','rtos','warnings']);
  const S=design(),A=R.createCore(S).analyze();
  assert.equal(m.errors,A.issues.filter(i=>i.st==='fail').length);assert.equal(m.warnings,A.issues.filter(i=>i.st==='warn').length);
  assert.ok(Math.abs(m.U-A.U)<1e-12);assert.equal(m.blocks,d.nodes.length);assert.equal(m.edges,d.edges.length);assert.equal(m.rtos,'freertos');
  assert.ok(m.errors>0,'la plantilla con semáforo binario tiene errores');
  assert.equal(JSON.stringify(d),before,'el resumen no modifica el diseño que recibe');
  assert.deepEqual(R.designMetrics({nodes:[],edges:[],cfg:{}}),{rtos:'freertos',blocks:0,edges:0,errors:0,warnings:0,U:0});
  assert.equal(R.designMetrics(design('inv',x=>{x.cfg.rtos='zephyr';})).rtos,'zephyr');
});
test('código de un diseño guardado: main.c primero y sin tocar el diseño',()=>{
  const d=design(),before=JSON.stringify(d);
  assert.equal(R.designFiles(d)[0].name,'main.c');assert.equal(R.designFiles(design('inv',x=>{x.cfg.rtos='zephyr';}))[0].name,'src/main.c');
  assert.equal(JSON.stringify(d),before);
  const x=R.lineDiff('a\nb\nc','a\nB\nc\nd');assert.equal(x.added,2);assert.equal(x.removed,1);assert.deepEqual(x.lines.map(l=>l.t+l.s),[' a','-b','+B',' c','+d']);
});

test('almacén: las versiones automáticas no se repiten; mover bloques no crea otra',async()=>{
  const s=store(),p=await s.createProject({name:'Alarma',design:design()});
  const a=await s.record(p.id,design(),{mode:'auto',reason:'Simulación'});assert.ok(a);
  assert.equal(await s.record(p.id,design(),{mode:'auto',reason:'Exportación'}),null);
  assert.equal(await s.record(p.id,design('inv',d=>d.nodes.forEach(n=>{n.x+=60;})),{mode:'auto',reason:'Simulación'}),null);
  const b=await s.record(p.id,design('inv',d=>{node(d,'TaskHigh').p.prio=6;}),{mode:'auto',reason:'Simulación'});assert.ok(b);
  assert.equal(await s.record(p.id,{nodes:[],edges:[],cfg:{}},{mode:'auto',reason:'Simulación'}),null,'un diseño vacío no se registra solo');
  const L=await s.listVersions(p.id);
  assert.deepEqual(L.map(v=>v.id),[b,a],'la más reciente primero');
  assert.ok(L.every(v=>v.mode==='auto'&&!v.pinned&&v.sig&&v.metrics&&v.design.nodes.length&&v.projectId===p.id));
  assert.equal(L[1].reason,'Simulación');assert.deepEqual(Object.keys(L[0].metrics).sort(),['U','blocks','edges','errors','rtos','warnings']);
});
test('almacén: la ventana de repetidos es de las últimas 10 versiones',async()=>{
  const s=store(),p=await s.createProject({name:'P',design:design()});
  await s.record(p.id,design(),{mode:'auto'});
  for(let i=0;i<10;i++)assert.ok(await s.record(p.id,design('inv',d=>{node(d,'TaskHigh').p.stack=300+i;}),{mode:'auto'}));
  assert.ok(await s.record(p.id,design(),{mode:'auto'}),'ya salió de la ventana: se vuelve a guardar');
});
test('almacén: las manuales se guardan siempre, fijadas y con su nombre',async()=>{
  const s=store(),p=await s.createProject({name:'P',design:design()});
  const a=await s.record(p.id,design(),{mode:'manual',name:'  Antes de la entrega  '}),b=await s.record(p.id,design(),{mode:'manual'});
  assert.ok(a&&b&&a!==b);
  const L=await s.listVersions(p.id);assert.equal(L.length,2);assert.ok(L.every(v=>v.pinned&&v.mode==='manual'&&v.reason==='Manual'));
  assert.equal((await s.getVersion(a)).name,'Antes de la entrega');assert.equal((await s.getVersion(b)).name,'Versión guardada');
  const r=await s.record(p.id,design('inv',d=>{d.cfg.tick=2;}),{mode:'auto',reason:'Reto aprobado',reto:'2.3'});assert.equal((await s.getVersion(r)).reto,'2.3');
  await s.updateVersion(a,{name:'Entrega 1',pinned:false});const v=await s.getVersion(a);assert.equal(v.name,'Entrega 1');assert.equal(v.pinned,false);
  await s.updateVersion(a,{name:'   '});assert.equal((await s.getVersion(a)).name,'Entrega 1','un nombre vacío no borra el anterior');
  assert.equal((await s.deleteVersion(b)).id,b);assert.equal(await s.getVersion(b),null);
});
test('almacén: se conservan 50 sin fijar por proyecto y nunca se pierden las fijadas',async()=>{
  const s=store(),p=await s.createProject({name:'P',design:design()}),q=await s.createProject({name:'Q',design:design()});
  const pin=await s.record(p.id,design(),{mode:'manual',name:'Fijada'});
  const first=await s.record(p.id,design('inv',d=>{node(d,'TaskHigh').p.stack=1000;}),{mode:'auto'});
  const other=await s.record(q.id,design(),{mode:'auto'});
  for(let i=1;i<=54;i++)await s.record(p.id,design('inv',d=>{node(d,'TaskHigh').p.stack=1000+i;}),{mode:'auto'});
  const L=await s.listVersions(p.id);
  assert.equal(L.filter(v=>!v.pinned).length,ST.MAX_VERSIONS);assert.equal(L.length,ST.MAX_VERSIONS+1);
  assert.ok(L.some(v=>v.id===pin),'la fijada sigue');assert.ok(!L.some(v=>v.id===first),'la más antigua sin fijar se fue');
  assert.equal(node(L[0].design,'TaskHigh').p.stack,1054);
  assert.deepEqual((await s.listVersions(q.id)).map(v=>v.id),[other],'el otro proyecto no se toca');
  const gone=await s.clearVersions(p.id);assert.equal(gone.length,ST.MAX_VERSIONS);assert.deepEqual((await s.listVersions(p.id)).map(v=>v.id),[pin]);
  await s.putVersions(gone.slice(0,3));assert.equal((await s.listVersions(p.id)).length,4);
  await s.clearVersions(p.id,false);assert.equal((await s.listVersions(p.id)).length,0);
});
test('almacén: proyectos — renombrar, favorito, duplicar sin historial y copia del diseño abierto',async()=>{
  const s=store(),events=[];s.onChange(e=>events.push(e.type));
  const p=await s.createProject({name:'Alarma',design:design()});await s.record(p.id,design(),{mode:'manual'});
  assert.deepEqual(Object.keys(p).sort(),['createdAt','design','fav','id','mode','name','updatedAt']);
  const r=await s.renameProject(p.id,'Alarma v2');assert.equal(r.name,'Alarma v2');assert.equal(r.design.cfg.name,'Alarma v2');
  assert.equal((await s.setFav(p.id,true)).fav,true);
  const c=await s.duplicateProject(p.id);assert.equal(c.name,'Alarma v2 (copia)');assert.notEqual(c.id,p.id);assert.equal(c.fav,false);
  assert.equal((await s.listVersions(c.id)).length,0);assert.equal(c.design.nodes.length,p.design.nodes.length);
  assert.equal((await s.duplicateProject(p.id)).name,'Alarma v2 (copia) (2)');
  const moved=design('inv',d=>{d.cfg.name='Alarma v2';d.nodes[0].x+=42;});
  assert.equal(await s.saveDesign(p.id,moved,'Alarma v2'),true);assert.equal(await s.saveDesign(p.id,moved,'Alarma v2'),false,'sin cambios no escribe');
  const g=await s.getProject(p.id);assert.equal(g.design.nodes[0].x,moved.nodes[0].x);assert.equal(g.fav,true);assert.equal(g.createdAt,p.createdAt);assert.ok(g.updatedAt>p.updatedAt);
  const L=await s.listProjects();assert.equal(L.length,3);assert.equal(L[0].id,p.id,'el modificado más reciente va primero');assert.equal(L.find(x=>x.id===p.id).versions,1);
  assert.ok(events.includes('projects')&&events.includes('versions'));
  assert.equal(s.persistent,false);
});
test('almacén: borrar un proyecto borra también sus versiones, y se puede deshacer',async()=>{
  const s=store(),p=await s.createProject({name:'P',design:design()}),q=await s.createProject({name:'Q',design:design()});
  const a=await s.record(p.id,design(),{mode:'manual'}),b=await s.record(p.id,design('inv',d=>{d.cfg.tick=5;}),{mode:'auto'}),keep=await s.record(q.id,design(),{mode:'manual'});
  const gone=await s.deleteProject(p.id);
  assert.equal(await s.getProject(p.id),null);assert.equal(await s.getVersion(a),null);assert.equal(await s.getVersion(b),null);assert.equal((await s.listVersions(p.id)).length,0);
  assert.ok(await s.getVersion(keep));assert.deepEqual((await s.listProjects()).map(x=>x.id),[q.id]);
  await s.restoreProject(gone);assert.equal((await s.getProject(p.id)).name,'P');assert.deepEqual((await s.listVersions(p.id)).map(v=>v.id),[b,a]);
});
test('almacén: exportar e importar un proyecto con su historial (ids nuevos)',async()=>{
  const s=store(),p=await s.createProject({name:'Alarma',design:design()});
  const a=await s.record(p.id,design(),{mode:'manual',name:'Base'}),b=await s.record(p.id,design('inv',d=>{node(d,'TaskHigh').p.prio=6;}),{mode:'auto',reason:'Simulación'});
  const out=JSON.parse(JSON.stringify(await s.exportProject(p.id)));
  assert.equal(out.format,'rtos-lab-project');assert.equal(out.v,1);assert.equal(out.project.id,p.id);assert.equal(out.versions.length,2);
  const t=store(),i=await t.importProject(out);
  assert.notEqual(i.id,p.id);assert.equal(i.name,'Alarma');assert.equal(R.designSig(i.design),R.designSig(Object.assign({},p.design,{cfg:Object.assign({},p.design.cfg,{name:'Alarma'})})));
  const L=await t.listVersions(i.id);assert.equal(L.length,2);
  assert.deepEqual(L.map(v=>v.name),['Versión automática','Base']);assert.deepEqual(L.map(v=>v.pinned),[false,true]);assert.equal(L[0].reason,'Simulación');
  assert.ok(L.every(v=>v.projectId===i.id&&v.id!==a&&v.id!==b));assert.equal(L[1].sig,R.designSig(design()));
  const again=await s.importProject(out);assert.equal(again.name,'Alarma (2)','en el mismo almacén el nombre no se repite');assert.equal((await s.listVersions(p.id)).length,2);
  await assert.rejects(()=>s.importProject({nodes:[],edges:[]}),/No es un proyecto/);
  await assert.rejects(()=>s.importProject({format:'rtos-lab-project',v:2,project:out.project}),/más nueva/);
});
test('almacén: si el almacén falla, sigue en memoria y avisa',async()=>{
  const bad={kind:'idb',all:async()=>{throw new Error('roto');},get:async()=>{throw new Error('roto');},put:async()=>{throw new Error('roto');},del:async()=>{throw new Error('roto');},where:async()=>{throw new Error('roto');}};
  const s=ST.createStore(bad),ev=[];s.onChange(e=>ev.push(e.type));
  assert.equal(s.persistent,true);
  const p=await s.createProject({name:'P',design:design()});
  assert.equal(s.persistent,false);assert.equal(s.fellBack,true);assert.equal(ev.filter(x=>x==='fallback').length,1);
  assert.ok(await s.record(p.id,design(),{mode:'manual'}));assert.equal((await s.listVersions(p.id)).length,1);
  assert.equal(ST.createStore().backend,'mem','sin IndexedDB (Node) se usa memoria');
});
