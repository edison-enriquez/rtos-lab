// Archivos del proyecto, linter de C y empaquetado en ZIP
const test=require('node:test'),assert=require('node:assert');
const R=require('../src/core.js');
const load=f=>{const d=JSON.parse(JSON.stringify(require('./'+f)));const S={nodes:d.nodes,edges:d.edges,cfg:Object.assign(R.clone(R.CFG0),d.cfg||{})};return {S,C:R.createCore(S)};};
const rules=src=>R.lintC(src).map(l=>l.rule);

test('proyecto FreeRTOS: main.c y FreeRTOSConfig.h coherentes con el diseño',()=>{
  const {S,C}=load('fixture_nodo_mqtt.json'),P=C.genProject('nodo');
  assert.deepStrictEqual(P.map(f=>f.name),['main.c','FreeRTOSConfig.h']);
  const cfg=P[1].text,maxP=Math.max(...S.nodes.filter(n=>n.kind==='task').map(t=>+t.p.prio));
  assert.match(cfg,new RegExp('#define configMAX_PRIORITIES\\s+'+(maxP+1)+'\\b'));
  assert.match(cfg,/#define configUSE_MUTEXES\s+1/);assert.match(cfg,/#define configUSE_TIMERS\s+1/);
  assert.match(cfg,/#define configUSE_STREAM_BUFFERS\s+1/);assert.match(cfg,/#define configUSE_EVENT_GROUPS\s+0/);
  assert.match(cfg,new RegExp('configLIBRARY_MAX_SYSCALL_INTERRUPT_PRIORITY '+S.cfg.maxSys+'\\b'));
  assert.match(cfg,/#define configTICK_RATE_HZ\s+1000\b/);
});
test('proyecto Zephyr: src/main.c, prj.conf y CMakeLists.txt',()=>{
  const {S,C}=load('fixture_nodo_zephyr.json'),P=C.genProject('Nodo MQTT');
  assert.deepStrictEqual(P.map(f=>f.name),['src/main.c','prj.conf','CMakeLists.txt']);
  assert.match(P[1].text,/^CONFIG_MULTITHREADING=y$/m);assert.match(P[1].text,/^CONFIG_SYS_CLOCK_TICKS_PER_SEC=1000$/m);
  assert.doesNotMatch(P[1].text,/CONFIG_PIPES/,'el k_pipe nuevo (Zephyr ≥ 4.1) no necesita CONFIG_PIPES');
  assert.match(P[2].text,/^project\(Nodo_MQTT\)$/m);assert.match(P[2].text,/target_sources\(app PRIVATE src\/main\.c\)/);
  S.nodes.push({id:'g9',kind:'evgroup',name:'flags',x:0,y:0,p:{bits:2}});
  assert.match(C.genZephyrConf(),/^CONFIG_EVENTS=y$/m,'k_event exige CONFIG_EVENTS');
});
test('el código que genera la app pasa su propio linter',()=>{
  for(const f of ['fixture_nodo_mqtt.json','fixture_nodo_zephyr.json']){const {C}=load(f);for(const x of C.genProject('p'))assert.deepStrictEqual(R.lintC(x.text),[],f+' · '+x.name);}
  for(const k of Object.keys(R.TPL))for(const rtos of ['freertos','zephyr']){const d=R.clone(R.TPL[k]);const S={nodes:d.nodes,edges:d.edges,cfg:Object.assign(R.clone(R.CFG0),d.cfg||{},{rtos})};
    const L=R.lintC(R.createCore(S).genCode()).filter(l=>l.sev==='error');assert.deepStrictEqual(L,[],k+' · '+rtos);}
});
test('linter: la plantilla con una ISR sin yield se avisa también en el código',()=>{
  const d=R.clone(R.TPL.defer);const S={nodes:d.nodes,edges:d.edges,cfg:Object.assign(R.clone(R.CFG0),d.cfg||{})};
  assert.ok(rules(R.createCore(S).genCode()).includes('isr-yield'));
});
test('linter: API de tarea dentro de una ISR, y FromISR dentro de una tarea',()=>{
  const src=`static QueueHandle_t q;
void UART_IRQHandler(void){ uint8_t b=0; xQueueSend(q,&b,portMAX_DELAY); printf("x"); }
static void Rx(void *a){ BaseType_t w; for(;;){ xQueueReceiveFromISR(q,&w,NULL); vTaskDelay(1);} }
int main(void){ q=xQueueCreate(4,1); xTaskCreate(Rx,"Rx",256,NULL,1,NULL); vTaskStartScheduler(); }`;
  const L=R.lintC(src),r=L.map(l=>l.rule);
  assert.ok(r.includes('isr-api'));assert.ok(r.includes('isr-libc'));assert.ok(r.includes('task-fromisr'));
  const e=L.find(l=>l.rule==='isr-api');assert.strictEqual(e.line,2);assert.strictEqual(src.split('\n')[1].slice(e.col-1,e.endCol-1),'xQueueSend');
});
test('linter: mutex sin soltar, mutex en ISR, tarea que retorna y bloqueo en sección crítica',()=>{
  const src=`static SemaphoreHandle_t m; static SemaphoreHandle_t s;
void T_IRQHandler(void){ BaseType_t w=pdFALSE; xSemaphoreGiveFromISR(m,&w); portYIELD_FROM_ISR(w); }
static void A(void *a){ for(;;){ xSemaphoreTake(m,portMAX_DELAY); if(x) continue; vTaskDelay(1);} }
static void B(void *a){ xSemaphoreTake(s,portMAX_DELAY); }
static void Cc(void *a){ for(;;){ taskENTER_CRITICAL(); vTaskDelay(10); taskEXIT_CRITICAL(); } }
static void D(void *a){ for(;;){ contador++; } }
int main(void){ m=xSemaphoreCreateMutex(); s=xSemaphoreCreateBinary(); xTaskCreate(A,"A",256,NULL,1,NULL);xTaskCreate(B,"B",256,NULL,1,NULL);xTaskCreate(Cc,"C",256,NULL,1,NULL);xTaskCreate(D,"D",256,NULL,1,NULL); }`;
  const r=rules(src);
  for(const k of ['isr-mutex','mutex-unbalanced','task-return','critical-block','task-busy'])assert.ok(r.includes(k),k);
});
test('linter: no se confunde con comentarios ni cadenas',()=>{
  const src=`/* en una ISR no llames xQueueSend() */
void X_IRQHandler(void){ const char *t="vTaskDelay(1)"; // xSemaphoreTake(m,0)
  BaseType_t w=pdFALSE; xQueueSendFromISR(q,&t,&w); portYIELD_FROM_ISR(w); }`;
  assert.deepStrictEqual(R.lintC(src),[]);
});
test('linter Zephyr: esperar o tomar un mutex dentro de una ISR',()=>{
  const src=`K_MUTEX_DEFINE(lock); K_SEM_DEFINE(sem,0,1);
static void btn_isr(const void *a){ k_sem_take(&sem,K_FOREVER); k_mutex_lock(&lock,K_NO_WAIT); k_sem_give(&sem); }
static void th(void *a,void *b,void *c){ for(;;){ k_mutex_lock(&lock,K_FOREVER); trabajo(); k_mutex_unlock(&lock); k_msleep(10);} }
K_THREAD_DEFINE(tid,1024,th,NULL,NULL,NULL,5,0,0);
void main(void){ IRQ_CONNECT(3,2,btn_isr,NULL,0); }`;
  const L=R.lintC(src),r=L.map(l=>l.rule);
  assert.ok(r.includes('isr-wait'));assert.ok(r.includes('isr-api'));
  assert.ok(!L.some(l=>l.line===3),'el hilo correcto no debe marcarse');
});
test('zip: cabeceras, CRC y directorio central válidos',()=>{
  const files=[{name:'main.c',text:'int main(void){return 0;}\n'},{name:'src/ñ.txt',text:'señal → tarea'}];
  const z=R.zipStore(files,new Date(2026,10,28,12,0,0)),dv=new DataView(z.buffer);
  assert.strictEqual(dv.getUint32(0,true),0x04034b50);
  const eocd=z.length-22;assert.strictEqual(dv.getUint32(eocd,true),0x06054b50);assert.strictEqual(dv.getUint16(eocd+10,true),2);
  const cen=dv.getUint32(eocd+16,true);assert.strictEqual(dv.getUint32(cen,true),0x02014b50);
  // CRC-32 conocido: "int main(void){return 0;}\n"
  const crc=require('node:zlib').crc32?require('node:zlib').crc32(Buffer.from(files[0].text)):null;if(crc!=null)assert.strictEqual(dv.getUint32(14,true),crc>>>0);
  assert.strictEqual(Buffer.from(z.slice(30,36)).toString(),'main.c');
});

test('hardware: tipo deducido de diseños anteriores y resumen del periférico',()=>{
  assert.strictEqual(R.hwType({name:'EEPROM I2C',p:{bus:'I2C'}}),'i2c');
  assert.strictEqual(R.hwType({name:'IWDG',p:{bus:'IWDG'}}),'wdt');
  assert.strictEqual(R.hwType({name:'X',p:{type:'adc',bus:'SPI'}}),'adc','el tipo elegido manda sobre el texto antiguo');
  assert.strictEqual(R.hwType({name:'Cosa',p:{bus:'???'}}),'other');
  assert.strictEqual(R.hwSummary({name:'UART1',p:{type:'uart',baud:9600}}),'UART · 9600 Bd');
});
test('hardware: periodo típico de cada interrupción',()=>{
  const ev=(t,id)=>R.HW[t].irqs.find(q=>q.id===id);
  assert.ok(Math.abs(ev('uart','rxne').per({baud:115200})-0.0868)<0.0001,'10 bits por byte');
  assert.strictEqual(ev('adc','eoc').per({fs:2000}),0.5);
  assert.strictEqual(ev('adc','half').per({fs:1000,buf:256}),256);
  assert.strictEqual(ev('adc','half').per({fs:1000,buf:0}),0,'sin DMA no hay periodo');
  assert.strictEqual(ev('timer','upd').per({hz:100}),10);
  for(const k of Object.keys(R.HW))for(const q of R.HW[k].irqs){assert.ok(q.id&&q.short&&q.label&&q.desc,k+'.'+q.id);if(q.per)assert.ok(typeof q.why({})==='string');}
});
test('hardware: el origen de la ISR aparece en el código y no rompe el linter',()=>{
  const {S,C}=load('fixture_nodo_mqtt.json');const i=S.nodes.find(n=>n.name==='UART_IDLE');i.p.hw='uart';i.p.ev='idle';
  assert.strictEqual(R.isrEvent(i).ev.short,'IDLE');
  for(const rtos of ['freertos','zephyr']){S.cfg.rtos=rtos;const code=C.genCode();assert.match(code,/limpiar la bandera de la interrupción \(UART: Línea inactiva \(IDLE\)\)/);assert.deepStrictEqual(R.lintC(code),[]);}
  i.p.ev='noexiste';assert.strictEqual(R.isrEvent(i),null);
});
