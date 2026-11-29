// Emulador: el diseño como firmware real del Pico emulado (generador), lectura de la traza real, «medido contra calculado» y cliente del API
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../src/core.js'),EM=require('../src/emulador.js');
const FX=require('./fixture_emulador_trace.json');   // traza real de la plantilla «inv», capturada con scripts/emulador-check.js --fixture
const gen=(d,o)=>R.designEmulador(JSON.parse(JSON.stringify(d)),o);
const mainOf=g=>g.files.find(f=>f.name==='src/main.c').text;
const fails=g=>g.issues.filter(i=>i.st==='fail').map(i=>i.title);
const design=(nodes,edges,cfg)=>({nodes,edges:edges||[],cfg:cfg||{}});
const task=(id,name,p)=>({id,kind:'task',name,x:0,y:0,p:Object.assign({prio:1,T:10,D:0,C:1,stack:256,act:'auto'},p)});

/* ---------- generador ---------- */
test('generador: los tres archivos del contrato y la petición de corrida',()=>{
  const g=gen(R.TPL.inv,{name:'Alarma'});assert.ok(g.ok,fails(g).join());
  assert.deepEqual(g.files.map(f=>f.name),['src/main.c','platformio.ini','diagram.json']);
  const ini=g.files[1].text;assert.match(ini,/^board = pico$/m);assert.match(ini,/^framework = pico-sdk$/m);assert.match(ini,/-DEMULADOR_TRACE=1/);
  const dia=JSON.parse(g.files[2].text);assert.equal(dia.parts.length,1);assert.equal(dia.parts[0].type,'wokwi-pi-pico');assert.equal(dia.parts[0].id,'pico');assert.deepEqual(dia.connections,[]);
  assert.equal(g.run.name,'Alarma');assert.ok(Number.isInteger(g.run.durationMs)&&g.run.durationMs>=1&&g.run.durationMs<=R.EMU.maxMs);
  assert.equal(g.run.durationMs,g.map.leadMs+g.map.designMs);assert.equal(g.map.designMs,500,'cinco activaciones de la tarea más lenta, en hiperperiodos completos');
  assert.deepEqual(Object.keys(g.run).sort(),['durationMs','name','stimuli','watchPins'],'solo los campos que admite POST /builds/{id}/run');
});
test('generador: main.c cumple el contrato del firmware del emulador',()=>{
  const c=mainOf(gen(R.TPL.inv));
  assert.ok(c.indexOf('#include "FreeRTOS.h"')<c.indexOf('#include "task.h"')&&c.indexOf('#include "task.h"')<c.indexOf('#include "emulador.h"'));
  assert.match(c,/int main\(void\)/);assert.match(c,/vTaskStartScheduler\(\);/);assert.match(c,/stdio_init_all\(\);/);
  assert.doesNotMatch(c,/em_board_init|FreeRTOSConfig|busy_wait|sleep_ms|xTaskCreateStatic|#define trace/);
  assert.doesNotMatch(c,/\bgpio_init\((8|9|0|1|25)\)/,'no toca los pines reservados');
});
test('generador: tareas periódicas con su periodo, prioridad y C; origen común y marcadores por activación',()=>{
  const g=gen(R.TPL.inv),c=mainOf(g);
  assert.match(c,/static void tarea_TaskMed\(void \*arg\)[\s\S]*?TickType_t wake = 1;\n\s+vTaskDelayUntil\(&wake, EM_ORIGEN\);[\s\S]*?em_mark_start\("TaskMed"\);\n\s+em_spin_us\(20000\);\n\s+em_mark_stop\("TaskMed"\);\n\s+vTaskDelayUntil\(&wake, pdMS_TO_TICKS\(25\)\);/);
  assert.match(c,/xTaskCreate\(tarea_TaskMed, "TaskMed", 512, NULL, 2, &h_TaskMed\)/);
  assert.match(c,/xTaskCreate\(tarea_TaskLow, "TaskLow", 256, NULL, 1, &h_TaskLow\)/);
  assert.match(c,/vTaskDelayUntil\(&wake, pdMS_TO_TICKS\(100\)\);/);
  const med=g.map.tasks.find(t=>t.name==='TaskMed');assert.equal(med.periodic,true);assert.equal(med.T,25);assert.deepEqual(med.rel,{mode:'periodic'});
});
test('generador: secciones críticas con su duración; el candado conserva su nombre y su tipo',()=>{
  const c=mainOf(gen(R.TPL.inv));
  assert.match(c,/static SemaphoreHandle_t i2cLock;/);assert.match(c,/i2cLock = xSemaphoreCreateBinary\(\);[\s\S]*?xSemaphoreGive\(i2cLock\);/,'semáforo binario usado como candado: empieza libre');
  assert.match(c,/xSemaphoreTake\(i2cLock, portMAX_DELAY\);\n\s+em_spin_us\(700\);\n\s+xSemaphoreGive\(i2cLock\);\n\s+em_spin_us\(300\);/,'TaskHigh: 0.7 ms con el candado y 0.3 ms fuera');
  assert.match(c,/xSemaphoreTake\(i2cLock, portMAX_DELAY\);\n\s+em_spin_us\(8000\);\n\s+xSemaphoreGive\(i2cLock\);/,'TaskLow: 8 ms con el candado');
  const d=R.clone(R.TPL.inv);d.nodes.find(n=>n.name==='i2cLock').p.type='mutex';assert.match(mainOf(gen(d)),/i2cLock = xSemaphoreCreateMutex\(\);/);
});
test('generador: una ISR va a un pin GPIO libre, con estímulos a su interarribo, y difiere como dice el diseño',()=>{
  const g=gen(R.TPL.inv),c=mainOf(g),i=g.map.isrs[0];
  assert.equal(g.map.isrs.length,1,'el tick del RTOS no es una ISR del firmware: lo pone el kernel');assert.equal(i.name,'GPIO2');assert.equal(i.driver,'gpio');assert.ok(R.EMU.pins.includes(i.pin));
  assert.match(c,/static void isr_GPIO2\(void\)\n\{\n\s+BaseType_t woken = pdFALSE;\n\s+em_isr_enter\(2\);\n\s+em_spin_us\(20\);[\s\S]*?vTaskNotifyGiveFromISR\(h_TaskHigh, &woken\);\n\s+em_isr_exit\(2\);\n\s+portYIELD_FROM_ISR\(woken\);/);
  assert.match(c,/gpio_set_irq_enabled_with_callback\(2, GPIO_IRQ_EDGE_RISE \| GPIO_IRQ_EDGE_FALL, true, em_gpio_irq\);/);assert.match(c,/case 2: isr_GPIO2\(\); break;/);
  assert.match(c,/ulTaskNotifyTake\(pdTRUE, portMAX_DELAY\);\n\s+em_mark_start\("TaskHigh"\);/,'TaskHigh espera la notificación');
  const st=g.run.stimuli;assert.equal(st.length,Math.floor(g.map.designMs/41)+1);assert.ok(st.every(s=>s.pin===i.pin&&s.atMs>=g.map.leadMs&&s.atMs<=g.run.durationMs));
  st.forEach((s,k)=>{assert.equal(s.value,k%2===0,'un flanco por disparo, alternando el nivel');if(k)assert.ok(Math.abs(s.atMs-st[k-1].atMs-41)<1e-6);});
  assert.equal(st[0].value,true,'el pin arranca en bajo y sube en el primer disparo');
  // plazo de extremo a extremo: marcador de la ISR a la tarea que la atiende, con su regla
  assert.match(c,/em_mark_start\("E:0"\);/);assert.match(c,/em_mark_stop\("E:0"\);\n\s+em_mark_stop\("TaskHigh"\);/);assert.deepEqual(g.map.rules.map(r=>[r.id,r.maxUs]),[['GPIO2',25000]]);
});
test('generador: ISR sin yield, semáforo, grupo de eventos, stream buffer y timer de software',()=>{
  const d=R.clone(R.TPL.defer);d.nodes.find(n=>n.name==='UART_RX').p.T=1;const g=gen(d),c=mainOf(g);assert.ok(g.ok,fails(g).join());
  assert.match(c,/xSemaphoreGiveFromISR\(btnSem, &woken\);\n\s+em_isr_exit\(\d+\);\n\s+\(void\)woken;/,'BOTON no llama portYIELD_FROM_ISR');
  assert.match(c,/btnSem = xSemaphoreCreateBinary\(\);/);assert.match(c,/xSemaphoreTake\(btnSem, portMAX_DELAY\);\n\s+em_mark_start\("TaskBoton"\);/);
  assert.match(c,/xEventGroupSetBitsFromISR\(ctrlEventos, 0x01, &woken\);/);assert.match(c,/xEventGroupWaitBits\(ctrlEventos, 0x01, pdTRUE, pdFALSE, portMAX_DELAY\);/);
  assert.match(c,/rxStream = xStreamBufferCreate\(64, 16\);/);assert.match(c,/xStreamBufferSendFromISR\(rxStream, em_dato, 1, &woken\);/);
  assert.match(c,/while \(n < 16\) n \+= xStreamBufferReceive\(rxStream, buf_rxStream, sizeof buf_rxStream, portMAX_DELAY\);/,'el lector junta el nivel de disparo, como en el modelo');
  assert.match(c,/blinkTmr = xTimerCreate\("blinkTmr", pdMS_TO_TICKS\(500\), pdTRUE, NULL, cb_blinkTmr\);/);assert.match(c,/static void cb_blinkTmr\(TimerHandle_t xTimer\)[\s\S]*?xTaskNotifyGive\(h_TaskLed\);/);
  assert.match(c,/vTaskPrioritySet\(xTimerGetTimerDaemonTaskHandle\(\), 2\);/,'la daemon corre con la prioridad del diseño');assert.match(c,/xTimerStart\(blinkTmr, 0\);/);
  const T=Object.fromEntries(g.map.tasks.map(t=>[t.name,t]));
  assert.deepEqual(T.TaskRx.rel,{mode:'thr',n:16});assert.equal(T.TaskBoton.rel.mode,'merge');assert.equal(T.TaskControl.evwait,true);assert.ok(T.TaskControl.extra>0,'bits desde ISR: la cota incluye la respuesta de la daemon');
  assert.ok(g.map.daemon&&g.map.daemon.prio===2);
  // las ISR con demasiados disparos para 256 estímulos van por alarma de hardware; el resto, por GPIO
  const I=Object.fromEntries(g.map.isrs.map(i=>[i.name,i]));assert.equal(I.ENCODER.driver,'alarm');assert.equal(I.BOTON.driver,'gpio');
  assert.match(c,/add_repeating_timer_us\(-500, alarma_ENCODER, NULL, &rt_ENCODER\);/);assert.ok(g.run.stimuli.length<=R.EMU.stimMax);assert.ok(g.run.stimuli.every(s=>s.pin===I.BOTON.pin));
  assert.ok(g.issues.some(i=>i.st==='info'&&/^ISR generada con una alarma: ENCODER/.test(i.title)));
});
test('generador: cola entre tareas, y la tarea periódica que la vacía sin esperar',()=>{
  const g=gen(R.TPL.queue),c=mainOf(g);assert.ok(g.ok);
  assert.match(c,/muestras = xQueueCreate\(5, 4\);/);assert.match(c,/em_mark_start\("R:Consumidor"\);\n\s+xQueueSend\(muestras, em_dato, portMAX_DELAY\);/);
  assert.match(c,/xQueueReceive\(muestras, dato_muestras, portMAX_DELAY\);\n\s+em_mark_start\("Consumidor"\);/);assert.match(c,/static const uint8_t em_dato\[4\];/);
  assert.deepEqual(g.map.tasks.find(t=>t.name==='Consumidor').rel,{mode:'fifo',cap:5});assert.equal(g.run.stimuli.length,0);
  const m=gen(require('./fixture_nodo_mqtt.json'));assert.ok(m.ok,fails(m).join());assert.match(mainOf(m),/while \(xQueueReceive\(medidasQ, dato_medidasQ, 0\) == pdPASS\) \{ \}/);
});
test('generador: los pasos de la tarea mandan (dos mutex anidados en orden cruzado)',()=>{
  const c=mainOf(gen(R.TPL.dead));
  assert.match(c,/tarea_TaskA[\s\S]*?xSemaphoreTake\(lockSPI, portMAX_DELAY\);\n\s+em_spin_us\(1000\);\n\s+xSemaphoreTake\(lockFlash, portMAX_DELAY\);\n\s+em_spin_us\(1000\);\n\s+xSemaphoreGive\(lockFlash\);\n\s+em_spin_us\(1000\);\n\s+xSemaphoreGive\(lockSPI\);/);
  assert.match(c,/tarea_TaskB[\s\S]*?xSemaphoreTake\(lockFlash, portMAX_DELAY\);\n\s+em_spin_us\(2000\);\n\s+xSemaphoreTake\(lockSPI, portMAX_DELAY\);/);
});
test('generador: cada línea sabe qué bloque la produjo',()=>{
  const g=gen(R.TPL.inv),L=mainOf(g).split('\n'),own=g.map.lines['src/main.c'];assert.equal(own.length,L.length-1);
  const at=re=>own[L.findIndex(l=>re.test(l))];
  assert.equal(at(/static void tarea_TaskHigh/),'n3');assert.equal(at(/em_spin_us\(20000\)/),'n4');assert.equal(at(/static SemaphoreHandle_t i2cLock/),'n6');assert.equal(at(/static void isr_GPIO2/),'n1');assert.equal(at(/xTaskCreate\(tarea_TaskLow/),'n5');assert.equal(at(/^int main/),null);
});
test('generador: nombres que C o FreeRTOS no admiten',()=>{
  const g=gen(design([task('a','Tarea de control número uno',{prio:2}),task('b','Tarea de control número dos',{prio:1}),task('c','Señal "rápida"',{prio:1,T:20}),
    {id:'q',kind:'queue',name:'printf',x:0,y:0,p:{len:2,size:1}},{id:'m',kind:'mutex',name:'2 candados',x:0,y:0,p:{type:'mutex'}}],[{id:'e1',from:'a',to:'q'},{id:'e2',from:'q',to:'b'},{id:'e3',from:'c',to:'m',cs:0.5}]));
  assert.ok(g.ok,fails(g).join());const names=g.map.tasks.map(t=>t.tname);
  assert.ok(names.every(n=>n.length<=15&&/^[\x20-\x7E]+$/.test(n)&&!/["\\]/.test(n)),names.join('|'));assert.equal(new Set(names).size,3,'únicos aunque el nombre se corte');
  const c=mainOf(g);assert.match(c,/static QueueHandle_t printf_2;/);assert.match(c,/static SemaphoreHandle_t _2_candados;/);names.forEach(n=>assert.ok(c.includes('em_mark_start("'+n+'")')));
  assert.equal(g.map.objs.find(o=>o.id==='q').cname,'printf_2');
});
test('generador: prioridades fuera de 1 a 6 se reasignan conservando el orden',()=>{
  const g=gen(design([task('a','A',{prio:12}),task('b','B',{prio:0,T:20}),task('c','C',{prio:5,T:40})]));assert.ok(g.ok);
  assert.deepEqual(g.map.tasks.map(t=>[t.name,t.prio,t.fprio]),[['A',12,3],['C',5,2],['B',0,1]]);assert.ok(g.issues.some(i=>i.title==='Prioridades reasignadas'));
});
test('generador: la duración sale del diseño y respeta el límite del servidor',()=>{
  assert.equal(gen(R.TPL.queue).map.designMs,300);assert.equal(gen(R.TPL.dead).map.designMs,660,'un hiperperiodo de 20 y 33 ms');
  const g=gen(R.TPL.inv,{durMs:20000});assert.ok(g.ok);assert.equal(g.run.durationMs,10000);assert.ok(g.issues.some(i=>i.st==='warn'&&i.title==='Duración recortada al límite del servidor'&&/20000 ms/.test(i.text)&&/10000 ms/.test(i.text)));
  const s=gen(R.TPL.inv,{maxMs:200});assert.ok(s.run.durationMs<=200);assert.ok(s.issues.some(i=>/^Pocas activaciones: TaskLow/.test(i.title)),'TaskLow (T 100 ms) no alcanza tres activaciones');
  const lento=gen(design([task('a','Lenta',{T:6000,C:5})]));assert.ok(lento.run.durationMs<=10000);assert.ok(lento.issues.some(i=>/^Pocas activaciones: Lenta/.test(i.title)&&/no admite corridas más largas/.test(i.text)));
  assert.equal(gen(R.TPL.inv,{durMs:120}).map.designMs,120);
});
test('generador: lo que el Pico no puede expresar se dice con un mensaje concreto',()=>{
  const z=gen(require('./fixture_nodo_zephyr.json'));assert.equal(z.ok,false);assert.deepEqual(fails(z),['Zephyr no corre en el emulador']);assert.equal(z.files.length,0);assert.equal(z.run,null);
  const u=gen(R.TPL.defer);assert.equal(u.ok,false);assert.deepEqual(fails(u),['ISR demasiado frecuente para el Pico emulado: UART_RX']);assert.match(u.issues.find(i=>i.st==='fail').text,/cada 0\.087 ms/);assert.deepEqual(u.issues.find(i=>i.st==='fail').ids,['i1']);
  const ej=gen(require('../examples/nodo_iot_freertos_mqtt.json'));assert.equal(ej.ok,false);
  assert.deepEqual(fails(ej).map(t=>t.split(':')[0]).sort(),['Demasiados niveles de prioridad','El diseño no cabe en la memoria del emulador','Varias fuentes de activación distintas']);
  assert.deepEqual(fails(gen(design([]))),['El diseño no tiene tareas']);
  assert.deepEqual(fails(gen(design([task('a','Media',{T:2.5})]))),['Periodo que el emulador no puede marcar: Media']);
  const isr=(i)=>({id:'i'+i,kind:'isr',name:'IRQ'+i,x:0,y:0,p:{T:1000,C:0.01,nvic:6,yield:true,E:0}});
  const pocas=gen(design([task('a','A',{})].concat(Array.from({length:19},(_,i)=>isr(i)))));assert.ok(pocas.ok);assert.deepEqual(pocas.map.isrs.map(i=>i.pin).sort((a,b)=>a-b),R.EMU.pins,'19 ISR: una por pin libre');
  const muchas=gen(design([task('a','A',{})].concat(Array.from({length:40},(_,i)=>isr(i)))));assert.equal(muchas.ok,false);assert.deepEqual(fails(muchas),['Más ISR de las que caben en el Pico']);assert.match(muchas.issues.find(i=>i.st==='fail').text,/40 ISR.*19 pines.*16 alarmas.*sobran 5/);
  const per=gen(R.TPL.dead);assert.ok(per.ok);assert.ok(per.issues.some(i=>i.title==='Los periféricos no se emulan'&&/Sin equivalente en el Pico emulado: SPI \(SPI\), Flash/.test(i.text)));
  const mem=gen(design([task('a','A',{stack:9000}),task('b','B',{stack:9000,T:20})]));assert.deepEqual(fails(mem),['El diseño no cabe en la memoria del emulador']);
  const buf=gen(design([task('a','A',{}),{id:'s',kind:'sbuf',name:'buf',x:0,y:0,p:{type:'stream',size:8,trigger:16,chunk:1}},task('b','B',{prio:2})],[{id:'e1',from:'a',to:'s'},{id:'e2',from:'s',to:'b'}]));
  assert.deepEqual(fails(buf),['Buffer más pequeño que su nivel de disparo: buf']);
});

/* ---------- la traza real ---------- */
const fxMap=()=>{const g=gen(R.TPL.inv,{durMs:FX.durMs});assert.deepEqual(g.map.tasks.map(t=>t.tname),FX.map.tasks.map(t=>t.tname),'la traza guardada corresponde al generador actual');return g.map;};
test('traza real: classbots-trace v1 del emulador pasa a la traza que usa la línea de tiempo',()=>{
  const raw=FX.result.trace;assert.equal(raw.format,'classbots-trace');assert.equal(raw.version,1);assert.ok(raw.contexts.some(c=>c.name==='main')&&raw.contexts.some(c=>c.name==='arranque')&&raw.events.some(e=>e.type==='MALLOC'));
  const tr=R.emuladorTrace(raw,fxMap());
  assert.equal(tr.format,'classbots-trace');assert.equal(tr.meta.unit,'us');assert.match(tr.meta.source,/Emulador/);assert.equal(tr.meta.emulador.real,true);
  assert.deepEqual(tr.contexts.map(c=>c.name+':'+c.type+':'+c.prio),['TaskHigh:task:3','TaskMed:task:2','TaskLow:task:1','Idle:idle:0','GPIO2:isr:994'],'solo los contextos del diseño, con sus nombres');
  assert.ok(tr.events.every((e,i)=>e.t>=0&&(!i||e.t>=tr.events[i-1].t)),'tiempos desde el origen, sin retroceder');
  assert.ok(!tr.events.some(e=>e.type==='MALLOC'||e.type==='FREE'));assert.ok(tr.events.every(e=>tr.contexts.some(c=>c.id===e.ctx)));
  // el instante 0 es el tick en que se liberan las periódicas: 3 ms + 20 µs después del primer RUN
  const t0=raw.events.find(e=>e.type==='RUN').t;assert.equal(tr.meta.emulador.t0,t0);assert.equal(tr.meta.emulador.tz,t0+20+3000);assert.equal(tr.meta.duration,Math.round(raw.meta.duration-tr.meta.emulador.tz));
  // los marcadores de cada tarea pasan a ACT (con su liberación) y JOB
  const med=tr.contexts.find(c=>c.name==='TaskMed').id,acts=tr.events.filter(e=>e.type==='ACT'&&e.ctx===med);
  assert.deepEqual(acts.map(a=>a.rel),[0,25000,50000,75000,100000,125000],'liberaciones en múltiplos exactos de T (la última activación empieza y la corrida termina antes de que acabe)');assert.ok(acts.every(a=>a.t-a.rel<200),'y la tarea arranca en ese tick');
  assert.ok(!tr.events.some(e=>/^MARK_/.test(e.type)&&e.mark!=='GPIO2'),'quedan solo los marcadores de extremo a extremo, con el nombre de la ISR');
  assert.equal(tr.events.filter(e=>e.type==='MARK_START').length,3);assert.deepEqual(tr.meta.rules.map(r=>r.id),['GPIO2']);
  assert.ok(tr.events.some(e=>e.type==='BLOCK'&&e.detail==='mutex i2cLock'));assert.ok(tr.events.some(e=>e.type==='ISR_ENTER'&&e.detail==='GPIO2'));
  assert.deepEqual(tr.meta.emulador.tasks.TaskHigh,{jobs:3,arrivals:3,lost:0,pendingRel:null});assert.equal(tr.meta.emulador.isrs.GPIO2.n,3);assert.deepEqual(tr.meta.emulador.missing,[]);
});
test('traza real: measure() y las reglas de la traza funcionan sobre ella',()=>{
  const tr=R.emuladorTrace(FX.result.trace,fxMap()),m=R.measure(tr);
  assert.equal(m.TaskMed.jobs,5);assert.equal(m.TaskHigh.jobs,3);assert.equal(m.TaskLow.jobs,1);
  m.TaskMed.exec.forEach(x=>assert.ok(x>20000&&x<20000*1.05,'CPU de TaskMed '+x));m.TaskHigh.exec.forEach(x=>assert.ok(x>1000&&x<1200));
  assert.ok(Math.max(...m.TaskMed.resp)<25000);assert.ok(Math.max(...m.TaskHigh.resp)>25000,'TaskHigh espera el candado que tiene TaskLow');
  const D=R.traceDerive(tr,null),TA=R.traceAnalyze(D,tr);assert.ok(TA.some(r=>r.st==='fail'&&r.title==='Inversión de prioridad detectada'));assert.ok(D.marks.length>=3);
  const low=tr.contexts.findIndex(c=>c.name==='TaskLow');assert.ok(D.run[low].reduce((s,x)=>s+x[1]-x[0],0)>8000);
});
/* una traza cruda sintética de dos tareas periódicas: A (prio 2, C 2, T 10) y B (prio 1, C 3, T 20) → R(B) = 5 ms */
const AB=()=>design([task('a','A',{prio:2,C:2,T:10}),task('b','B',{prio:1,C:3,T:20})]);
function synth(map,respB,jobsB,opt){opt=opt||{};const t0=1000,tz=t0+20+map.origin*1000,ev=[],ctx=[{id:'m',name:'main',type:'task',prio:0},{id:'ta',name:'A',type:'task',prio:2},{id:'tb',name:'B',type:'task',prio:1},{id:'ti',name:'IDLE',type:'idle',prio:0}];
  const P=(t,type,c,x)=>ev.push(Object.assign({t:Math.round(t*10)/10,type,ctx:c,detail:''},x||{}));
  P(500,'READY','ta');P(600,'READY','tb');P(t0,'RUN','ta',{prio:2});P(t0+30,'DELAY','ta');P(t0+60,'RUN','tb',{prio:1});P(t0+90,'DELAY','tb');P(t0+120,'RUN','ti',{prio:0});
  const n=jobsB*2;for(let k=0;k<n;k++){const r=tz+k*10000;P(r,'READY','ta');if(k%2===0)P(r+5,'READY','tb');P(r+20,'RUN','ta',{prio:2});P(r+35,'MARK_START','ta',{mark:'A',detail:'A'});P(r+35+2080,'MARK_STOP','ta',{mark:'A',detail:'A'});P(r+2130,'DELAY','ta');
    if(k%2===0&&!opt.skipB){P(r+2150,'RUN','tb',{prio:1});P(r+2165,'MARK_START','tb',{mark:'B',detail:'B'});if(!(opt.hang&&k===n-2)){P(r+respB,'MARK_STOP','tb',{mark:'B',detail:'B'});P(r+respB+30,'DELAY','tb');P(r+respB+60,'RUN','ti',{prio:0});}}
    else if(k%2===0||respB<10000)P(r+2160,'RUN','ti',{prio:0});}
  ev.sort((a,b)=>a.t-b.t);return {format:'classbots-trace',version:1,meta:{name:'x',source:'emulador rp2040js (firmware real)',duration:tz+n*10000-1000,unit:'us'},contexts:opt.noB?ctx.filter(c=>c.id!=='tb'):ctx,events:opt.noB?ev.filter(e=>e.ctx!=='tb'):ev};}
const cmpAB=(respB,jobsB,opt)=>{const S=R.designState(AB()),C=R.createCore(S),A=C.analyze(),g=C.genEmulador({}),tr=R.emuladorTrace(synth(g.map,respB,jobsB,opt),g.map);return {A,cmp:R.emuladorCompare(A,g.map,tr,(opt||{}).res),tr};};
test('medido contra calculado: coincide, dentro del peor caso, supera la cota, plazo incumplido y pocas activaciones',()=>{
  const B=x=>x.cmp.rows.find(r=>r.name==='B'),Aa=x=>x.cmp.rows.find(r=>r.name==='A');
  let x=cmpAB(5300,6);assert.equal(x.A.rows.find(r=>r.t.name==='B').R,5);
  assert.equal(B(x).verdict,'match');assert.equal(B(x).jobs,6);assert.match(B(x).text,/^Coincide/);assert.ok(Math.abs(B(x).Rmax-5300)<1);assert.ok(B(x).Rbound>5300&&B(x).Rbound<5700,'cota con el margen de medición: '+B(x).Rbound);
  assert.equal(Aa(x).verdict,'match');assert.equal(Aa(x).jobs,12);assert.equal(Aa(x).cpuSt,'ok');assert.ok(Math.abs(Aa(x).cpuAvg-2080)<1,'CPU de A: C + 3.5 % + marcadores');assert.ok(Math.abs(Aa(x).cpuExp-2080)<1);
  assert.ok(x.cmp.finds.some(f=>f.st==='ok'&&f.title==='La corrida real no contradice el análisis'));assert.match(x.cmp.tol,/1\.035 × C/);assert.match(x.cmp.tol,/±3 % o 60 µs/);
  x=cmpAB(3400,6);assert.equal(B(x).verdict,'within');assert.match(B(x).text,/^Dentro del peor caso/);
  x=cmpAB(6500,6);assert.equal(B(x).verdict,'exceeds');assert.match(B(x).text,/^Supera la cota calculada/);assert.ok(x.cmp.finds.some(f=>f.st==='warn'&&f.title==='Respuestas mayores que la cota calculada'&&f.ids.includes('b')));
  assert.equal(B(x).cpuSt,'alto','4.3 ms de CPU con C = 3 ms');assert.ok(x.cmp.finds.some(f=>f.title==='CPU medida distinta de la declarada'));
  x=cmpAB(20900,6);assert.equal(B(x).verdict,'miss');assert.match(B(x).text,/^Plazo incumplido: tardó hasta 20\.90 ms y el plazo es de 20 ms\. El análisis no lo anticipaba\./);
  assert.ok(x.cmp.finds.some(f=>f.st==='fail'&&f.title==='Plazos incumplidos que el análisis no anticipaba'&&f.ids.includes('b')));assert.ok(!x.cmp.finds.some(f=>f.st==='ok'));
  x=cmpAB(5300,2);assert.equal(B(x).verdict,'few');assert.match(B(x).text,/^Solo 2 activaciones/);assert.equal(Aa(x).verdict,'match');
  x=cmpAB(5300,6,{noB:true});assert.equal(B(x).verdict,'absent');assert.ok(x.cmp.finds.some(f=>f.st==='fail'&&/^Tarea que no llegó a crearse: B/.test(f.title)));
});
test('medido contra calculado: una activación que no termina cuenta como plazo incumplido, y el firmware detenido se avisa',()=>{
  let x=cmpAB(5300,6,{hang:true});const b=x.cmp.rows.find(r=>r.name==='B');   // el último trabajo de B empieza y la traza acaba 19 ms después sin que termine… todavía dentro del plazo
  assert.equal(b.jobs,5);assert.equal(b.verdict,'match');
  x=cmpAB(5300,6,{skipB:true});const s=x.cmp.rows.find(r=>r.name==='B');assert.equal(s.jobs,0);assert.equal(s.verdict,'miss','B nunca corrió: su primera liberación lleva 120 ms pendiente');assert.match(s.text,/sin terminar al final de la corrida/);assert.ok(s.pending>100000);
  x=cmpAB(5300,6,{res:{halted:{atMs:42.5,reason:'assert'},truncated:true}});assert.ok(x.cmp.finds.some(f=>f.st==='fail'&&/^El firmware se detuvo a los 42\.5/.test(f.title)));assert.ok(x.cmp.finds.some(f=>f.st==='warn'&&f.title==='La traza se cortó'));
});
test('medido contra calculado sobre la traza real: plazo incumplido que el análisis anticipaba, coincidencia y pocas activaciones',()=>{
  const S=R.designState(R.TPL.inv),C=R.createCore(S),A=C.analyze(),g=C.genEmulador({durMs:FX.durMs}),tr=R.emuladorTrace(FX.result.trace,g.map),cmp=R.emuladorCompare(A,g.map,tr,FX.result),row=n=>cmp.rows.find(r=>r.name===n);
  assert.deepEqual(cmp.rows.map(r=>r.name),['TaskHigh','TaskMed','TaskLow']);
  assert.equal(row('TaskHigh').verdict,'miss');assert.equal(row('TaskHigh').ok,false);assert.match(row('TaskHigh').text,/El análisis ya lo anticipaba/);
  assert.equal(row('TaskMed').verdict,'match');assert.equal(row('TaskMed').cpuSt,'ok');assert.ok(row('TaskMed').cpuAvg>20000&&row('TaskMed').cpuAvg<21000);assert.ok(row('TaskMed').Rmax<=row('TaskMed').Rbound);
  assert.equal(row('TaskLow').verdict,'few');assert.equal(row('TaskLow').jobs,1);
  assert.ok(cmp.finds.some(f=>f.st==='warn'&&f.title==='Plazos incumplidos, como anticipaba el análisis'));assert.ok(cmp.finds.some(f=>f.title==='Costo real de las interrupciones'&&/GPIO2: 3 disparos/.test(f.text)));
  assert.ok(cmp.finds.some(f=>f.title==='Uso de CPU medido'));
});
test('traza real: señales, colas y semáforos recuperan su instante de llegada',()=>{
  // tarea por eventos con notificación binaria: dos señales mientras está ocupada cuentan como una y la respuesta se mide desde la primera
  const g=gen(design([{id:'i',kind:'isr',name:'IRQ',x:0,y:0,p:{T:10,C:0.01,nvic:6,yield:true,E:0}},task('t','Atiende',{prio:2,C:1})],[{id:'e',from:'i',to:'t',mode:'binary'}]));assert.ok(g.ok);
  const num=g.map.isrs[0].num,t0=1000,tz=t0+3020,ev=[],P=(t,type,c,x)=>ev.push(Object.assign({t,type,ctx:c,detail:''},x||{}));
  P(900,'READY','t1');P(t0,'RUN','t1',{prio:2});P(t0+30,'BLOCK','t1',{detail:'notificación'});P(t0+60,'RUN','id',{prio:0});
  const irq=(t)=>{P(t,'ISR_ENTER','isr'+num,{detail:'ISR GP'+num});P(t+20,'MARK_START','isr'+num,{mark:'R:Atiende',detail:'R:Atiende'});P(t+60,'ISR_EXIT','isr'+num);};
  irq(tz+1000);P(tz+1045,'READY','t1');P(tz+1070,'RUN','t1',{prio:2});P(tz+1085,'MARK_START','t1',{mark:'Atiende',detail:'Atiende'});irq(tz+1500);irq(tz+1800);P(tz+2300,'MARK_STOP','t1',{mark:'Atiende',detail:'Atiende'});
  P(tz+2310,'MARK_START','t1',{mark:'Atiende',detail:'Atiende'});P(tz+3400,'MARK_STOP','t1',{mark:'Atiende',detail:'Atiende'});P(tz+3430,'BLOCK','t1',{detail:'notificación'});P(tz+3460,'RUN','id',{prio:0});
  const tr=R.emuladorTrace({format:'classbots-trace',version:1,meta:{name:'x',duration:tz+5000,unit:'us'},contexts:[{id:'t1',name:'Atiende',type:'task',prio:2},{id:'id',name:'IDLE',type:'idle',prio:0},{id:'isr'+num,name:'ISR GP'+num,type:'isr',prio:200}],events:ev},g.map);
  const acts=tr.events.filter(e=>e.type==='ACT');assert.deepEqual(acts.map(a=>a.rel),[1020,1520],'la segunda activación se libera con la primera de las dos señales pendientes');
  assert.deepEqual(tr.meta.emulador.tasks.Atiende,{jobs:2,arrivals:3,lost:0,pendingRel:null});assert.equal(tr.contexts.find(c=>c.type==='isr').name,'IRQ');
  const m=R.measure(tr).Atiende;assert.deepEqual(m.resp.map(Math.round),[1280,1880]);
});

/* ---------- cliente ---------- */
const store=()=>{const m={};return {getItem:k=>k in m?m[k]:null,setItem:(k,v)=>{m[k]=String(v);},removeItem:k=>{delete m[k];},m};};
const J=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body});
/* servidor del emulador de mentira: rutas del contrato; registra cada petición */
function fake(opt){opt=opt||{};const log=[],st={files:{},builds:0,polls:0,runPolls:0,deleted:[]};
  const f=async(url,init)=>{init=init||{};const m=init.method||'GET',u=new URL(url),p=u.pathname.replace('/api/v1',''),body=init.body;log.push({m,p:p+u.search,h:init.headers||{},body,mode:init.mode});
    if(init.signal&&init.signal.aborted)throw Object.assign(new Error('aborted'),{name:'AbortError'});
    if(opt.down)throw new TypeError('Failed to fetch');
    if(opt.cors&&init.mode!=='no-cors')throw new TypeError('Failed to fetch');if(init.mode==='no-cors')return {ok:false,status:0,type:'opaque',json:async()=>{throw new Error('opaque');}};
    if(opt.hang)return new Promise((_,rej)=>{init.signal.addEventListener('abort',()=>rej(Object.assign(new Error('aborted'),{name:'AbortError'})));});
    if(p==='/health')return J(200,opt.health||{ok:true,runner:'docker',pico:true,picoRunner:'docker',picoMaxMs:10000,qemu:false,challenges:3});
    if(m==='POST'&&p==='/projects'){if(opt.tooBig)return J(413,{error:'too_large',message:'El proyecto supera 1 MB.'});const b=JSON.parse(body);st.files=b.files;st.created=(st.created||0)+1;return J(201,{id:'prj_'+st.created,kind:'free',name:b.name,board:b.board,files:b.files});}
    let x;if((x=/^\/projects\/(prj_\d+)\/files\/(.+)$/.exec(p))){if(opt.gone&&x[1]==='prj_1')return J(404,{error:'not_found',message:'No existe.'});if(m==='PUT')st.files[decodeURIComponent(x[2])]=body;else delete st.files[decodeURIComponent(x[2])];return J(200,{id:x[1],files:st.files});}
    if(m==='POST'&&/^\/projects\/prj_\d+\/builds$/.test(p)){st.builds++;st.polls=0;return J(202,{id:'bld_'+st.builds,status:'queued',log:'',diagnostics:[],artifacts:null});}
    if(m==='GET'&&/^\/builds\/bld_\d+$/.test(p)){st.polls++;if(st.polls<3)return J(200,{id:'bld_1',status:'running',log:'[emulador] compilando\n'.repeat(st.polls),diagnostics:[],artifacts:null});
      if(opt.buildFails)return J(200,{id:'bld_1',status:'failed',log:'src/main.c:12:5: error: x\n',diagnostics:[{file:'src/main.c',line:12,col:5,severity:'error',message:"'x' undeclared"},{file:'src/main.c',line:30,col:1,severity:'warning',message:'unused'}],artifacts:null});
      return J(200,{id:'bld_1',status:'succeeded',log:'[emulador] compilando\n[emulador] firmware.uf2 listo\n',diagnostics:[],artifacts:opt.stub?[]:['uf2','placa','elf'],runner:opt.stub?'stub':'docker'});}
    if(m==='POST'&&/^\/builds\/bld_\d+\/run$/.test(p)){if(opt.busy&&opt.busy-->0)return J(429,{error:'run_failed',message:'El servidor está lleno.'});if(opt.noPico)return J(503,{error:'no_pico_runner',message:'Falta EMULADOR_PICO_RUNNER.'});
      if(JSON.parse(body).durationMs>10000)return J(400,{error:'bad_request',message:'durationMs debe estar entre 1 y 10000.'});st.runPolls=0;return J(202,{id:'run_1',status:'running',progressMs:0});}
    if(m==='GET'&&/^\/runs\/run_1$/.test(p)){st.runPolls++;if(opt.runHangs)return new Promise((_,rej)=>{init.signal.addEventListener('abort',()=>rej(Object.assign(new Error('aborted'),{name:'AbortError'})));});
      if(st.runPolls<3)return J(200,{id:'run_1',status:'running',progressMs:st.runPolls*40});
      if(opt.runFails)return J(200,{id:'run_1',status:'failed',error:'El firmware no es válido.'});
      return J(200,{id:'run_1',status:'succeeded',progressMs:100,result:{durationMs:100,trace:{format:'classbots-trace',version:1,meta:{},contexts:[],events:[]},serial:'hola\n'}});}
    if(m==='DELETE'&&p==='/runs/run_1'){st.deleted.push('run_1');return J(200,{ok:true});}
    return J(404,{error:'not_found',message:'No existe.'});};
  return {f,log,st};}
const client=(opt,env)=>{const k=fake(opt),s=store(),c=EM.createEmulador(Object.assign({fetch:k.f,storage:s,sleep:async()=>{},location:{protocol:'http:',origin:'http://127.0.0.1:8000'}},env));c.setConfig({url:'http://127.0.0.1:8080'});return Object.assign(k,{c,s});};
const rejects=async(p,code,re)=>{let e=null;try{await p;}catch(x){e=x;}assert.ok(e,'debía fallar con '+code);assert.equal(e.name,'EmuladorError');assert.equal(e.code,code,e.message);if(re)assert.match(e.message,re);return e;};

test('cliente: dirección y actor configurables y guardados',()=>{
  assert.equal(EM.normUrl(' http://127.0.0.1:8080/api/v1/ '),'http://127.0.0.1:8080');assert.equal(EM.normUrl('localhost:8080'),'http://localhost:8080');assert.equal(EM.normUrl('emulador.ejemplo.org/base/'),'https://emulador.ejemplo.org/base');assert.equal(EM.normUrl(''),'');
  assert.throws(()=>EM.normUrl('ftp://x'),e=>e.code==='bad_url');assert.throws(()=>EM.normUrl('http://'),e=>e.code==='bad_url');
  const s=store(),c=EM.createEmulador({fetch:async()=>J(200,{}),storage:s});assert.equal(c.configured(),false);assert.equal(c.api(),'');
  const a=c.config().actor;assert.match(a,/^rtoslab-[0-9a-f-]{8,}$/);assert.equal(c.config().actor,a,'el actor se genera una vez');assert.equal(s.m[EM.KEY_ACTOR],a);
  c.setConfig({url:'https://emulador.ejemplo.org/',actor:'ana_01'});assert.equal(c.api(),'https://emulador.ejemplo.org/api/v1');assert.equal(s.m[EM.KEY_URL],'https://emulador.ejemplo.org');assert.equal(c.config().actor,'ana_01');
  assert.throws(()=>c.setConfig({actor:'con espacios'}),e=>e.code==='bad_actor');
  const c2=EM.createEmulador({fetch:async()=>J(200,{}),storage:s});assert.deepEqual(c2.config(),{url:'https://emulador.ejemplo.org',actor:'ana_01'},'otra sesión lee lo guardado');
  c2.setConfig({url:''});assert.equal(c2.configured(),false);assert.ok(!(EM.KEY_URL in s.m));
  const sin=EM.createEmulador({fetch:async()=>J(200,{}),storage:{getItem(){throw new Error('bloqueado');},setItem(){throw new Error('bloqueado');},removeItem(){}}});sin.setConfig({url:'127.0.0.1:1'});assert.equal(sin.configured(),true,'sin almacenamiento sigue funcionando en memoria');
});
test('cliente: estado del servidor',async()=>{
  const k=client();const h=await k.c.health();assert.deepEqual([h.ok,h.runner,h.pico,h.picoRunner,h.picoMaxMs,h.ready,h.note],[true,'docker',true,'docker',10000,true,'']);
  assert.equal(k.log[0].p,'/health');assert.equal(k.log[0].h['X-Actor'],k.c.config().actor);
  const stub=await client({health:{ok:true,runner:'stub',pico:false}}).c.health();assert.equal(stub.ready,false);assert.match(stub.note,/no compila de verdad/);
  const fx=await client({health:{ok:true,runner:'fixture',pico:true,picoRunner:'node',picoMaxMs:10000}}).c.health();assert.equal(fx.ready,false);assert.match(fx.note,/precompilado/);
  const np=await client({health:{ok:true,runner:'docker',pico:false}}).c.health();assert.equal(np.ready,false);assert.match(np.note,/EMULADOR_PICO_RUNNER/);
  await rejects(client({health:{hola:1}}).c.health(),'http',/no es la de un servidor del emulador/);
});
test('cliente: sin conexión, CORS, contenido mixto, sin configurar y tiempo agotado se distinguen',async()=>{
  await rejects(client({down:true}).c.health(),'network',/No hay conexión con el servidor del emulador en http:\/\/127\.0\.0\.1:8080/);
  const k=client({cors:true});await rejects(k.c.health(),'cors',/no acepta peticiones desde http:\/\/127\.0\.0\.1:8000.*EMULADOR_CORS_ORIGINS/);assert.equal(k.log.at(-1).mode,'no-cors','lo distingue con una petición opaca');
  const https={protocol:'https:',origin:'https://usuario.github.io'};
  const mx=client({},{location:https});mx.c.setConfig({url:'http://emulador.ejemplo.org'});assert.equal(mx.c.mixed(),true);const n=mx.log.length;await rejects(mx.c.health(),'mixed_content',/HTTPS.*HTTP/);assert.equal(mx.log.length,n,'ni siquiera lo intenta');
  const loc=client({},{location:https});assert.equal(loc.c.mixed(),false,'http://127.0.0.1 sí se puede llamar desde una página HTTPS');assert.equal((await loc.c.health()).ok,true);
  const tls=client({},{location:https});tls.c.setConfig({url:'https://emulador.ejemplo.org'});assert.equal(tls.c.mixed(),false);
  const nc=EM.createEmulador({fetch:async()=>{throw new Error('no debe llamar');},storage:store()});await rejects(nc.health(),'not_configured');
  await rejects(client({hang:true}).c.health({timeoutMs:20}),'timeout',/no respondió/);
  const pre=client();pre.f2=async()=>J(403,{error:'origin_not_allowed',message:'x'});const c403=EM.createEmulador({fetch:pre.f2,storage:store(),location:https});c403.setConfig({url:'https://l.org'});await rejects(c403.health(),'cors',/usuario\.github\.io/);
});
test('cliente: crea el proyecto libre y después solo actualiza lo que cambió',async()=>{
  const k=client(),files=[{name:'src/main.c',text:'a'},{name:'platformio.ini',text:'b'},{name:'diagram.json',text:'{}'}];
  const id=await k.c.syncProject('p1','Mi\nfirmware '+'x'.repeat(100),files);assert.equal(id,'prj_1');
  const post=k.log.find(l=>l.m==='POST');assert.equal(post.p,'/projects');const b=JSON.parse(post.body);assert.equal(b.board,'pico');assert.equal(b.name.length,80);assert.ok(!/\n/.test(b.name));assert.deepEqual(b.files,{'src/main.c':'a','platformio.ini':'b','diagram.json':'{}'});
  assert.equal(post.h['Content-Type'],'application/json');assert.match(post.h['X-Actor'],/^rtoslab-/);
  k.log.length=0;assert.equal(await k.c.syncProject('p1','Mi firmware',files),'prj_1');assert.equal(k.log.length,0,'sin cambios no hay peticiones');
  files[0].text='a2';await k.c.syncProject('p1','Mi firmware',files.concat([{name:'src/extra.h',text:'h'}]));
  assert.deepEqual(k.log.map(l=>l.m+' '+l.p),['PUT /projects/prj_1/files/src/main.c','PUT /projects/prj_1/files/src/extra.h']);assert.equal(k.log[0].body,'a2');assert.equal(k.log[0].h['Content-Type'],'text/plain; charset=utf-8');
  k.log.length=0;await k.c.syncProject('p1','Mi firmware',files);assert.deepEqual(k.log.map(l=>l.m+' '+l.p),['DELETE /projects/prj_1/files/src/extra.h'],'un archivo que ya no está se quita');
  assert.equal(await k.c.syncProject('p2','Otro',files),'prj_2','otro diseño, otro proyecto');
  // el servidor se reinició (almacén en memoria): el 404 hace que el proyecto se cree de nuevo
  const g=client({gone:true}),f2=[{name:'src/main.c',text:'a'}];await g.c.syncProject('p1','X',f2);f2[0].text='b';assert.equal(await g.c.syncProject('p1','X',f2),'prj_2');
  await rejects(client({tooBig:true}).c.syncProject('p','X',files),'limit',/1 MB/);
});
test('cliente: compila sondeando y entrega el registro mientras crece; los errores traen archivo y línea',async()=>{
  const k=client(),logs=[];const b=await k.c.build('prj_1',{onLog:l=>logs.push(l)});
  assert.equal(b.status,'succeeded');assert.deepEqual(logs,['','[emulador] compilando\n','[emulador] compilando\n[emulador] compilando\n','[emulador] compilando\n[emulador] firmware.uf2 listo\n']);
  assert.deepEqual(k.log.map(l=>l.m+' '+l.p),['POST /projects/prj_1/builds','GET /builds/bld_1','GET /builds/bld_1','GET /builds/bld_1']);assert.ok(!k.log.some(l=>/events/.test(l.p)),'sin SSE: EventSource no puede enviar X-Actor');
  const e=await rejects(client({buildFails:true}).c.build('prj_1'),'build_failed',/1 error/);assert.equal(e.diagnostics.length,2);assert.deepEqual([e.diagnostics[0].file,e.diagnostics[0].line],['src/main.c',12]);assert.match(e.log,/error: x/);
  await rejects(client({stub:true}).c.build('prj_1'),'no_firmware',/no produjo firmware/);
  let t=0;const lento=client({},{now:()=>(t+=100000)});await rejects(lento.c.build('prj_1'),'timeout',/no terminó/);
});
test('cliente: ejecuta, espera el resultado con ?wait y reporta el avance; límites y servidor ocupado',async()=>{
  const k=client(),prog=[];const r=await k.c.run('bld_1',{durationMs:100,stimuli:[]},{onProgress:p=>prog.push(p.ms)});
  assert.equal(r.status,'succeeded');assert.equal(r.result.serial,'hola\n');assert.deepEqual(prog,[0,40,80,100]);
  assert.deepEqual(k.log.map(l=>l.m+' '+l.p),['POST /builds/bld_1/run','GET /runs/run_1?wait=2','GET /runs/run_1?wait=2','GET /runs/run_1?wait=2']);assert.deepEqual(JSON.parse(k.log[0].body),{durationMs:100,stimuli:[]});
  const busy=client({busy:2});assert.equal((await busy.c.run('bld_1',{durationMs:100})).status,'succeeded');assert.equal(busy.log.filter(l=>l.m==='POST').length,3,'reintenta mientras el servidor está lleno');
  await rejects(client({busy:99}).c.run('bld_1',{durationMs:100},{busyRetries:1}),'busy',/lleno/);
  await rejects(client({noPico:true}).c.run('bld_1',{durationMs:100}),'no_pico',/EMULADOR_PICO_RUNNER/);
  await rejects(client().c.run('bld_1',{durationMs:20000}),'limit',/entre 1 y 10000/);
  await rejects(client({runFails:true}).c.run('bld_1',{durationMs:100}),'run_failed',/no es válido/);
});
test('cliente: cancelar detiene la espera y descarta la corrida en el servidor',async()=>{
  const k=client({runHangs:true}),ac=new AbortController();const p=k.c.run('bld_1',{durationMs:100},{signal:ac.signal,onProgress:()=>setTimeout(()=>ac.abort(),5)});
  await rejects(p,'canceled');await new Promise(r=>setTimeout(r,10));assert.deepEqual(k.st.deleted,['run_1']);assert.equal(k.log.at(-1).m,'DELETE');
  const ya=new AbortController();ya.abort();await rejects(client().c.health({signal:ya.signal}),'canceled');
});
test('cliente: el recorrido completo, con sus etapas',async()=>{
  const k=client(),st=[],g=gen(R.TPL.inv);const out=await k.c.simulate({key:'p',name:'Alarma',files:g.files,run:g.run},{onStage:s=>st.push(s)});
  assert.deepEqual(st,['project','build','run']);assert.equal(out.projectId,'prj_1');assert.equal(out.build.status,'succeeded');assert.equal(out.result.durationMs,100);
  assert.deepEqual(Object.keys(k.st.files).sort(),['diagram.json','platformio.ini','src/main.c']);
  const run=JSON.parse(k.log.find(l=>/\/run$/.test(l.p)).body);assert.equal(run.durationMs,g.run.durationMs);assert.equal(run.stimuli.length,g.run.stimuli.length);
});
