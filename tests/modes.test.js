// Modos de proyecto: diseño libre y aprendizaje guiado, con el progreso de la Ruta guardado en cada proyecto guiado
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../src/core.js'),ST=require('../src/store.js'),RU=require('../src/ruta.js')(R);
const design=()=>{const d=R.clone(R.TPL.inv),o={nodes:d.nodes,edges:d.edges,cfg:Object.assign(R.clone(R.CFG0),d.cfg||{})};o.nodes.forEach(n=>n.p=Object.assign({},R.DEF[n.kind],n.p));return o;};
const empty=()=>({nodes:[],edges:[],cfg:{}});
const store=()=>ST.createStore(ST.memBackend());
const A=RU.playable[0].id,B=RU.playable[1].id;
const prog=(o)=>Object.assign({st:{[A]:{done:true,score:100,hints:0,pred:{v:1,tries:1},last:{ok:true,score:100,predOk:true,next:B}},[B]:{hints:2}}},o);

test('modo: un proyecto es de diseño libre si no se dice otra cosa, y los guardados sin modo también',async()=>{
  const be=ST.memBackend(),s=ST.createStore(be),p=await s.createProject({name:'P',design:design()});
  assert.equal(p.mode,'libre');assert.ok(!('ruta' in p));
  assert.equal((await s.createProject({name:'Raro',mode:'otro',ruta:prog()})).mode,'libre','un modo desconocido es libre y no guarda progreso');
  // un proyecto de antes de los modos: sin el campo
  await be.put('projects',{id:'viejo',name:'Viejo',design:design(),createdAt:1,updatedAt:1,fav:false});
  const v=await s.getProject('viejo');assert.equal(v.mode,'libre');assert.ok(!('ruta' in v));
  assert.ok((await s.listProjects()).every(x=>x.mode==='libre'));
  assert.equal((await s.exportProject('viejo')).project.mode,'libre');
  assert.equal(await s.saveRuta('viejo',prog()),null,'un proyecto libre no lleva progreso de la Ruta');assert.ok(!('ruta' in await s.getProject('viejo')));
  assert.equal(ST.modeOf(null),'libre');assert.equal(ST.modeOf({mode:'guiado'}),'guiado');assert.deepEqual(ST.MODES,['libre','guiado']);
});
test('modo guiado: nace con el progreso en cero, o con el que se le pase (migración del progreso global)',async()=>{
  const s=store(),g=await s.createProject({name:'Ruta',mode:'guiado',design:empty()});
  assert.equal(g.mode,'guiado');assert.deepEqual(g.ruta,{st:{}});
  const m=await s.createProject({name:'Migrado',mode:'guiado',design:empty(),ruta:prog({teacher:true})});
  assert.deepEqual(m.ruta,prog({teacher:true}));
  assert.deepEqual((await s.createProject({name:'Sucio',mode:'guiado',ruta:{st:[1,2],teacher:0,otro:1}})).ruta,{st:{},otro:1},'el progreso mal formado se limpia');
  assert.deepEqual(ST.cleanRuta('x'),{st:{}});assert.deepEqual(ST.cleanRuta({st:{a:1,b:{done:true}}}),{st:{b:{done:true}}});
});
test('modo guiado: cada proyecto guarda su propio progreso y no toca el de los demás',async()=>{
  const s=store(),ev=[];s.onChange(e=>ev.push(e.type+':'+e.projectId));
  const a=await s.createProject({name:'Ana',mode:'guiado',design:empty()}),b=await s.createProject({name:'Beto',mode:'guiado',design:empty()});
  ev.length=0;const r=await s.saveRuta(a.id,prog());
  assert.deepEqual(r.ruta,prog());assert.deepEqual(ev,['projects:'+a.id]);
  assert.deepEqual((await s.getProject(a.id)).ruta,prog());assert.deepEqual((await s.getProject(b.id)).ruta,{st:{}},'el otro proyecto sigue en cero');
  ev.length=0;await s.saveRuta(a.id,prog());assert.deepEqual(ev,[],'guardar el mismo progreso no escribe');
  await s.saveRuta(b.id,{st:{[A]:{done:true,score:70}},teacher:true});
  assert.deepEqual((await s.getProject(b.id)).ruta,{st:{[A]:{done:true,score:70}},teacher:true});assert.deepEqual((await s.getProject(a.id)).ruta,prog());
  assert.equal(await s.saveRuta('no-existe',prog()),null);
  // el progreso sobrevive a las demás operaciones del proyecto
  await s.saveDesign(a.id,empty(),'Ana María');await s.setFav(a.id,true);await s.renameProject(a.id,'Ana M.');
  const a2=await s.getProject(a.id);assert.equal(a2.mode,'guiado');assert.deepEqual(a2.ruta,prog());assert.equal(a2.name,'Ana M.');assert.equal(a2.fav,true);
  const sp=await s.saveProject({id:a.id,name:'Ana',design:empty()});assert.equal(sp.mode,'guiado');assert.deepEqual(sp.ruta,prog());
  const L=await s.listProjects();assert.deepEqual(L.map(x=>x.mode).sort(),['guiado','guiado']);assert.deepEqual(L.find(x=>x.id===a.id).ruta,prog());
  // duplicar conserva modo y progreso; borrar y deshacer también
  const c=await s.duplicateProject(a.id);assert.equal(c.mode,'guiado');assert.deepEqual(c.ruta,prog());assert.notEqual(c.id,a.id);
  await s.saveRuta(c.id,{st:{}});assert.deepEqual((await s.getProject(a.id)).ruta,prog(),'la copia no comparte el progreso');
  const gone=await s.deleteProject(a.id);assert.equal(await s.getProject(a.id),null);await s.restoreProject(gone);
  assert.deepEqual((await s.getProject(a.id)).ruta,prog());
});
test('modo: exportar e importar conserva el modo y el progreso de la Ruta',async()=>{
  const s=store(),g=await s.createProject({name:'Ruta de Ana',mode:'guiado',design:empty()});await s.saveRuta(g.id,prog({teacher:true}));
  const l=await s.createProject({name:'Alarma',design:design()});await s.record(l.id,design(),{mode:'manual',name:'Base'});
  const og=JSON.parse(JSON.stringify(await s.exportProject(g.id))),ol=JSON.parse(JSON.stringify(await s.exportProject(l.id)));
  assert.equal(og.project.mode,'guiado');assert.deepEqual(og.project.ruta,prog({teacher:true}));assert.equal(ol.project.mode,'libre');assert.ok(!('ruta' in ol.project));
  const t=store(),ig=await t.importProject(og),il=await t.importProject(ol);
  assert.notEqual(ig.id,g.id);assert.equal(ig.name,'Ruta de Ana');assert.equal(ig.mode,'guiado');assert.deepEqual(ig.ruta,prog({teacher:true}));
  assert.deepEqual((await t.getProject(ig.id)).ruta,prog({teacher:true}));
  assert.equal(il.mode,'libre');assert.ok(!('ruta' in il));assert.equal((await t.listVersions(il.id)).length,1);
  // el progreso importado es una copia: avanzar en el importado no cambia el original
  await t.saveRuta(ig.id,{st:{}});assert.deepEqual((await s.getProject(g.id)).ruta,prog({teacher:true}));
  // un archivo exportado antes de los modos entra como diseño libre
  const old=JSON.parse(JSON.stringify(ol));delete old.project.mode;assert.equal((await t.importProject(old)).mode,'libre');
  // un archivo guiado con el progreso dañado entra en cero
  const bad=JSON.parse(JSON.stringify(og));bad.project.ruta='roto';assert.deepEqual((await t.importProject(bad)).ruta,{st:{}});
});
