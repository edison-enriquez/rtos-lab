/* Proyectos y versiones de RTOS Lab, guardados en el navegador.
   proyectos : {id,name,design,createdAt,updatedAt,fav,mode:'libre'|'guiado',ruta?}
               mode dice para qué es el proyecto: 'libre' (diseño propio; es el valor si falta) o 'guiado' (la Ruta con sus retos).
               ruta es el progreso de la Ruta de un proyecto guiado: {st:{<reto>:{done,score,hints,pred,…}},teacher?}; cada proyecto guiado lleva el suyo.
   versiones : {id,projectId,at,name,mode:'auto'|'manual',reason,pinned,sig,metrics,design,reto?}
   design es {nodes,edges,cfg,circuit?}: circuit es el circuito del proyecto (diagram.json del Pico, en el formato de Wokwi), si lo tiene.
   Una versión es una foto del diseño. Las automáticas no se repiten si el diseño (sin contar posiciones) es igual
   a una de las últimas 10 del proyecto, y de cada proyecto se conservan las 50 más recientes sin fijar.
   Las manuales se guardan siempre y quedan fijadas. Funciona en el navegador (window.RTOSStore) y en Node (require). */
(function(root){
'use strict';
const CORE=typeof module==='object'&&module.exports?require('./core.js'):root.RTOS;
const MAX_VERSIONS=50,DEDUPE_WINDOW=10,FORMAT='rtos-lab-project';
const clone=o=>o==null?o:JSON.parse(JSON.stringify(o));
const newId=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const emptyDesign=()=>({nodes:[],edges:[],cfg:{}});
/* el diseño en limpio: bloques, conexiones, configuración y, si lo hay, el circuito del proyecto (diagram.json del Pico) */
const plain=d=>{d=d||{};const o={nodes:clone(d.nodes||[]),edges:clone(d.edges||[]),cfg:clone(d.cfg||{})};if(d.circuit&&typeof d.circuit==='object'&&Array.isArray(d.circuit.parts))o.circuit=clone(d.circuit);return o;};
const MODES=['libre','guiado'];
const modeOf=p=>p&&p.mode==='guiado'?'guiado':'libre';
const isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
/* progreso de la Ruta en limpio: siempre {st:{}} y, si aplica, teacher */
const cleanRuta=r=>{const o=isObj(r)?clone(r):{};o.st=isObj(o.st)?o.st:{};Object.keys(o.st).forEach(k=>{if(!isObj(o.st[k]))delete o.st[k];});if(o.teacher)o.teacher=true;else delete o.teacher;return o;};
/* el modo y, en los guiados, el progreso, tal como se guardan en el proyecto */
const modeFields=o=>{const mode=modeOf(o);return mode==='guiado'?{mode,ruta:cleanRuta(o&&o.ruta)}:{mode};};
/* un proyecto como sale del almacén: los que se guardaron antes de que hubiera modos son de diseño libre */
const outP=p=>{if(p){p.mode=modeOf(p);if(p.mode==='guiado')p.ruta=cleanRuta(p.ruta);else delete p.ruta;}return p;};

/* ---------- almacenes ---------- */
/* Memoria: para las pruebas y como respaldo cuando IndexedDB no está o falla (no persiste al cerrar la pestaña) */
function memBackend(){const M={projects:new Map(),versions:new Map()};
  return {kind:'mem',
    all:async s=>[...M[s].values()].map(clone),
    get:async(s,id)=>clone(M[s].get(id))||null,
    put:async(s,recs)=>{[].concat(recs).forEach(r=>M[s].set(r.id,clone(r)));},
    del:async(s,ids)=>{[].concat(ids).forEach(id=>M[s].delete(id));},
    where:async(s,k,v)=>[...M[s].values()].filter(r=>r[k]===v).map(clone)};}
/* IndexedDB: base «rtos-lab» con los almacenes «projects» y «versions» (índice por projectId) */
function idbBackend(name){name=name||'rtos-lab';let dbp=null;
  const open=()=>{if(!dbp){dbp=new Promise((res,rej)=>{if(typeof indexedDB==='undefined'||!indexedDB)return rej(new Error('IndexedDB no disponible'));
      let r;try{r=indexedDB.open(name,1);}catch(e){return rej(e);}
      const late=setTimeout(()=>rej(new Error('IndexedDB no responde')),4000);
      r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains('projects'))d.createObjectStore('projects',{keyPath:'id'});
        if(!d.objectStoreNames.contains('versions'))d.createObjectStore('versions',{keyPath:'id'}).createIndex('projectId','projectId');};
      r.onsuccess=()=>{clearTimeout(late);res(r.result);};r.onerror=()=>{clearTimeout(late);rej(r.error||new Error('IndexedDB no disponible'));};r.onblocked=()=>{clearTimeout(late);rej(new Error('IndexedDB bloqueada'));};});
    dbp.catch(()=>{dbp=null;});}return dbp;};
  const tx=(s,mode,fn)=>open().then(d=>new Promise((res,rej)=>{let t,out;try{t=d.transaction([s],mode);}catch(e){return rej(e);}
    t.oncomplete=()=>res(out);t.onerror=()=>rej(t.error||new Error('transacción fallida'));t.onabort=()=>rej(t.error||new Error('transacción abortada'));
    try{fn(t.objectStore(s),v=>{out=v;});}catch(e){try{t.abort();}catch(_){}rej(e);}}));
  return {kind:'idb',
    all:s=>tx(s,'readonly',(o,set)=>{o.getAll().onsuccess=e=>set(e.target.result||[]);}),
    get:(s,id)=>tx(s,'readonly',(o,set)=>{o.get(id).onsuccess=e=>set(e.target.result||null);}),
    put:(s,recs)=>tx(s,'readwrite',o=>{[].concat(recs).forEach(r=>o.put(r));}),
    del:(s,ids)=>tx(s,'readwrite',o=>{[].concat(ids).forEach(id=>o.delete(id));}),
    where:(s,k,v)=>tx(s,'readonly',(o,set)=>{o.index(k).getAll(v).onsuccess=e=>set(e.target.result||[]);})};}

/* ---------- almacén de proyectos y versiones ---------- */
function createStore(backend){
  let be=backend||(typeof indexedDB!=='undefined'&&indexedDB?idbBackend():memBackend()),fellBack=false,lastAt=0,chain=Promise.resolve();
  const listeners=new Set(),emit=ev=>listeners.forEach(f=>{try{f(ev);}catch(_){}});
  /* si el almacén falla, se sigue en memoria: la app no se cae, pero el historial deja de persistir */
  const B=async(m,...a)=>{try{return await be[m](...a);}catch(err){if(be.kind==='mem')throw err;be=memBackend();fellBack=true;emit({type:'fallback',error:String(err&&err.message||err)});return be[m](...a);}};
  /* las operaciones se encadenan: dos registros seguidos no se pisan */
  const Q=fn=>{const p=chain.then(fn,fn);chain=p.catch(()=>{});return p;};
  const now=()=>{lastAt=Math.max(Date.now(),lastAt+1);return lastAt;};
  const byRecent=(a,b)=>b.updatedAt-a.updatedAt,newest=(a,b)=>b.at-a.at;
  const versionsOf=async pid=>(await B('where','versions','projectId',pid)).sort(newest);
  async function uniqueName(base,skipId){const names=new Set((await B('all','projects')).filter(p=>p.id!==skipId).map(p=>p.name));if(!names.has(base))return base;let i=2;while(names.has(base+' ('+i+')'))i++;return base+' ('+i+')';}
  const cleanName=(n,def)=>String(n==null?'':n).trim().slice(0,60)||def;
  async function prune(pid){const extra=(await versionsOf(pid)).filter(v=>!v.pinned).slice(MAX_VERSIONS);if(extra.length)await B('del','versions',extra.map(v=>v.id));}
  async function newProject(o){o=o||{};const t=now(),design=plain(o.design||emptyDesign()),name=await uniqueName(cleanName(o.name||design.cfg.name,'Mi firmware'));
    const p=Object.assign({id:newId('p'),name,design,createdAt:t,updatedAt:t,fav:!!o.fav},modeFields(o));await B('put','projects',p);return p;}

  const api={
    MAX_VERSIONS,DEDUPE_WINDOW,
    get persistent(){return be.kind!=='mem';},
    get fellBack(){return fellBack;},
    get backend(){return be.kind;},
    onChange(f){listeners.add(f);return ()=>listeners.delete(f);},

    /* ----- proyectos ----- */
    listProjects:()=>Q(async()=>{const [ps,vs]=await Promise.all([B('all','projects'),B('all','versions')]),n={};vs.forEach(v=>{n[v.projectId]=(n[v.projectId]||0)+1;});return ps.sort(byRecent).map(p=>Object.assign(outP(p),{versions:n[p.id]||0}));}),
    getProject:id=>Q(async()=>outP(await B('get','projects',id))),
    createProject:o=>Q(async()=>{const p=await newProject(o);emit({type:'projects',projectId:p.id});return p;}),
    /* guarda (o crea) un proyecto completo; conserva createdAt y marca la fecha de modificación */
    saveProject:p=>Q(async()=>{const old=p.id?await B('get','projects',p.id):null,t=now();
      const rec=Object.assign({fav:false},old,p,{id:p.id||newId('p'),name:cleanName(p.name,old?old.name:'Mi firmware'),design:plain(p.design||(old&&old.design)),createdAt:old?old.createdAt:(p.createdAt||t),updatedAt:t});
      delete rec.ruta;Object.assign(rec,modeFields(Object.assign({},old,p)));
      await B('put','projects',rec);emit({type:'projects',projectId:rec.id});return rec;}),
    /* copia del diseño abierto en su proyecto: no escribe si nada cambió */
    saveDesign:(id,design,name)=>Q(async()=>{const old=await B('get','projects',id),d=plain(design),nm=cleanName(name,old?old.name:'Mi firmware');
      if(old&&old.name===nm&&JSON.stringify(old.design)===JSON.stringify(d))return false;
      const t=now();await B('put','projects',Object.assign({fav:false,createdAt:t},old,{id,name:nm,design:d,updatedAt:t}));emit({type:'projects',projectId:id});return true;}),
    renameProject:(id,name)=>Q(async()=>{const p=await B('get','projects',id);if(!p)return null;p.name=cleanName(name,p.name);p.design=plain(p.design);p.design.cfg.name=p.name;p.updatedAt=now();await B('put','projects',p);emit({type:'projects',projectId:id});return p;}),
    /* progreso de la Ruta de un proyecto guiado; en uno de diseño libre no hace nada y devuelve null */
    saveRuta:(id,ruta)=>Q(async()=>{const p=await B('get','projects',id);if(!p||modeOf(p)!=='guiado')return null;const r=cleanRuta(ruta);
      if(JSON.stringify(cleanRuta(p.ruta))===JSON.stringify(r))return outP(p);
      p.ruta=r;p.updatedAt=now();await B('put','projects',p);emit({type:'projects',projectId:id});return outP(p);}),
    setFav:(id,fav)=>Q(async()=>{const p=await B('get','projects',id);if(!p)return null;p.fav=!!fav;await B('put','projects',p);emit({type:'projects',projectId:id});return p;}),
    /* copia del proyecto sin su historial; conserva el modo y, en los guiados, el progreso */
    duplicateProject:id=>Q(async()=>{const p=await B('get','projects',id);if(!p)return null;const name=await uniqueName(p.name+' (copia)'),d=plain(p.design);d.cfg.name=name;const c=await newProject({name,design:d,mode:p.mode,ruta:p.ruta});emit({type:'projects',projectId:c.id});return c;}),
    /* borra el proyecto y todas sus versiones; devuelve lo borrado (sirve para deshacer con restoreProject) */
    deleteProject:id=>Q(async()=>{const p=await B('get','projects',id);if(!p)return null;const vs=await versionsOf(id);await B('del','versions',vs.map(v=>v.id));await B('del','projects',id);emit({type:'projects',projectId:id});return {project:p,versions:vs};}),
    restoreProject:b=>Q(async()=>{if(!b||!b.project)return null;await B('put','projects',b.project);if(b.versions&&b.versions.length)await B('put','versions',b.versions);emit({type:'projects',projectId:b.project.id});return b.project;}),
    exportProject:id=>Q(async()=>{const p=await B('get','projects',id);if(!p)return null;return {format:FORMAT,v:1,exportedAt:Date.now(),project:outP(p),versions:await versionsOf(id)};}),
    /* importa un proyecto exportado, con su historial, su modo y su progreso; todo recibe ids nuevos */
    importProject:data=>Q(async()=>{if(!data||data.format!==FORMAT||!data.project||!data.project.design||!Array.isArray(data.project.design.nodes))throw new Error('No es un proyecto de RTOS Lab');
      if(+data.v>1)throw new Error('El archivo es de una versión más nueva de RTOS Lab');
      const src=data.project,t=now(),name=await uniqueName(cleanName(src.name,'Proyecto importado')),design=plain(src.design);design.cfg.name=name;
      const p=Object.assign({id:newId('p'),name,design,createdAt:+src.createdAt||t,updatedAt:t,fav:false},modeFields(src));await B('put','projects',p);
      const vs=(Array.isArray(data.versions)?data.versions:[]).filter(v=>v&&v.design&&Array.isArray(v.design.nodes)).map(v=>{const d=plain(v.design);
        return Object.assign({},v,{id:newId('v'),projectId:p.id,at:+v.at||t,name:cleanName(v.name,'Versión'),mode:v.mode==='manual'?'manual':'auto',reason:String(v.reason||''),pinned:!!v.pinned,design:d,sig:CORE.designSig(d),metrics:v.metrics||CORE.designMetrics(d)});});
      if(vs.length)await B('put','versions',vs);await prune(p.id);emit({type:'projects',projectId:p.id});return Object.assign(p,{versions:vs.length});}),

    /* ----- versiones ----- */
    listVersions:pid=>Q(()=>versionsOf(pid)),
    getVersion:id=>Q(()=>B('get','versions',id)),
    /* Guarda una versión. Devuelve su id, o null si se omitió: automática con el diseño vacío o igual a una de las últimas 10 */
    record:(pid,design,o)=>Q(async()=>{o=o||{};const mode=o.mode==='manual'?'manual':'auto',d=plain(design);
      if(!pid||(mode==='auto'&&!d.nodes.length))return null;
      const sig=CORE.designSig(d);
      if(mode==='auto'&&(await versionsOf(pid)).slice(0,DEDUPE_WINDOW).some(v=>v.sig===sig))return null;
      const v={id:newId('v'),projectId:pid,at:now(),name:cleanName(o.name,mode==='manual'?'Versión guardada':'Versión automática'),mode,reason:String(o.reason||(mode==='manual'?'Manual':'Automática')),pinned:mode==='manual',sig,metrics:CORE.designMetrics(d),design:d};
      if(o.reto)v.reto=String(o.reto);
      await B('put','versions',v);await prune(pid);emit({type:'versions',projectId:pid});return v.id;}),
    updateVersion:(id,patch)=>Q(async()=>{const v=await B('get','versions',id);if(!v)return null;patch=patch||{};if(patch.name!=null)v.name=cleanName(patch.name,v.name);if(patch.pinned!=null)v.pinned=!!patch.pinned;
      await B('put','versions',v);emit({type:'versions',projectId:v.projectId});return v;}),
    deleteVersion:id=>Q(async()=>{const v=await B('get','versions',id);if(!v)return null;await B('del','versions',id);emit({type:'versions',projectId:v.projectId});return v;}),
    /* borra el historial de un proyecto (por defecto conserva las fijadas); devuelve lo borrado */
    clearVersions:(pid,keepPinned)=>Q(async()=>{const gone=(await versionsOf(pid)).filter(v=>!(keepPinned!==false&&v.pinned));if(gone.length)await B('del','versions',gone.map(v=>v.id));emit({type:'versions',projectId:pid});return gone;}),
    /* vuelve a poner versiones borradas (deshacer) */
    putVersions:vs=>Q(async()=>{vs=[].concat(vs||[]);if(!vs.length)return 0;await B('put','versions',vs);emit({type:'versions',projectId:vs[0].projectId});return vs.length;})
  };
  return api;}

const RTOSStore={createStore,memBackend,idbBackend,MAX_VERSIONS,DEDUPE_WINDOW,FORMAT,MODES,modeOf,cleanRuta};
if(typeof module==='object'&&module.exports)module.exports=RTOSStore;else root.RTOSStore=RTOSStore;
})(typeof globalThis!=='undefined'?globalThis:this);
