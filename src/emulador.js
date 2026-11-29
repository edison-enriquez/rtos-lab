/* Cliente del emulador para RTOS Lab: el simulador que compila el firmware generado (pico-sdk + FreeRTOS) y lo ejecuta
   en un Raspberry Pi Pico emulado. Sigue el contrato del API del emulador (docs/rtos-lab.md): proyecto libre → compilación →
   corrida sin navegador → traza classbots-trace v1.
   No usa SSE: EventSource no puede enviar la cabecera X-Actor a otro origen, así que el registro de la compilación y el
   avance de la corrida se leen sondeando GET /builds/{id} y GET /runs/{id}?wait=…
   Funciona en el navegador (window.RTOSEmulador) y en Node (require). No hace ninguna llamada hasta que se le pide. */
(function(root){
'use strict';
const KEY_URL='rtos-emulador-url',KEY_ACTOR='rtos-emulador-actor';
const LOCAL=/^(localhost|127(\.\d+){3}|\[::1\])$/i;

function EmuladorError(code,message,extra){const e=new Error(message);e.name='EmuladorError';e.code=code;if(extra)Object.assign(e,extra);return e;}

/* Dirección que escribe la persona → base del API. Acepta «127.0.0.1:8080», «https://emulador.ejemplo.org/» o la base completa. */
function normUrl(u){
  u=String(u==null?'':u).trim();if(!u)return '';
  if(!/^[a-z][a-z0-9+.-]*:\/\//i.test(u))u=(LOCAL.test(u.split(/[/:]/)[0])||/^\[::1\]/.test(u)?'http://':'https://')+u;
  let p;try{p=new URL(u);}catch(_){throw EmuladorError('bad_url','La dirección «'+u+'» no es una URL válida. Ejemplo: http://127.0.0.1:8080');}
  if(p.protocol!=='http:'&&p.protocol!=='https:')throw EmuladorError('bad_url','La dirección debe empezar por http:// o https://');
  const path=p.pathname.replace(/\/+$/,'').replace(/\/api\/v1$/i,'');
  return p.protocol+'//'+p.host+path;
}
const validActor=a=>/^[A-Za-z0-9_-]{1,64}$/.test(String(a||''));

function createEmulador(env){
  env=env||{};
  const g=typeof globalThis!=='undefined'?globalThis:root;
  const doFetch=env.fetch||(typeof g.fetch==='function'?g.fetch.bind(g):null);
  const storage=env.storage!==undefined?env.storage:(()=>{try{return g.localStorage||null;}catch(_){return null;}})();
  const loc=()=>env.location||g.location||null;
  const sleep=env.sleep||(ms=>new Promise(r=>setTimeout(r,ms)));
  const now=env.now||(()=>Date.now());
  const mem={};
  const get=k=>{try{const v=storage?storage.getItem(k):null;return v!=null?v:(mem[k]||'');}catch(_){return mem[k]||'';}};
  const set=(k,v)=>{mem[k]=v;try{if(storage){if(v)storage.setItem(k,v);else storage.removeItem(k);}}catch(_){}};
  const newActor=()=>{let id='';try{id=g.crypto&&g.crypto.randomUUID?g.crypto.randomUUID():'';}catch(_){}
    if(!id)for(let i=0;i<24;i++)id+=Math.floor((env.random||Math.random)()*16).toString(16);return 'rtoslab-'+id;};
  const projects={};   // clave del diseño → {id, files} del proyecto libre que ya existe en el servidor

  function config(){let actor=get(KEY_ACTOR);if(!validActor(actor)){actor=newActor();set(KEY_ACTOR,actor);}return {url:get(KEY_URL),actor};}
  function setConfig(c){c=c||{};
    if(c.url!==undefined){const u=normUrl(c.url);if(u!==get(KEY_URL))Object.keys(projects).forEach(k=>delete projects[k]);set(KEY_URL,u);}
    if(c.actor!==undefined){const a=String(c.actor||'').trim();if(a&&!validActor(a))throw EmuladorError('bad_actor','El actor solo admite letras, dígitos, guion y guion bajo (hasta 64 caracteres).');
      if(a!==get(KEY_ACTOR))Object.keys(projects).forEach(k=>delete projects[k]);set(KEY_ACTOR,a||newActor());}
    return config();}
  const configured=()=>!!get(KEY_URL);
  const api=()=>{const u=get(KEY_URL);return u?u+'/api/v1':'';};
  /* una página HTTPS no puede llamar a un servidor HTTP, salvo que sea local (127.0.0.1 o localhost) */
  function mixed(){const l=loc(),u=get(KEY_URL);if(!l||l.protocol!=='https:'||!/^http:\/\//i.test(u))return false;let h='';try{h=new URL(u).hostname;}catch(_){}return !LOCAL.test(h)&&h!=='::1';}
  const originTxt=()=>{const l=loc();return l&&l.origin&&l.origin!=='null'?l.origin:'';};

  /* ¿el servidor existe pero rechaza este origen (CORS), o no hay conexión? Una petición opaca lo distingue. */
  async function diagnose(){
    const u=get(KEY_URL),o=originTxt();
    try{const ac=typeof AbortController!=='undefined'?new AbortController():null,t=ac?setTimeout(()=>ac.abort(),4000):null;
      try{await doFetch(api()+'/health',{method:'GET',mode:'no-cors',cache:'no-store',signal:ac?ac.signal:undefined});}finally{if(t)clearTimeout(t);}
      return EmuladorError('cors','El servidor del emulador responde en '+u+', pero no acepta peticiones desde '+(o||'esta página')+'. Agrega '+(o?'ese origen':'el origen de esta página')+' a EMULADOR_CORS_ORIGINS y reinicia el servidor.');
    }catch(_){return EmuladorError('network','No hay conexión con el servidor del emulador en '+u+'. Revisa que esté en marcha, que la dirección sea correcta y que esta página pueda salir a la red.');}
  }
  function httpError(status,data,what){
    const code=data&&data.error,msg=data&&data.message;
    if(status===403&&code==='origin_not_allowed')return EmuladorError('cors','El servidor del emulador no acepta peticiones desde '+(originTxt()||'esta página')+'. Agrega ese origen a EMULADOR_CORS_ORIGINS y reinicia el servidor.',{status,serverCode:code});
    if(status===403)return EmuladorError('forbidden',msg||'El proyecto o la compilación pertenece a otro actor.',{status,serverCode:code});
    if(status===404)return EmuladorError('not_found',msg||'El servidor ya no tiene ese recurso (se reinició o caducó).',{status,serverCode:code});
    if(status===413)return EmuladorError('limit','El proyecto supera los límites del emulador'+(msg?': '+msg:' (32 archivos, 256 KB por archivo, 1 MB en total).'),{status,serverCode:code});
    if(status===429)return EmuladorError('busy',msg||'El servidor del emulador ya tiene el máximo de corridas en curso. Intenta de nuevo en unos segundos.',{status,serverCode:code});
    if(status===503)return EmuladorError('no_pico',msg||'Este servidor del emulador no ofrece la corrida del Pico (falta EMULADOR_PICO_RUNNER).',{status,serverCode:code});
    if(status===400&&/durationMs|duraci/i.test(msg||''))return EmuladorError('limit',msg,{status,serverCode:code});
    return EmuladorError(status===400||status===409?'rejected':'http',msg||('El servidor del emulador respondió '+status+(what?' a '+what:'')+'.'),{status,serverCode:code});
  }
  async function request(method,path,body,o){
    o=o||{};
    if(!doFetch)throw EmuladorError('network','Este entorno no puede hacer peticiones de red.');
    if(!configured())throw EmuladorError('not_configured','El emulador no está configurado: escribe la dirección del servidor en Archivo → Emulador.');
    if(mixed())throw EmuladorError('mixed_content','Esta página se sirve por HTTPS y el servidor del emulador está en HTTP ('+get(KEY_URL)+'): el navegador bloquea esa llamada. Usa un servidor con HTTPS, o uno local en http://127.0.0.1 o http://localhost.');
    if(o.signal&&o.signal.aborted)throw EmuladorError('canceled','Cancelado.');
    const ms=o.timeoutMs||15000,ac=typeof AbortController!=='undefined'?new AbortController():null;let timedOut=false,res;
    const onAbort=()=>{if(ac)ac.abort();};if(o.signal&&o.signal.addEventListener)o.signal.addEventListener('abort',onAbort);
    const timer=ac?setTimeout(()=>{timedOut=true;ac.abort();},ms):null;
    const headers={'X-Actor':config().actor};if(body!=null)headers['Content-Type']=o.raw?'text/plain; charset=utf-8':'application/json';
    try{res=await doFetch(api()+path,{method,headers,body:body==null?undefined:o.raw?body:JSON.stringify(body),signal:ac?ac.signal:undefined});}
    catch(err){
      if(o.signal&&o.signal.aborted)throw EmuladorError('canceled','Cancelado.');
      if(timedOut)throw EmuladorError('timeout','El servidor del emulador no respondió en '+Math.round(ms/1000)+' s ('+method+' '+path.split('?')[0]+').');
      throw await diagnose();
    }finally{if(timer)clearTimeout(timer);if(o.signal&&o.signal.removeEventListener)o.signal.removeEventListener('abort',onAbort);}
    let data=null;try{data=await res.json();}catch(_){}
    if(!res.ok)throw httpError(res.status,data,method+' '+path.split('?')[0]);
    if(data==null)throw EmuladorError('http','La respuesta de '+get(KEY_URL)+' no es la de un servidor del emulador.',{status:res.status});
    return data;
  }

  /* Estado del servidor: qué ejecutor usa y si ofrece la corrida del Pico */
  async function health(o){
    const h=await request('GET','/health',null,Object.assign({timeoutMs:8000},o||{}));
    if(!h||h.ok!==true)throw EmuladorError('http','La respuesta de '+get(KEY_URL)+' no es la de un servidor del emulador.');
    const canBuild=h.runner==='docker',canRun=h.pico===true;let note='';
    if(h.runner==='stub')note='Este servidor no compila de verdad (ejecutor «stub»): revisa la estructura del proyecto, pero no produce firmware. Arráncalo con EMULADOR_RUNNER=docker.';
    else if(h.runner==='fixture')note='Este servidor entrega un firmware precompilado (ejecutor «fixture»): la traza no será la de tu diseño. Arráncalo con EMULADOR_RUNNER=docker.';
    else if(!canRun)note='Este servidor compila, pero no ofrece la corrida del Pico: falta EMULADOR_PICO_RUNNER.';
    return {ok:true,runner:h.runner||'',pico:canRun,picoRunner:h.picoRunner||'',picoMaxMs:+h.picoMaxMs||0,canBuild,canRun,ready:canBuild&&canRun,note,raw:h};
  }

  const toMap=files=>{if(!Array.isArray(files))return Object.assign({},files);const m={};files.forEach(f=>m[f.name]=f.text);return m;};
  const encPath=p=>String(p).split('/').map(encodeURIComponent).join('/');
  const FIXED=['src/main.c','platformio.ini','diagram.json'];
  /* Crea el proyecto libre del diseño o actualiza sus archivos (solo los que cambiaron). Devuelve su id. */
  async function syncProject(key,name,files,o){
    files=toMap(files);name=String(name||'Mi firmware').replace(/[\r\n]+/g,' ').trim().slice(0,80)||'Mi firmware';
    const have=projects[key];
    if(have){
      try{
        for(const p of Object.keys(files))if(have.files[p]!==files[p]){await request('PUT','/projects/'+have.id+'/files/'+encPath(p),files[p],Object.assign({raw:true},o||{}));have.files[p]=files[p];}
        for(const p of Object.keys(have.files))if(!(p in files)&&!FIXED.includes(p)){await request('DELETE','/projects/'+have.id+'/files/'+encPath(p),null,o);delete have.files[p];}
        return have.id;
      }catch(err){if(err.code!=='not_found'&&err.code!=='forbidden')throw err;delete projects[key];}   // el servidor se reinició: se crea de nuevo
    }
    const prj=await request('POST','/projects',{name,board:'pico',files},o);
    if(!prj||!prj.id)throw EmuladorError('http','El servidor no devolvió el proyecto creado.');
    projects[key]={id:prj.id,files:Object.assign({},files)};return prj.id;
  }

  /* Compila y espera el resultado. onLog(registro completo, compilación) cada vez que el registro crece. */
  async function build(projectId,o){
    o=o||{};const t0=now(),limit=o.timeoutMs||150000;
    let b=await request('POST','/projects/'+projectId+'/builds',null,o),seen=-1;
    for(;;){
      if(o.onLog&&(b.log||'').length!==seen){seen=(b.log||'').length;try{o.onLog(b.log||'',b);}catch(_){}}
      if(b.status!=='queued'&&b.status!=='running')break;
      if(now()-t0>limit)throw EmuladorError('timeout','La compilación no terminó en '+Math.round(limit/1000)+' s.',{build:b,log:b.log||''});
      await sleep(o.pollMs||250);
      if(o.signal&&o.signal.aborted)throw EmuladorError('canceled','Cancelado.');
      b=await request('GET','/builds/'+b.id,null,o);
    }
    const diags=Array.isArray(b.diagnostics)?b.diagnostics:[],errs=diags.filter(d=>d.severity==='error');
    if(b.status!=='succeeded')throw EmuladorError('build_failed',errs.length?'La compilación falló con '+errs.length+' error'+(errs.length===1?'':'es')+'.':'La compilación falló: revisa el registro.',{build:b,diagnostics:diags,log:b.log||''});
    if(!Array.isArray(b.artifacts)||!b.artifacts.length)throw EmuladorError('no_firmware','El servidor revisó el proyecto pero no produjo firmware (ejecutor «'+(b.runner||'stub')+'»): no se puede ejecutar.',{build:b,log:b.log||''});
    return b;
  }

  /* Ejecuta en el Pico emulado y espera el resultado. onProgress({ms, durationMs, runId}). */
  async function run(buildId,req,o){
    o=o||{};req=req||{};const dur=+req.durationMs||100,t0=now(),limit=o.timeoutMs||(30000+60*dur);let r=null;
    for(let i=0;;i++){
      try{r=await request('POST','/builds/'+buildId+'/run',req,o);break;}
      catch(err){if(err.code!=='busy'||i>=(o.busyRetries==null?5:o.busyRetries))throw err;if(o.onProgress)try{o.onProgress({ms:0,durationMs:dur,waiting:true});}catch(_){}await sleep(1500);}
    }
    const id=r.id;
    try{
      while(r.status==='running'){
        if(o.onProgress)try{o.onProgress({ms:+r.progressMs||0,durationMs:dur,runId:id});}catch(_){}
        if(now()-t0>limit)throw EmuladorError('timeout','La corrida no terminó en '+Math.round(limit/1000)+' s.');
        const w=o.waitS==null?2:o.waitS;
        r=await request('GET','/runs/'+id+'?wait='+w,null,Object.assign({},o,{timeoutMs:(w+15)*1000}));
      }
    }catch(err){if(err.code==='canceled'||err.code==='timeout')cancel(id).catch(()=>{});throw err;}
    if(r.status==='succeeded'&&r.result){if(o.onProgress)try{o.onProgress({ms:+r.result.durationMs||dur,durationMs:dur,runId:id});}catch(_){}return r;}
    if(r.status==='canceled')throw EmuladorError('canceled',r.error||'La corrida se canceló (se inició otra con el mismo actor).',{run:r});
    throw EmuladorError('run_failed',r.error||'La corrida falló en el servidor.',{run:r});
  }
  /* Cancela una corrida en curso o descarta su resultado */
  function cancel(runId){return request('DELETE','/runs/'+runId,null,{timeoutMs:8000});}

  /* Todo el recorrido: proyecto → compilación → corrida. job = {key, name, files, run}. onStage('project'|'build'|'run'). */
  async function simulate(job,o){
    o=o||{};const stage=s=>{if(o.onStage)try{o.onStage(s);}catch(_){}};
    stage('project');const projectId=await syncProject(job.key||job.name,job.name,job.files,o);
    stage('build');const b=await build(projectId,o);
    stage('run');const r=await run(b.id,job.run,o);
    return {projectId,build:b,run:r,result:r.result};
  }
  return {config,setConfig,configured,api,mixed,health,syncProject,build,run,cancel,simulate,request,forget:()=>Object.keys(projects).forEach(k=>delete projects[k])};
}
const API={createEmulador,normUrl,validActor,EmuladorError,KEY_URL,KEY_ACTOR};
if(typeof module==='object'&&module.exports)module.exports=API;else root.RTOSEmulador=API;
})(typeof globalThis!=='undefined'?globalThis:this);
