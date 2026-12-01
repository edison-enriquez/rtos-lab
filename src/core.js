/* Núcleo compartido del diseño de firmware RTOS: modelo, reglas de conexión, análisis,
   pasos de las tareas, simulación del diseño, generación y extracción de código, medición de trazas.
   Funciona en el navegador (window.RTOS) y en Node (require). */
(function(root){
'use strict';
const KIND={task:{label:'Tarea',color:'#58A6FF'},isr:{label:'ISR',color:'#BC8CFF'},queue:{label:'Cola',color:'#3FB950'},sem:{label:'Semáforo',color:'#F0883E'},mutex:{label:'Mutex',color:'#E3B341'},evgroup:{label:'Grupo de eventos',color:'#DB61A2'},sbuf:{label:'Stream/message buffer',color:'#1F9E89'},timer:{label:'Timer de software',color:'#79C0FF'},periph:{label:'Periférico',color:'#8B949E'}};
const PRIOC=['#8B949E','#58A6FF','#E3B341','#F85149','#DB61A2','#F0883E','#A371F7'];
const r2=v=>Math.abs(v)<0.1?Math.round(v*1000)/1000:Math.round(v*100)/100;
const fms=v=>isFinite(v)?r2(v)+' ms':'∞';
const SRC=k=>k==='task'||k==='isr';
const OBJ=['queue','sem','evgroup','sbuf'];

/* ---------- reglas de conexión ---------- */
const EK={
 notify:{label:'notifica',color:'#BC8CFF',act:true},send:{label:'envía',color:'#3FB950'},recv:{label:'recibe',color:'#3FB950',act:true},
 give:{label:'da',color:'#F0883E'},take:{label:'toma (espera)',color:'#F0883E',act:true},lock:{label:'toma',color:'#E3B341'},
 setbits:{label:'pone bits',color:'#DB61A2'},waitbits:{label:'espera bits',color:'#DB61A2',act:true},
 write:{label:'escribe',color:'#1F9E89'},read:{label:'lee',color:'#1F9E89',act:true},
 start:{label:'arranca',color:'#79C0FF'},callback:{label:'callback',color:'#79C0FF',act:true},use:{label:'usa',color:'#8B949E'}};
function edgeKind(a,b){
  const A=a.kind,B=b.kind;
  if(b.p.daemon||a.p.daemon)return null;
  if(B==='periph'&&(A==='mutex'||SRC(A)))return 'use';
  if(SRC(A)&&B==='task')return 'notify';
  if(SRC(A)&&B==='queue')return 'send'; if(A==='queue'&&B==='task')return 'recv';
  if(SRC(A)&&B==='sem')return 'give'; if(A==='sem'&&B==='task')return 'take';
  if(A==='task'&&B==='mutex')return 'lock';
  if(SRC(A)&&B==='evgroup')return 'setbits'; if(A==='evgroup'&&B==='task')return 'waitbits';
  if(SRC(A)&&B==='sbuf')return 'write'; if(A==='sbuf'&&B==='task')return 'read';
  if(SRC(A)&&B==='timer')return 'start'; if(A==='timer'&&B==='task')return 'callback';
  return null;
}
function whyNot(a,b){
  if(a.p.daemon||b.p.daemon)return 'La tarea daemon de timers la gestiona el RTOS: se conecta sola cuando hay timers o eventos desde ISR.';
  if(a.kind==='isr'&&b.kind==='mutex')return 'Una ISR no puede usar un mutex: tiene dueño y herencia de prioridad, y una ISR no es una tarea. Usa un semáforo o notifica a una tarea.';
  if(b.kind==='isr')return 'Ninguna conexión activa una ISR: la dispara el hardware.';
  if(a.kind==='mutex'&&b.kind==='task')return 'Un mutex no activa tareas: protege una sección crítica. Conecta tarea → mutex.';
  if(OBJ.includes(a.kind)&&OBJ.includes(b.kind))return 'Los objetos del RTOS no se conectan entre sí: siempre hay una tarea en medio.';
  return 'No se puede conectar '+KIND[a.kind].label.toLowerCase()+' → '+KIND[b.kind].label.toLowerCase()+'.';
}

/* ---------- plantillas ---------- */
const CFG0={tick:1,maxSys:5,crit:0.05,rtos:'freertos'};
/* Placas de un proyecto (cfg.board; sin el campo, la Pico: así los diseños de siempre conservan su firma).
   Las placas Nordic son solo visuales en el emulador: su circuito, su mapa de pines y su código Zephyr (con el overlay del
   circuito), sin corrida real. zephyr: el «board target» de west build; core: el núcleo para el aviso del port de FreeRTOS. */
const BOARDS={pico:{id:'pico',label:'Raspberry Pi Pico',short:'Pico',mcu:'RP2040',type:'wokwi-pi-pico',emulated:true},
  nrf52840dk:{id:'nrf52840dk',label:'Nordic nRF52840 DK',short:'nRF52840 DK',mcu:'nRF52840',type:'board-nrf52840dk',emulated:false,zephyr:'nrf52840dk/nrf52840',
    why:'La emulación del nRF52840 todavía no está disponible',core:'Cortex-M4F',port:'nRF5 SDK o nrfx',art:'El'},
  nrf54l15_connectkit:{id:'nrf54l15_connectkit',label:'MakerDiary nRF54L15 Connect Kit',short:'nRF54L15 Connect Kit',mcu:'nRF54L15',type:'board-nrf54l15-connectkit',emulated:false,
    zephyr:'nrf54l15_connectkit/nrf54l15/cpuapp',why:'La emulación del nRF54L15 todavía no está disponible',core:'Cortex-M33',port:'nrfx',art:'El',
    bsp:'La placa no está en Zephyr upstream: hace falta el BSP de MakerDiary (github.com/makerdiary/nrf54l15-connectkit) en el workspace de west.'},
  xiao_nrf54l15:{id:'xiao_nrf54l15',label:'Seeed Studio XIAO nRF54L15',short:'XIAO nRF54L15',mcu:'nRF54L15',type:'board-xiao-nrf54l15',emulated:false,
    zephyr:'xiao_nrf54l15/nrf54l15/cpuapp',why:'La emulación del nRF54L15 todavía no está disponible',core:'Cortex-M33',port:'nrfx',art:'La'}};
const BOARD_TYPES=new Set(Object.values(BOARDS).map(b=>b.type));
const boardOf=cfg=>BOARDS[cfg&&cfg.board]||BOARDS.pico;
const TPL={
 inv:{cfg:CFG0,nodes:[
  {id:'n1',kind:'isr',name:'GPIO2',x:40,y:60,p:{T:41,J:30,C:0.02,nvic:6,yield:true,E:25}},
  {id:'n2',kind:'isr',name:'SysTick',x:40,y:200,p:{T:1,C:0.005,nvic:15,yield:true,E:0}},
  {id:'n3',kind:'task',name:'TaskHigh',x:320,y:40,p:{prio:3,T:41,D:25,C:1,stack:256,act:'auto'}},
  {id:'n4',kind:'task',name:'TaskMed',x:320,y:160,p:{prio:2,T:25,D:25,C:20,stack:512,act:'periodic'}},
  {id:'n5',kind:'task',name:'TaskLow',x:320,y:280,p:{prio:1,T:100,D:100,C:8,stack:256,act:'periodic'}},
  {id:'n6',kind:'mutex',name:'i2cLock',x:600,y:160,p:{type:'binary'}},
  {id:'n7',kind:'periph',name:'EEPROM I2C',x:870,y:160,p:{bus:'I2C'}}],
  edges:[{id:'e1',from:'n1',to:'n3',mode:'binary'},{id:'e2',from:'n3',to:'n6',cs:0.7},{id:'e3',from:'n5',to:'n6',cs:8},{id:'e4',from:'n6',to:'n7'}]},
 defer:{cfg:CFG0,nodes:[
  {id:'i1',kind:'isr',name:'UART_RX',x:40,y:30,p:{T:0.087,C:0.005,nvic:6,yield:true,E:5}},
  {id:'i2',kind:'isr',name:'BOTON',x:40,y:140,p:{T:20,C:0.01,nvic:7,yield:false,E:30}},
  {id:'i3',kind:'isr',name:'ADC_DMA',x:40,y:250,p:{T:10,C:0.008,nvic:6,yield:true,E:15}},
  {id:'i4',kind:'isr',name:'ENCODER',x:40,y:360,p:{T:0.5,C:0.003,nvic:3,yield:true,E:2}},
  {id:'o1',kind:'sbuf',name:'rxStream',x:320,y:30,p:{type:'stream',size:64,trigger:16,chunk:1}},
  {id:'o2',kind:'sem',name:'btnSem',x:320,y:140,p:{type:'binary',max:1}},
  {id:'o3',kind:'evgroup',name:'ctrlEventos',x:320,y:250,p:{bits:2}},
  {id:'o4',kind:'timer',name:'blinkTmr',x:320,y:470,p:{T:500,auto:true}},
  {id:'d1',kind:'task',name:'Tmr Svc',x:320,y:360,p:{prio:2,C:0.05,D:10,stack:256,daemon:true,act:'auto'}},
  {id:'t1',kind:'task',name:'TaskRx',x:600,y:30,p:{prio:4,T:10,D:5,C:0.2,stack:256,act:'auto'}},
  {id:'t2',kind:'task',name:'TaskBoton',x:600,y:140,p:{prio:2,T:20,D:30,C:0.2,stack:256,act:'auto'}},
  {id:'t3',kind:'task',name:'TaskControl',x:600,y:250,p:{prio:3,T:10,D:15,C:2,stack:512,act:'auto'}},
  {id:'t5',kind:'task',name:'TaskEncoder',x:600,y:360,p:{prio:3,T:1,D:1,C:0.05,stack:256,act:'auto'}},
  {id:'t4',kind:'task',name:'TaskLed',x:600,y:470,p:{prio:1,T:500,D:500,C:0.1,stack:128,act:'auto'}}],
  edges:[{id:'f1',from:'i1',to:'o1'},{id:'f2',from:'o1',to:'t1'},{id:'f3',from:'i2',to:'o2'},{id:'f4',from:'o2',to:'t2'},{id:'f5',from:'i3',to:'o3',bits:'0x01'},{id:'f6',from:'o3',to:'t3'},{id:'f7',from:'o4',to:'t4'},{id:'f8',from:'i4',to:'t5',mode:'binary'}]},
 queue:{cfg:CFG0,nodes:[
  {id:'n1',kind:'isr',name:'SysTick',x:40,y:160,p:{T:1,C:0.005,nvic:15,yield:true,E:0}},
  {id:'n2',kind:'task',name:'Logger',x:320,y:40,p:{prio:3,T:60,D:60,C:1.5,stack:256,act:'periodic'}},
  {id:'n3',kind:'task',name:'Productor',x:320,y:160,p:{prio:2,T:3,D:3,C:0.25,stack:256,act:'periodic'}},
  {id:'n4',kind:'queue',name:'muestras',x:600,y:160,p:{len:5,size:4}},
  {id:'n5',kind:'task',name:'Consumidor',x:870,y:160,p:{prio:1,T:3,D:6,C:4.2,stack:512,act:'auto'}}],
  edges:[{id:'e1',from:'n3',to:'n4'},{id:'e2',from:'n4',to:'n5'}]},
 dead:{cfg:CFG0,nodes:[
  {id:'n1',kind:'task',name:'TaskA',x:320,y:60,p:{prio:2,T:20,D:20,C:3,stack:256,act:'periodic',steps:[{k:'wait'},{k:'lock',m:'n3'},{k:'run',C:1},{k:'lock',m:'n4'},{k:'run',C:1},{k:'unlock',m:'n4'},{k:'run',C:1},{k:'unlock',m:'n3'}]}},
  {id:'n2',kind:'task',name:'TaskB',x:320,y:240,p:{prio:1,T:33,D:33,C:4,stack:256,act:'periodic',steps:[{k:'wait'},{k:'lock',m:'n4'},{k:'run',C:2},{k:'lock',m:'n3'},{k:'run',C:1},{k:'unlock',m:'n3'},{k:'run',C:1},{k:'unlock',m:'n4'}]}},
  {id:'n3',kind:'mutex',name:'lockSPI',x:620,y:60,p:{type:'mutex'}},
  {id:'n4',kind:'mutex',name:'lockFlash',x:620,y:240,p:{type:'mutex'}},
  {id:'n5',kind:'periph',name:'SPI',x:900,y:60,p:{bus:'SPI'}},{id:'n6',kind:'periph',name:'Flash',x:900,y:240,p:{bus:'SPI'}}],
  edges:[{id:'e1',from:'n1',to:'n3',cs:2},{id:'e2',from:'n1',to:'n4',cs:1},{id:'e3',from:'n2',to:'n4',cs:3},{id:'e4',from:'n2',to:'n3',cs:1},{id:'e5',from:'n3',to:'n5'},{id:'e6',from:'n4',to:'n6'}]},
 empty:{cfg:CFG0,nodes:[],edges:[]}
};
const clone=o=>JSON.parse(JSON.stringify(o));
const DEF={task:{prio:1,T:100,D:0,C:1,stack:256,act:'auto'},isr:{T:10,C:0.02,nvic:6,yield:true,E:0},queue:{len:4,size:4},sem:{type:'binary',max:1},mutex:{type:'mutex'},evgroup:{bits:1},sbuf:{type:'stream',size:64,trigger:1,chunk:1},timer:{T:100,auto:true},periph:{bus:'GPIO'}};


/* ---------- catálogo de hardware: tipos de periférico, sus parámetros y las interrupciones que generan ----------
   props: [clave, etiqueta, 'num'|'sel'|'text', valor por defecto, opciones]; irqs: per(p) = periodo típico en ms */
const HW={
  gpio:{label:'GPIO',desc:'Pines digitales: botones, LED, señales de otros chips.',props:[['mode','Uso del pin','sel','Entrada',['Entrada','Salida','Entrada con interrupción']],['pull','Resistencia','sel','Pull-up',['Ninguna','Pull-up','Pull-down']]],
    irqs:[{id:'edge',short:'EXTI',label:'Flanco en un pin (EXTI)',desc:'Salta cuando el pin cambia de nivel. Un botón mecánico rebota y la dispara varias veces en pocos milisegundos: hace falta antirrebote.'}]},
  uart:{label:'UART',desc:'Puerto serie asíncrono: consola, GPS, módems, otros micros.',props:[['baud','Baudios','num',115200]],
    irqs:[{id:'rxne',short:'RXNE',label:'Byte recibido (RXNE)',desc:'Una interrupción por cada byte. Simple, pero a velocidades altas llega muy seguido.',per:p=>10000/(+p.baud||115200),why:p=>'10 bits por byte a '+(+p.baud||115200)+' Bd'},
          {id:'idle',short:'IDLE',label:'Línea inactiva (IDLE)',desc:'Salta cuando termina una ráfaga: una por mensaje, no por byte. Se combina con DMA para recibir el mensaje completo.'},
          {id:'tc',short:'TC',label:'Transmisión completa (TC)',desc:'Avisa que el último byte salió; sirve para encadenar envíos o soltar la línea en RS-485.'},
          {id:'err',short:'ERR',label:'Error de trama o desborde',desc:'Ruido, velocidad mal configurada o bytes perdidos porque no se leyó a tiempo.'}]},
  spi:{label:'SPI',desc:'Bus síncrono rápido: memorias, pantallas, sensores, radios.',props:[['khz','Reloj (kHz)','num',1000],['role','Rol','sel','Maestro',['Maestro','Esclavo']]],
    irqs:[{id:'done',short:'TC',label:'Transferencia completa',desc:'Fin de una transferencia por interrupción o DMA. El maestro decide cuándo ocurre.'},{id:'rxne',short:'RXNE',label:'Dato recibido (esclavo)',desc:'Como esclavo, cada byte llega cuando el maestro quiere: hay que atenderlo de inmediato.'}]},
  i2c:{label:'I2C',desc:'Bus de dos hilos para sensores, EEPROM y relojes; lento y compartido.',props:[['khz','Velocidad (kHz)','sel','400',['100','400','1000']],['addr','Dirección','text','0x50']],
    irqs:[{id:'ev',short:'EV',label:'Evento del bus',desc:'Cada paso de la transacción (inicio, dirección, dato). Lo usa el driver; rara vez se atiende a mano.'},{id:'er',short:'ER',label:'Error del bus',desc:'NACK, pérdida de arbitraje o bus bloqueado. Conviene reintentar o reiniciar el bus.'}]},
  adc:{label:'ADC',desc:'Convierte voltajes en números: sensores analógicos, corrientes, audio.',props:[['fs','Muestreo (Hz)','num',1000],['bits','Resolución (bits)','sel','12',['8','10','12','16']],['buf','Buffer DMA (muestras, 0 = sin DMA)','num',0]],
    irqs:[{id:'eoc',short:'EOC',label:'Fin de conversión (EOC)',desc:'Una interrupción por muestra. A frecuencias altas conviene DMA.',per:p=>1000/(+p.fs||1000),why:p=>'una muestra cada 1/'+(+p.fs||1000)+' s'},
          {id:'half',short:'DMA HT',label:'DMA: medio buffer',desc:'La primera mitad del buffer está lista; se procesa mientras se llena la otra (ping-pong).',per:p=>+p.buf?1000*(+p.buf)/(+p.fs||1000):0,why:p=>(+p.buf)+' muestras a '+(+p.fs||1000)+' Hz'},
          {id:'full',short:'DMA TC',label:'DMA: buffer lleno',desc:'La segunda mitad está lista y el DMA vuelve al inicio.',per:p=>+p.buf?1000*(+p.buf)/(+p.fs||1000):0,why:p=>(+p.buf)+' muestras a '+(+p.fs||1000)+' Hz'}]},
  timer:{label:'Timer de hardware',desc:'Contador del micro: bases de tiempo exactas, captura de pulsos.',props:[['hz','Frecuencia (Hz)','num',1000]],
    irqs:[{id:'upd',short:'UPD',label:'Desbordamiento (update)',desc:'Periódica y exacta: la mejor fuente para muestrear o marcar el paso de un control.',per:p=>1000/(+p.hz||1000),why:p=>'timer a '+(+p.hz||1000)+' Hz'},{id:'cc',short:'CC',label:'Captura o comparación',desc:'Captura el instante de un flanco externo o dispara en un valor del contador.'}]},
  pwm:{label:'PWM',desc:'Salida modulada: motores, LED, fuentes conmutadas.',props:[['hz','Frecuencia (Hz)','num',20000],['res','Resolución (bits)','num',10]],
    irqs:[{id:'period',short:'PER',label:'Fin de periodo',desc:'Una por ciclo de PWM; a 20 kHz son 20 000 por segundo. Úsala solo si el control lo exige.',per:p=>1000/(+p.hz||20000),why:p=>'PWM a '+(+p.hz||20000)+' Hz'}]},
  dac:{label:'DAC',desc:'Genera un voltaje analógico a partir de un número.',props:[['bits','Resolución (bits)','sel','12',['8','12']]],irqs:[]},
  can:{label:'CAN',desc:'Bus robusto de automoción e industria, con prioridades por mensaje.',props:[['kbps','Velocidad (kbit/s)','sel','500',['125','250','500','1000']]],
    irqs:[{id:'rx',short:'RX',label:'Trama recibida',desc:'Hay un mensaje en la FIFO de recepción; si no se lee a tiempo, el siguiente se pierde.'},{id:'tx',short:'TX',label:'Buzón de envío libre',desc:'Se puede cargar el siguiente mensaje a enviar.'},{id:'err',short:'ERR',label:'Error del bus',desc:'Errores de trama o el nodo salió del bus (bus-off).'}]},
  usb:{label:'USB',desc:'Dispositivo USB: puerto serie virtual, teclado, almacenamiento.',props:[['cls','Clase','sel','CDC (puerto serie)',['CDC (puerto serie)','HID','MSC']]],
    irqs:[{id:'ep',short:'EP',label:'Datos en un endpoint',desc:'La pila USB la atiende y entrega los datos por callback.'}]},
  radio:{label:'Radio (WiFi, BLE, LoRa)',desc:'Comunicación inalámbrica; la maneja una pila con sus propias tareas.',props:[['proto','Protocolo','sel','WiFi',['WiFi','BLE','LoRa','802.15.4']]],
    irqs:[{id:'evt',short:'EVT',label:'Evento de la pila',desc:'Conexión, desconexión o datos. Llega como evento a una tarea de la pila, no como ISR propia: modélalo como una tarea que notifica.'}]},
  rtc:{label:'RTC',desc:'Reloj de tiempo real: fecha, hora y despertar en bajo consumo.',props:[],irqs:[{id:'alarm',short:'ALR',label:'Alarma',desc:'A una fecha y hora programadas.'},{id:'wkup',short:'WKUP',label:'Despertar periódico',desc:'Saca al micro del modo de bajo consumo cada cierto tiempo.'}]},
  wdt:{label:'Watchdog',desc:'Reinicia el micro si el firmware deja de alimentarlo.',props:[['ms','Tiempo límite (ms)','num',1000]],irqs:[{id:'early',short:'EWI',label:'Aviso previo al reinicio',desc:'Última oportunidad de guardar el estado antes del reinicio.'}]},
  mem:{label:'Memoria (Flash, EEPROM)',desc:'Almacenamiento no volátil; escribir tarda milisegundos y bloquea el bus.',props:[['bus','Bus','sel','SPI',['SPI','I2C','Interna']]],irqs:[]},
  other:{label:'Otro',desc:'Un recurso de hardware que no está en la lista.',props:[['bus','Descripción','text','']],irqs:[]}
};
const HW_RX=[['i2c',/i2c|eeprom i2c/i],['uart',/uart|usart|serial|rs-?485/i],['adc',/\badc/i],['radio',/wifi|ble\b|lora|radio|bluetooth|mqtt/i],['wdt',/wdg|wdt|watchdog/i],['pwm',/pwm|ledc/i],['timer',/\btim|timer/i],['can',/\bcan\b/i],['usb',/\busb/i],['rtc',/\brtc/i],['dac',/\bdac/i],['mem',/flash|eeprom|sd\b/i],['spi',/spi/i],['gpio',/gpio|led|bot[oó]n|pin\b/i]];
/* tipo de un periférico: el elegido, o deducido del texto antiguo «bus» y del nombre */
function hwType(n){const p=n.p||{};if(p.type&&HW[p.type])return p.type;const t=(p.bus||'')+' '+(n.name||'');const m=HW_RX.find(x=>x[1].test(p.bus||''))||HW_RX.find(x=>x[1].test(t));return m?m[0]:'other';}
function hwVal(n,k){const d=(HW[hwType(n)].props.find(q=>q[0]===k)||[])[3];return n.p[k]!=null&&n.p[k]!==''?n.p[k]:d;}
function hwSummary(n){const t=hwType(n),h=HW[t],v=k=>hwVal(n,k);
  const x={uart:()=>v('baud')+' Bd',spi:()=>v('khz')+' kHz',i2c:()=>v('khz')+' kHz',adc:()=>v('fs')+' Hz · '+v('bits')+' bits',timer:()=>v('hz')+' Hz',pwm:()=>v('hz')+' Hz',can:()=>v('kbps')+' kbit/s',wdt:()=>v('ms')+' ms',radio:()=>v('proto'),usb:()=>String(v('cls')).split(' ')[0],gpio:()=>v('mode'),mem:()=>v('bus'),other:()=>n.p.bus||''}[t];
  return t==='other'?(x()||'Hardware'):h.label.split(' (')[0]+(x?' · '+x():'');}
/* evento de interrupción elegido para una ISR */
function isrEvent(n){const h=HW[n.p&&n.p.hw];if(!h)return null;const ev=h.irqs.find(i=>i.id===n.p.ev)||null;return ev?{hw:n.p.hw,type:h,ev}:null;}

const cid=s=>s.replace(/[^A-Za-z0-9_]/g,'_');
const SAMPLE=`#include "FreeRTOS.h"
#include "task.h"
#include "semphr.h"

SemaphoreHandle_t i2cLock;
TaskHandle_t hHigh;

void GPIO2_IRQHandler(void) {
    BaseType_t woken = pdFALSE;
    vTaskNotifyGiveFromISR(hHigh, &woken);
    portYIELD_FROM_ISR(woken);
}

void TaskHigh(void *p) {
    for (;;) {
        ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
        xSemaphoreTake(i2cLock, portMAX_DELAY);
        read_sensor_i2c();
        xSemaphoreGive(i2cLock);
    }
}

void TaskMed(void *p) {
    TickType_t last = xTaskGetTickCount();
    for (;;) {
        vTaskDelayUntil(&last, pdMS_TO_TICKS(25));
        compute_fft();
    }
}

void TaskLow(void *p) {
    for (;;) {
        xSemaphoreTake(i2cLock, portMAX_DELAY);
        log_to_eeprom_i2c();
        xSemaphoreGive(i2cLock);
        vTaskDelay(pdMS_TO_TICKS(100));
    }
}

int main(void) {
    NVIC_SetPriority(GPIO2_IRQn, 6);
    i2cLock = xSemaphoreCreateBinary();
    xSemaphoreGive(i2cLock);
    xTaskCreate(TaskHigh, "TaskHigh", 256, NULL, 3, &hHigh);
    xTaskCreate(TaskMed, "TaskMed", 512, NULL, 2, NULL);
    xTaskCreate(TaskLow, "TaskLow", 256, NULL, 1, NULL);
    vTaskStartScheduler();
}`;
const SAMPLE2=`SemaphoreHandle_t btnSem;
EventGroupHandle_t ctrlEventos;
StreamBufferHandle_t rxStream;
TimerHandle_t blinkTmr;
TaskHandle_t hEnc, hLed;

void USART1_IRQHandler(void) {
    BaseType_t w = pdFALSE;
    uint8_t c = USART1->DR;
    xStreamBufferSendFromISR(rxStream, &c, 1, &w);
    portYIELD_FROM_ISR(w);
}
void EXTI0_IRQHandler(void) {          /* botón, sin yield */
    BaseType_t w = pdFALSE;
    xSemaphoreGiveFromISR(btnSem, &w);
}
void DMA1_IRQHandler(void) {           /* fin de conversión ADC */
    BaseType_t w = pdFALSE;
    xEventGroupSetBitsFromISR(ctrlEventos, 0x01, &w);
    portYIELD_FROM_ISR(w);
}
void TIM2_IRQHandler(void) {           /* encoder */
    BaseType_t w = pdFALSE;
    vTaskNotifyGiveFromISR(hEnc, &w);
    portYIELD_FROM_ISR(w);
}
void blink_cb(TimerHandle_t t) { xTaskNotifyGive(hLed); }

void TaskRx(void *p) {
    uint8_t buf[64];
    for (;;) { size_t n = xStreamBufferReceive(rxStream, buf, sizeof buf, portMAX_DELAY); parse_uart(buf, n); }
}
void TaskBoton(void *p) {
    for (;;) { xSemaphoreTake(btnSem, portMAX_DELAY); debounce(); }
}
void TaskControl(void *p) {
    for (;;) { xEventGroupWaitBits(ctrlEventos, 0x01, pdTRUE, pdFALSE, portMAX_DELAY); pid_step(); }
}
void TaskEncoder(void *p) {
    for (;;) { ulTaskNotifyTake(pdTRUE, portMAX_DELAY); count_step(); }
}
void TaskLed(void *p) {
    for (;;) { ulTaskNotifyTake(pdTRUE, portMAX_DELAY); toggle_led(); }
}
int main(void) {
    NVIC_SetPriority(USART1_IRQn, 6);
    NVIC_SetPriority(EXTI0_IRQn, 7);
    NVIC_SetPriority(DMA1_IRQn, 6);
    NVIC_SetPriority(TIM2_IRQn, 3);
    btnSem = xSemaphoreCreateBinary();
    ctrlEventos = xEventGroupCreate();
    rxStream = xStreamBufferCreate(64, 16);
    blinkTmr = xTimerCreate("blink", pdMS_TO_TICKS(500), pdTRUE, NULL, blink_cb);
    xTimerStart(blinkTmr, 0);
    xTaskCreate(TaskRx, "TaskRx", 256, NULL, 4, NULL);
    xTaskCreate(TaskBoton, "TaskBoton", 256, NULL, 2, NULL);
    xTaskCreate(TaskControl, "TaskControl", 512, NULL, 3, NULL);
    xTaskCreate(TaskEncoder, "TaskEncoder", 256, NULL, 3, &hEnc);
    xTaskCreate(TaskLed, "TaskLed", 128, NULL, 1, &hLed);
    vTaskStartScheduler();
}`;

function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;}}
function measure(tr){
  const out={},ev=tr.events.slice().sort((a,b)=>a.t-b.t),byCtx={};
  tr.contexts.forEach(c=>{if(c.type!=='task')return;out[c.name]={id:c.id,rel:[],resp:[],exec:[],jobs:0};byCtx[c.id]=out[c.name];});
  if(ev.some(e=>e.type==='ACT')){
    let cur=null,runAt=null,inIsr=false;const jobOf={};
    const stop=t=>{if(cur&&runAt!=null&&jobOf[cur])jobOf[cur].ex+=t-runAt;runAt=null;};
    ev.forEach(e=>{const s=byCtx[e.ctx];
      if(e.type==='ISR_ENTER'){stop(e.t);inIsr=true;}
      else if(e.type==='ISR_EXIT'){inIsr=false;if(cur)runAt=e.t;}
      else if(e.type==='RUN'){stop(e.t);cur=e.ctx;runAt=inIsr?null:e.t;}
      else if(e.type==='READY'||e.type==='BLOCK'||e.type==='DELAY'){if(e.ctx===cur){stop(e.t);cur=null;}}
      else if(e.type==='ACT'&&s){if(e.ctx===cur&&runAt!=null){stop(e.t);runAt=e.t;}jobOf[e.ctx]={rel:e.rel!=null?e.rel:e.t,ex:0};s.rel.push(jobOf[e.ctx].rel);}
      else if(e.type==='JOB'&&s&&jobOf[e.ctx]){if(e.ctx===cur&&runAt!=null){stop(e.t);runAt=e.t;}const j=jobOf[e.ctx];s.jobs++;s.resp.push(e.t-j.rel);s.exec.push(j.ex);jobOf[e.ctx]=null;}});
    return out;}
  Object.values(out).forEach(s=>Object.assign(s,{ended:true,start:0,ex:0,runAt:null}));
  let isrAt=null,cur=null;
  ev.forEach(e=>{const s=byCtx[e.ctx];
    if(e.type==='ISR_ENTER'){isrAt=e.t;if(cur&&cur.runAt!=null){cur.ex+=e.t-cur.runAt;cur.runAt=null;}return;}
    if(e.type==='ISR_EXIT'){isrAt=null;if(cur&&cur.inRun)cur.runAt=e.t;return;}
    if(!s){if(e.type==='RUN'){if(cur&&cur.runAt!=null){cur.ex+=e.t-cur.runAt;cur.runAt=null;}if(cur)cur.inRun=false;cur=null;}return;}
    if(e.type==='RUN'){if(cur&&cur!==s&&cur.runAt!=null){cur.ex+=e.t-cur.runAt;cur.runAt=null;cur.inRun=false;}cur=s;s.inRun=true;s.runAt=isrAt==null?e.t:null;}
    else if(e.type==='READY'){if(s.runAt!=null){s.ex+=e.t-s.runAt;s.runAt=null;}s.inRun=false;if(cur===s)cur=null;if(s.ended){s.ended=false;s.start=e.t;s.ex=0;s.rel.push(e.t);}}
    else if(e.type==='Q_RECV'){if(!s.ended&&s.inRun){if(s.runAt!=null){s.ex+=e.t-s.runAt;s.runAt=e.t;}endJob(s,e.t);s.ended=false;s.start=e.t;s.ex=0;s.rel.push(e.t);}}
    else if(e.type==='BLOCK'||e.type==='DELAY'){if(s.runAt!=null){s.ex+=e.t-s.runAt;s.runAt=null;}s.inRun=false;if(cur===s)cur=null;
      if(e.type==='BLOCK'&&!/notificaci|vac/.test(e.detail))return;
      if(!s.ended)endJob(s,e.t);}
  });
  function endJob(s,t){s.ended=true;if(s.ex<=0){s.rel.pop();return;}s.jobs++;s.resp.push(t-s.start);s.exec.push(s.ex);}
  return out;
}
/* Nombres de una grabación de SystemView frente a los bloques del diseño: el mismo nombre, sin mayúsculas, o sin los prefijos y
   sufijos de costumbre (h_sensor, tid_sensor, sensor_task, TaskSensor) → «sensor». Devuelve {nombre de la traza: nombre del diseño}. */
const svKey=n=>String(n).toLowerCase().replace(/^(h|tid|t|th|thread|task|tarea|hilo)_+/,'').replace(/_+(task|thread|tarea|hilo|thd)$/,'').replace(/^task(?=[a-z])/,'').replace(/[\s_-]+/g,'');
function svNameMap(design,trace){const out={},used=new Set(),D=design.map(n=>({n,lo:String(n).toLowerCase(),k:svKey(n)}));
  [x=>d=>d.n===x,x=>d=>d.lo===String(x).toLowerCase(),x=>d=>d.k&&d.k===svKey(x)].forEach(rule=>trace.forEach(t=>{if(out[t]!==undefined)return;const d=D.find(rule(t));if(d&&!used.has(d.n)){out[t]=d.n;used.add(d.n);}}));
  return out;}
/* La traza con los nombres del diseño donde coinciden (para «Medido contra calculado»); el nombre original queda en `sv`.
   `periodic` son los nombres de las tareas periódicas del diseño: en ellas un trabajo va de un retardo al siguiente, y una espera
   en medio (un semáforo usado como candado, una cola llena) cuenta dentro del trabajo, como el bloqueo B del análisis. */
function svRename(tr,design,periodic){const m=svNameMap(design,tr.contexts.filter(c=>c.type==='task').map(c=>c.name));
  const contexts=tr.contexts.map(c=>m[c.name]!==undefined&&m[c.name]!==c.name?Object.assign({},c,{name:m[c.name],sv:c.name}):c);
  const per=new Set(contexts.filter(c=>c.type==='task'&&periodic&&periodic.has(c.name)).map(c=>c.id));
  let events=tr.events;
  if(per.size){const out=[],open={},del={};
    for(const e of tr.events){if(!per.has(e.ctx)){out.push(e);continue;}
      if(e.type==='ACT'||e.type==='JOB')continue;
      if(e.type==='DELAY'){if(open[e.ctx]){out.push({t:e.t,type:'JOB',ctx:e.ctx,detail:'fin de trabajo'});open[e.ctx]=false;}del[e.ctx]=true;}
      else if((e.type==='READY'||e.type==='RUN')&&!open[e.ctx]&&del[e.ctx]!==false){out.push({t:e.t,type:'ACT',ctx:e.ctx,detail:'periodo',rel:e.t});open[e.ctx]=true;del[e.ctx]=false;}
      out.push(e);}
    events=out;}
  return Object.assign({},tr,{contexts,events,meta:Object.assign({},tr.meta,{svMatched:Object.keys(m).length})});}
const stat=a=>a.length?{min:Math.min(...a),max:Math.max(...a),avg:a.reduce((x,y)=>x+y,0)/a.length}:null;


/* ---------- trazas: segmentos y reglas (visor de trazas) ---------- */
function fmt(us){const a=Math.abs(us);if(a<1000)return (Math.round(us*10)/10)+' µs';if(a<1e6)return (us/1000).toFixed(a<10000?3:2)+' ms';return (us/1e6).toFixed(4)+' s';}
function lb(arr,t,key){let lo=0,hi=arr.length;while(lo<hi){const m=(lo+hi)>>1;if(key(arr[m])<t)lo=m+1;else hi=m;}return lo;}
/* ---------- derivación: segmentos, estadísticas ---------- */
const TYPE={RUN:'Corre',READY:'Lista',BLOCK:'Bloqueada',DELAY:'Retardo',ISR_ENTER:'ISR entra',ISR_EXIT:'ISR sale',TAKE:'Toma mutex',GIVE:'Libera mutex',INHERIT:'Hereda prioridad',RESTORE:'Restaura prioridad',Q_SEND:'Cola envía',Q_RECV:'Cola recibe',NOTIFY:'Notifica',PRINT:'printf',MARK_START:'Marca inicio',MARK_STOP:'Marca fin',DATA:'Dato',ACT:'Activación',JOB:'Fin de trabajo'};
const GROUP={RUN:'sched',READY:'sched',BLOCK:'sched',DELAY:'sched',ISR_ENTER:'isr',ISR_EXIT:'isr',TAKE:'sync',GIVE:'sync',INHERIT:'sync',RESTORE:'sync',NOTIFY:'sync',Q_SEND:'queue',Q_RECV:'queue',PRINT:'print',MARK_START:'mark',MARK_STOP:'mark',DATA:'data',ACT:'sched',JOB:'sched'};
const GLYPH={TAKE:1,GIVE:1,Q_SEND:1,Q_RECV:1,NOTIFY:1,PRINT:1,INHERIT:1,RESTORE:1};

function traceDerive(tr,until){
  const C=tr.contexts,n=C.length,idx={};C.forEach((c,i)=>idx[c.id]=i);
  const ev=tr.events;const end=until==null?ev.length:lb(ev,until+0.5,e=>e.t);
  const endT=until==null?tr.meta.duration:until;
  const run=C.map(()=>[]),ready=C.map(()=>[]),blocked=C.map(()=>[]),delayed=C.map(()=>[]);
  const oRun=new Array(n).fill(null),oWait=new Array(n).fill(null);
  const acts=C.map(()=>({count:0,total:0,min:Infinity,max:0,cur:0,readyMax:0,blockTot:0}));
  const switches=[],marks=[],openM={},prints=[],data={},glyphs=[],takes={};
  let cur=-1,prevRun=-1,curPrio=0,inIsr=-1;
  const openRun=(i,t,p)=>{oRun[i]={s:t,p};};
  const closeRun=(i,t)=>{const o=oRun[i];if(o){if(t>o.s){run[i].push([o.s,t,o.p]);acts[i].cur+=t-o.s;}oRun[i]=null;}};
  const endAct=i=>{const a=acts[i];if(a.cur>0){a.count++;a.total+=a.cur;if(a.cur<a.min)a.min=a.cur;if(a.cur>a.max)a.max=a.cur;}a.cur=0;};
  const closeWait=(i,t)=>{const w=oWait[i];if(!w)return;if(t>w.s){const seg=[w.s,t,w.d];if(w.k==='r'){ready[i].push(seg);if(t-w.s>acts[i].readyMax)acts[i].readyMax=t-w.s;}else if(w.k==='b'){blocked[i].push(seg);acts[i].blockTot+=t-w.s;}else delayed[i].push(seg);}oWait[i]=null;};
  for(let k=0;k<end;k++){
    const e=ev[k],i=idx[e.ctx],t=e.t;if(i==null)continue;
    switch(e.type){
      case'RUN':{const from=cur>=0?cur:prevRun;if(cur>=0&&cur!==i){closeRun(cur,t);endAct(cur);}
        closeWait(i,t);cur=i;curPrio=e.prio!=null?e.prio:C[i].prio;if(inIsr<0)openRun(i,t,curPrio);
        if(from>=0&&from!==i)switches.push([t,from,i]);break;}
      case'READY':case'BLOCK':case'DELAY':{if(cur===i){closeRun(i,t);endAct(i);prevRun=i;cur=-1;}
        closeWait(i,t);oWait[i]={s:t,k:e.type==='READY'?'r':e.type==='BLOCK'?'b':'d',d:e.detail};break;}
      case'ISR_ENTER':{if(cur>=0)closeRun(cur,t);inIsr=i;openRun(i,t,C[i].prio);break;}
      case'ISR_EXIT':{closeRun(i,t);endAct(i);inIsr=-1;if(cur>=0)openRun(cur,t,curPrio);break;}
      case'INHERIT':case'RESTORE':{if(cur===i){curPrio=e.prio;if(inIsr<0){closeRun(i,t);openRun(i,t,curPrio);}}glyphs.push(k);break;}
      case'MARK_START':openM[e.mark]={s:t,k};break;
      case'MARK_STOP':{const o=openM[e.mark];if(o){marks.push({id:e.mark,s:o.s,e:t,k0:o.k,k1:k});delete openM[e.mark];}break;}
      case'PRINT':prints.push(k);glyphs.push(k);break;
      case'DATA':(data[e.ch]=data[e.ch]||[]).push([t,e.v]);break;
      case'TAKE':(takes[e.detail]=takes[e.detail]||[]).push([t,i]);glyphs.push(k);break;
      default:if(GLYPH[e.type])glyphs.push(k);
    }
  }
  for(let i=0;i<n;i++){closeRun(i,endT);endAct(i);closeWait(i,endT);}
  const rank={isr:0,task:1,idle:2};
  const rows=C.map((c,i)=>i).sort((a,b)=>rank[C[a].type]-rank[C[b].type]||C[b].prio-C[a].prio);
  const rowOf=[];rows.forEach((c,r)=>rowOf[c]=r);
  return {C,idx,end,endT,run,ready,blocked,delayed,acts,switches,marks,prints,data,glyphs,takes,rows,rowOf};
}

/* ---------- análisis (reglas) ---------- */
function overlap(segs,s,e){let tot=0;let j=Math.max(0,lb(segs,s,x=>x[0])-1);for(;j<segs.length&&segs[j][0]<e;j++){const a=Math.max(s,segs[j][0]),b=Math.min(e,segs[j][1]);if(b>a)tot+=b-a;}return tot;}
function ownerAt(D,m,t){const a=D.takes[m];if(!a)return -1;const j=lb(a,t+0.5,x=>x[0])-1;return j>=0?a[j][1]:-1;}
function traceAnalyze(D,tr){
  const out=[],C=D.C,rules=tr.meta.rules||[];
  // inversión de prioridad
  let inv={n:0,tot:0,max:0,ex:null};
  C.forEach((c,i)=>{if(c.type!=='task')return;D.blocked[i].forEach(([s,e,d])=>{if(!/^mutex /.test(d))return;const m=d.slice(6),o=ownerAt(D,m,s);let x=0,who=-1,wmax=0;
    C.forEach((cj,j)=>{if(j===i||j===o||cj.type!=='task'||cj.prio>=c.prio)return;const v=overlap(D.run[j],s,e);x+=v;if(v>wmax){wmax=v;who=j;}});
    if(x>0){inv.n++;inv.tot+=x;if(x>inv.max){inv.max=x;inv.ex={t:s,hi:c.name,mid:who>=0?C[who].name:'?',lo:o>=0?C[o].name:'?',m,e};}}});});
  const hasMutex=Object.keys(D.takes).length>0;
  if(hasMutex)out.push(inv.n?{st:'fail',title:'Inversión de prioridad detectada',text:inv.n+' caso(s), peor: '+fmt(inv.max)+'. '+inv.ex.mid+' corrió mientras '+inv.ex.hi+' esperaba '+inv.ex.m+', que tenía '+inv.ex.lo+'.',t:inv.ex.t,t1:inv.ex.e}:{st:'ok',title:'Sin inversión de prioridad',text:'Ninguna tarea de prioridad intermedia corrió mientras una más alta esperaba un mutex.'});
  // marcadores con umbral
  rules.filter(r=>r.kind==='marker').forEach(r=>{const ms=D.marks.filter(m=>m.id===r.id);if(!ms.length){out.push({st:'info',title:r.label,text:'Aún no hay marcadores «'+r.id+'» completos.'});return;}
    let w=ms[0];ms.forEach(m=>{if(m.e-m.s>w.e-w.s)w=m;});const bad=ms.filter(m=>m.e-m.s>r.maxUs).length;
    out.push({st:bad?'fail':'ok',title:r.label,text:ms.length+' medidas · peor '+fmt(w.e-w.s)+' (límite '+fmt(r.maxUs)+')'+(bad?' · '+bad+' fuera del límite':''),t:w.s,t1:w.e});});
  // deadlock (ciclo de 2)
  let dl=null;C.forEach((c,i)=>{if(dl||c.type!=='task')return;D.blocked[i].forEach(([s,e,d])=>{if(dl||!/^mutex /.test(d))return;const o=ownerAt(D,d.slice(6),s);if(o<0)return;D.blocked[o].forEach(([s2,e2,d2])=>{if(dl||!/^mutex /.test(d2))return;if(s2<e&&e2>s&&ownerAt(D,d2.slice(6),s2)===i)dl={t:Math.max(s,s2),a:c.name,b:C[o].name};});});});
  if(hasMutex)out.push(dl?{st:'fail',title:'Deadlock',text:dl.a+' y '+dl.b+' se esperan mutuamente.',t:dl.t}:{st:'ok',title:'Sin deadlock',text:'No hay tareas esperándose mutuamente por mutex.'});
  // starvation
  let sv=null;C.forEach((c,i)=>{if(c.type!=='task')return;D.ready[i].forEach(([s,e])=>{if(e-s>50000&&(!sv||e-s>sv.d))sv={d:e-s,t:s,name:c.name,e};});});
  out.push(sv?{st:'warn',title:'Posible starvation',text:sv.name+' estuvo lista sin CPU '+fmt(sv.d)+' seguidos.',t:sv.t,t1:sv.e}:{st:'ok',title:'Sin starvation',text:'Ninguna tarea esperó más de 50 ms lista sin CPU.'});
  // carga pico en ventanas de 10 ms
  const Wn=10000;let peak=0,pt=0;for(let t=0;t<D.endT;t+=Wn){let b=0;C.forEach((c,i)=>{if(c.type!=='idle')b+=overlap(D.run[i],t,t+Wn);});if(b>peak){peak=b;pt=t;}}
  out.push({st:'info',title:'Carga pico de CPU',text:Math.round(100*peak/Wn)+' % en la ventana de 10 ms que empieza en '+fmt(pt)+'.',t:pt,t1:pt+Wn});
  return out;
}

/* ---------- Emulador: límites del API, costos medidos, lectura de la traza real y comparación con el análisis ----------
   Los costos salen de docs/rtos-lab.md (sección 9) y de medirlos con el firmware que genera genEmulador:
   cada tick de 1 ms que cae sobre una tarea le suma ~35 µs (+3,5 %), el par de marcadores ~10 µs, tomar y soltar un
   candado ~35 µs, una señal a otro objeto ~45 µs, vaciar una entrada sin esperar ~35 µs y cada interrupción trazada entre 60 y 85 µs
   además de su WCET (más unos 12 µs de despacho que no se ven en la traza). */
const EMU={maxMs:10000,softMs:2000,stimMax:256,evMax:150000,pins:[2,3,4,5,6,7,10,11,12,13,14,15,16,17,18,19,20,21,22],alarms:16,origin:3,heap:60*1024,
  hw:['gpio','uart','i2c','adc','pwm','timer'],cpuPct:0.035,markUs:10,lockUs:35,outUs:45,drainUs:35,isrUs:85,jobUs:100,cmdUs:180,preUs:25,minJobs:3,tolPct:0.03,tolUs:60};
const EMU_RESERVED=('auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while '+
  'main printf puts putchar panic assert abort exit errno stdin stdout stderr time clock rand signal index read write open close link remove rename true false bool uint NULL arg woken wake dato n rt events gpio '+
  'i2c0 i2c1 uart0 uart1 spi0 spi1 pio0 pio1 pwm adc em_dato em_ok em_gpio_irq em_arranque em_spin_us em_mark_start em_mark_stop em_isr_enter em_isr_exit em_board_init EM_ORIGEN xTimer').split(' ');
const EMU_TCOL=['#F85149','#E3B341','#58A6FF','#3FB950','#DB61A2','#F0883E','#A371F7','#56D4DD'],EMU_ICOL=['#BC8CFF','#D2A8FF','#A371F7','#F778BA'];
/* Traza classbots-trace v1 de una corrida del emulador → la traza que consume la línea de tiempo y measure():
   el instante 0 es el origen común del firmware (tick 1 + EM_ORIGEN); los contextos llevan los nombres y prioridades del diseño;
   los marcadores de cada tarea pasan a ser ACT (con su instante de liberación) y JOB; los objetos recuperan su nombre.
   En meta.emulador quedan las activaciones, los pendientes y el tiempo medido de cada ISR. */
function emuladorTrace(raw,map){
  const RC=(raw&&raw.contexts)||[],EV=(raw&&raw.events)||[],first=EV.find(e=>e.type==='RUN'),t0=first?first.t:0,tz=t0+20+map.origin*1000,endRaw=raw&&raw.meta?+raw.meta.duration||0:0;
  const Tm=t=>Math.max(0,Math.round((t-tz)*10)/10),byT={},byIsr={},byMark={},objBy={},prio={};
  map.tasks.forEach(t=>byT[t.tname]=t);map.isrs.forEach(i=>{byIsr['isr'+i.num]=i;if(i.mark)byMark[i.mark]=i;});map.objs.forEach(o=>objBy[o.cname]=o);(map.prios||[]).forEach(p=>prio[p[0]]=p[1]);
  const order=map.tasks.slice().sort((a,b)=>b.prio-a.prio),ctx=[],keep={},st={},stByT={};let ic=0;
  RC.forEach(c=>{let o=null;
    if(c.type==='isr'){const i=byIsr[c.id];o={id:c.id,name:i?i.name:c.name,type:'isr',prio:1000-(i?i.nvic:0),color:EMU_ICOL[ic++%EMU_ICOL.length]};}
    else if(c.type==='idle')o={id:c.id,name:'Idle',type:'idle',prio:0,color:'#6E7681'};
    else if(byT[c.name]){const t=byT[c.name];o={id:c.id,name:t.name,type:'task',prio:t.prio,color:EMU_TCOL[order.indexOf(t)%EMU_TCOL.length]};st[c.id]=stByT[t.tname]={t,ctx:c.id,arr:[],arrN:0,lost:0,jobs:0,k:0,job:null,blocked:false,wake:null,lastEnd:0};}
    else if(c.name==='Tmr Svc'&&(map.daemon||EV.some(e=>e.ctx===c.id&&e.type==='RUN'&&e.t>tz)))o={id:c.id,name:map.daemon?map.daemon.name:'Tmr Svc',type:'task',prio:map.daemon?map.daemon.prio:c.prio,color:'#79C0FF'};   // la daemon del kernel, si el diseño la tiene o si llegó a correr
    if(o){ctx.push(o);keep[c.id]=o;}});
  const out=[],isr={},nameOf=d=>{const o=objBy[d];return o?o.name:d;};let cur=null;
  const release=(s,t)=>{const r=s.t.rel||{mode:'merge'},a=s.arr;let v=null;
    if(r.mode==='periodic')return tz+(s.k++)*s.t.T*1000;
    if(r.mode==='fifo'){if(a.length)v=a.shift();}
    else if(r.mode==='thr'){if(a.length){v=a[Math.min(a.length,r.n||1)-1];a.length=0;}}
    else if(a.length){v=a[0];a.length=0;}
    if(v==null)v=s.wake!=null&&s.wake>=s.lastEnd?s.wake:t;return Math.min(v,t);};
  for(const e of EV){const c=keep[e.ctx],s=st[e.ctx];
    if(e.type==='MARK_START'||e.type==='MARK_STOP'){const m=e.mark||e.detail||'';
      if(m.slice(0,2)==='R:'){const w=stByT[m.slice(2)];if(w&&e.type==='MARK_START'){w.arrN++;const cap=w.t.rel&&w.t.rel.cap;if(cap&&c&&c.type==='isr'&&w.arr.length>=cap)w.lost++;else w.arr.push(e.t);}continue;}   // desde una ISR, lo que no cabe se descarta
      if(byMark[m]){if(c)out.push({t:Tm(e.t),type:e.type,ctx:e.ctx,detail:byMark[m].name,mark:byMark[m].name});continue;}
      const w=stByT[m];if(!w||w.ctx!==e.ctx)continue;
      if(e.type==='MARK_START'){const rel=release(w,e.t);w.job={rel,ix:out.length};out.push({t:Tm(e.t),type:'ACT',ctx:e.ctx,detail:w.t.periodic?'periodo':w.t.waitName||'notificación',rel:Tm(rel)});}
      else if(w.job){if(e.t>tz){out.push({t:Tm(e.t),type:'JOB',ctx:e.ctx,detail:'fin de trabajo'});w.jobs++;}else out[w.job.ix]=null;w.job=null;w.lastEnd=e.t;}
      continue;}
    if(!c||e.type==='MALLOC'||e.type==='FREE')continue;
    const o=Object.assign({},e,{t:Tm(e.t)});let d=e.detail||'';
    if(e.type==='RUN')cur=e.ctx;
    if(e.type==='ISR_ENTER'){o.detail=c.name;(isr[c.name]=isr[c.name]||{n:0,tot:0,max:0,s:0}).s=e.t;}
    else if(e.type==='ISR_EXIT'){const x=isr[c.name];if(x&&x.s){const v=e.t-x.s;x.n++;x.tot+=v;if(v>x.max)x.max=v;x.s=0;}}
    else if(e.type==='READY'){if(s){if(cur===e.ctx&&s.t.evwait&&!s.job){o.type='BLOCK';o.detail='esperando '+(s.t.waitName||'bits');s.blocked=true;}else if(s.blocked){s.wake=e.t;s.blocked=false;}}if(cur===e.ctx)cur=null;}
    else if(e.type==='BLOCK'||e.type==='DELAY'){if(cur===e.ctx)cur=null;if(s)s.blocked=true;
      if(e.type==='BLOCK'){const mm=/^(mutex|cola) (.+)$/.exec(d);if(mm){const ob=objBy[mm[2]];o.detail=ob&&ob.signal?'esperando '+ob.name:mm[1]+' '+nameOf(mm[2]);}else if(d==='espera'&&s&&!s.job&&s.t.waitName)o.detail='esperando '+s.t.waitName;}}
    else if(e.type==='TAKE'||e.type==='GIVE'||e.type==='Q_SEND'||e.type==='Q_RECV'){const ob=objBy[d];if(ob&&ob.signal&&e.type==='TAKE')continue;o.detail=nameOf(d);}
    if(o.prio!=null&&prio[o.prio]!=null){const p=prio[o.prio];if(e.type==='INHERIT')o.detail='prio '+c.prio+' → '+p;else if(e.type==='RESTORE')o.detail='prio → '+p;o.prio=p;}
    out.push(o);}
  const tasks={},isrs={};
  Object.keys(st).forEach(id=>{const s=st[id];let pend=null;
    if(s.job)pend=s.job.rel;else if(s.t.rel&&s.t.rel.mode==='periodic'){const r=tz+s.k*s.t.T*1000;if(r<endRaw)pend=r;}else if(s.t.rel&&s.t.rel.mode==='thr'){if(s.arr.length>=(s.t.rel.n||1))pend=s.arr[(s.t.rel.n||1)-1];}else if(s.arr.length)pend=s.arr[0];
    tasks[s.t.name]={jobs:s.jobs,arrivals:s.arrN,lost:s.lost,pendingRel:pend==null?null:Tm(pend)};});
  Object.keys(isr).forEach(k=>{const x=isr[k];isrs[k]={n:x.n,avg:x.n?x.tot/x.n:0,max:x.max};});
  return {format:'classbots-trace',version:1,meta:{name:(raw&&raw.meta&&raw.meta.name)||map.name||'Emulador',source:'Emulador · Raspberry Pi Pico emulado (firmware real)',duration:Math.max(1,Math.round(endRaw-tz)),unit:'us',rules:map.rules||[],
    emulador:{real:true,t0,tz,tasks,isrs,missing:map.tasks.filter(t=>!stByT[t.tname]).map(t=>t.name)}},contexts:ctx,events:out.filter(Boolean)};}
/* Medido contra calculado. A es el resultado de analyze() del diseño, map el de genEmulador y tr la traza ya convertida;
   res son los datos sueltos de la corrida ({halted, truncated, serialTruncated}). Devuelve una fila por tarea con su lectura
   (verdict: match | within | exceeds | miss | few | absent), lo que la corrida reveló (finds) y la tolerancia aplicada. */
function emuladorCompare(A,map,tr,res){
  res=res||{};const M=measure(tr),D=traceDerive(tr,null),Li=(tr.meta&&tr.meta.emulador)||{tasks:{},isrs:{}},end=tr.meta.duration,rows=[],finds=[],f=us=>fmt(us);
  const AR=A.rows.filter(r=>!r.t.p.daemon),isrs=(A.isr||[]).filter(x=>map.isrs.some(i=>i.id===x.i.id));
  AR.forEach(r=>{const mt=map.tasks.find(x=>x.id===r.t.id),m=M[r.t.name],li=Li.tasks[r.t.name]||{},Dus=r.D*1000,C=r.C*1000;
    const row={id:r.t.id,name:r.t.name,P:r.P,C:r.C,T:r.T,D:r.D,Rcalc:r.R,ok:r.ok,jobs:m?m.jobs:0,cpuAvg:null,cpuMax:null,Rmax:null,Ravg:null,cpuSt:'',verdict:'absent',text:''};rows.push(row);
    if(!mt||!m){row.text='No aparece en la traza de la corrida.';return;}
    const ex=stat(m.exec),rs=stat(m.resp),extra=(mt.extra||0)*1000;
    row.cpuExp=C*(1+EMU.cpuPct)+(mt.ovhUs||EMU.markUs);
    // la cota calculada, con lo que cuesta medir: +3.5 % de ticks; las llamadas al RTOS de la propia tarea y de cada trabajo de igual o mayor
    // prioridad que cabe en R (sus señales y candados más ~100 µs de despertar y volver a esperar); y ~85 µs por interrupción
    const fin=isFinite(r.R)&&r.R<=Math.max(r.D,1)*50;let nj=1,ni=0,ov=(mt.ovhUs||EMU.markUs)+EMU.jobUs+(mt.cmdUs||0);
    if(fin){A.rows.forEach(k=>{if(k===r||k.P<r.P||!isFinite(k.T)||!(k.T>0))return;const n=Math.ceil(r.R/k.T-1e-9),mk=map.tasks.find(x=>x.id===k.t.id);nj+=n;ov+=n*(mk?mk.ovhUs+EMU.jobUs+(mk.cmdUs||0):EMU.cmdUs);/* sin entrada en el mapa: la daemon de timers */});isrs.forEach(x=>{if(x.T>0)ni+=Math.ceil(r.R/x.T-1e-9);});}
    row.cpuTol=Math.max(EMU.tolUs,EMU.tolPct*C)+(fin?(nj-1+ni)*EMU.preUs:0);
    row.Rbound=fin?(r.R*1000+extra)*(1+EMU.cpuPct)+ov+ni*EMU.isrUs+EMU.tolUs:Infinity;row.extra=mt.extra||0;
    if(ex){row.cpuAvg=ex.avg;row.cpuMax=ex.max;row.cpuMin=ex.min;row.cpuSt=ex.min>row.cpuExp+row.cpuTol?'alto':ex.avg<C*0.9-EMU.tolUs?'bajo':'ok';}
    if(rs){row.Rmax=rs.max;row.Ravg=rs.avg;}
    const pend=li.pendingRel!=null?end-li.pendingRel:0;row.pending=pend>Dus?pend:0;
    const worst=Math.max(row.Rmax||0,row.pending||0),late=worst>Dus;
    if(late){row.verdict='miss';row.text=(row.pending>=(row.Rmax||0)?'Plazo incumplido: una activación llevaba '+f(row.pending)+' sin terminar al final de la corrida':'Plazo incumplido: tardó hasta '+f(row.Rmax))+' y el plazo es de '+fms(r.D)+'. '+(r.ok?'El análisis no lo anticipaba.':'El análisis ya lo anticipaba.');}
    else if(row.jobs<EMU.minJobs){row.verdict='few';row.text=(row.jobs?'Solo '+row.jobs+' activaci'+(row.jobs===1?'ón':'ones'):'Ninguna activación completa')+' en '+f(end)+': no alcanza para juzgar.';}
    else if(row.Rmax>row.Rbound){row.verdict='exceeds';row.text='Supera la cota calculada: respondió en hasta '+f(row.Rmax)+' y el peor caso calculado es '+f(r.R*1000+extra)+' ('+f(row.Rbound)+' con el margen de medición). Algo bloquea o interfiere más de lo que dice el diseño.';}
    else if(row.Rmax>=0.9*(r.R*1000+extra)){row.verdict='match';row.text=row.Rmax>(r.R*1000+extra)*1.02?'Coincide dentro del margen de medición: respondió en hasta '+f(row.Rmax)+'; el peor caso calculado es '+f(r.R*1000+extra)+', y '+f(row.Rbound)+' con lo que cuesta medirlo en el Pico emulado.':'Coincide: la respuesta medida ('+f(row.Rmax)+') llega al peor caso calculado ('+f(r.R*1000+extra)+').';}
    else{row.verdict='within';row.text='Dentro del peor caso: respondió en hasta '+f(row.Rmax)+' y la cota es '+f(r.R*1000+extra)+'.';}
    if(row.cpuSt==='alto')row.text+=' Gasta más CPU de la declarada: '+f(row.cpuMin)+' como mínimo frente a '+f(C)+'.';
    if(row.cpuSt==='bajo')row.text+=' Gasta menos CPU de la declarada: '+f(row.cpuAvg)+' en promedio frente a '+f(C)+'.';
    if(row.extra&&row.verdict!=='miss'&&row.verdict!=='few')row.text+=' La cota incluye la espera de la daemon Tmr Svc, que aplica los bits puestos desde la ISR.';});
  /* lo que la corrida real reveló y el análisis no decía */
  if(res.halted)finds.push({st:'fail',title:'El firmware se detuvo a los '+f((res.halted.atMs||0)*1000),text:(res.halted.reason||'Saltó un assert, un panic o un HardFault.')+' La traza llega hasta ahí; revisa la salida serie.'});
  if(res.truncated)finds.push({st:'warn',title:'La traza se cortó',text:res.truncatedReason||'La corrida superó los 200 000 eventos y se detuvo antes de tiempo: las medidas cubren solo la parte ejecutada.'});
  (Li.missing||[]).forEach(n=>finds.push({st:'fail',title:'Tarea que no llegó a crearse: '+n,text:'No aparece en la traza: probablemente no hubo memoria para su pila.'}));
  const un=rows.filter(r=>r.verdict==='miss'&&r.ok),an=rows.filter(r=>r.verdict==='miss'&&!r.ok);
  if(un.length)finds.push({st:'fail',title:'Plazos incumplidos que el análisis no anticipaba',text:un.map(r=>r.name+' ('+f(Math.max(r.Rmax||0,r.pending||0))+' > '+fms(r.D)+')').join(' · ')+'. El análisis las daba por planificables: revisa bloqueos, esperas mutuas o parámetros que no reflejan el diseño.',ids:un.map(r=>r.id)});
  if(an.length)finds.push({st:'warn',title:'Plazos incumplidos, como anticipaba el análisis',text:an.map(r=>r.name+' ('+f(Math.max(r.Rmax||0,r.pending||0))+' > '+fms(r.D)+')').join(' · ')+'.',ids:an.map(r=>r.id)});
  const ex=rows.filter(r=>r.verdict==='exceeds');
  if(ex.length)finds.push({st:'warn',title:'Respuestas mayores que la cota calculada',text:ex.map(r=>r.name+': '+f(r.Rmax)+' medido, '+f(r.Rcalc*1000+(r.extra||0)*1000)+' calculado').join(' · ')+'.',ids:ex.map(r=>r.id)});
  // bloqueo por candados: el más largo de cada tarea contra el B del análisis
  const blk=[];D.C.forEach((c,i)=>{if(c.type!=='task')return;const r=AR.find(x=>x.t.name===c.name);if(!r)return;let mx=0,what='';D.blocked[i].forEach(([s,e,d])=>{if(/^mutex /.test(d)&&e-s>mx){mx=e-s;what=d.slice(6);}});
    if(mx>r.B*1000*(1+EMU.cpuPct)+150)blk.push({r,mx,what});});
  if(blk.length)finds.push({st:'warn',title:'Bloqueo más largo que el calculado',text:blk.map(b=>b.r.t.name+' esperó '+f(b.mx)+' por '+b.what+(b.r.B>0?' (calculado: '+fms(b.r.B)+')':' (el análisis no contaba bloqueo)')).join(' · ')+'.',ids:blk.map(b=>b.r.t.id)});
  const inh={};tr.events.forEach(e=>{if(e.type!=='INHERIT')return;const c=D.C[D.idx[e.ctx]];if(!c)return;const k=c.name+' a prioridad '+e.prio;inh[k]=(inh[k]||0)+1;});
  if(Object.keys(inh).length)finds.push({st:'info',title:'Herencia de prioridad en acción',text:Object.keys(inh).map(k=>k+' ('+inh[k]+(inh[k]===1?' vez':' veces')+')').join(' · ')+': el dueño de un mutex subió mientras una tarea más prioritaria lo esperaba.'});
  const merged=map.tasks.filter(t=>{const li=Li.tasks[t.name];return li&&!t.periodic&&li.arrivals-li.jobs>=2&&(!t.rel||t.rel.mode==='merge'||li.lost>0);});
  if(merged.length)finds.push({st:'warn',title:'Señales que se juntaron o se perdieron',text:merged.map(t=>{const li=Li.tasks[t.name];return t.name+' recibió '+li.arrivals+' señales y completó '+li.jobs+' activaciones';}).join(' · ')+': varias llegaron mientras la tarea seguía ocupada.',ids:merged.map(t=>t.id)});
  const cpu=rows.filter(r=>r.cpuSt==='alto'||r.cpuSt==='bajo');
  if(cpu.length)finds.push({st:'warn',title:'CPU medida distinta de la declarada',text:cpu.map(r=>r.name+': '+f(r.cpuAvg)+' en promedio, C = '+fms(r.C)).join(' · ')+'.',ids:cpu.map(r=>r.id)});
  const iv=map.isrs.map(i=>({i,m:Li.isrs[i.name]})).filter(x=>x.m&&x.m.n);
  if(iv.length)finds.push({st:'info',title:'Costo real de las interrupciones',text:iv.map(x=>x.i.name+': '+x.m.n+' disparos, '+f(x.m.avg)+' en promedio (WCET declarado '+f(x.i.C*1000)+')').join(' · ')+'. La diferencia es lo que cuesta trazar cada interrupción en el Pico emulado.'});
  let busy=0;D.C.forEach((c,i)=>{if(c.type!=='idle')D.run[i].forEach(([s,e])=>busy+=e-s);});
  finds.push({st:'info',title:'Uso de CPU medido',text:(100*busy/end).toFixed(1)+' % en '+f(end)+'; el diseño calcula U = '+(A.U*100).toFixed(1)+' %.'});
  if(!finds.some(x=>x.st==='fail'||x.st==='warn'))finds.unshift({st:'ok',title:'La corrida real no contradice el análisis',text:'Ningún plazo incumplido ni respuesta por encima de la cota calculada.'});
  return {rows,finds,
    tol:'Tolerancia: en el Pico emulado una activación gasta ≈ 1.035 × C + '+EMU.markUs+' µs (el tick de 1 ms y los marcadores), más ~'+EMU.lockUs+' µs por candado y ~'+EMU.outUs+' µs por señal; la CPU se da por buena dentro de ±'+Math.round(EMU.tolPct*100)+' % o '+EMU.tolUs+' µs. La cota calculada se compara con ese 3.5 % aplicado, más las llamadas al RTOS de la propia tarea y de cada trabajo de igual o mayor prioridad que cabe en ella (~'+EMU.jobUs+' µs y sus señales y candados; ~'+EMU.cmdUs+' µs por cada orden que atiende la daemon de timers) y ~'+EMU.isrUs+' µs por interrupción.'};}
/* Proyecto del emulador de un diseño guardado, en un estado aislado */
function designEmulador(d,opt){const S=designState(d),C=createCore(S);return C.genEmulador(Object.assign({name:S.cfg.name},opt||{}));}

function createCore(S){
let uid=100;
const nid=p=>{let id;do{id=p+(++uid);}while(S.nodes.some(n=>n.id===id)||S.edges.some(e=>e.id===id));return id;};
const byId=id=>S.nodes.find(n=>n.id===id);
const kindOf=e=>{const a=byId(e.from),b=byId(e.to);return a&&b?edgeKind(a,b):null;};
const outs=(n,k)=>S.edges.filter(e=>e.from===n.id&&kindOf(e)===k).map(e=>({e,n:byId(e.to)}));
const ins=(n,k)=>S.edges.filter(e=>e.to===n.id&&(k?kindOf(e)===k:EK[kindOf(e)]&&EK[kindOf(e)].act)).map(e=>({e,n:byId(e.from)}));
const ZEP=()=>S.cfg&&S.cfg.rtos==='zephyr';
const BRD=()=>boardOf(S.cfg);
/* Zephyr en el nRF52840 DK: lo que el circuito pide del devicetree (overlay, prj.conf y enlaces a alias), o null */
const DKDT=()=>{const b=BRD();if(!b.zephyr||!CIRC||!CIRC.has()||!CIRC.zephyrDT)return null;try{return CIRC.zephyrDT({nodes:S.nodes,edges:S.edges,cfg:S.cfg,circuit:S.circuit},CIRC.pinMap(S.circuit,b.id));}catch(_){return null;}};
// ISR del tick del RTOS: no se conecta a nada; su efecto es implícito (despierta periódicas y timers)
const isTick=n=>!!n&&n.kind==='isr'&&(n.p.tick===true||(n.p.tick!==false&&/tick/i.test(n.name||'')));
const trig=n=>(+n.p.trigger||1);
function daemonNeeded(){if(ZEP())return false;return S.nodes.some(n=>n.kind==='timer')||S.edges.some(e=>kindOf(e)==='setbits'&&byId(e.from).kind==='isr');}
const daemon=()=>ZEP()?null:S.nodes.find(n=>n.p.daemon);
/* ---------- modelo de activación (T derivada por la cadena) ---------- */
function rate(Ts){const s=Ts.reduce((a,t)=>a+(t>0&&isFinite(t)?1/t:0),0);return s>0?1/s:Infinity;}
const TM={},TSRC={};
function Tof(n,stack){
  if(TM[n.id]!=null)return TM[n.id];stack=stack||new Set();if(stack.has(n.id))return Infinity;stack.add(n.id);
  let T=Infinity,src='';
  if(n.kind==='isr'){T=+n.p.T;src='interarribo de la ISR';}
  else if(n.kind==='timer'){if(n.p.auto){T=+n.p.T;src='periodo del timer';}else{const st=ins(n,'start');T=rate(st.map(x=>Tof(x.n,stack)));src=st.length?'arranques desde '+st.map(x=>x.n.name).join(', '):'nunca se arranca';}}
  else if(OBJ.includes(n.kind)){const w=S.edges.filter(e=>e.to===n.id).map(e=>byId(e.from)).filter(a=>a&&SRC(a.kind));T=rate(w.map(a=>Tof(a,stack)));
    if(n.kind==='sbuf'&&trig(n)>1)T*=trig(n);src=w.length?'escritores: '+w.map(a=>a.name).join(', '):'sin escritores';}
  else if(n.kind==='task'){
    if(n.p.daemon){const s=[];S.edges.forEach(e=>{if(kindOf(e)==='setbits'&&byId(e.from).kind==='isr')s.push(Tof(byId(e.from),stack));});S.nodes.filter(x=>x.kind==='timer').forEach(t=>s.push(Tof(t,stack)));T=rate(s);src='bits desde ISR y callbacks de timers';}
    else{const a=ins(n);if(n.p.act==='periodic'||!a.length){T=+n.p.T;src=a.length?'periódica (forzada)':'periódica';}else{T=rate(a.map(x=>Tof(x.n,stack)));src='activada por '+a.map(x=>x.n.name).join(', ');}}
  }
  stack.delete(n.id);TM[n.id]=T;TSRC[n.id]=src;return T;
}
function actLabel(n){if(n.p.daemon)return 'daemon';const a=ins(n);if(n.p.act==='periodic'||!a.length)return 'periodic';return kindOf(a[0].e);}

/* ---------- análisis ---------- */
function analyze(){
  for(const k in TM)delete TM[k];for(const k in TSRC)delete TSRC[k];S.nodes.filter(n=>n.kind==='task'&&n.p.steps).forEach(syncSteps);const cfg=S.cfg;
  const tasks=S.nodes.filter(n=>n.kind==='task'),isrs=S.nodes.filter(n=>n.kind==='isr');
  const res={rows:[],isr:[],chains:[],issues:[],U:0,bound:0,bad:new Set(),warn:new Set(),R:{}};
  const issue=(st,title,text,ids)=>{res.issues.push({st,title,text,ids:ids||[]});(ids||[]).forEach(i=>(st==='fail'?res.bad:st==='warn'?res.warn:null)&&(st==='fail'?res.bad:res.warn).add(i));};
  const locks=S.edges.filter(e=>kindOf(e)==='lock').map(e=>({t:byId(e.from),m:byId(e.to),cs:+e.cs||0}));
  const ceil={};locks.forEach(l=>{ceil[l.m.id]=Math.max(ceil[l.m.id]||0,+l.t.p.prio);});
  tasks.forEach(t=>res.U+=(+t.p.C)/Tof(t));isrs.forEach(i=>res.U+=(+i.p.C)/Tof(i));
  const n=tasks.length;res.bound=n?n*(Math.pow(2,1/n)-1):0;
  // ISR: usan RTOS, prioridad NVIC y respuesta con anidamiento
  const usesRtos=i=>S.edges.some(e=>e.from===i.id&&kindOf(e)&&kindOf(e)!=='use');
  isrs.forEach(i=>{const C=+i.p.C,T=Tof(i),rt=usesRtos(i),B=rt?+cfg.crit:0;
    const hp=isrs.filter(j=>j!==i&&+j.p.nvic<+i.p.nvic);let R=C+B;for(let k=0;k<200;k++){let Rn=C+B;hp.forEach(j=>Rn+=Math.ceil(R/Tof(j)-1e-9)*(+j.p.C));if(Math.abs(Rn-R)<1e-12){R=Rn;break;}R=Rn;if(R>1e6)break;}
    res.R[i.id]=R;res.isr.push({i,C,T,R,B,rt,nvic:+i.p.nvic});
    if(ZEP()){if(rt&&i.p.zli)issue('fail','ISR de latencia cero que usa el kernel: '+i.name,'Está marcada IRQ_ZERO_LATENCY: el kernel nunca la enmascara, así que no puede llamar k_sem_give, k_msgq_put ni ninguna otra API del kernel. Quítale la bandera o deja que solo toque registros.',[i.id]);}
    else if(rt&&+i.p.nvic<+cfg.maxSys)issue('fail','ISR por encima de configMAX_SYSCALL_INTERRUPT_PRIORITY: '+i.name,'Tiene prioridad NVIC '+i.p.nvic+' (más urgente que '+cfg.maxSys+') y llama al RTOS. Esas ISR no pueden usar funciones FromISR: corrompería el kernel. Baja su urgencia a ≥ '+cfg.maxSys+' o no uses el RTOS en ella.',[i.id]);
    if(C>0.1)issue('warn','ISR larga: '+i.name,'WCET de '+fms(C)+'. Deja en la ISR solo la señal y mueve el trabajo a una tarea.',[i.id]);
    if(!ZEP()&&rt&&!i.p.yield)issue('warn','Sin portYIELD_FROM_ISR: '+i.name,'La tarea que despierta espera hasta el siguiente tick (hasta '+fms(+cfg.tick)+' extra) aunque tenga mayor prioridad que la interrumpida.',[i.id]);
    if(!rt&&!isTick(i)&&!S.edges.some(e=>e.from===i.id))issue('info','ISR sin conexiones: '+i.name,'No activa nada en el diseño. Si es el tick del RTOS, márcalo así en el inspector; si no, conéctala a lo que debe despertar.',[]);
  });
  res.isr.sort((a,b)=>a.nvic-b.nvic);
  // tareas: bloqueo y RTA
  const ACTK=['notify','callback','recv','take','read','waitbits'];
  function srcPer(k){if(k.p.daemon||actLabel(k)==='periodic')return [Tof(k)];
    const per=[];ins(k).filter(x=>ACTK.includes(kindOf(x.e))).forEach(x=>{const o=x.n;
      if(['task','isr','timer'].includes(o.kind)){per.push(Tof(o));return;}
      const w=S.edges.filter(e=>e.to===o.id).map(e=>byId(e.from)).filter(n=>n&&['task','isr','timer'].includes(n.kind));
      if(o.kind==='sbuf'){if(w.length>1)w.forEach(n=>per.push(Tof(n)*trig(o)));else per.push(Tof(o));return;}   // el lector despierta cada «nivel de disparo» bytes
      if(w.length)w.forEach(n=>per.push(Tof(n)));else per.push(Tof(o));});
    const f=per.filter(x=>isFinite(x)&&x>0);return f.length?f:[Tof(k)];}
  tasks.forEach(t=>{
    const P=+t.p.prio,C=+t.p.C,T=Tof(t),D=+t.p.D>0?+t.p.D:T;let B=0,why='',unb=false;
    [...new Set(locks.map(l=>l.m))].forEach(m=>{const low=locks.filter(l=>l.m===m&&+l.t.p.prio<P);if(!low.length)return;const maxcs=Math.max(...low.map(l=>l.cs));const usesIt=locks.some(l=>l.m===m&&l.t===t);
      if(m.p.type==='mutex'){if(ceil[m.id]>=P&&maxcs>B){B=maxcs;why=(usesIt?'directo':'indirecto (push-through)')+' por '+m.name;}}
      else if(usesIt){const owner=low.reduce((a,b)=>b.cs>a.cs?b:a);const mids=tasks.filter(k=>+k.p.prio<P&&+k.p.prio>+owner.t.p.prio);const extra=mids.reduce((s,k)=>s+(+k.p.C),0);
        if(maxcs+extra>B){B=maxcs+extra;why=m.name+' sin herencia'+(mids.length?' (+ '+mids.map(k=>k.name).join(', ')+')':'');unb=mids.length>0;}}});
    const hp=tasks.filter(k=>k!==t&&+k.p.prio>=P);
    // demanda con ráfagas: cada fuente de activación cuenta por separado (pueden llegar juntas)
    const dem=(k,R)=>srcPer(k).reduce((s,Ts)=>s+Math.ceil(R/Ts-1e-9),0)*(+k.p.C);
    let R=C+B;for(let it=0;it<300;it++){let Rn=B+Math.max(C,dem(t,R));hp.forEach(k=>Rn+=dem(k,R));isrs.forEach(k=>Rn+=Math.ceil(R/Tof(k)-1e-9)*(+k.p.C));if(Math.abs(Rn-R)<1e-12){R=Rn;break;}R=Rn;if(R>Math.max(D,1)*50)break;}
    // jitter de liberación: una ISR sin portYIELD_FROM_ISR deja la activación esperando hasta el siguiente tick (solo FreeRTOS)
    if(!ZEP()&&!t.p.daemon&&actLabel(t)!=='periodic'){const noY=n=>n&&n.kind==='isr'&&!n.p.yield;let J=0;
      ins(t).filter(x=>ACTK.includes(kindOf(x.e))&&kindOf(x.e)!=='waitbits'&&kindOf(x.e)!=='callback').forEach(x=>{const o=x.n;if(noY(o)||S.edges.some(e=>e.to===o.id&&noY(byId(e.from))))J=+cfg.tick;});
      if(J){R+=J;why=(why?why+'; ':'')+'+ hasta '+fms(J)+' de espera al tick (ISR sin yield)';}}
    const ok=R<=D+1e-9;res.R[t.id]=R;if(!ok)res.bad.add(t.id);
    res.rows.push({t,P,C,T,D,B,R,ok,why,unb});
    if(unb)issue('fail','Inversión de prioridad no acotada: '+t.name,why.split(' sin')[0]+' es un semáforo binario usado como candado. Mientras la tarea baja lo tiene, las intermedias pueden expropiarla sin límite. '+(ZEP()?'Usa k_mutex (siempre tiene herencia de prioridad) en vez de k_sem.':'Usa xSemaphoreCreateMutex (herencia).'),[t.id]);
  });
  res.rows.sort((a,b)=>b.P-a.P);
  const fails=res.rows.filter(r=>!r.ok);
  // pérdida de eventos y desbordes por activación
  tasks.forEach(t=>{const R=res.R[t.id];ins(t).forEach(({e,n:src})=>{const k=kindOf(e);
    if(k==='notify'){const Ts=Tof(src);if((e.mode||'binary')==='binary'&&Ts<R)issue('warn','Se pierden notificaciones: '+src.name+' → '+t.name,'Llegan cada '+fms(Ts)+' y la tarea tarda hasta '+fms(R)+'. '+(ZEP()?'Con un k_sem de límite 1 varias señales cuentan como una: usa límite mayor (modo contador) o una cola.':'Con ulTaskNotifyTake(pdTRUE) varias notificaciones cuentan como una. Usa pdFALSE (modo contador) o una cola.'),[t.id,src.id]);}
    const per=actLabel(t)==='periodic',Wn=per?+t.p.T+R:R,Wtxt=per?'se revisa cada '+fms(+t.p.T)+' (más R '+fms(R)+')':'tarda hasta '+fms(R);
    if(k==='take'){const Ts=Tof(src),need=Math.ceil(Wn/Ts);if(src.p.type==='binary'&&Ts<Wn)issue('warn','Se pierden eventos: '+src.name,'Semáforo binario: llegan cada '+fms(Ts)+' y '+t.name+' '+Wtxt+'. Usa un semáforo contador (máx ≥ '+need+') o una cola.',[src.id]);
      if(src.p.type==='counting'&&+src.p.max<need)issue('warn','Semáforo contador corto: '+src.name,'Pueden acumularse '+need+' eventos durante '+fms(Wn)+' y el máximo es '+src.p.max+'.',[src.id]);}
    if(k==='recv'){const w=S.edges.filter(x=>x.to===src.id).map(x=>byId(x.from)),Tw=rate(w.map(a=>Tof(a))),need=Math.ceil(Wn/Tw)+1;if(isFinite(Tw)&&+src.p.len<need)issue('warn','La cola puede desbordarse: '+src.name,'Llegan elementos cada '+fms(Tw)+' y '+t.name+' '+Wtxt+': se necesitan ≥ '+need+' posiciones y hay '+src.p.len+'.'+(w.some(a=>a.kind==='isr')?(ZEP()?' Desde una ISR, k_msgq_put(…, K_NO_WAIT) falla y el dato se pierde cuando está llena.':' Desde una ISR, xQueueSendFromISR descarta el dato cuando está llena.'):' El productor se bloqueará.'),[src.id]);}
    if(k==='read'){const w=S.edges.filter(x=>x.to===src.id).map(x=>byId(x.from)),Tw=rate(w.map(a=>Tof(a))),need=Math.ceil((per?Wn:R+Tof(t))/Tw)*(+src.p.chunk||1);if(isFinite(Tw)&&+src.p.size<need)issue('warn','El buffer puede desbordarse: '+src.name,'Entre activaciones se acumulan hasta '+need+' B y el buffer tiene '+src.p.size+' B.',[src.id]);}
    if(k==='waitbits'){const Ts=Tof(src);if(Ts<R)issue('warn','Bits de evento que se pisan: '+src.name,'Los bits son banderas: si se ponen cada '+fms(Ts)+' y '+t.name+' tarda '+fms(R)+', varios eventos se ven como uno.',[src.id]);}
  });});
  // estructura de los objetos
  S.nodes.filter(n=>OBJ.includes(n.kind)).forEach(o=>{const w=S.edges.filter(e=>e.to===o.id),r=S.edges.filter(e=>e.from===o.id);
    if(!w.length||!r.length){issue('warn','Objeto incompleto: '+o.name+' ('+KIND[o.kind].label.toLowerCase()+')',!w.length?'Nadie escribe o señala en él: quien lo espera quedará bloqueado para siempre.':'Nadie lo espera.',[o.id]);}
    if(!ZEP()&&o.kind==='sbuf'&&(w.length>1||r.length>1))issue('fail','Stream/message buffer con varios '+(w.length>1?'escritores':'lectores')+': '+o.name,'Asume un solo escritor y un solo lector. Con más, protégelo con una sección crítica o usa una cola.',[o.id]);});
  S.nodes.filter(n=>n.kind==='mutex').forEach(m=>{if(!locks.some(l=>l.m===m))issue('info','Mutex sin uso: '+m.name,'Ninguna tarea lo toma.',[]);});
  S.nodes.filter(n=>n.kind==='timer'&&!n.p.auto&&!ins(n,'start').length).forEach(t=>issue('warn','Timer de un disparo que nadie arranca: '+t.name,'Conecta una tarea o ISR que lo arranque ('+(ZEP()?'k_timer_start':'xTimerStart / xTimerStartFromISR')+').',[t.id]));
  // daemon de timers
  const d=daemon();
  if(d){const waiters=S.edges.filter(e=>kindOf(e)==='waitbits'&&S.edges.some(x=>x.to===e.from&&kindOf(x)==='setbits'&&byId(x.from).kind==='isr')).map(e=>byId(e.to));
    waiters.forEach(w=>{if(+d.p.prio<+w.p.prio)issue('warn','La daemon de timers tiene menor prioridad que '+w.name,'Los bits puestos desde ISR los aplica Tmr Svc (prioridad '+d.p.prio+'). Si '+w.name+' (prioridad '+w.p.prio+') u otra tarea más urgente está corriendo, el evento espera. Sube configTIMER_TASK_PRIORITY o usa una notificación directa.',[d.id,w.id]);});}
  // regla RM
  const per=tasks.filter(t=>actLabel(t)==='periodic').sort((a,b)=>Tof(a)-Tof(b));
  for(let i=0;i<per.length;i++)for(let j=i+1;j<per.length;j++)if(Tof(per[i])<Tof(per[j])&&+per[i].p.prio<+per[j].p.prio)issue('warn','Prioridades fuera del orden RM',per[i].name+' (T '+fms(Tof(per[i]))+') tiene menor prioridad que '+per[j].name+' (T '+fms(Tof(per[j]))+').',[per[i].id,per[j].id]);
  // deadlock
  // pasos: orden de toma de mutex, mutex sin liberar, esperas con mutex tomado
  const G={};
  tasks.forEach(t=>{const m=modelOf(t),nm=id=>(byId(id)||{name:'?'}).name;
    m.nests.forEach(([a,b])=>{if(a===b&&ZEP()&&(byId(a)||{p:{}}).p.type==='mutex'){issue('info','Mutex tomado dos veces: '+t.name,'k_mutex es recursivo: '+nm(a)+' no se bloquea, pero hay que liberarlo tantas veces como se tomó.',[t.id]);return;}if(a===b){issue('fail','Autobloqueo: '+t.name,'Toma '+nm(a)+' cuando ya lo tiene. Un mutex no recursivo se bloquea consigo mismo: usa xSemaphoreCreateRecursiveMutex o reordena los pasos.',[t.id]);return;}(G[a]=G[a]||[]).push({b,t});});
    if(m.unmatched.length)issue('fail','Mutex que nunca se libera: '+t.name,'Toma '+m.unmatched.map(nm).join(', ')+' y no lo libera antes de volver a esperar: las demás tareas que lo usan quedarán bloqueadas.',[t.id]);
    if(m.badUnlock.length)issue('warn','Libera un mutex que no tiene: '+t.name,'Libera '+m.badUnlock.map(nm).join(', ')+' sin haberlo tomado antes en sus pasos.',[t.id]);
    m.blockingHeld.forEach(x=>issue('warn','Puede bloquearse con un mutex tomado: '+t.name,'Envía a '+nm(x.e.to)+' mientras tiene '+x.held.map(nm).join(', ')+'. Si se llena, se bloquea sin soltar el mutex y alarga el bloqueo de las demás.',[t.id]));});
  {const seen=new Set();const dfs=(a,path,tp)=>{for(const {b,t} of G[a]||[]){const i=path.indexOf(b);
      if(i>=0){const cyc=path.slice(i).concat([b]),ts=tp.slice(i).concat([t]),key=[...new Set(ts.map(x=>x.id))].sort().join();if(seen.has(key))continue;seen.add(key);
        issue('fail','Deadlock posible: orden de toma inconsistente',ts.map((x,j)=>x.name+' tiene '+(byId(cyc[j])||{}).name+' y pide '+(byId(cyc[j+1])||{}).name).join('; ')+'. Toma los mutex siempre en el mismo orden.',[...new Set(ts.map(x=>x.id))]);continue;}
      if(path.length<8)dfs(b,path.concat([b]),tp.concat([t]));}};Object.keys(G).forEach(a=>dfs(a,[a],[]));}
  // cadenas desde cada ISR (latencia extremo a extremo)
  const disp=i=>i.p.yield||ZEP()?0:+cfg.tick;
  function walk(node,lat,path,depth,isr){if(depth>5)return;
    S.edges.filter(e=>e.from===node.id).forEach(e=>{const k=kindOf(e),to=byId(e.to);if(!k||k==='use'||k==='lock')return;
      const fromIsr=node.kind==='isr',add0=fromIsr?disp(node):0;
      const finish=(task,l,via)=>{if(path.includes(task.name))return;const L=l+res.R[task.id];const p2=path.concat(via?[via,task.name]:[task.name]);res.chains.push({isr,path:p2,L,task});walk(task,L,p2,depth+1,isr);};
      // la espera al tick ya está en el R de la tarea (jitter de liberación); no se suma dos veces
      if(k==='notify')finish(to,lat,'');
      else if(k==='send'||k==='give'||k==='write'){S.edges.filter(x=>x.from===to.id).forEach(x=>{const t2=byId(x.to);if(t2&&t2.kind==='task')finish(t2,lat,to.name);});}
      else if(k==='setbits'){const extra=fromIsr&&d?add0+res.R[d.id]:0;S.edges.filter(x=>x.from===to.id).forEach(x=>{const t2=byId(x.to);if(t2&&t2.kind==='task')finish(t2,lat+extra,fromIsr&&d?'Tmr Svc → '+to.name:to.name);});}
      else if(k==='start'&&d){const extra=add0+res.R[d.id]+(+to.p.T)+res.R[d.id];S.edges.filter(x=>x.from===to.id).forEach(x=>{const t2=byId(x.to);if(t2&&t2.kind==='task')finish(t2,lat+extra,to.name+' (expira)');});}
    });}
  isrs.forEach(i=>walk(i,res.R[i.id],[i.name],0,i));
  res.chains.forEach(c=>{const E=+c.isr.p.E;c.E=E;c.ok=!(E>0)||c.L<=E+1e-9;if(!c.ok)issue('fail','Latencia extremo a extremo: '+c.path.join(' → '),fms(c.L)+' supera el plazo de '+fms(E)+' declarado en '+c.isr.name+'.',[c.isr.id,c.task.id]);});
  // resumen arriba
  if(res.U>1)res.issues.unshift({st:'fail',title:'Sobrecarga: U = '+(res.U*100).toFixed(1)+' %',text:'La demanda de CPU supera el 100 %. Ningún orden de prioridades lo hace planificable.',ids:[]});
  res.issues.unshift(fails.length?{st:'fail',title:fails.length+' tarea(s) pueden perder su plazo',text:fails.map(r=>r.t.name+': R '+fms(r.R)+' > D '+fms(r.D)+(r.B?' (bloqueo '+fms(r.B)+', '+r.why+')':'')).join(' · '),ids:fails.map(r=>r.t.id)}:{st:'ok',title:'Tareas planificables en el peor caso',text:'Todas cumplen R ≤ D con el análisis de tiempo de respuesta.',ids:[]});
  fails.forEach(r=>res.bad.add(r.t.id));
  return res;
}

/* ---------- pasos dentro de la tarea ---------- */
const r6=v=>Math.round(v*1e6)/1e6;
const OUTK=['notify','send','give','setbits','write','start'];
const lockEdges=t=>S.edges.filter(e=>e.from===t.id&&kindOf(e)==='lock');
const outEdges=t=>S.edges.filter(e=>e.from===t.id&&OUTK.includes(kindOf(e)));
function derivedSteps(t){
  const L=lockEdges(t),cs=L.reduce((s,e)=>s+(+e.cs||0),0),rest=Math.max(0,(+t.p.C||0)-cs),st=[{k:'wait'}];
  L.forEach(e=>st.push({k:'lock',m:e.to},{k:'run',C:r6(+e.cs||0)},{k:'unlock',m:e.to}));
  if(rest>0||!L.length)st.push({k:'run',C:r6(rest)});
  outEdges(t).forEach(e=>st.push({k:'out',e:e.id}));
  return st;}
const stepsOf=t=>t.p.steps||derivedSteps(t);
function modelOf(t){
  const steps=stepsOf(t),held=[],cs={},open={},nests=[],badUnlock=[],blockingHeld=[];let C=0;
  steps.forEach((s,i)=>{
    if(s.k==='run'){C+=+s.C||0;held.forEach(m=>open[m]+=+s.C||0);}
    else if(s.k==='lock'){held.forEach(h=>nests.push([h,s.m,i]));held.push(s.m);open[s.m]=0;}
    else if(s.k==='unlock'){const j=held.lastIndexOf(s.m);if(j<0){badUnlock.push(s.m);return;}held.splice(j,1);cs[s.m]=Math.max(cs[s.m]||0,open[s.m]);}
    else if(s.k==='out'&&held.length){const e=S.edges.find(x=>x.id===s.e);if(e&&['send','write'].includes(kindOf(e)))blockingHeld.push({e,held:held.slice()});}
  });
  return {steps,C:r6(C),cs,nests,unmatched:held.slice(),badUnlock,blockingHeld};}
function syncSteps(t){
  if(!t.p.steps)return;
  const outs_=outEdges(t),lockM=new Set(lockEdges(t).map(e=>e.to));
  let s2=t.p.steps.filter(x=>x.k!=='wait').filter(x=>x.k!=='out'||outs_.some(e=>e.id===x.e)).filter(x=>!(x.k==='lock'||x.k==='unlock')||lockM.has(x.m));
  lockEdges(t).forEach(e=>{if(!s2.some(x=>x.k==='lock'&&x.m===e.to)){let i=s2.findIndex(x=>x.k==='out');if(i<0)i=s2.length;s2.splice(i,0,{k:'lock',m:e.to},{k:'run',C:r6(+e.cs||1)},{k:'unlock',m:e.to});}});
  outs_.forEach(e=>{if(!s2.some(x=>x.k==='out'&&x.e===e.id))s2.push({k:'out',e:e.id});});
  t.p.steps=[{k:'wait'}].concat(s2);
  const m=modelOf(t);t.p.C=m.C;lockEdges(t).forEach(e=>{e.cs=r6(m.cs[e.to]||0);});}
function stepLabel(t,s){
  if(s.k==='wait'){const a=ins(t);return actLabel(t)==='periodic'?'Esperar el periodo ('+fms(+t.p.T)+', vTaskDelayUntil)':'Esperar activación: '+(a.length>1?'cualquiera de ':'')+a.map(x=>x.n.name).join(', ');}
  if(s.k==='run')return 'Cálculo · '+fms(+s.C||0);
  if(s.k==='lock'||s.k==='unlock'){const m=byId(s.m);return (s.k==='lock'?'Tomar ':'Liberar ')+(m?m.name:'?');}
  if(s.k==='print')return 'Mensaje: '+(s.text||'');
  if(s.k==='out'){const e=S.edges.find(x=>x.id===s.e),b=e&&byId(e.to);return e&&b?EK[kindOf(e)].label+' → '+b.name:'?';}
  return s.k;}

/* ---------- simulación del diseño ---------- */
function simulateDesign(opt){
  opt=Object.assign({durMs:0,exec:'var',seed:1},opt||{});
  S.nodes.filter(n=>n.kind==='task'&&n.p.steps).forEach(syncSteps);
  const US=1000,DT=5,rnd=mulberry32(opt.seed||1),q5=v=>Math.max(0,Math.round(v/DT)*DT);
  const tasksN=S.nodes.filter(n=>n.kind==='task'&&!n.p.daemon),isrN=S.nodes.filter(n=>n.kind==='isr'),dN=daemon();
  let dur=+opt.durMs;
  if(!(dur>0)){let m=0;tasksN.forEach(t=>{if(actLabel(t)==='periodic')m=Math.max(m,+t.p.T);});isrN.forEach(i=>m=Math.max(m,+i.p.T*(1+(+i.p.J||0)/100)));S.nodes.filter(n=>n.kind==='timer').forEach(x=>m=Math.max(m,+x.p.T));dur=Math.min(3000,Math.max(500,m*20));}
  const END=Math.round(dur*US),TICK=Math.max(DT,q5(+S.cfg.tick*US));
  const ctx=[],ev=[],push=(t,type,c,detail,x)=>{const o={t,type,ctx:c,detail:detail||''};if(x)Object.assign(o,x);ev.push(o);};
  // ISR
  const tickN=isrN.find(isTick);
  const ICOL=['#BC8CFF','#D2A8FF','#A371F7','#F778BA'],TCOL=['#F85149','#E3B341','#58A6FF','#3FB950','#DB61A2','#F0883E','#A371F7','#56D4DD'];let ic=0;
  const tOrder=tasksN.slice().sort((a,b)=>b.p.prio-a.p.prio);
  const isrs=isrN.map(n=>{ctx.push({id:n.id,name:n.name,type:'isr',prio:1000-(+n.p.nvic||0),color:ICOL[ic++%ICOL.length]});
    return {n,id:n.id,C:Math.max(DT,q5(+n.p.C*US)),T:+n.p.T*US,J:(+n.p.J||0)/100,urg:+n.p.nvic,yld:!!n.p.yield||ZEP(),tick:n===tickN,E:+n.p.E||0,next:n===tickN?0:Math.round(rnd()*(+n.p.T*US)),outs:S.edges.filter(e=>e.from===n.id&&kindOf(e)&&kindOf(e)!=='use')};});
  // tareas
  const mkTask=(n,daemonT)=>{ctx.push({id:n.id,name:n.name,type:'task',prio:+n.p.prio,color:daemonT?'#79C0FF':TCOL[tOrder.indexOf(n)%TCOL.length]});
    const a=daemonT?[]:ins(n);
    return {n,id:n.id,name:n.name,base:+n.p.prio,eff:+n.p.prio,steps:daemonT?null:stepsOf(n),pc:0,remain:-1,state:'ready',deferred:false,
      notif:[],count:a.some(x=>kindOf(x.e)==='notify'&&x.e.mode==='count'),periodic:!daemonT&&actLabel(n)==='periodic',P:+n.p.T*US,lastWake:0,first:true,
      srcs:a.filter(x=>['recv','take','waitbits','read'].includes(kindOf(x.e))).map(x=>x.n.id),job:null,pend:null,waiting:false,daemon:!!daemonT,work:null};};
  const tasks=tasksN.map(n=>mkTask(n,false));const dmn=dN?mkTask(dN,true):null;if(dmn)tasks.push(dmn);
  const TK={};tasks.forEach(k=>TK[k.id]=k);
  ctx.push({id:'idle',name:'Idle',type:'idle',prio:0,color:'#6E7681'});
  // objetos
  const OBJS={},dq=[];
  S.nodes.forEach(n=>{const o={n,id:n.id,name:n.name,tok:[]};
    if(n.kind==='queue')Object.assign(o,{cap:Math.max(1,+n.p.len||1),sendW:[]});
    else if(n.kind==='sem')Object.assign(o,{max:n.p.type==='counting'?Math.max(1,+n.p.max||1):1});
    else if(n.kind==='evgroup')Object.assign(o,{});
    else if(n.kind==='sbuf')Object.assign(o,{bytes:0,size:+n.p.size||64,thr:Math.max(1,trig(n)*(+n.p.chunk||1)),chunk:+n.p.chunk||1,thrAt:0});
    else if(n.kind==='mutex')Object.assign(o,{owner:null,waiters:[],inh:n.p.type==='mutex',rc:0,rec:ZEP()&&n.p.type==='mutex'});
    else if(n.kind==='timer')Object.assign(o,{T:+n.p.T*US,auto:!!n.p.auto,active:!!n.p.auto,exp:+n.p.T*US});
    else return;OBJS[n.id]=o;});
  const level=(t,o,c)=>{if(o.n.kind==='queue')push(t,'DATA',c,'Cola '+o.name,{ch:'Cola '+o.name,v:o.tok.length});else if(o.n.kind==='sbuf')push(t,'DATA',c,'Buffer '+o.name,{ch:'Buffer '+o.name+' (B)',v:o.bytes});};
  const rules=isrs.filter(i=>i.E>0&&i.outs.length).map(i=>({kind:'marker',id:i.n.name,maxUs:i.E*US,label:'Respuesta a '+i.n.name+' en menos de '+fms(i.E)}));
  let cur=null,isr=null,tickNow=false;const pending=[];
  tasks.forEach(k=>push(0,'READY',k.id));
  // despertar
  function wake(k,t,fromIsr){if(k.state!=='blocked')return;k.state='ready';k.waiting=false;k.deferred=!!(fromIsr&&!fromIsr.yld);push(t,'READY',k.id);}
  function wakeWaiting(srcId,t,fromIsr){tasks.forEach(k=>{if(k.waiting&&k.srcs.includes(srcId))wake(k,t,fromIsr);});}
  // efectos de una señal (desde ISR o tarea); devuelve false si la tarea debe bloquearse
  function signal(e,t,c,tok,fromIsr,sender){const k=kindOf(e),o=OBJS[e.to],tg=TK[e.to];
    if(k==='notify'){push(t,'NOTIFY',c,'→ '+tg.name);tg.notif.push(tok);if(tg.waiting)wake(tg,t,fromIsr);return true;}
    if(k==='send'){if(o.tok.length>=o.cap){if(fromIsr){push(t,'PRINT',c,'cola '+o.name+' llena: dato descartado');return true;}o.sendW.push(sender);return false;}
      o.tok.push(tok);push(t,'Q_SEND',c,o.name+' ('+o.tok.length+'/'+o.cap+')');level(t,o,c);wakeWaiting(o.id,t,fromIsr);return true;}
    if(k==='give'){if(o.tok.length>=o.max){push(t,'PRINT',c,'semáforo '+o.name+' ya estaba dado: evento perdido');return true;}
      o.tok.push(tok);push(t,'GIVE',c,o.name);wakeWaiting(o.id,t,fromIsr);return true;}
    if(k==='setbits'){if(fromIsr&&dmn){dq.push({type:'bits',o,tok,bits:e.bits||'0x01'});push(t,'NOTIFY',c,'→ Tmr Svc ('+o.name+')');if(dmn.waiting)wake(dmn,t,fromIsr);return true;}
      o.tok.push(tok);push(t,'NOTIFY',c,'bits '+(e.bits||'0x01')+' → '+o.name);wakeWaiting(o.id,t,fromIsr);return true;}
    if(k==='write'){if(o.bytes+o.chunk>o.size){push(t,'PRINT',c,'buffer '+o.name+' lleno: bytes descartados');return true;}
      o.bytes+=o.chunk;o.tok.push(tok);level(t,o,c);if(o.bytes>=o.thr&&o.bytes-o.chunk<o.thr)o.thrAt=t;if(o.bytes>=o.thr)wakeWaiting(o.id,t,fromIsr);return true;}
    if(k==='start'){o.active=true;o.exp=t+o.T;push(t,'NOTIFY',c,'arranca '+o.name);return true;}
    return true;}
  // consumir una activación
  function consume(k,t){
    let got=null;
    if(k.notif.length){const toks=k.count?[k.notif.shift()]:k.notif.splice(0);got={src:'notificación',toks};}
    else for(const id of k.srcs){const o=OBJS[id];if(!o)continue;
      if(o.n.kind==='queue'&&o.tok.length){const tk=o.tok.shift();push(t,'Q_RECV',k.id,o.name+' ('+o.tok.length+'/'+o.cap+')');level(t,o,k.id);
        if(o.sendW.length){const w=o.sendW.shift();wake(w,t,null);}got={src:o.name,toks:[tk]};break;}
      if(o.n.kind==='sem'&&o.tok.length){got={src:o.name,toks:[o.tok.shift()]};break;}
      if(o.n.kind==='evgroup'&&o.tok.length){got={src:o.name,toks:o.tok.splice(0)};break;}
      if(o.n.kind==='sbuf'&&o.bytes>=o.thr){const toks=o.tok.splice(0);o.bytes=0;level(t,o,k.id);got={src:o.name,toks,rel:o.thrAt||t};break;}}
    if(!got)return false;
    const rel=got.rel!=null?got.rel:Math.min.apply(null,got.toks.map(x=>x.t0).concat([t]));
    k.pend={rel,src:got.src,toks:got.toks};return true;}
  // tarea periódica: al despertar vacía sin esperar todo lo que le llegó (xQueueReceive(…, 0) en bucle)
  function drain(k,t){k.notif.splice(0);for(const id of k.srcs){const o=OBJS[id];if(!o)continue;
    if(o.n.kind==='queue'&&o.tok.length){const n=o.tok.length;o.tok.splice(0);push(t,'Q_RECV',k.id,o.name+' ×'+n+' (0/'+o.cap+')');level(t,o,k.id);while(o.sendW.length)wake(o.sendW.shift(),t,null);}
    else if(o.n.kind==='sbuf'&&o.bytes){o.tok.splice(0);o.bytes=0;level(t,o,k.id);}
    else if((o.n.kind==='sem'||o.n.kind==='evgroup')&&o.tok.length)o.tok.splice(0);}}
  function startJob(k,t){const p=k.pend;k.pend=null;k.job={rel:p.rel,toks:p.toks};push(t,'ACT',k.id,p.src,{rel:p.rel});if(k.periodic&&k.srcs.length)drain(k,t);}
  function endJob(k,t){if(!k.job)return;push(t,'JOB',k.id,'fin de trabajo');
    const seen=new Set();k.job.toks.forEach(tk=>{if(tk.isr&&tk.isr.E>0&&!seen.has(tk.isr.id)){seen.add(tk.isr.id);push(t,'MARK_STOP',k.id,tk.isr.n.name,{mark:tk.isr.n.name});}});k.job=null;}
  function block(k,t,why){k.state='blocked';push(t,'BLOCK',k.id,why);}
  function newEff(k){let e=k.base;Object.values(OBJS).forEach(o=>{if(o.n.kind==='mutex'&&o.owner===k&&o.inh)o.waiters.forEach(w=>{if(w.eff>e)e=w.eff;});});return e;}
  function setEff(k,t,e){if(e===k.eff)return;const up=e>k.eff;k.eff=e;push(t,up?'INHERIT':'RESTORE',k.id,up?'prio '+k.base+' → '+e:'prio → '+e,{prio:e});}
  // ejecutar la tarea actual durante DT
  function exec(k,t){
    for(let g=0;g<48;g++){
      if(k.state!=='running')return;
      if(k.pend)startJob(k,t);
      if(k.daemon){
        if(!k.work){if(!dq.length){endJob(k,t);k.waiting=true;block(k,t,'esperando trabajo');return;}k.work=dq.shift();k.remain=Math.max(DT,q5(+k.n.p.C*US));k.job={rel:k.work.tok.t0,toks:[]};push(t,'ACT',k.id,k.work.type==='bits'?'bits '+k.work.o.name:'timer '+k.work.o.name,{rel:k.work.tok.t0});}
        k.remain-=DT;if(k.remain>0)return;
        const w=k.work;k.work=null;
        if(w.type==='bits'){w.o.tok.push({t0:t,isr:w.tok.isr});push(t,'NOTIFY',k.id,'bits '+w.bits+' → '+w.o.name);wakeWaiting(w.o.id,t,null);}
        else{S.edges.filter(e=>e.from===w.o.id&&kindOf(e)==='callback').forEach(e=>{const tg=TK[e.to];push(t,'NOTIFY',k.id,'→ '+tg.name);tg.notif.push({t0:t});if(tg.waiting)wake(tg,t,null);});}
        endJob(k,t);continue;}
      const s=k.steps[k.pc];
      if(s.k==='wait'){
        if(k.job)endJob(k,t);
        if(k.periodic){if(k.first){k.first=false;k.lastWake=0;}else k.lastWake+=k.P;
          if(k.lastWake>t){k.state='delayed';k.wake=k.lastWake;push(t,'DELAY',k.id,'hasta '+fms(k.lastWake/US));k.pend={rel:k.lastWake,src:'periodo',toks:[]};k.pc=1%k.steps.length;return;}
          k.pend={rel:k.lastWake,src:'periodo',toks:[]};k.pc=1%k.steps.length;continue;}
        if(consume(k,t)){k.pc=1%k.steps.length;continue;}
        k.waiting=true;block(k,t,'esperando activación');return;}
      if(s.k==='run'){if(k.remain<0){const c=(+s.C||0)*US*(opt.exec==='var'?0.6+0.4*rnd():1);k.remain=q5(c);if(k.remain<=0){k.remain=-1;k.pc=(k.pc+1)%k.steps.length;continue;}}
        k.remain-=DT;if(k.remain<=0){k.remain=-1;k.pc=(k.pc+1)%k.steps.length;}return;}
      if(s.k==='lock'){const m=OBJS[s.m];if(!m){k.pc=(k.pc+1)%k.steps.length;continue;}
        if(!m.owner){m.owner=k;m.rc=1;push(t,'TAKE',k.id,m.name);k.pc=(k.pc+1)%k.steps.length;continue;}
        if(m.rec&&m.owner===k){m.rc++;k.pc=(k.pc+1)%k.steps.length;continue;}
        m.waiters.push(k);block(k,t,'mutex '+m.name);if(m.inh)setEff(m.owner,t,newEff(m.owner));return;}
      if(s.k==='unlock'){const m=OBJS[s.m];k.pc=(k.pc+1)%k.steps.length;if(!m||m.owner!==k)continue;if(m.rec&&--m.rc>0)continue;
        m.owner=null;push(t,'GIVE',k.id,m.name);setEff(k,t,newEff(k));
        if(m.waiters.length){m.waiters.sort((a,b)=>b.eff-a.eff);const w=m.waiters.shift();m.owner=w;m.rc=1;push(t,'TAKE',w.id,m.name);w.pc=(w.pc+1)%w.steps.length;wake(w,t,null);if(m.inh)setEff(w,t,newEff(w));}
        continue;}
      if(s.k==='print'){push(t,'PRINT',k.id,s.text||'');k.pc=(k.pc+1)%k.steps.length;continue;}
      if(s.k==='out'){const e=S.edges.find(x=>x.id===s.e);if(!e){k.pc=(k.pc+1)%k.steps.length;continue;}
        const ok=signal(e,t,k.id,{t0:t},null,k);if(!ok){block(k,t,'cola '+OBJS[e.to].name+' llena');return;}k.pc=(k.pc+1)%k.steps.length;continue;}
      k.pc=(k.pc+1)%k.steps.length;}
  }
  function doTick(t){tickNow=true;
    tasks.forEach(k=>{if(k.state==='delayed'&&k.wake<=t){k.state='ready';push(t,'READY',k.id);}});
    Object.values(OBJS).forEach(o=>{if(o.n.kind==='timer'&&o.active&&o.exp<=t){if(dmn){dq.push({type:'timer',o,tok:{t0:o.exp}});if(dmn.waiting)wake(dmn,t,null);}else S.edges.filter(e=>e.from===o.id&&kindOf(e)==='callback').forEach(e=>{const tg=TK[e.to];if(!tg)return;push(t,'NOTIFY',tickN?tickN.id:'idle','k_timer '+o.name+' → '+tg.name);tg.notif.push({t0:o.exp});if(tg.waiting)wake(tg,t,null);});if(o.auto)o.exp+=o.T;else o.active=false;}});}
  for(let t=0;t<END;t+=DT){
    if(!tickN&&t%TICK===0)doTick(t);
    for(const i of isrs)if(t>=i.next){pending.push(i);i.next+=Math.max(DT,Math.round(i.T*(1+i.J*rnd())));}
    if(!isr&&pending.length){pending.sort((a,b)=>a.urg-b.urg);const i=pending.shift();isr={i,remain:i.C};push(t,'ISR_ENTER',i.id,i.n.name);if(i.E>0&&i.outs.length)push(t,'MARK_START',i.id,i.n.name,{mark:i.n.name});}
    if(isr){isr.remain-=DT;if(isr.remain<=0){const te=t+DT,i=isr.i;push(te,'ISR_EXIT',i.id);isr=null;
        if(i.tick)doTick(te);i.outs.forEach(e=>signal(e,te,i.id,{t0:te,isr:i},i,null));}
      continue;}
    let best=null;
    for(const k of tasks){if(k.state!=='ready'&&k.state!=='running')continue;
      if(k.deferred&&!tickNow&&(cur==='idle'||(cur&&cur.state==='running'&&cur!==k)))continue;
      if(!best||k.eff>best.eff)best=k;}
    if(best&&cur&&cur!=='idle'&&cur.state==='running'&&cur.eff===best.eff){
      best=cur;
      if(tickNow){const same=tasks.filter(k=>k!==cur&&k.state==='ready'&&k.eff===cur.eff);if(same.length)best=same[0];}}
    const nb=best||'idle';
    if(nb!==cur){
      if(cur&&cur!=='idle'&&cur.state==='running'){cur.state='ready';push(t,'READY',cur.id);if(nb!=='idle'){tasks.splice(tasks.indexOf(cur),1);tasks.push(cur);}}
      else if(cur==='idle')push(t,'READY','idle');
      cur=nb;
      if(nb!=='idle'){nb.state='running';nb.deferred=false;push(t,'RUN',nb.id,'',{prio:nb.eff});}else push(t,'RUN','idle','',{prio:0});}
    else if(nb!=='idle'&&nb.state!=='running'){nb.state='running';nb.deferred=false;push(t,'RUN',nb.id,'',{prio:nb.eff});}
    tickNow=false;
    if(cur!=='idle')exec(cur,t);
  }
  return {format:'classbots-trace',version:1,meta:{name:opt.name||'Simulación del diseño',source:'simulación del diseño ('+(opt.exec==='var'?'ejecución variable 60–100 % del WCET':'ejecución = WCET')+', semilla '+(opt.seed||1)+')',duration:END,unit:'us',rules},contexts:ctx,events:ev};
}

function genFreeRTOS(){
  const T=S.nodes.filter(n=>n.kind==='task'&&!n.p.daemon).sort((a,b)=>b.p.prio-a.p.prio),I=S.nodes.filter(n=>n.kind==='isr'),O=k=>S.nodes.filter(n=>n.kind===k);
  const o=['/* Generado desde el diagrama de diseño. Completa la lógica marcada con TODO. */'];
  {const b=BRD();if(b.zephyr)o.push('/* Placa: '+b.label+'. Este es el código FreeRTOS del diseño; el port de la placa ('+(b.port||'nrfx')+': reloj, GPIO,',' * interrupciones, FreeRTOSConfig del '+(b.core||'Cortex-M')+') queda fuera de este proyecto. Con Zephyr, RTOS Lab genera el proyecto completo',' * para '+b.zephyr+', con el overlay del circuito. */');}
  o.push('#include "FreeRTOS.h"','#include "task.h"','#include "queue.h"','#include "semphr.h"');
  if(O('evgroup').length)o.push('#include "event_groups.h"');if(O('sbuf').length)o.push('#include "stream_buffer.h"','#include "message_buffer.h"');if(O('timer').length)o.push('#include "timers.h"');
  o.push('');const d=daemon();
  if(d)o.push('/* FreeRTOSConfig.h: configUSE_TIMERS 1, configTIMER_TASK_PRIORITY '+d.p.prio+(O('evgroup').length?', INCLUDE_xTimerPendFunctionCall 1':'')+' */','');
  o.push('/* FreeRTOSConfig.h: configMAX_SYSCALL_INTERRUPT_PRIORITY con prioridad NVIC '+S.cfg.maxSys+' */','');
  O('queue').forEach(q=>o.push('static QueueHandle_t '+cid(q.name)+';   /* '+q.p.len+' x '+q.p.size+' B */'));
  O('sem').forEach(s=>o.push('static SemaphoreHandle_t '+cid(s.name)+';   /* señal '+(s.p.type==='counting'?'contador, máx '+s.p.max:'binaria')+' */'));
  O('mutex').forEach(m=>o.push('static SemaphoreHandle_t '+cid(m.name)+';   /* candado '+(m.p.type==='mutex'?'mutex con herencia':'semáforo binario, sin herencia')+' */'));
  O('evgroup').forEach(g=>o.push('static EventGroupHandle_t '+cid(g.name)+';'));
  O('sbuf').forEach(b=>o.push('static '+(b.p.type==='message'?'MessageBufferHandle_t':'StreamBufferHandle_t')+' '+cid(b.name)+';   /* '+b.p.size+' B */'));
  O('timer').forEach(t=>o.push('static TimerHandle_t '+cid(t.name)+';'));
  T.forEach(t=>o.push('static TaskHandle_t h'+cid(t.name)+';'));o.push('');
  O('timer').forEach(t=>{o.push('static void '+cid(t.name)+'_cb(TimerHandle_t xTimer)   /* corre en la daemon: no bloquear */','{','    (void)xTimer;');outs(t,'callback').forEach(x=>o.push('    xTaskNotifyGive(h'+cid(x.n.name)+');'));o.push('}','');});
  I.forEach(i=>{o.push('void '+cid(i.name)+'_IRQHandler(void)   /* NVIC '+i.p.nvic+' · WCET ≤ '+fms(+i.p.C)+' */','{','    BaseType_t woken = pdFALSE;','    /* TODO: limpiar la bandera de la interrupción'+(isrEvent(i)?' ('+isrEvent(i).type.label.split(' (')[0]+': '+isrEvent(i).ev.label+')':'')+' */');
    if(+i.p.nvic<+S.cfg.maxSys&&S.edges.some(e=>e.from===i.id&&kindOf(e)!=='use'))o.push('    #error "Esta ISR es más urgente que configMAX_SYSCALL_INTERRUPT_PRIORITY y no puede llamar al RTOS"');
    outs(i,'notify').forEach(x=>o.push('    vTaskNotifyGiveFromISR(h'+cid(x.n.name)+', &woken);'));
    outs(i,'send').forEach(x=>o.push('    { uint8_t dato['+(+x.n.p.size||1)+'] = {0}; /* TODO: llenar */ xQueueSendFromISR('+cid(x.n.name)+', dato, &woken); }'));
    outs(i,'give').forEach(x=>o.push('    xSemaphoreGiveFromISR('+cid(x.n.name)+', &woken);'));
    outs(i,'setbits').forEach(x=>o.push('    xEventGroupSetBitsFromISR('+cid(x.n.name)+', '+(x.e.bits||'0x01')+', &woken);   /* lo aplica la daemon */'));
    outs(i,'write').forEach(x=>o.push('    { uint8_t b['+(+x.n.p.chunk||1)+'] = {0}; /* TODO: leer el registro */ '+(x.n.p.type==='message'?'xMessageBufferSendFromISR':'xStreamBufferSendFromISR')+'('+cid(x.n.name)+', b, sizeof b, &woken); }'));
    outs(i,'start').forEach(x=>o.push('    xTimerStartFromISR('+cid(x.n.name)+', &woken);'));
    o.push(i.p.yield?'    portYIELD_FROM_ISR(woken);':'    /* sin portYIELD_FROM_ISR: la tarea despertada espera al siguiente tick */','}','');});
  T.forEach(t=>{const act=actLabel(t),src=ins(t);
    o.push('static void '+cid(t.name)+'(void *arg)   /* prio '+t.p.prio+' · T '+fms(TM[t.id])+' · D '+fms(+t.p.D||TM[t.id])+' · C ≤ '+fms(+t.p.C)+' */','{','    (void)arg;');
    if(act==='periodic')o.push('    TickType_t ultimo = xTaskGetTickCount();');
    o.push('    for (;;) {');
    if(act==='periodic'){o.push('        vTaskDelayUntil(&ultimo, pdMS_TO_TICKS('+t.p.T+'));');
      src.forEach(x=>{const k=kindOf(x.e),nm=cid(x.n.name);
        if(k==='recv')o.push('        { uint8_t dato['+(+x.n.p.size||1)+'];','          while (xQueueReceive('+nm+', dato, 0) == pdPASS) { /* TODO: acumular el dato */ } }');
        if(k==='read')o.push('        { uint8_t buf['+(x.n.p.size||64)+'];','          size_t n = '+(x.n.p.type==='message'?'xMessageBufferReceive':'xStreamBufferReceive')+'('+nm+', buf, sizeof buf, 0); (void)n; }');
        if(k==='take')o.push('        while (xSemaphoreTake('+nm+', 0) == pdPASS) { /* TODO: atender el evento */ }');
        if(k==='notify'||k==='callback')o.push('        (void)ulTaskNotifyTake(pdTRUE, 0);   /* sin espera: la tarea es periódica */');
        if(k==='waitbits')o.push('        (void)xEventGroupWaitBits('+nm+', 0x01, pdTRUE, pdFALSE, 0);');});}
    else{const x=src[0],k=kindOf(x.e),nm=cid(x.n.name);
      if(k==='notify'||k==='callback')o.push('        ulTaskNotifyTake('+((x.e.mode||'binary')==='count'?'pdFALSE':'pdTRUE')+', portMAX_DELAY);');
      if(k==='recv')o.push('        uint8_t dato['+(+x.n.p.size||1)+'];','        xQueueReceive('+nm+', dato, portMAX_DELAY);');
      if(k==='take')o.push('        xSemaphoreTake('+nm+', portMAX_DELAY);');
      if(k==='waitbits'){const bits=S.edges.filter(e=>e.to===x.n.id&&e.bits).map(e=>e.bits).join(' | ')||'0x01';o.push('        EventBits_t bits = xEventGroupWaitBits('+nm+', '+bits+', pdTRUE, pdFALSE, portMAX_DELAY);','        (void)bits;');}
      if(k==='read')o.push('        uint8_t buf['+(x.n.p.size||64)+'];','        size_t n = '+(x.n.p.type==='message'?'xMessageBufferReceive':'xStreamBufferReceive')+'('+nm+', buf, sizeof buf, portMAX_DELAY);','        (void)n;');
      const allN=src.every(y=>['notify','callback'].includes(kindOf(y.e)));if(src.length>1&&allN)o.push('        /* activada por '+src.map(y=>y.n.name).join(', ')+': todas son notificaciones a la misma tarea */');
      if(src.length>1&&!allN)o.push('        /* TODO: esta tarea tiene '+src.length+' fuentes de activación; combínalas con un grupo de eventos o una sola cola */');}
    let dep=0;const ind=()=>'        '+'    '.repeat(dep);
    stepsOf(t).slice(1).forEach(st=>{
      if(st.k==='run')o.push(ind()+'/* TODO: trabajo, ≤ '+fms(+st.C||0)+' */');
      else if(st.k==='lock'){const m=byId(st.m);o.push(ind()+'xSemaphoreTake('+cid(m?m.name:'?')+', portMAX_DELAY);');dep++;}
      else if(st.k==='unlock'){const m=byId(st.m);dep=Math.max(0,dep-1);o.push(ind()+'xSemaphoreGive('+cid(m?m.name:'?')+');');}
      else if(st.k==='print')o.push(ind()+'printf("'+String(st.text||'').replace(/["\\]/g,'\\$&')+'\\n");');
      else if(st.k==='out'){const e=S.edges.find(x=>x.id===st.e);if(!e)return;const n2=byId(e.to),k=kindOf(e),nm=cid(n2.name);
        if(k==='send')o.push(ind()+'{ uint8_t salida['+(+n2.p.size||1)+'] = {0}; /* TODO: llenar */ xQueueSend('+nm+', salida, portMAX_DELAY); }');
        if(k==='give')o.push(ind()+'xSemaphoreGive('+nm+');');
        if(k==='setbits')o.push(ind()+'xEventGroupSetBits('+nm+', '+(e.bits||'0x01')+');');
        if(k==='write')o.push(ind()+'{ uint8_t b['+(+n2.p.chunk||1)+'] = {0}; '+(n2.p.type==='message'?'xMessageBufferSend':'xStreamBufferSend')+'('+nm+', b, sizeof b, portMAX_DELAY); }');
        if(k==='start')o.push(ind()+'xTimerStart('+nm+', 0);');
        if(k==='notify')o.push(ind()+'xTaskNotifyGive(h'+nm+');');}});
    o.push('    }','}','');});
  o.push('int main(void)','{','    /* TODO: inicializar reloj y periféricos */');
  I.forEach(i=>o.push('    NVIC_SetPriority('+cid(i.name)+'_IRQn, '+i.p.nvic+');'));
  O('queue').forEach(q=>o.push('    '+cid(q.name)+' = xQueueCreate('+q.p.len+', '+q.p.size+');'));
  O('sem').forEach(s=>o.push('    '+cid(s.name)+' = '+(s.p.type==='counting'?'xSemaphoreCreateCounting('+s.p.max+', 0);':'xSemaphoreCreateBinary();')));
  O('mutex').forEach(m=>{if(m.p.type==='mutex')o.push('    '+cid(m.name)+' = xSemaphoreCreateMutex();');else o.push('    '+cid(m.name)+' = xSemaphoreCreateBinary();','    xSemaphoreGive('+cid(m.name)+');   /* candado sin herencia: riesgo de inversión */');});
  O('evgroup').forEach(g=>o.push('    '+cid(g.name)+' = xEventGroupCreate();'));
  O('sbuf').forEach(b=>o.push('    '+cid(b.name)+' = '+(b.p.type==='message'?'xMessageBufferCreate('+b.p.size+');':'xStreamBufferCreate('+b.p.size+', '+((b.p.trigger||1)*(b.p.chunk||1))+');')));
  O('timer').forEach(t=>o.push('    '+cid(t.name)+' = xTimerCreate("'+t.name+'", pdMS_TO_TICKS('+t.p.T+'), '+(t.p.auto?'pdTRUE':'pdFALSE')+', NULL, '+cid(t.name)+'_cb);'+(t.p.auto?'\n    xTimerStart('+cid(t.name)+', 0);':'')));
  T.forEach(t=>o.push('    xTaskCreate('+cid(t.name)+', "'+t.name+'", '+(t.p.stack||256)+', NULL, '+t.p.prio+', &h'+cid(t.name)+');'));
  o.push('    vTaskStartScheduler();','    for (;;) {}','}');
  return o.join('\n');
}

/* ---------- Zephyr: generador de código ---------- */
function genZephyr(){
  const T=S.nodes.filter(n=>n.kind==='task'&&!n.p.daemon).sort((a,b)=>b.p.prio-a.p.prio),I=S.nodes.filter(n=>n.kind==='isr'),O=k=>S.nodes.filter(n=>n.kind===k);
  const Pmax=T.reduce((m,t)=>Math.max(m,+t.p.prio),0),zp=t=>Pmax-(+t.p.prio);
  const notified=T.filter(t=>ins(t).some(x=>['notify','callback'].includes(kindOf(x.e))));
  const nsem=t=>'notif_'+cid(t.name),isCount=t=>ins(t).some(x=>kindOf(x.e)==='notify'&&x.e.mode==='count');
  const lockFn=(m,take)=>m&&m.p.type==='mutex'?(take?'k_mutex_lock(&'+cid(m.name)+', K_FOREVER);':'k_mutex_unlock(&'+cid(m.name)+');'):(take?'k_sem_take(&'+cid(m?m.name:'x')+', K_FOREVER);':'k_sem_give(&'+cid(m?m.name:'x')+');');
  const tstart=t=>'k_timer_start(&'+cid(t.name)+', K_MSEC('+t.p.T+'), '+(t.p.auto?'K_MSEC('+t.p.T+')':'K_NO_WAIT')+');';
  const DT=DKDT(),BD=DT?DT.bind:{},gpioIn=i=>BD[i.id]&&BD[i.id].kind==='input'&&BD[i.id].spec,gpioOut=t=>BD[t.id]&&BD[t.id].kind==='output'&&BD[t.id].spec;
  const o=['/* Generado desde el diagrama de diseño · Zephyr RTOS (≥ 4.1). Completa la lógica marcada con TODO. */'];
  if(DT)o.push('/* Placa: '+DT.label+' · west build -b '+DT.board+(DT.overlay?' (con app.overlay: el circuito cambia el devicetree)':'')+' */');
  o.push('#include <zephyr/kernel.h>','#include <zephyr/irq.h>','#include <zephyr/sys/printk.h>');
  if(DT&&(I.some(gpioIn)||T.some(gpioOut)))o.push('#include <zephyr/drivers/gpio.h>');
  if(DT&&Object.values(BD).some(b=>b.kind==='i2c'))o.push('#include <zephyr/device.h>');
  o.push('');
  const conf=['CONFIG_MULTITHREADING=y'];if(O('evgroup').length)conf.push('CONFIG_EVENTS=y');if(I.some(i=>i.p.zli))conf.push('CONFIG_ZERO_LATENCY_IRQS=y');
  o.push('/* prj.conf: '+conf.join(' · ')+' */','/* Prioridades: en Zephyr un número MENOR es más urgente. Prioridad p del diagrama → K_PRIO_PREEMPT('+Pmax+' − p). */','/* Zephyr re-planifica al salir de cada ISR: no existe portYIELD_FROM_ISR. Los callbacks de k_timer corren en contexto de ISR. */','');
  I.forEach((i,ix)=>{if(!gpioIn(i))o.push('#ifndef '+cid(i.name)+'_IRQn','#define '+cid(i.name)+'_IRQn '+ix+'   /* TODO: número de IRQ del SoC (devicetree) */','#endif');});if(I.some(i=>!gpioIn(i)))o.push('');
  if(DT){/* pines del circuito por su alias del devicetree (los de la placa: sw0–sw3, led0–led3; los externos, del overlay) */
    let any=false;I.filter(gpioIn).forEach(i=>{const b=BD[i.id];o.push('static const struct gpio_dt_spec '+cid(i.name)+'_pin = GPIO_DT_SPEC_GET('+b.spec+', gpios);   /* '+b.part+' · '+b.pin+(b.onboard?' (de la placa)':'')+' */','static struct gpio_callback '+cid(i.name)+'_cb;');any=true;});
    T.filter(gpioOut).forEach(t=>{const b=BD[t.id];o.push('static const struct gpio_dt_spec '+cid(t.name)+'_led = GPIO_DT_SPEC_GET('+b.spec+', gpios);   /* '+b.part+' · '+b.pin+(b.onboard?' (de la placa'+(b.activeLevel==='high'?', activo en alto':', activo en bajo')+')':'')+' */');any=true;});
    S.nodes.filter(n=>n.kind==='periph'&&BD[n.id]&&BD[n.id].kind==='i2c').forEach(n=>{const b=BD[n.id];o.push('static const struct device *const '+cid(n.name)+'_dev = DEVICE_DT_GET(DT_NODELABEL('+(b.node||b.bus)+'));   /* '+(b.part?b.part+(b.addr?' en '+b.addr:'')+' · ':'')+b.bus+' */');any=true;});
    if(any)o.push('');}
  O('queue').forEach(q=>o.push('K_MSGQ_DEFINE('+cid(q.name)+', '+q.p.size+', '+q.p.len+', 4);   /* '+q.p.len+' × '+q.p.size+' B */'));
  O('sem').forEach(x=>o.push('K_SEM_DEFINE('+cid(x.name)+', 0, '+(x.p.type==='counting'?x.p.max:1)+');   /* señal '+(x.p.type==='counting'?'contador, máx '+x.p.max:'binaria')+' */'));
  O('mutex').forEach(m=>o.push(m.p.type==='mutex'?'K_MUTEX_DEFINE('+cid(m.name)+');   /* con herencia de prioridad; recursivo */':'K_SEM_DEFINE('+cid(m.name)+', 1, 1);   /* candado con k_sem: SIN herencia, riesgo de inversión */'));
  O('evgroup').forEach(g=>o.push('K_EVENT_DEFINE('+cid(g.name)+');'));
  O('sbuf').forEach(b=>o.push('K_PIPE_DEFINE('+cid(b.name)+', '+b.p.size+', 4);   /* '+b.p.size+' B'+(trig(b)!==+b.p.trigger?'':'')+' */'));
  notified.forEach(t=>o.push('K_SEM_DEFINE('+nsem(t)+', 0, '+(isCount(t)?'K_SEM_MAX_LIMIT':'1')+');   /* notificación a '+t.name+' ('+(isCount(t)?'contador':'binaria: repetidas cuentan como una')+') */'));
  if(O('timer').length){o.push('');O('timer').forEach(t=>o.push('static void '+cid(t.name)+'_expiry(struct k_timer *timer);','K_TIMER_DEFINE('+cid(t.name)+', '+cid(t.name)+'_expiry, NULL);'));}
  o.push('');
  O('timer').forEach(t=>{o.push('static void '+cid(t.name)+'_expiry(struct k_timer *timer)   /* contexto de ISR: no bloquear */','{','    ARG_UNUSED(timer);');outs(t,'callback').forEach(x=>o.push('    k_sem_give(&'+nsem(x.n)+');'));o.push('}','');});
  I.forEach(i=>{if(gpioIn(i)){const b=BD[i.id];o.push('static void '+cid(i.name)+'_isr(const struct device *dev, struct gpio_callback *cb, uint32_t pins)   /* '+b.part+' · '+b.pin+' · flanco '+(b.activeLevel==='low'?'de bajada':'de subida')+' · WCET ≤ '+fms(+i.p.C)+' */','{','    ARG_UNUSED(dev); ARG_UNUSED(cb); ARG_UNUSED(pins);');}
    else o.push('static void '+cid(i.name)+'_isr(const void *arg)   /* prioridad IRQ '+i.p.nvic+' · WCET ≤ '+fms(+i.p.C)+(i.p.zli?' · latencia cero':'')+' */','{','    ARG_UNUSED(arg);','    /* TODO: limpiar la bandera de la interrupción'+(isrEvent(i)?' ('+isrEvent(i).type.label.split(' (')[0]+': '+isrEvent(i).ev.label+')':'')+' */');
    if(i.p.zli&&S.edges.some(e=>e.from===i.id&&kindOf(e)!=='use'))o.push('    #error "Una IRQ de latencia cero no puede llamar al kernel"');
    outs(i,'notify').forEach(x=>o.push('    k_sem_give(&'+nsem(x.n)+');'));
    outs(i,'send').forEach(x=>o.push('    { uint8_t dato['+(+x.n.p.size||1)+'] = {0}; /* TODO: llenar */ (void)k_msgq_put(&'+cid(x.n.name)+', dato, K_NO_WAIT); }   /* llena: el dato se pierde */'));
    outs(i,'give').forEach(x=>o.push('    k_sem_give(&'+cid(x.n.name)+');'));
    outs(i,'setbits').forEach(x=>o.push('    k_event_post(&'+cid(x.n.name)+', '+(x.e.bits||'0x01')+');   /* directo, sin tarea daemon */'));
    outs(i,'write').forEach(x=>o.push('    { uint8_t b['+(+x.n.p.chunk||1)+'] = {0}; /* TODO: leer el registro */ (void)k_pipe_write(&'+cid(x.n.name)+', b, sizeof b, K_NO_WAIT); }'));
    outs(i,'start').forEach(x=>o.push('    '+tstart(x.n)));
    o.push('}','');});
  T.forEach(t=>{const act=actLabel(t),src=ins(t);
    o.push('static void '+cid(t.name)+'(void *p1, void *p2, void *p3)   /* prio '+t.p.prio+' → K_PRIO_PREEMPT('+zp(t)+') · T '+fms(TM[t.id])+' · D '+fms(+t.p.D||TM[t.id])+' · C ≤ '+fms(+t.p.C)+' */','{','    ARG_UNUSED(p1); ARG_UNUSED(p2); ARG_UNUSED(p3);');
    if(act==='periodic')o.push('    int64_t proximo = k_uptime_get();');
    o.push('    for (;;) {');
    if(act==='periodic'){o.push('        proximo += '+t.p.T+';','        k_sleep(K_TIMEOUT_ABS_MS(proximo));');
      src.forEach(x=>{const k=kindOf(x.e),nm=cid(x.n.name);
        if(k==='recv')o.push('        { uint8_t dato['+(+x.n.p.size||1)+'];','          while (k_msgq_get(&'+nm+', dato, K_NO_WAIT) == 0) { /* TODO: acumular el dato */ } }');
        if(k==='read')o.push('        { uint8_t buf['+(x.n.p.size||64)+'];','          int n = k_pipe_read(&'+nm+', buf, sizeof buf, K_NO_WAIT); (void)n; }');
        if(k==='take')o.push('        while (k_sem_take(&'+nm+', K_NO_WAIT) == 0) { /* TODO: atender el evento */ }');
        if(k==='notify'||k==='callback')o.push('        k_sem_reset(&'+nsem(t)+');   /* sin espera: la tarea es periódica */');
        if(k==='waitbits')o.push('        { uint32_t ev = k_event_wait(&'+nm+', 0x01, false, K_NO_WAIT); k_event_clear(&'+nm+', ev); }');});}
    else{const x=src[0],k=kindOf(x.e),nm=cid(x.n.name);
      if(k==='notify'||k==='callback')o.push('        k_sem_take(&'+nsem(t)+', K_FOREVER);');
      if(k==='recv')o.push('        uint8_t dato['+(+x.n.p.size||1)+'];','        k_msgq_get(&'+nm+', dato, K_FOREVER);');
      if(k==='take')o.push('        k_sem_take(&'+nm+', K_FOREVER);');
      if(k==='waitbits'){const bits=S.edges.filter(e=>e.to===x.n.id&&e.bits).map(e=>e.bits).join(' | ')||'0x01';o.push('        uint32_t ev = k_event_wait(&'+nm+', '+bits+', false, K_FOREVER);','        k_event_clear(&'+nm+', ev);   /* consumir los bits, como pdTRUE en FreeRTOS */');}
      if(k==='read'){const tr=trig(x.n)*(+x.n.p.chunk||1);o.push('        uint8_t buf['+(x.n.p.size||64)+'];','        /* con K_FOREVER, k_pipe_read espera TODOS los bytes pedidos: pedir '+tr+' B es el nivel de disparo */','        int n = k_pipe_read(&'+nm+', buf, '+tr+', K_FOREVER);','        if (n > 0) { int m = k_pipe_read(&'+nm+', buf + n, sizeof buf - n, K_NO_WAIT); if (m > 0) n += m; }   /* lo que ya llegó */','        (void)n;');}
      const allN=src.every(y=>['notify','callback'].includes(kindOf(y.e)));if(src.length>1&&allN)o.push('        /* activada por '+src.map(y=>y.n.name).join(', ')+': todas dan el mismo k_sem */');
      if(src.length>1&&!allN)o.push('        /* TODO: esta tarea tiene '+src.length+' fuentes de activación; combínalas con k_poll o un k_event */');}
    if(gpioOut(t))o.push('        gpio_pin_set_dt(&'+cid(t.name)+'_led, 1);   /* '+BD[t.id].part+' encendido mientras trabaja */');
    let dep=0;const ind=()=>'        '+'    '.repeat(dep);
    stepsOf(t).slice(1).forEach(st=>{
      if(st.k==='run')o.push(ind()+'/* TODO: trabajo, ≤ '+fms(+st.C||0)+' */');
      else if(st.k==='lock'){o.push(ind()+lockFn(byId(st.m),true));dep++;}
      else if(st.k==='unlock'){dep=Math.max(0,dep-1);o.push(ind()+lockFn(byId(st.m),false));}
      else if(st.k==='print')o.push(ind()+'printk("'+String(st.text||'').replace(/["\\]/g,'\\$&')+'\\n");');
      else if(st.k==='out'){const e=S.edges.find(x=>x.id===st.e);if(!e)return;const n2=byId(e.to),k=kindOf(e),nm=cid(n2.name);
        if(k==='send')o.push(ind()+'{ uint8_t salida['+(+n2.p.size||1)+'] = {0}; /* TODO: llenar */ k_msgq_put(&'+nm+', salida, K_FOREVER); }');
        if(k==='give')o.push(ind()+'k_sem_give(&'+nm+');');
        if(k==='setbits')o.push(ind()+'k_event_post(&'+nm+', '+(e.bits||'0x01')+');');
        if(k==='write')o.push(ind()+'{ uint8_t b['+(+n2.p.chunk||1)+'] = {0}; k_pipe_write(&'+nm+', b, sizeof b, K_FOREVER); }');
        if(k==='start')o.push(ind()+tstart(n2));
        if(k==='notify')o.push(ind()+'k_sem_give(&'+nsem(n2)+');');}});
    if(gpioOut(t))o.push('        gpio_pin_set_dt(&'+cid(t.name)+'_led, 0);');
    o.push('    }','}','');});
  T.forEach(t=>o.push('K_THREAD_DEFINE(tid_'+cid(t.name)+', '+Math.max(1024,(+t.p.stack||256)*4)+', '+cid(t.name)+', NULL, NULL, NULL, K_PRIO_PREEMPT('+zp(t)+'), 0, 0);'));
  o.push('','int main(void)','{','    /* TODO: inicializar periféricos (drivers del devicetree) */');
  T.filter(gpioOut).forEach(t=>o.push('    gpio_pin_configure_dt(&'+cid(t.name)+'_led, GPIO_OUTPUT_INACTIVE);'));
  S.nodes.filter(n=>n.kind==='periph'&&BD[n.id]&&BD[n.id].kind==='i2c').forEach(n=>o.push('    if (!device_is_ready('+cid(n.name)+'_dev)) {','        printk("'+cid(n.name)+': el dispositivo I2C no está listo\\n");','    }'));
  I.forEach(i=>{if(gpioIn(i)){const nm=cid(i.name);o.push('    gpio_pin_configure_dt(&'+nm+'_pin, GPIO_INPUT);   /* el pull sale del devicetree */','    gpio_pin_interrupt_configure_dt(&'+nm+'_pin, GPIO_INT_EDGE_TO_ACTIVE);','    gpio_init_callback(&'+nm+'_cb, '+nm+'_isr, BIT('+nm+'_pin.pin));','    gpio_add_callback('+nm+'_pin.port, &'+nm+'_cb);');}
    else o.push('    IRQ_CONNECT('+cid(i.name)+'_IRQn, '+i.p.nvic+', '+cid(i.name)+'_isr, NULL, '+(i.p.zli?'IRQ_ZERO_LATENCY':'0')+');','    irq_enable('+cid(i.name)+'_IRQn);');});
  O('timer').filter(t=>t.p.auto).forEach(t=>o.push('    '+tstart(t)));
  o.push('    return 0;   /* los hilos K_THREAD_DEFINE ya están corriendo */','}');
  return o.join('\n');
}
function genCode(){return ZEP()?genZephyr():genFreeRTOS();}

/* ---------- Zephyr: importar (se traduce a llamadas equivalentes y se usa el mismo extractor) ---------- */
function zephyrToFreeRTOS(src){
  let c=src.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/.*$/gm,'');
  const synth=[],thr=[];let m;
  const zpr=x=>{x=x.trim();let k=x.match(/K_PRIO_PREEMPT\s*\(\s*(-?\d+)\s*\)/);if(k)return +k[1];k=x.match(/K_PRIO_COOP\s*\(\s*(\d+)\s*\)/);if(k)return +k[1]-16;k=x.match(/-?\d+/);return k?+k[0]:7;};
  let r=/K_THREAD_DEFINE\s*\(\s*(\w+)\s*,\s*([^,]+?)\s*,\s*(\w+)\s*,[^,]*,[^,]*,[^,]*,\s*((?:[^,()]|\([^()]*\))+?)\s*,/g;
  while((m=r.exec(c)))thr.push({fn:m[3],stack:Math.round((+((m[2].match(/\d+/)||[1024])[0]))/4),z:zpr(m[4])});
  r=/k_thread_create\s*\(\s*&?\s*\w+\s*,\s*\w+\s*,\s*([^,]+?)\s*,\s*(\w+)\s*,[^,]*,[^,]*,[^,]*,\s*((?:[^,()]|\([^()]*\))+?)\s*,/g;
  while((m=r.exec(c)))thr.push({fn:m[2],stack:Math.round((+((m[1].match(/\d+/)||[1024])[0]))/4),z:zpr(m[3])});
  const zmax=thr.reduce((a,t)=>Math.max(a,t.z),0);
  thr.forEach(t=>synth.push('xTaskCreate('+t.fn+', "'+t.fn+'", '+t.stack+', NULL, '+(zmax-t.z+1)+', &h_'+t.fn+');'));
  const lim={};r=/K_SEM_DEFINE\s*\(\s*(\w+)\s*,\s*([^,]+?)\s*,\s*([^)]+?)\s*\)\s*;/g;while((m=r.exec(c)))lim[m[1]]=/K_SEM_MAX_LIMIT/.test(m[3])?65535:+((m[3].match(/\d+/)||[1])[0]);
  const notifTo={};Object.keys(lim).forEach(s=>{const k=s.match(/^notif_(\w+)$/);if(k&&thr.some(t=>t.fn===k[1]))notifTo[s]=k[1];});
  Object.keys(lim).forEach(s=>{if(notifTo[s])return;synth.push(s+' = '+(lim[s]>1?'xSemaphoreCreateCounting('+lim[s]+', 0);':'xSemaphoreCreateBinary();'));});
  r=/K_MUTEX_DEFINE\s*\(\s*(\w+)\s*\)/g;while((m=r.exec(c)))synth.push(m[1]+' = xSemaphoreCreateMutex();');
  r=/K_MSGQ_DEFINE\s*\(\s*(\w+)\s*,\s*([^,]+?)\s*,\s*([^,]+?)\s*,/g;while((m=r.exec(c)))synth.push(m[1]+' = xQueueCreate('+m[3]+', '+m[2]+');');
  r=/K_EVENT_DEFINE\s*\(\s*(\w+)\s*\)/g;while((m=r.exec(c)))synth.push(m[1]+' = xEventGroupCreate();');
  r=/K_PIPE_DEFINE\s*\(\s*(\w+)\s*,\s*([^,]+?)\s*,/g;while((m=r.exec(c)))synth.push(m[1]+' = xStreamBufferCreate('+m[2]+', 1);');
  const per={};r=/k_timer_start\s*\(\s*&?\s*(\w+)\s*,\s*K_MSEC\s*\(\s*(\d+)\s*\)\s*,\s*(K_NO_WAIT|K_MSEC\s*\(\s*(\d+)\s*\))/g;while((m=r.exec(c)))per[m[1]]={T:+(m[4]||m[2]),auto:!!m[4]};
  r=/K_TIMER_DEFINE\s*\(\s*(\w+)\s*,\s*(\w+)\s*,/g;while((m=r.exec(c))){const p=per[m[1]]||{T:100,auto:true};synth.push(m[1]+' = xTimerCreate("'+m[1]+'", pdMS_TO_TICKS('+p.T+'), '+(p.auto?'pdTRUE':'pdFALSE')+', NULL, '+m[2]+');');}
  const isr={};r=/IRQ_CONNECT\s*\(\s*([^,]+?)\s*,\s*([^,]+?)\s*,\s*(\w+)\s*,/g;while((m=r.exec(c))){const base=m[3].replace(/_(isr|handler|irq)$/i,'');isr[m[3]]=base;synth.push('NVIC_SetPriority('+base+'_IRQn, '+((m[2].match(/\d+/)||[6])[0])+');');}
  Object.keys(isr).forEach(f=>{c=c.replace(new RegExp('\\b'+f+'\\b','g'),isr[f]+'_IRQHandler');c=c.replace(new RegExp('(void\\s+'+isr[f]+'_IRQHandler\\s*\\([^)]*\\)\\s*\\{)'),'$1 portYIELD_FROM_ISR(woken);');});
  // tareas periódicas
  c=c.replace(/(\w+)\s*\+=\s*(\d+)\s*;\s*k_sleep\s*\(\s*K_TIMEOUT_ABS_MS\s*\(\s*\1\s*\)\s*\)/g,'vTaskDelayUntil(&$1, pdMS_TO_TICKS($2))');
  c=c.replace(/k_msleep\s*\(\s*(\d+)\s*\)/g,'vTaskDelay(pdMS_TO_TICKS($1))').replace(/k_sleep\s*\(\s*K_MSEC\s*\(\s*(\d+)\s*\)\s*\)/g,'vTaskDelay(pdMS_TO_TICKS($1))');
  // notificaciones (k_sem por tarea)
  Object.keys(notifTo).forEach(s=>{c=c.replace(new RegExp('k_sem_give\\s*\\(\\s*&\\s*'+s+'\\s*\\)','g'),'xTaskNotifyGive(h_'+notifTo[s]+')');
    c=c.replace(new RegExp('k_sem_take\\s*\\(\\s*&\\s*'+s+'\\s*,[^)]*\\)','g'),'ulTaskNotifyTake('+(lim[s]>1?'pdFALSE':'pdTRUE')+', portMAX_DELAY)');c=c.replace(new RegExp('k_sem_reset\\s*\\(\\s*&\\s*'+s+'\\s*\\)','g'),'');});
  const map=[[/k_sem_give\s*\(\s*&\s*(\w+)\s*\)/g,'xSemaphoreGive($1)'],[/k_sem_take\s*\(\s*&\s*(\w+)\s*,/g,'xSemaphoreTake($1,'],[/k_mutex_lock\s*\(\s*&\s*(\w+)\s*,/g,'xSemaphoreTake($1,'],[/k_mutex_unlock\s*\(\s*&\s*(\w+)\s*\)/g,'xSemaphoreGive($1)'],
    [/k_msgq_put\s*\(\s*&\s*(\w+)\s*,/g,'xQueueSend($1,'],[/k_msgq_get\s*\(\s*&\s*(\w+)\s*,/g,'xQueueReceive($1,'],[/k_event_(?:post|set)\s*\(\s*&\s*(\w+)\s*,/g,'xEventGroupSetBits($1,'],[/k_event_wait(?:_all)?\s*\(\s*&\s*(\w+)\s*,/g,'xEventGroupWaitBits($1,'],
    [/k_event_clear\s*\([^;]*\)\s*;/g,''],[/k_pipe_write\s*\(\s*&\s*(\w+)\s*,/g,'xStreamBufferSend($1,'],[/k_pipe_read\s*\(\s*&\s*(\w+)\s*,/g,'xStreamBufferReceive($1,'],[/k_timer_start\s*\(\s*&\s*(\w+)\s*,[^;]*\)/g,'xTimerStart($1, 0)'],
    [/\bK_FOREVER\b/g,'portMAX_DELAY'],[/\bK_NO_WAIT\b/g,'0'],[/k_uptime_get\s*\(\s*\)/g,'xTaskGetTickCount()'],[/ARG_UNUSED\s*\([^)]*\)\s*;/g,''],[/\bprintk\b/g,'printf'],[/\birq_enable\s*\([^)]*\)\s*;/g,'']];
  map.forEach(([a,b])=>{c=c.replace(a,b);});
  return c+'\nvoid __diseno_zephyr(void) {\n'+synth.join('\n')+'\n}\n';
}
const isZephyrSrc=src=>/#include\s*<zephyr\/|K_THREAD_DEFINE|k_thread_create|K_MSGQ_DEFINE|K_SEM_DEFINE|k_msgq_put|k_sem_give/.test(src);

function parseC(src){
  if(isZephyrSrc(src)){const r=parseFreeRTOS(zephyrToFreeRTOS(src));r.rtos='zephyr';r.notes.unshift('Código Zephyr: se tradujo a primitivas equivalentes (k_sem por tarea = notificación, k_mutex = mutex con herencia, k_msgq = cola, k_event = grupo de eventos, k_pipe = buffer).');return r;}
  const r=parseFreeRTOS(src);r.rtos='freertos';return r;
}
function parseFreeRTOS(src){
  const code=src.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/.*$/gm,'');
  const funcs={};const re=/\b(?:static\s+)?void\s+(\w+)\s*\([^)]*\)\s*\{/g;let m;
  while((m=re.exec(code))){let i=re.lastIndex,d=1;while(i<code.length&&d>0){if(code[i]==='{')d++;else if(code[i]==='}')d--;i++;}funcs[m[1]]=code.slice(re.lastIndex,i-1);}
  const nodes=[],edges=[],notes=[];const add=(kind,name,p)=>{const n={id:nid('n'),kind,name,x:0,y:0,p:Object.assign({},DEF[kind],p)};nodes.push(n);return n;};
  const E=(a,b,x)=>{if(a&&b)edges.push(Object.assign({id:nid('e'),from:a.id,to:b.id},x||{}));};
  const tasksByFn={},handle={},objs={};
  const tc=/xTaskCreate\s*\(\s*(\w+)\s*,\s*"([^"]*)"\s*,\s*([^,]+?)\s*,\s*[^,]+?\s*,\s*([^,]+?)\s*,\s*&?\s*(\w+)\s*\)/g;
  while((m=tc.exec(code))){const t=add('task',m[2]||m[1],{prio:+((m[4].match(/\d+/)||['1'])[0]),T:10,D:0,C:1,stack:+((m[3].match(/\d+/)||[256])[0]),est:true});tasksByFn[m[1]]=t;if(m[5]!=='NULL')handle[m[5]]=t;}
  let r=/(\w+)\s*=\s*xQueueCreate\s*\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)/g;while((m=r.exec(code)))objs[m[1]]=add('queue',m[1],{len:+((m[2].match(/\d+/)||[1])[0]),size:+((m[3].match(/\d+/)||[4])[0])});
  r=/(\w+)\s*=\s*xEventGroupCreate\s*\(/g;while((m=r.exec(code)))objs[m[1]]=add('evgroup',m[1],{bits:1});
  r=/(\w+)\s*=\s*x(Stream|Message)BufferCreate\s*\(\s*([^,)]+)(?:\s*,\s*([^)]+))?\)/g;while((m=r.exec(code)))objs[m[1]]=add('sbuf',m[1],{type:m[2]==='Message'?'message':'stream',size:+((m[3].match(/\d+/)||[64])[0]),trigger:+(((m[4]||'1').match(/\d+/)||[1])[0]),chunk:1});
  const timerCb={};r=/(\w+)\s*=\s*xTimerCreate\s*\(\s*"[^"]*"\s*,\s*pdMS_TO_TICKS\s*\(\s*(\d+)\s*\)\s*,\s*(\w+)\s*,\s*[^,]+,\s*(\w+)\s*\)/g;while((m=r.exec(code))){objs[m[1]]=add('timer',m[1],{T:+m[2],auto:m[3]==='pdTRUE'});timerCb[m[4]]=objs[m[1]];}
  const sems={};r=/(\w+)\s*=\s*xSemaphoreCreate(Mutex|RecursiveMutex|Binary|Counting)\s*\(([^)]*)\)/g;while((m=r.exec(code)))sems[m[1]]={type:/Mutex/.test(m[2])?'mutex':m[2]==='Counting'?'counting':'binary',max:+((m[3].match(/\d+/)||[1])[0]),givers:new Set(),takers:new Set()};
  const isrFns=Object.keys(funcs).filter(f=>!tasksByFn[f]&&!timerCb[f]&&(/IRQHandler|_isr$|ISR|_handler$/i.test(f)||/FromISR/.test(funcs[f])));
  const isrs={};isrFns.forEach(f=>{isrs[f]=add('isr',f.replace(/_IRQHandler$/,''),{T:10,C:0.02,yield:/portYIELD_FROM_ISR|portEND_SWITCHING_ISR/.test(funcs[f])});});
  r=/NVIC_SetPriority\s*\(\s*(\w+?)_IRQn\s*,\s*(\d+)\s*\)/g;while((m=r.exec(code))){const f=Object.keys(isrs).find(k=>k.replace(/_IRQHandler$/,'')===m[1]);if(f)isrs[f].p.nvic=+m[2];}
  // semáforos: señal o candado según quién da y quién toma
  Object.keys(funcs).forEach(f=>{const b=funcs[f];let k;const g=/xSemaphoreGive(?:FromISR)?\s*\(\s*(\w+)/g;while((k=g.exec(b)))if(sems[k[1]])sems[k[1]].givers.add(f);const t=/xSemaphoreTake\s*\(\s*(\w+)/g;while((k=t.exec(b)))if(sems[k[1]])sems[k[1]].takers.add(f);});
  Object.keys(sems).forEach(h=>{const s=sems[h],same=[...s.takers].some(f=>s.givers.has(f));
    if(s.type==='mutex'||same)objs[h]=add('mutex',h,{type:s.type==='mutex'?'mutex':'binary'});else objs[h]=add('sem',h,{type:s.type==='counting'?'counting':'binary',max:s.max});});
  const srcOf=f=>tasksByFn[f]||isrs[f];
  Object.keys(funcs).forEach(f=>{const b=funcs[f];let k;const S0=srcOf(f),cb=timerCb[f];
    if(cb){const n=/(?:xTaskNotifyGive|xTaskNotify)\s*\(\s*(\w+)/g;while((k=n.exec(b)))E(cb,handle[k[1]]);return;}
    if(!S0)return;
    let q=/xQueueSend(?:ToBack|ToFront)?(?:FromISR)?\s*\(\s*(\w+)/g;while((k=q.exec(b)))if(objs[k[1]]&&objs[k[1]].kind==='queue')E(S0,objs[k[1]]);
    q=/xQueueReceive\s*\(\s*(\w+)/g;while((k=q.exec(b)))if(objs[k[1]]&&objs[k[1]].kind==='queue')E(objs[k[1]],S0);
    q=/(?:xTaskNotifyGive|vTaskNotifyGiveFromISR|xTaskNotify|xTaskNotifyFromISR)\s*\(\s*(\w+)/g;while((k=q.exec(b)))if(handle[k[1]])E(S0,handle[k[1]],{mode:'binary'});
    q=/xSemaphoreGive(?:FromISR)?\s*\(\s*(\w+)/g;while((k=q.exec(b)))if(objs[k[1]]&&objs[k[1]].kind==='sem')E(S0,objs[k[1]]);
    q=/xSemaphoreTake\s*\(\s*(\w+)/g;while((k=q.exec(b))){const o=objs[k[1]];if(!o)continue;if(o.kind==='sem')E(o,S0);if(o.kind==='mutex'&&S0.kind==='task')E(S0,o,{cs:1});}
    q=/xEventGroupSetBits(?:FromISR)?\s*\(\s*(\w+)\s*,\s*([^,)]+)/g;while((k=q.exec(b)))if(objs[k[1]])E(S0,objs[k[1]],{bits:k[2].trim()});
    q=/xEventGroupWaitBits\s*\(\s*(\w+)/g;while((k=q.exec(b)))if(objs[k[1]])E(objs[k[1]],S0);
    q=/x(?:Stream|Message)BufferSend(?:FromISR)?\s*\(\s*(\w+)/g;while((k=q.exec(b)))if(objs[k[1]])E(S0,objs[k[1]]);
    q=/x(?:Stream|Message)BufferReceive\s*\(\s*(\w+)/g;while((k=q.exec(b)))if(objs[k[1]])E(objs[k[1]],S0);
    q=/xTimerStart(?:FromISR)?\s*\(\s*(\w+)/g;while((k=q.exec(b)))if(objs[k[1]])E(S0,objs[k[1]]);
    if(S0.kind==='task'){if(/ulTaskNotifyTake\s*\(\s*pdFALSE/.test(b))edges.forEach(e=>{if(e.to===S0.id&&e.mode)e.mode='count';});
      const du=b.match(/vTaskDelayUntil\s*\([^,]+,\s*pdMS_TO_TICKS\s*\(\s*(\d+)/),dl=b.match(/vTaskDelay\s*\(\s*pdMS_TO_TICKS\s*\(\s*(\d+)/);
      if(du){S0.p.T=+du[1];S0.p.act='periodic';}else if(dl){S0.p.T=+dl[1];S0.p.act='periodic';notes.push(S0.name+': vTaskDelay('+dl[1]+') no es periódico exacto: el periodo real es retardo + ejecución.');}}
    [['I2C',/i2c/i],['SPI',/\bspi/i],['UART',/uart|serial|usart/i],['ADC',/\badc/i]].forEach(([bus,rx])=>{if(rx.test(b)&&S0.kind==='task'){let p=nodes.find(n=>n.kind==='periph'&&n.name===bus);if(!p)p=add('periph',bus,{bus});E(S0,p);}});
  });
  layout(nodes,edges);
  const seen=new Set(),ed=edges.filter(e=>{const k=e.from+'>'+e.to;if(seen.has(k))return false;seen.add(k);return true;});
  // pasos en el orden en que aparecen las llamadas dentro de cada tarea
  Object.keys(tasksByFn).forEach(fn=>{const t=tasksByFn[fn],b=funcs[fn];if(!b)return;const st=[{k:'wait'}];let run=null,k2;const rx=/\b(\w+)\s*\(([^;]*)/g;
    while((k2=rx.exec(b))){const f=k2[1],arg=(k2[2].match(/^\s*&?\s*(\w+)/)||[])[1],o=objs[arg];
      if(/^(for|if|while|switch|return|sizeof|pdMS_TO_TICKS|xTaskGetTickCount)$/.test(f))continue;
      if(f==='xSemaphoreTake'&&o&&o.kind==='mutex'){st.push({k:'lock',m:o.id});run=null;continue;}
      if(f==='xSemaphoreGive'&&o&&o.kind==='mutex'){st.push({k:'unlock',m:o.id});run=null;continue;}
      if(/^(ulTaskNotifyTake|xQueueReceive|xSemaphoreTake|xEventGroupWaitBits|x(Stream|Message)BufferReceive|vTaskDelay|vTaskDelayUntil)$/.test(f))continue;
      const tgt=/^xTaskNotify(Give)?$/.test(f)?handle[arg]:(/^(xQueueSend\w*|xSemaphoreGive|xEventGroupSetBits|x(Stream|Message)BufferSend|xTimerStart)$/.test(f)?o:null);
      if(tgt){const e=ed.find(x=>x.from===t.id&&x.to===tgt.id);if(e)st.push({k:'out',e:e.id});run=null;continue;}
      if(/^(x|v|ul|ux|port|config)[A-Z]/.test(f)||/^(printf|puts)$/.test(f))continue;
      if(!run){run={k:'run',C:0.5};st.push(run);}else run.C+=0.5;}
    if(st.length>1){t.p.steps=st;t.p.C=st.reduce((a,s)=>a+(s.k==='run'?s.C:0),0);}});
  return {nodes,edges:ed,notes};
}
/* ---------- ordenar: capas que siguen el flujo de la señal (Sugiyama) ----------
   1) capas: ISR → objetos → tareas → objetos → tareas …; cada mutex y periférico justo a la derecha de quien lo usa
   2) orden dentro de cada capa: baricentro con nodos ficticios para aristas largas, barridos y transposiciones
   3) altura: cada bloque se acerca a la altura media de sus vecinos sin solaparse
   4) cada grupo conectado se ordena por separado y se apilan; las aristas largas guardan su carril (e.via) */
function layout(nodes,edges,opt){
  opt=Object.assign({colW:280,boxW:200,boxH:64,gapY:24},opt||{});edges=edges||S.edges;if(!nodes.length)return;
  const ids=new Set(nodes.map(n=>n.id)),by=Object.fromEntries(nodes.map(n=>[n.id,n]));
  const E=edges.filter(e=>ids.has(e.from)&&ids.has(e.to)&&e.from!==e.to).map(e=>({from:e.from,to:e.to,orig:e}));
  edges.forEach(e=>{delete e.via;});
  const dmn=nodes.find(n=>n.p&&n.p.daemon);
  if(dmn)nodes.forEach(n=>{if(n.kind==='timer'||(n.kind==='evgroup'&&E.some(e=>e.to===n.id&&by[e.from].kind==='isr')))E.push({from:n.id,to:dmn.id,virt:true});});
  // grupos conectados
  const comp={};let nc=0;const nb={};nodes.forEach(n=>nb[n.id]=[]);E.forEach(e=>{nb[e.from].push(e.to);nb[e.to].push(e.from);});
  nodes.forEach(n=>{if(comp[n.id]!=null)return;const st=[n.id];comp[n.id]=nc;while(st.length){const x=st.pop();nb[x].forEach(y=>{if(comp[y]==null){comp[y]=nc;st.push(y);}});}nc++;});
  const groups=[...Array(nc).keys()].map(c=>nodes.filter(n=>comp[n.id]===c)).sort((a,b)=>b.length-a.length||(a[0].kind==='isr'?-1:1));
  const R=[];   // por grupo: {ns,rank,y,H,dum}
  groups.forEach(g=>R.push(layer(g,E.filter(e=>comp[e.from]===comp[g[0].id]))));
  // columnas compartidas por todos los grupos (se omiten las vacías)
  const used=[...new Set(R.flatMap(r=>r.ns.map(n=>r.rank[n.id])))].sort((a,b)=>a-b),colOf={};used.forEach((r,i)=>colOf[r]=i);
  const colX=rk=>{if(colOf[rk]!=null)return 40+colOf[rk]*opt.colW;let i=used.findIndex(u=>u>rk);if(i<0)i=used.length;return 40+(i-0.5)*opt.colW;};
  let top=30;
  R.forEach(r=>{const ys=Object.keys(r.y),minY=Math.min(...ys.map(id=>r.y[id]-r.H(id)/2)),maxY=Math.max(...ys.map(id=>r.y[id]+r.H(id)/2));
    r.ns.forEach(n=>{n.x=Math.round(colX(r.rank[n.id]));n.y=Math.round(top+r.y[n.id]-r.H(n.id)/2-minY+(r.H(n.id)-opt.boxH)/2);});
    r.chains.forEach(({orig,ds,rev})=>{if(!orig||!ds.length)return;const pts=ds.map(d=>({x:Math.round(colX(r.rank[d])+opt.boxW/2),y:Math.round(top+r.y[d]-minY)}));orig.via=rev?pts.reverse():pts;});
    top+=maxY-minY-(105-opt.boxH)+opt.gapY;});

  function layer(ns,E){
    const loc=new Set(ns.map(n=>n.id));
    // ciclos: DFS; las aristas de retorno se invierten solo para calcular capas
    const out={};ns.forEach(n=>out[n.id]=[]);E.forEach(e=>out[e.from].push(e));
    const st={},rev=new Set(),order=ns.slice().sort((a,b)=>(a.kind==='isr'?0:1)-(b.kind==='isr'?0:1)||(+(b.p.prio||0))-(+(a.p.prio||0)));
    const dfs=id=>{st[id]=1;out[id].forEach(e=>{if(st[e.to]===1)rev.add(e);else if(!st[e.to])dfs(e.to);});st[id]=2;};order.forEach(n=>{if(!st[n.id])dfs(n.id);});
    const dag=E.map(e=>rev.has(e)?{from:e.to,to:e.from,e}:{from:e.from,to:e.to,e});
    const minR=n=>n.kind==='isr'?0:n.kind==='task'?2:(n.kind==='mutex'||n.kind==='periph')?3:1;
    const rank={};const rk=id=>{if(rank[id]!=null)return rank[id];rank[id]=-1;let r=minR(by[id]);dag.filter(e=>e.to===id).forEach(e=>{r=Math.max(r,rk(e.from)+1);});return rank[id]=r;};
    ns.forEach(n=>rk(n.id));
    // objetos sin productor: pegados a su consumidor
    ns.filter(n=>n.kind!=='task'&&n.kind!=='isr'&&!dag.some(e=>e.to===n.id)).forEach(n=>{const c=dag.filter(e=>e.from===n.id).map(e=>rank[e.to]);if(c.length)rank[n.id]=Math.max(1,Math.min(...c)-1);});
    const L=[];const put=(id,r)=>{(L[r]=L[r]||[]).push(id);};ns.forEach(n=>put(n.id,rank[n.id]));
    const links=[],chains=[],dum=new Set();let dn=0;
    dag.forEach(({from:a,to:b,e})=>{if(rank[a]===rank[b])return;let x=a,y=b,flip=false;if(rank[x]>rank[y]){[x,y]=[y,x];flip=true;}
      const ds=[];let prev=x;for(let r=rank[x]+1;r<rank[y];r++){const d='~'+(dn++);dum.add(d);rank[d]=r;put(d,r);links.push([prev,d]);prev=d;ds.push(d);}links.push([prev,y]);
      chains.push({orig:e.orig,ds,rev:(e.orig&&e.orig.from!==x)});});
    for(let r=0;r<L.length;r++)L[r]=L[r]||[];
    const up={},down={};Object.keys(rank).forEach(id=>{up[id]=[];down[id]=[];});links.forEach(([a,b])=>{down[a].push(b);up[b].push(a);});
    const kindO={isr:0,timer:1,queue:2,sbuf:3,sem:4,evgroup:5,task:6,mutex:7,periph:8};
    L.forEach(l=>l.sort((x,y)=>{const a=by[x],b=by[y];if(!a||!b)return 0;return (kindO[a.kind]-kindO[b.kind])||((+(b.p.prio||0))-(+(a.p.prio||0)));}));
    const pos={};const idx=()=>L.forEach(l=>l.forEach((id,i)=>pos[id]=i));idx();
    const crossings=()=>{let c=0;for(let r=0;r+1<L.length;r++){const es=[];L[r].forEach(a=>down[a].forEach(b=>es.push([pos[a],pos[b]])));for(let i=0;i<es.length;i++)for(let j=i+1;j<es.length;j++)if((es[i][0]-es[j][0])*(es[i][1]-es[j][1])<0)c++;}return c;};
    const bary=(l,nbm)=>{const v={};l.forEach(id=>{const q=nbm[id];v[id]=q.length?q.reduce((s,x)=>s+pos[x],0)/q.length:pos[id];});l.sort((a,b)=>v[a]-v[b]||pos[a]-pos[b]);};
    let best=L.map(l=>l.slice()),bestC=crossings();
    for(let it=0;it<12&&bestC>0;it++){for(let r=1;r<L.length;r++){bary(L[r],up);idx();}for(let r=L.length-2;r>=0;r--){bary(L[r],down);idx();}const c=crossings();if(c<bestC){bestC=c;best=L.map(l=>l.slice());}}
    for(let r=0;r<L.length;r++)L[r]=best[r];idx();
    for(let pass=0;pass<4;pass++){let imp=false;for(let r=0;r<L.length;r++)for(let i=0;i+1<L[r].length;i++){const c0=crossings();[L[r][i],L[r][i+1]]=[L[r][i+1],L[r][i]];idx();if(crossings()<c0)imp=true;else{[L[r][i],L[r][i+1]]=[L[r][i+1],L[r][i]];idx();}}if(!imp)break;}
    const H=id=>dum.has(id)?34:105,y={};
    L.forEach(l=>{let acc=0;l.forEach(id=>{y[id]=acc;acc+=H(id);});});
    const pack=(l,want)=>{const n=l.length;if(!n)return;const yy=l.map(id=>want[id]);
      for(let i=1;i<n;i++)yy[i]=Math.max(yy[i],yy[i-1]+(H(l[i-1])+H(l[i]))/2);
      for(let i=n-2;i>=0;i--)yy[i]=Math.min(yy[i],yy[i+1]-(H(l[i])+H(l[i+1]))/2);
      for(let i=1;i<n;i++)yy[i]=Math.max(yy[i],yy[i-1]+(H(l[i-1])+H(l[i]))/2);
      l.forEach((id,i)=>y[id]=yy[i]);};
    for(let it=0;it<8;it++){const sweep=(rs,nbm)=>rs.forEach(r=>{const want={};L[r].forEach(id=>{const q=nbm[id].concat(it>3?(nbm===up?down[id]:up[id]):[]);want[id]=q.length?q.reduce((s,x)=>s+y[x],0)/q.length:y[id];});pack(L[r],want);});
      sweep([...Array(L.length).keys()].slice(1),up);sweep([...Array(L.length).keys()].reverse().slice(1),down);}
    // cerrar huecos verticales vacíos
    const iv=Object.keys(y).map(id=>[y[id]-H(id)/2,y[id]+H(id)/2]).sort((a,b)=>a[0]-b[0]),cuts=[];let end=-Infinity;
    iv.forEach(([a,b])=>{if(end>-Infinity&&a-end>40)cuts.push([end,a-end-40]);end=Math.max(end,b);});
    Object.keys(y).forEach(id=>{const y0=y[id];cuts.forEach(([at,d])=>{if(y0>at)y[id]-=d;});});
    return {ns,rank,y,H,chains};}
}


/* ---------- archivos del proyecto (además de main.c) ---------- */
function genFreeRTOSConfig(){
  const T=S.nodes.filter(n=>n.kind==='task'&&!n.p.daemon),O=k=>S.nodes.filter(n=>n.kind===k),d=daemon();
  const maxP=Math.max(1,...S.nodes.filter(n=>n.kind==='task').map(t=>+t.p.prio||1));
  const hz=Math.round(1000/(+S.cfg.tick||1)),sems=O('sem'),mtx=O('mutex');
  const useMutex=mtx.some(m=>m.p.type==='mutex'),useCount=sems.some(s=>s.p.type==='count')||S.edges.some(e=>e.mode==='count');
  const nameLen=Math.max(16,...S.nodes.filter(n=>n.kind==='task').map(t=>t.name.length+1));
  const evIsr=O('evgroup').some(g=>S.edges.some(e=>e.to===g.id&&(byId(e.from)||{}).kind==='isr'));
  // RAM: pilas (palabras de 4 B) + TCB, y el almacenamiento de cada objeto
  const W=4,tcb=120;let heap=T.reduce((a,t)=>a+(+t.p.stack||256)*W+tcb,0)+128*W+tcb;
  if(d)heap+=(+d.p.stack||256)*W+tcb+10*16+80;
  O('queue').forEach(q=>heap+=(+q.p.len||1)*(+q.p.size||4)+80);O('sbuf').forEach(b=>heap+=(+b.p.size||64)+60);
  heap+=(sems.length+mtx.length)*80+O('evgroup').length*40+O('timer').length*52;
  heap=Math.ceil(heap*1.25/1024)*1024;
  const o=['/* FreeRTOSConfig.h · generado desde el diseño. Revisa lo marcado con TODO para tu micro. */','#ifndef FREERTOS_CONFIG_H','#define FREERTOS_CONFIG_H','',
  '/* Planificador */','#define configUSE_PREEMPTION                 1','#define configUSE_TIME_SLICING               1',
  '#define configCPU_CLOCK_HZ                   ( ( unsigned long ) 80000000 )   /* TODO: reloj de tu micro */',
  '#define configTICK_RATE_HZ                   '+hz+'   /* tick de '+(+S.cfg.tick||1)+' ms */',
  '#define configMAX_PRIORITIES                 '+(maxP+1)+'   /* prioridades 0 a '+maxP+' */',
  '#define configMINIMAL_STACK_SIZE             128','#define configMAX_TASK_NAME_LEN              '+nameLen,
  '#define configTICK_TYPE_WIDTH_IN_BITS        TICK_TYPE_WIDTH_32_BITS','#define configIDLE_SHOULD_YIELD              1','',
  '/* Objetos que usa el diseño */','#define configUSE_TASK_NOTIFICATIONS         1',
  '#define configUSE_MUTEXES                    '+(useMutex?1:0)+(useMutex?'   /* '+mtx.filter(m=>m.p.type==='mutex').map(m=>m.name).join(', ')+' */':''),
  '#define configUSE_RECURSIVE_MUTEXES          0','#define configUSE_COUNTING_SEMAPHORES        '+(useCount?1:0),'#define configUSE_QUEUE_SETS                 0',
  '#define configUSE_STREAM_BUFFERS             '+(O('sbuf').length?1:0),'#define configUSE_EVENT_GROUPS               '+(O('evgroup').length?1:0),
  '#define configUSE_TIMERS                     '+(d?1:0)];
  if(d)o.push('#define configTIMER_TASK_PRIORITY            '+d.p.prio+'   /* tarea daemon «Tmr Svc» del diseño */','#define configTIMER_QUEUE_LENGTH             10','#define configTIMER_TASK_STACK_DEPTH         '+(+d.p.stack||256));
  o.push('','/* Memoria */','#define configSUPPORT_DYNAMIC_ALLOCATION     1','#define configSUPPORT_STATIC_ALLOCATION      0',
  '#define configTOTAL_HEAP_SIZE                ( ( size_t ) '+heap+' )   /* estimado: pilas y objetos del diseño + 25 % */',
  '#define configCHECK_FOR_STACK_OVERFLOW       0   /* en depuración: 2, y define vApplicationStackOverflowHook() */',
  '#define configUSE_MALLOC_FAILED_HOOK         0   /* en depuración: 1, y define vApplicationMallocFailedHook() */',
  '#define configUSE_IDLE_HOOK                  0','#define configUSE_TICK_HOOK                  0','',
  '/* Interrupciones (Cortex-M): por encima de este límite una ISR no puede llamar al RTOS */',
  '#define configPRIO_BITS                              4   /* TODO: bits de prioridad del NVIC de tu micro */',
  '#define configLIBRARY_LOWEST_INTERRUPT_PRIORITY      15',
  '#define configLIBRARY_MAX_SYSCALL_INTERRUPT_PRIORITY '+S.cfg.maxSys,
  '#define configKERNEL_INTERRUPT_PRIORITY      ( configLIBRARY_LOWEST_INTERRUPT_PRIORITY << ( 8 - configPRIO_BITS ) )',
  '#define configMAX_SYSCALL_INTERRUPT_PRIORITY ( configLIBRARY_MAX_SYSCALL_INTERRUPT_PRIORITY << ( 8 - configPRIO_BITS ) )','',
  '/* Funciones de la API incluidas */','#define INCLUDE_vTaskDelay                   1','#define INCLUDE_xTaskDelayUntil              1','#define INCLUDE_vTaskDelete                  1',
  '#define INCLUDE_vTaskSuspend                 1   /* permite portMAX_DELAY como espera indefinida */','#define INCLUDE_xTaskGetCurrentTaskHandle     1','#define INCLUDE_uxTaskGetStackHighWaterMark   1   /* para medir la pila real */');
  if(evIsr)o.push('#define INCLUDE_xTimerPendFunctionCall       1   /* xEventGroupSetBitsFromISR pasa por la daemon */');
  o.push('','#define configASSERT( x )  if( ( x ) == 0 ) { taskDISABLE_INTERRUPTS(); for( ;; ); }','','#endif /* FREERTOS_CONFIG_H */','');
  return o.join('\n');}
function genZephyrConf(){
  const T=S.nodes.filter(n=>n.kind==='task'),O=k=>S.nodes.filter(n=>n.kind===k),I=S.nodes.filter(n=>n.kind==='isr');
  const Pmax=T.reduce((m,t)=>Math.max(m,+t.p.prio||1),0),hz=Math.round(1000/(+S.cfg.tick||1));
  const o=['# prj.conf · generado desde el diseño','','# Kernel','CONFIG_MULTITHREADING=y','CONFIG_SYS_CLOCK_TICKS_PER_SEC='+hz];
  if(Pmax+1>15)o.push('CONFIG_NUM_PREEMPT_PRIORITIES='+(Pmax+1));
  if(O('evgroup').length)o.push('','# k_event: '+O('evgroup').map(g=>g.name).join(', '),'CONFIG_EVENTS=y');
  if(I.some(i=>i.p.zli))o.push('','# Interrupciones de latencia cero: '+I.filter(i=>i.p.zli).map(i=>i.name).join(', '),'CONFIG_ZERO_LATENCY_IRQS=y');
  const DT=DKDT();if(DT&&DT.conf.length)o.push('','# '+DT.label+': lo que usa el circuito',...DT.conf);
  o.push('','# Depuración: nombres de hilo, uso de pila y aserciones','CONFIG_THREAD_NAME=y','CONFIG_THREAD_STACK_INFO=y','CONFIG_ASSERT=y','CONFIG_PRINTK=y','');
  return o.join('\n');}
function genZephyrCMake(name){
  const I=S.nodes.filter(n=>n.kind==='isr'&&!isTick(n));
  const o=['# CMakeLists.txt · generado desde el diseño'],DT=DKDT(),gI=DT?I.filter(i=>!(DT.bind[i.id]&&DT.bind[i.id].kind==='input')):I;
  if(DT){o.push('# Placa: '+DT.label+'. Compilar y grabar:','#   west build -b '+DT.board+' .','#   west flash');if(BRD().bsp)o.push('# '+BRD().bsp);if(DT.overlay)o.push('# app.overlay (junto a este archivo) se aplica solo: lleva lo que el circuito cambia del devicetree.');}
  o.push('cmake_minimum_required(VERSION 3.20.0)','find_package(Zephyr REQUIRED HINTS $ENV{ZEPHYR_BASE})','project('+(cid(name||'firmware')||'firmware')+')','','target_sources(app PRIVATE src/main.c)');
  if(gI.length)o.push('','# Números de IRQ: tómalos del devicetree de tu placa o defínelos aquí.','# target_compile_definitions(app PRIVATE '+gI.map((i,ix)=>cid(i.name)+'_IRQn='+ix).join(' ')+')');
  o.push('');return o.join('\n');}
/* Todos los archivos que hacen falta para compilar el diseño */
function genProject(name){
  if(ZEP()){const f=[{name:'src/main.c',lang:'cpp',text:genZephyr()},{name:'prj.conf',lang:'plaintext',text:genZephyrConf()},{name:'CMakeLists.txt',lang:'plaintext',text:genZephyrCMake(name)}],DT=DKDT();
    if(DT&&DT.overlay)f.push({name:'app.overlay',lang:'plaintext',text:DT.overlay});return f;}
  return [{name:'main.c',lang:'cpp',text:genFreeRTOS()},{name:'FreeRTOSConfig.h',lang:'cpp',text:genFreeRTOSConfig()}];}

/* ---------- Emulador: el diseño como firmware real para el Raspberry Pi Pico emulado ----------
   El emulador (docs/rtos-lab.md de embedded_sim) compila pico-sdk + FreeRTOS y ejecuta el firmware en un Pico emulado.
   genEmulador arma los archivos del proyecto y la petición de corrida de modo que el firmware reproduzca el modelo
   temporal del diseño: cada tarea gasta su C con em_spin_us, marca cada activación y espera lo que dice el diagrama.
   Devuelve {ok, issues:[{st,title,text,ids}], files:[{name,text,lang}], run:{durationMs,name,stimuli,watchPins}, map}.
   map lleva lo que hace falta para leer la traza (nombres, modo de activación, pines) y el bloque dueño de cada línea. */
function genEmulador(opt){
  opt=Object.assign({durMs:0,maxMs:EMU.maxMs,softMs:EMU.softMs,name:''},opt||{});
  const issues=[],issue=(st,title,text,ids)=>{issues.push({st,title,text,ids:ids||[]});},none=()=>({ok:false,issues,files:[],run:null,map:null});
  if(!BRD().emulated){issue('fail',BRD().why||'Esta placa no se emula','El emulador todavía no corre firmware en '+BRD().label+': el circuito y el código del proyecto sí se generan. Para una corrida real, cambia la placa a la Raspberry Pi Pico.');return none();}
  if(ZEP()){issue('fail','Zephyr no corre en el emulador','El emulador compila el diseño con pico-sdk y FreeRTOS para un Raspberry Pi Pico. Cambia el RTOS del proyecto a FreeRTOS para ejecutarlo, o usa el simulador del modelo.');return none();}
  const A=analyze(),num=v=>{v=+v;return isFinite(v)?v:0;},ms=v=>fms(v);
  const T=S.nodes.filter(n=>n.kind==='task'&&!n.p.daemon).sort((a,b)=>b.p.prio-a.p.prio),d=daemon(),O=k=>S.nodes.filter(n=>n.kind===k);
  if(!T.length){issue('fail','El diseño no tiene tareas','Agrega al menos una tarea: sin tareas no hay nada que ejecutar ni que medir.');return none();}
  const I=S.nodes.filter(n=>n.kind==='isr'&&!isTick(n)).sort((a,b)=>num(a.p.nvic)-num(b.p.nvic)),tickN=S.nodes.find(isTick);
  /* el circuito del proyecto: ISR enlazadas a una entrada, salidas que maneja el diseño y pines que el circuito ya ocupa */
  const CB=CIRC&&CIRC.has()&&(S.circuit||S.nodes.some(n=>n.p&&n.p.pin))?CIRC.emuBindings(S,opt.pinMap||CIRC.pinMap(S.circuit)):null;
  const BIN=CB?CB.inputs:{},BOUT=CB?CB.outputs:{},BPO=CB?CB.periphOut:{},freeP=EMU.pins.filter(g=>!(CB&&CB.used.includes(g)));
  const maxMs=Math.max(1,Math.floor(num(opt.maxMs)||EMU.maxMs));
  /* nombres: identificadores de C únicos y nombres de tarea de hasta 15 caracteres ASCII (así salen en la traza) */
  const usedC=new Set(EMU_RESERVED),usedT=new Set(['IDLE','Tmr Svc','main','arranque']);
  const uniq=b=>{let s=String(b).replace(/[^A-Za-z0-9_]/g,'_').replace(/^(?=\d)/,'_')||'obj',k=s,i=2;while(usedC.has(k))k=s+'_'+(i++);usedC.add(k);return k;};
  const ascii=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7E]|["\\]/g,'_');
  const tnameOf=n=>{let s=ascii(n.name).trim().slice(0,15)||'tarea',k=s,i=2;while(usedT.has(k)){const suf='~'+(i++);k=s.slice(0,15-suf.length)+suf;}usedT.add(k);return k;};
  const cstr=s=>'"'+String(s).replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/[\r\n]+/g,' ').replace(/\?\?/g,'?\\?')+'"';
  const CN={},H={},FN={};
  S.nodes.forEach(n=>{if(!n.p.daemon&&n.kind!=='periph'&&n!==tickN)CN[n.id]=uniq(cid(n.name));});
  T.forEach(t=>{H[t.id]=uniq('h_'+CN[t.id]);FN[t.id]=uniq('tarea_'+CN[t.id]);});I.forEach(i=>FN[i.id]=uniq('isr_'+CN[i.id]));O('timer').forEach(t=>FN[t.id]=uniq('cb_'+CN[t.id]));
  /* prioridades: FreeRTOS del emulador tiene 8 niveles; 0 es de IDLE y 7 queda para la tarea de arranque */
  const lv=[...new Set(T.map(t=>num(t.p.prio)).concat(d?[num(d.p.prio)]:[]))].sort((a,b)=>a-b),same=lv.every(p=>Number.isInteger(p)&&p>=1&&p<=6);
  if(lv.length>6)issue('fail','Demasiados niveles de prioridad','El diseño usa '+lv.length+' prioridades distintas y el FreeRTOS del emulador tiene 8 niveles (0 a 7), con el 0 para IDLE y el 7 para el arranque: caben 6. Agrupa tareas en un mismo nivel.',T.map(t=>t.id));
  const fp=p=>same?num(p):lv.indexOf(num(p))+1;
  if(!same&&lv.length<=6)issue('info','Prioridades reasignadas','El emulador admite prioridades de 1 a 6. Se conserva el orden: '+lv.map(p=>p+' → '+fp(p)).join(', ')+'.',[]);
  if(num(S.cfg.tick)!==1)issue('warn','El tick del emulador es de 1 ms','El diseño usa un tick de '+ms(num(S.cfg.tick))+' y el FreeRTOS del emulador lo fija en 1 ms (configTICK_RATE_HZ = 1000): los retardos y la espera al tick de una ISR sin yield se miden con 1 ms.',[]);
  /* activación de cada tarea */
  const consumers=o=>S.edges.filter(e=>e.from===o.id).map(e=>byId(e.to)).filter(n=>n&&n.kind==='task'&&!n.p.daemon);
  const chunkOf=b=>Math.max(1,Math.round(num(b.p.chunk)||1)),thrOf=b=>Math.max(1,Math.round(trig(b)))*chunkOf(b);
  const bitsOf=g=>{const b=S.edges.filter(e=>e.to===g.id&&e.bits&&/^(0x[0-9a-f]+|\d+)$/i.test(String(e.bits).trim())).map(e=>String(e.bits).trim());return b.length?[...new Set(b)].join(' | '):'0x01';};
  const bitOf=e=>e.bits&&/^(0x[0-9a-f]+|\d+)$/i.test(String(e.bits).trim())?String(e.bits).trim():'0x01';
  const TI={};
  T.forEach(t=>{const a=ins(t),per=actLabel(t)==='periodic',ks=a.map(x=>kindOf(x.e)),st=stepsOf(t).slice(1),info={id:t.id,name:t.name,tname:tnameOf(t),prio:num(t.p.prio),fprio:fp(t.p.prio),periodic:per,T:per?num(t.p.T):TM[t.id],C:num(t.p.C),extra:0,
      ovhUs:EMU.markUs+EMU.lockUs*st.filter(s=>s.k==='lock').length+EMU.outUs*st.filter(s=>s.k==='out').length+60*st.filter(s=>s.k==='print').length+(per?EMU.drainUs*a.length:0),
      cmdUs:d&&num(d.p.prio)>=num(t.p.prio)?EMU.cmdUs*st.filter(s=>{const e=s.k==='out'&&S.edges.find(x=>x.id===s.e);return e&&kindOf(e)==='start';}).length:0};TI[t.id]=info;
    if(per){info.rel={mode:'periodic'};info.wait=null;
      if(!(Number.isInteger(info.T)&&info.T>=1))issue('fail','Periodo que el emulador no puede marcar: '+t.name,'T = '+ms(info.T)+'. El FreeRTOS del emulador tiene un tick de 1 ms y vTaskDelayUntil solo admite periodos enteros de 1 ms o más.',[t.id]);return;}
    const allN=ks.every(k=>k==='notify'||k==='callback');
    if(allN){info.rel=a.some(x=>kindOf(x.e)==='notify'&&x.e.mode==='count')?{mode:'fifo',cap:0}:{mode:'merge'};info.wait={k:'notify'};return;}
    if(a.length>1){issue('fail','Varias fuentes de activación distintas: '+t.name,'Espera a la vez '+a.map(x=>x.n.name+' ('+EK[kindOf(x.e)].label+')').join(' y ')+'. El FreeRTOS del emulador no tiene conjuntos de colas (configUSE_QUEUE_SETS = 0), así que una tarea solo puede bloquearse en un objeto: deja una fuente, o combínalas en una cola o en notificaciones.',[t.id]);info.rel={mode:'merge'};info.wait={k:'none'};return;}
    const o=a[0].n,k=ks[0];info.wait={k,o:o.id};
    if(k==='recv')info.rel={mode:'fifo',cap:Math.max(1,Math.round(num(o.p.len)||1))};
    else if(k==='take')info.rel=o.p.type==='counting'?{mode:'fifo',cap:Math.max(1,Math.round(num(o.p.max)||1))}:{mode:'merge'};
    else if(k==='read')info.rel={mode:'thr',n:Math.max(1,Math.round(trig(o)))};
    else{info.rel={mode:'merge'};if(d&&S.edges.some(e=>e.to===o.id&&(byId(e.from)||{}).kind==='isr'))info.extra=num(A.R[d.id]);}});
  /* objetos */
  O('sbuf').forEach(b=>{const size=Math.round(num(b.p.size)||64);if(thrOf(b)>size||(b.p.type==='message'&&chunkOf(b)+4>size))issue('fail','Buffer más pequeño que su nivel de disparo: '+b.name,'Tiene '+size+' B y el lector espera '+thrOf(b)+' B'+(b.p.type==='message'?' (cada mensaje ocupa además 4 B de cabecera)':'')+': nunca despertaría. Agranda el buffer o baja el nivel de disparo.',[b.id]);});
  O('timer').forEach(t=>{if(!(Number.isInteger(num(t.p.T))&&num(t.p.T)>=1))issue('fail','Periodo que el emulador no puede marcar: '+t.name,'El timer tiene T = '+ms(num(t.p.T))+' y con el tick de 1 ms solo caben periodos enteros de 1 ms o más.',[t.id]);});
  /* ISR: cada una cuesta su C más la instrumentación de la traza (hasta ~85 µs medidos en el Pico emulado) */
  let isrLoad=0,isrOvh=0;
  I.forEach(i=>{const Ti=num(i.p.T),C=num(i.p.C);if(!(Ti>0)){issue('fail','ISR sin interarribo: '+i.name,'Hace falta un interarribo mínimo mayor que cero para generar sus disparos.',[i.id]);return;}
    const load=(C*1000+EMU.isrUs)/(Ti*1000);isrLoad+=load;isrOvh+=EMU.isrUs/(Ti*1000);
    if(load>0.5)issue('fail','ISR demasiado frecuente para el Pico emulado: '+i.name,'Se dispara cada '+ms(Ti)+'. En el emulador cada interrupción trazada cuesta unos '+EMU.isrUs+' µs además de su WCET, así que ocuparía el '+Math.round(load*100)+' % de la CPU y el resto del diseño no correría como se diseñó. Sube el interarribo (por ejemplo, una interrupción por ráfaga en vez de una por byte) o usa el simulador del modelo.',[i.id]);});
  if(isrLoad>0.7&&!issues.some(x=>/^ISR demasiado frecuente/.test(x.title)))issue('fail','Las ISR saturan el Pico emulado','Entre todas ocuparían el '+Math.round(isrLoad*100)+' % de la CPU contando los ~'+EMU.isrUs+' µs que cuesta trazar cada interrupción en el emulador.',I.map(i=>i.id));
  else if(isrOvh>0.03&&isrLoad<=0.7)issue('warn','Las ISR pesan más en la corrida real','Trazar cada interrupción cuesta unos '+EMU.isrUs+' µs en el Pico emulado: con estos interarribos son '+(isrOvh*100).toFixed(1)+' % de CPU que el diseño no cuenta. Los tiempos medidos saldrán algo mayores.',I.map(i=>i.id));
  if(tickN&&num(tickN.p.T)!==1)issue('warn','El tick del emulador es de 1 ms',tickN.name+' declara '+ms(num(tickN.p.T))+'; en el firmware el tick lo pone el kernel cada 1 ms.',[tickN.id]);
  if(I.some(i=>num(i.p.nvic)<num(S.cfg.maxSys)&&S.edges.some(e=>e.from===i.id&&kindOf(e)&&kindOf(e)!=='use')))issue('info','configMAX_SYSCALL_INTERRUPT_PRIORITY no existe en el Pico','El Cortex-M0+ del Pico no tiene ese límite: una ISR más urgente que configMAX_SYSCALL que llama al RTOS funciona aquí, pero fallaría en un Cortex-M3 o superior. El análisis lo sigue marcando.',[]);
  if(I.length>1)issue('info','Las ISR no se anidan en el Pico','Todas las interrupciones de GPIO comparten una línea: se atienden una tras otra, por orden de urgencia, como en el simulador del modelo.',[]);
  const noHw=O('periph').filter(p=>!EMU.hw.includes(hwType(p)));
  if(O('periph').length)issue('info','Los periféricos no se emulan','El firmware del emulador no toca el hardware: de cada periférico cuenta el tiempo de las secciones críticas, que sí se reproduce con em_spin_us.'+(noHw.length?' Sin equivalente en el Pico emulado: '+noHw.map(p=>p.name+' ('+HW[hwType(p)].label.split(' (')[0]+')').join(', ')+'.':''),[]);
  /* memoria: pilas y objetos salen de un heap de 64 KB */
  const stackOf=t=>Math.max(stepsOf(t).some(s=>s.k==='print')?512:256,Math.round(num(t.p.stack)||256));
  const needArr=!!(d||I.length||O('timer').some(t=>t.p.auto));
  let heap=(256+1024)*4+2*160+(needArr?256*4+160:0);T.forEach(t=>heap+=stackOf(t)*4+160);O('queue').forEach(q=>heap+=Math.max(1,num(q.p.len))*Math.max(1,num(q.p.size))+96);O('sbuf').forEach(b=>heap+=num(b.p.size)+64);heap+=(O('sem').length+O('mutex').length)*96+O('evgroup').length*48+O('timer').length*64;
  if(heap>EMU.heap)issue('fail','El diseño no cabe en la memoria del emulador','Pilas y objetos suman unos '+Math.ceil(heap/1024)+' KB y el heap del FreeRTOS del emulador es de 64 KB (configTOTAL_HEAP_SIZE). Reduce las pilas (van en palabras de 4 B) o las colas.',T.filter(t=>stackOf(t)>1024).map(t=>t.id));
  /* duración: varias activaciones de la tarea más lenta y, si cabe, hiperperiodos completos */
  const perT=T.filter(t=>TI[t.id].periodic).map(t=>TI[t.id].T).filter(x=>Number.isInteger(x)&&x>=1),allT=T.map(t=>TM[t.id]).filter(x=>isFinite(x)&&x>0),Tmax=allT.length?Math.max(...allT):100;
  const gcd=(a,b)=>b?gcd(b,a%b):a,hyper=perT.reduce((h,x)=>h&&h<=1e6?h/gcd(h,x)*x:0,1),lead=Math.max(10,Math.ceil(4+0.2*(T.length+S.nodes.length))+EMU.origin+3);
  let dur=Math.round(num(opt.durMs));const auto=!(dur>0),soft=Math.max(100,num(opt.softMs)||EMU.softMs);
  if(auto){dur=Math.min(soft,Math.max(100,Math.ceil(5*Tmax)));if(perT.length&&hyper>=1&&hyper<=soft)dur=Math.min(Math.floor(soft/hyper)*hyper,Math.ceil(Math.max(dur,hyper)/hyper)*hyper);dur=Math.max(dur,Math.ceil(Math.min(3*Tmax,maxMs)));}
  if(lead+dur>maxMs){if(!auto)issue('warn','Duración recortada al límite del servidor','Se pidieron '+dur+' ms y el servidor del emulador admite corridas de hasta '+maxMs+' ms emulados (contando '+lead+' ms de arranque).',[]);dur=Math.max(1,maxMs-lead);}
  let evRate=0;T.forEach(t=>{const Tt=TM[t.id];if(isFinite(Tt)&&Tt>0)evRate+=(8+2*stepsOf(t).filter(s=>s.k==='lock'||s.k==='out').length)/Tt;});I.forEach(i=>{if(num(i.p.T)>0)evRate+=5/num(i.p.T);});
  if(evRate*dur>EMU.evMax){const cut=Math.max(20,Math.floor(EMU.evMax/evRate));issue('warn','Corrida acortada por el tamaño de la traza','El emulador guarda hasta 200 000 eventos por corrida y este diseño produce unos '+Math.round(evRate*1000)+' por segundo: se ejecutan '+cut+' ms en vez de '+dur+' ms.',[]);dur=cut;}
  T.forEach(t=>{const Tt=TM[t.id];if(!isFinite(Tt))issue('info','Nada activa a '+t.name,'Ninguna fuente la despierta en el diseño: en la corrida no tendrá activaciones.',[t.id]);else if(dur/Tt<EMU.minJobs)issue('warn','Pocas activaciones: '+t.name,'Se activa cada '+ms(Tt)+' y la corrida dura '+dur+' ms: no habrá las '+EMU.minJobs+' activaciones que hacen falta para juzgarla.'+(lead+dur<maxMs&&!auto?' Sube la duración (hasta '+(maxMs-lead)+' ms).':' El servidor no admite corridas más largas.'),[t.id]);});
  const total=lead+dur;
  /* ISR: pin GPIO con estímulos mientras quepan en los 256 de una corrida; si no, una alarma de hardware del Pico */
  /* una ISR enlazada a un pulsador con flanco definido recibe dos estímulos por disparo (presionar y soltar); las demás, uno por flanco */
  const pairs=i=>!!BIN[i.id]&&(BIN[i.id].edge==='falling'||BIN[i.id].edge==='rising');
  const stimN=i=>Math.floor((total-lead)/num(i.p.T))+1,cost=i=>stimN(i)*(pairs(i)?2:1),gp=new Set();let left=EMU.stimMax,pinsLeft=freeP.length;
  I.filter(i=>num(i.p.T)>0&&BIN[i.id]).sort((a,b)=>cost(a)-cost(b)).forEach(i=>{const n=cost(i);if(n<=left){left-=n;gp.add(i.id);}});   // primero las del circuito, en su pin
  I.filter(i=>num(i.p.T)>0&&!BIN[i.id]).sort((a,b)=>stimN(a)-stimN(b)).forEach(i=>{const n=stimN(i);if(n<=left&&pinsLeft>0){left-=n;pinsLeft--;gp.add(i.id);}});
  const II={},stimuli=[];let pk=0,ak=0;
  I.forEach(i=>{const gpio=gp.has(i.id),Ti=num(i.p.T),b=gpio?BIN[i.id]:null,info={id:i.id,name:i.name,T:Ti,C:num(i.p.C),nvic:num(i.p.nvic),E:num(i.p.E),driver:gpio?'gpio':'alarm',num:gpio?(b?b.gpio:freeP[pk++]):100+(ak++),mark:null,debounce:Math.max(0,num(i.p.debounce))};II[i.id]=info;
    if(b){info.bound=b;info.edge=b.edge;info.pull=b.pull;}
    if(gpio){info.pin=info.num;
      if(b&&pairs(i)){const press=b.activeLevel!=='low',hold=Math.max(0.05,Math.min(Ti/2,20));info.hold=hold;
        for(let k=0,t=lead;t<=total+1e-9;k++,t=lead+k*Ti){stimuli.push({atMs:Math.round(t*1000)/1000,pin:info.pin,value:press});if(t+hold<=total)stimuli.push({atMs:Math.round((t+hold)*1000)/1000,pin:info.pin,value:!press});}}
      else for(let k=0,t=lead;t<=total+1e-9;k++,t=lead+k*Ti)stimuli.push({atMs:Math.round(t*1000)/1000,pin:info.pin,value:k%2===0});
      if(info.debounce>0&&info.debounce>=Ti)issue('warn','Antirrebote más largo que el interarribo: '+i.name,'La ISR ignora los flancos que llegan antes de '+ms(info.debounce)+' y su interarribo mínimo es '+ms(Ti)+': en la corrida se perderán disparos. Baja el antirrebote o sube el interarribo.',[i.id]);}
    else if(Ti>0)issue(BIN[i.id]?'warn':'info','ISR generada con una alarma: '+i.name,(BIN[i.id]?'Está enlazada a '+BIN[i.id].pin+' en el circuito, pero sus '+cost(i)+' estímulos no caben en los '+EMU.stimMax+' que el emulador admite por corrida':pinsLeft>0||stimN(i)>EMU.stimMax?'Sus '+stimN(i)+' disparos no caben en los '+EMU.stimMax+' estímulos que el emulador admite por corrida':'No quedan pines libres')+': la dispara una alarma de hardware del Pico cada '+ms(Ti)+' en vez de un pin GPIO.',[i.id]);});
  if(ak>EMU.alarms)issue('fail','Más ISR de las que caben en el Pico','El diseño tiene '+I.length+' ISR. El Pico del emulador tiene '+EMU.pins.length+' pines libres para interrupciones externas (GP2–GP7 y GP10–GP22) y '+EMU.alarms+' alarmas para las que no caben en pines: sobran '+(ak-EMU.alarms)+'.',I.map(i=>i.id));
  stimuli.sort((a,b)=>a.atMs-b.atMs||a.pin-b.pin);
  const srcTxt=i=>{const x=II[i.id];if(x.driver!=='gpio')return 'alarma';if(x.bound)return 'GP'+x.pin+' ('+x.bound.part+' en el circuito'+(CIRC&&CIRC.EDGE[x.edge]?', '+CIRC.EDGE[x.edge]:'')+')';return 'GP'+x.pin+(CB?' (pin libre elegido)':'');};
  if(I.length)issue('info','De dónde salen las interrupciones','Cada ISR se dispara desde un pin GPIO con estímulos a su interarribo mínimo'+(ak?' (o desde una alarma)':'')+', no desde el periférico original: '+I.map(i=>i.name+' → '+srcTxt(i)).join(', ')+'.'+(I.some(i=>II[i.id].bound&&pairs(i))?' En los pines del circuito cada disparo es presionar y soltar la pieza.':''),[]);
  /* salidas del circuito que maneja el diseño: el LED (o zumbador) de una tarea se activa mientras la tarea trabaja; el de un periférico, mientras se usa */
  const OUTS={};const outOf=(x,who)=>{const k=x.gpio;(OUTS[k]=OUTS[k]||{gpio:k,pin:x.pin,part:x.part,activeLevel:x.activeLevel,kind:x.kind,ids:[]}).ids.push(who);};
  T.forEach(t=>{if(BOUT[t.id])outOf(BOUT[t.id],t.id);});O('periph').forEach(p=>{if(BPO[p.id])outOf(BPO[p.id],p.id);});
  const lv1=x=>x.activeLevel==='low'?0:1,on=x=>'gpio_put('+x.gpio+', '+lv1(x)+');',off=x=>'gpio_put('+x.gpio+', '+(1-lv1(x))+');';
  const protects=m=>O('periph').filter(p=>BPO[p.id]&&S.edges.some(e=>e.from===m.id&&e.to===p.id)).map(p=>BPO[p.id]);
  const directOut=t=>O('periph').filter(p=>BPO[p.id]&&S.edges.some(e=>e.from===t.id&&e.to===p.id)).map(p=>BPO[p.id]);
  if(Object.keys(OUTS).length)issue('info','Salidas del circuito en la corrida','El firmware maneja los pines que el diseño tiene enlazados: '+Object.values(OUTS).map(x=>x.part+' (GP'+x.gpio+') con '+x.ids.map(id=>byId(id).name).join(' y ')).join('; ')+'. Cada tarea activa su salida mientras trabaja y cada periférico mientras alguien lo usa: la corrida deja esos flancos en el registro de GPIO y el circuito los repite.',Object.values(OUTS).reduce((a,x)=>a.concat(x.ids),[]));
  /* marcadores de extremo a extremo: de la ISR con plazo a la tarea que la atiende */
  const eStop={};I.forEach((i,ix)=>{const outsI=S.edges.filter(e=>e.from===i.id&&kindOf(e)&&kindOf(e)!=='use');if(!(num(i.p.E)>0)||!outsI.length)return;II[i.id].mark='E:'+ix;
    outsI.forEach(e=>{const k=kindOf(e),to=byId(e.to);(k==='notify'?[to]:k==='start'?[]:consumers(to)).forEach(t=>{if(TI[t.id]&&!TI[t.id].periodic)(eStop[t.id]=eStop[t.id]||new Set()).add('E:'+ix);});});});
  /* ---- main.c ---- */
  const L=[],own=[],put=(s,id)=>{String(s).split('\n').forEach(x=>{L.push(x);own.push(id||null);});};
  const relMarks=(k,to)=>(k==='notify'||k==='callback'?[to]:['send','give','write','setbits'].includes(k)?consumers(to):[]).filter(n=>TI[n.id]&&!TI[n.id].periodic).map(n=>'em_mark_start("R:'+TI[n.id].tname+'");');
  const sig=(e,isr)=>{const k=kindOf(e),to=byId(e.to),nm=CN[to.id];
    if(k==='notify')return isr?'vTaskNotifyGiveFromISR('+H[to.id]+', &woken);':'xTaskNotifyGive('+H[to.id]+');';
    if(k==='send')return isr?'xQueueSendFromISR('+nm+', em_dato, &woken);':'xQueueSend('+nm+', em_dato, portMAX_DELAY);';
    if(k==='give')return isr?'xSemaphoreGiveFromISR('+nm+', &woken);':'xSemaphoreGive('+nm+');';
    if(k==='setbits')return isr?'xEventGroupSetBitsFromISR('+nm+', '+bitOf(e)+', &woken);   /* lo aplica la daemon */':'xEventGroupSetBits('+nm+', '+bitOf(e)+');';
    if(k==='write'){const fn=to.p.type==='message'?'xMessageBufferSend':'xStreamBufferSend';return isr?fn+'FromISR('+nm+', em_dato, '+chunkOf(to)+', &woken);':fn+'('+nm+', em_dato, '+chunkOf(to)+', portMAX_DELAY);';}
    if(k==='start')return isr?'xTimerStartFromISR('+nm+', &woken);':'xTimerStart('+nm+', 0);';return '';};
  const spin=C=>{const us=Math.min(34000000,Math.round(num(C)*1000));return us>0?'em_spin_us('+us+');':'';};
  const name=String(opt.name||S.cfg.name||'Mi firmware').replace(/[\r\n]+/g,' ').trim().slice(0,80)||'Mi firmware';
  const datoN=Math.max(1,...O('queue').map(q=>Math.round(num(q.p.size)||1)),...O('sbuf').map(chunkOf));
  put('/* Generado por RTOS Lab para el emulador: '+name.replace(/\*\//g,'* /')+'\n * Raspberry Pi Pico emulado · pico-sdk + FreeRTOS. Reproduce el modelo temporal del diseño:\n * cada tarea gasta su tiempo de cómputo con em_spin_us y marca cada activación con su nombre.\n * No lo edites a mano: se vuelve a generar desde el diagrama. */');
  put('#include <stdio.h>\n#include "FreeRTOS.h"\n#include "task.h"\n#include "queue.h"\n#include "semphr.h"');
  if(O('evgroup').length)put('#include "event_groups.h"');if(O('sbuf').length)put('#include "stream_buffer.h"\n#include "message_buffer.h"');if(O('timer').length||d)put('#include "timers.h"');
  put('#include "emulador.h"\n');
  put('#define EM_ORIGEN '+EMU.origin+'   /* ticks de arranque: en el tick 1 + EM_ORIGEN se liberan todas las tareas periódicas a la vez (instante crítico) */\n');
  put('/* Un manejador global por objeto: su nombre es el que aparece en la traza. */');
  O('queue').forEach(q=>put('static QueueHandle_t '+CN[q.id]+';   /* cola · '+Math.max(1,Math.round(num(q.p.len)||1))+' × '+Math.max(1,Math.round(num(q.p.size)||1))+' B */',q.id));
  O('sem').forEach(s=>put('static SemaphoreHandle_t '+CN[s.id]+';   /* señal '+(s.p.type==='counting'?'contador, máx '+Math.max(1,Math.round(num(s.p.max)||1)):'binaria')+' */',s.id));
  O('mutex').forEach(m=>put('static SemaphoreHandle_t '+CN[m.id]+';   /* candado: '+(m.p.type==='mutex'?'mutex con herencia de prioridad':'semáforo binario, sin herencia')+' */',m.id));
  O('evgroup').forEach(g=>put('static EventGroupHandle_t '+CN[g.id]+';',g.id));
  O('sbuf').forEach(b=>put('static '+(b.p.type==='message'?'MessageBufferHandle_t':'StreamBufferHandle_t')+' '+CN[b.id]+';   /* '+Math.round(num(b.p.size)||64)+' B · despierta al lector con '+thrOf(b)+' B */',b.id));
  O('timer').forEach(t=>put('static TimerHandle_t '+CN[t.id]+';',t.id));
  T.forEach(t=>put('static TaskHandle_t '+H[t.id]+';',t.id));
  if(O('queue').length||O('sbuf').length)put('static const uint8_t em_dato['+datoN+'];   /* contenido de relleno de colas y buffers */');
  put('');
  put('static void em_ok(int ok, const char *que)\n{\n    if (!ok) panic("RTOS Lab: no hay memoria para %s", que);\n}\n');
  O('timer').forEach(t=>{put('/* '+t.name+': callback del timer de software (corre en la daemon Tmr Svc) */\nstatic void '+FN[t.id]+'(TimerHandle_t xTimer)\n{\n    (void)xTimer;',t.id);
    if(d&&spin(d.p.C))put('    '+spin(d.p.C)+'   /* C de la daemon */',t.id);
    outs(t,'callback').forEach(x=>{relMarks('callback',x.n).forEach(m=>put('    '+m,t.id));put('    xTaskNotifyGive('+H[x.n.id]+');',t.id);});put('}\n',t.id);});
  I.forEach(i=>{const ii=II[i.id],outsI=S.edges.filter(e=>e.from===i.id&&kindOf(e)&&kindOf(e)!=='use');
    put('/* '+i.name+': '+(ii.driver==='gpio'?'interrupción del pin GP'+ii.pin+(ii.bound?' ('+ii.bound.part+' en el circuito, '+({falling:'flanco de bajada',rising:'flanco de subida'}[ii.edge]||'un disparo por flanco')+')':' (un disparo por flanco)'):'alarma de hardware cada '+Math.max(20,Math.round(ii.T*1000))+' µs')+' · WCET '+ms(ii.C)+' */\nstatic void '+FN[i.id]+'(void)\n{\n    BaseType_t woken = pdFALSE;',i.id);
    if(ii.debounce>0)put('    static uint32_t ultimo = 0;   /* antirrebote: '+ms(ii.debounce)+' */\n    uint32_t ahora = time_us_32();\n    if (ultimo != 0 && ahora - ultimo < '+Math.round(ii.debounce*1000)+'u) return;\n    ultimo = ahora;',i.id);
    put('    em_isr_enter('+ii.num+');',i.id);
    if(spin(ii.C))put('    '+spin(ii.C),i.id);if(ii.mark)put('    em_mark_start("'+ii.mark+'");   /* plazo de extremo a extremo: '+ms(ii.E)+' */',i.id);
    outsI.forEach(e=>{relMarks(kindOf(e),byId(e.to)).forEach(m=>put('    '+m,i.id));put('    '+sig(e,true),i.id);});
    put('    em_isr_exit('+ii.num+');\n    '+(i.p.yield?'portYIELD_FROM_ISR(woken);':'(void)woken;   /* sin portYIELD_FROM_ISR: la tarea despertada espera al siguiente tick */')+'\n}\n',i.id);
    if(ii.driver==='alarm'){ii.fn=uniq('alarma_'+CN[i.id]);ii.rt=uniq('rt_'+CN[i.id]);put('static repeating_timer_t '+ii.rt+';\nstatic bool '+ii.fn+'(repeating_timer_t *rt)\n{\n    (void)rt;\n    '+FN[i.id]+'();\n    return true;\n}\n',i.id);}});
  const GP=I.filter(i=>II[i.id].driver==='gpio');
  if(GP.length){put('/* El Pico tiene una sola interrupción para todos los pines: se reparte por número de GPIO. */\nstatic void em_gpio_irq(uint gpio, uint32_t events)\n{\n    (void)events;\n    switch (gpio) {');GP.forEach(i=>put('    case '+II[i.id].pin+': '+FN[i.id]+'(); break;',i.id));put('    default: break;\n    }\n}\n');}
  T.forEach(t=>{const ti=TI[t.id],a=ins(t),w=ti.wait,mk=cstr(ti.tname);
    put('/* '+t.name+': prioridad '+ti.fprio+(ti.fprio!==ti.prio?' (en el diseño, '+ti.prio+')':'')+' · '+(ti.periodic?'periódica, T '+ms(ti.T):'por eventos, T '+ms(TM[t.id]))+' · C '+ms(ti.C)+' */\nstatic void '+FN[t.id]+'(void *arg)\n{\n    (void)arg;',t.id);
    a.forEach(x=>{const k=kindOf(x.e);if(k==='recv')put('    static uint8_t dato_'+CN[x.n.id]+'['+Math.max(1,Math.round(num(x.n.p.size)||1))+'];',t.id);if(k==='read')put('    static uint8_t buf_'+CN[x.n.id]+'['+Math.max(1,Math.round(num(x.n.p.size)||64))+'];',t.id);});
    if(ti.periodic)put('    TickType_t wake = 1;\n    vTaskDelayUntil(&wake, EM_ORIGEN);   /* origen común a todas las tareas */',t.id);
    put('    for (;;) {',t.id);
    if(ti.periodic){put('        em_mark_start('+mk+');',t.id);
      a.forEach(x=>{const k=kindOf(x.e),nm=CN[x.n.id];   // periódica con entradas: las vacía sin esperar
        if(k==='recv')put('        while (xQueueReceive('+nm+', dato_'+nm+', 0) == pdPASS) { }',t.id);
        if(k==='read')put('        (void)'+(x.n.p.type==='message'?'xMessageBufferReceive':'xStreamBufferReceive')+'('+nm+', buf_'+nm+', sizeof buf_'+nm+', 0);',t.id);
        if(k==='take')put('        while (xSemaphoreTake('+nm+', 0) == pdPASS) { }',t.id);
        if(k==='waitbits')put('        (void)xEventGroupWaitBits('+nm+', '+bitsOf(x.n)+', pdTRUE, pdFALSE, 0);',t.id);});
      if(a.some(x=>['notify','callback'].includes(kindOf(x.e))))put('        (void)ulTaskNotifyTake(pdTRUE, 0);',t.id);}
    else{const o=w.o&&byId(w.o),nm=o&&CN[o.id];
      if(w.k==='notify')put('        ulTaskNotifyTake('+(ti.rel.mode==='fifo'?'pdFALSE':'pdTRUE')+', portMAX_DELAY);',t.id);
      else if(w.k==='recv')put('        xQueueReceive('+nm+', dato_'+nm+', portMAX_DELAY);',t.id);
      else if(w.k==='take')put('        xSemaphoreTake('+nm+', portMAX_DELAY);',t.id);
      else if(w.k==='waitbits')put('        (void)xEventGroupWaitBits('+nm+', '+bitsOf(o)+', pdTRUE, pdFALSE, portMAX_DELAY);',t.id);
      else if(w.k==='read')put('        { size_t n = 0;   /* junta el nivel de disparo: '+thrOf(o)+' B */\n          while (n < '+thrOf(o)+') n += '+(o.p.type==='message'?'xMessageBufferReceive':'xStreamBufferReceive')+'('+nm+', buf_'+nm+', sizeof buf_'+nm+', portMAX_DELAY); }',t.id);
      else put('        vTaskSuspend(NULL);',t.id);
      put('        em_mark_start('+mk+');',t.id);}
    const myOut=(BOUT[t.id]?[BOUT[t.id]]:[]).concat(directOut(t));
    myOut.forEach(x=>put('        '+on(x)+'   /* '+x.part+' activo mientras '+t.name.replace(/\*\//g,'* /')+' trabaja */',t.id));
    let dep=0;const ind=()=>'        '+'    '.repeat(dep);
    stepsOf(t).slice(1).forEach(st=>{
      if(st.k==='run'){if(spin(st.C))put(ind()+spin(st.C),t.id);}
      else if(st.k==='lock'){const m=byId(st.m);if(!m)return;put(ind()+'xSemaphoreTake('+CN[m.id]+', portMAX_DELAY);',t.id);dep++;protects(m).forEach(x=>put(ind()+on(x)+'   /* '+x.part+': '+m.name.replace(/\*\//g,'* /')+' tomado */',t.id));}
      else if(st.k==='unlock'){const m=byId(st.m);if(!m)return;protects(m).forEach(x=>put(ind()+off(x),t.id));dep=Math.max(0,dep-1);put(ind()+'xSemaphoreGive('+CN[m.id]+');',t.id);}
      else if(st.k==='print')put(ind()+'puts('+cstr(st.text||'')+');',t.id);
      else if(st.k==='out'){const e=S.edges.find(x=>x.id===st.e);if(!e||!byId(e.to)||!kindOf(e))return;relMarks(kindOf(e),byId(e.to)).forEach(m=>put(ind()+m,t.id));put(ind()+sig(e,false),t.id);}});
    myOut.forEach(x=>put('        '+off(x),t.id));
    [...(eStop[t.id]||[])].forEach(m=>put('        em_mark_stop("'+m+'");',t.id));
    put('        em_mark_stop('+mk+');',t.id);
    if(ti.periodic)put('        vTaskDelayUntil(&wake, pdMS_TO_TICKS('+ti.T+'));',t.id);
    put('    }\n}\n',t.id);});
  if(needArr){put('/* Arranque: deja la daemon con la prioridad del diseño, habilita las interrupciones un tick antes del origen\n * y arranca los timers periódicos justo en el origen. Después se borra. */\nstatic void em_arranque(void *arg)\n{\n    TickType_t wake = 1;\n    (void)arg;');
    if(d)put('    vTaskPrioritySet(xTimerGetTimerDaemonTaskHandle(), '+fp(d.p.prio)+');   /* configTIMER_TASK_PRIORITY del diseño */',d.id);
    put('    vTaskDelayUntil(&wake, EM_ORIGEN - 1);');
    const edgeC=i=>({falling:'GPIO_IRQ_EDGE_FALL',rising:'GPIO_IRQ_EDGE_RISE'}[II[i.id].bound&&II[i.id].edge]||'GPIO_IRQ_EDGE_RISE | GPIO_IRQ_EDGE_FALL');
    GP.forEach((i,k)=>put('    '+(k?'gpio_set_irq_enabled('+II[i.id].pin+', '+edgeC(i)+', true);':'gpio_set_irq_enabled_with_callback('+II[i.id].pin+', '+edgeC(i)+', true, em_gpio_irq);'),i.id));
    I.filter(i=>II[i.id].driver==='alarm').forEach(i=>put('    add_repeating_timer_us(-'+Math.max(20,Math.round(II[i.id].T*1000))+', '+II[i.id].fn+', NULL, &'+II[i.id].rt+');',i.id));
    if(O('timer').some(t=>t.p.auto))put('    vTaskDelayUntil(&wake, 1);   /* origen: los timers periódicos arrancan con las tareas */');
    O('timer').filter(t=>t.p.auto).forEach(t=>put('    xTimerStart('+CN[t.id]+', 0);',t.id));
    put('    vTaskDelete(NULL);\n}\n');}
  put('int main(void)\n{\n    stdio_init_all();\n    puts('+cstr('RTOS Lab: '+name+' · '+T.length+' tarea'+(T.length===1?'':'s')+', '+I.length+' ISR')+');');
  O('queue').forEach(q=>put('    '+CN[q.id]+' = xQueueCreate('+Math.max(1,Math.round(num(q.p.len)||1))+', '+Math.max(1,Math.round(num(q.p.size)||1))+');\n    em_ok('+CN[q.id]+' != NULL, '+cstr(q.name)+');',q.id));
  O('sem').forEach(s=>put('    '+CN[s.id]+' = '+(s.p.type==='counting'?'xSemaphoreCreateCounting('+Math.max(1,Math.round(num(s.p.max)||1))+', 0);':'xSemaphoreCreateBinary();')+'\n    em_ok('+CN[s.id]+' != NULL, '+cstr(s.name)+');',s.id));
  O('mutex').forEach(m=>put('    '+CN[m.id]+' = '+(m.p.type==='mutex'?'xSemaphoreCreateMutex();':'xSemaphoreCreateBinary();')+'\n    em_ok('+CN[m.id]+' != NULL, '+cstr(m.name)+');'+(m.p.type==='mutex'?'':'\n    xSemaphoreGive('+CN[m.id]+');   /* candado sin herencia: empieza libre */'),m.id));
  O('evgroup').forEach(g=>put('    '+CN[g.id]+' = xEventGroupCreate();\n    em_ok('+CN[g.id]+' != NULL, '+cstr(g.name)+');',g.id));
  O('sbuf').forEach(b=>put('    '+CN[b.id]+' = '+(b.p.type==='message'?'xMessageBufferCreate('+Math.round(num(b.p.size)||64)+');':'xStreamBufferCreate('+Math.round(num(b.p.size)||64)+', '+thrOf(b)+');')+'\n    em_ok('+CN[b.id]+' != NULL, '+cstr(b.name)+');',b.id));
  O('timer').forEach(t=>put('    '+CN[t.id]+' = xTimerCreate('+cstr(ascii(t.name).slice(0,15))+', pdMS_TO_TICKS('+Math.max(1,Math.round(num(t.p.T)))+'), '+(t.p.auto?'pdTRUE':'pdFALSE')+', NULL, '+FN[t.id]+');\n    em_ok('+CN[t.id]+' != NULL, '+cstr(t.name)+');',t.id));
  T.forEach(t=>put('    em_ok(xTaskCreate('+FN[t.id]+', '+cstr(TI[t.id].tname)+', '+stackOf(t)+', NULL, '+TI[t.id].fprio+', &'+H[t.id]+') == pdPASS, '+cstr(t.name)+');',t.id));
  if(needArr)put('    em_ok(xTaskCreate(em_arranque, "arranque", 256, NULL, configMAX_PRIORITIES - 1, NULL) == pdPASS, "arranque");');
  GP.forEach(i=>{const x=II[i.id];put('    gpio_init('+x.pin+');\n    gpio_set_dir('+x.pin+', GPIO_IN);',i.id);if(x.bound)put('    '+(x.pull==='up'?'gpio_pull_up('+x.pin+');   /* '+x.bound.part+' cierra a GND: pull-up interno */':x.pull==='down'?'gpio_pull_down('+x.pin+');   /* '+x.bound.part+' cierra a 3V3: pull-down interno */':'gpio_disable_pulls('+x.pin+');   /* el circuito ya tiene resistencia de pull */'),i.id);});
  Object.values(OUTS).forEach(x=>put('    gpio_init('+x.gpio+');   /* '+x.part+' (activo en '+(x.activeLevel==='low'?'bajo':'alto')+') */\n    gpio_set_dir('+x.gpio+', GPIO_OUT);\n    '+off(x),x.ids[0]));
  put('    vTaskStartScheduler();\n    for (;;) { }\n}');
  const main=L.join('\n')+'\n';
  const ini='; Generado por RTOS Lab para el emulador (proyecto libre: Raspberry Pi Pico, pico-sdk + FreeRTOS).\n[env:rpi_pico]\nboard = pico\nframework = pico-sdk\nbuild_flags = -DEMULADOR_TRACE=1\n';
  const diagram=CIRC&&S.circuit?CIRC.text(S.circuit):JSON.stringify({version:1,author:'RTOS Lab',editor:'emulador',parts:[{type:'wokwi-pi-pico',id:'pico',top:10,left:330,attrs:{}}],connections:[]},null,2)+'\n';
  const circIn=I.filter(i=>II[i.id].bound&&II[i.id].driver==='gpio').map(i=>({gpio:II[i.id].pin,part:II[i.id].bound.part,activeLevel:II[i.id].bound.activeLevel,isr:i.id}));
  const watch=[...new Set([25].concat(circIn.map(x=>x.gpio),Object.keys(OUTS).map(Number)))].sort((a,b)=>a-b);
  const signal=new Set(O('sem').map(s=>s.id));
  const map={v:1,name,origin:EMU.origin,leadMs:lead,designMs:dur,durationMs:total,
    tasks:T.map(t=>TI[t.id]),isrs:I.map(i=>II[i.id]),
    objs:S.nodes.filter(n=>CN[n.id]&&!['task','isr'].includes(n.kind)).map(n=>({id:n.id,name:n.name,cname:CN[n.id],kind:n.kind,signal:signal.has(n.id)})),
    daemon:d?{id:d.id,name:d.name,prio:num(d.p.prio),fprio:fp(d.p.prio)}:null,prios:lv.map(p=>[fp(p),p]),
    rules:I.filter(i=>II[i.id].mark).map(i=>({kind:'marker',id:i.name,maxUs:II[i.id].E*1000,label:'Respuesta a '+i.name+' en menos de '+fms(II[i.id].E)})),
    lines:{'src/main.c':own},circuit:{inputs:circIn,outputs:Object.values(OUTS).map(x=>({gpio:x.gpio,part:x.part,activeLevel:x.activeLevel,kind:x.kind,ids:x.ids})),auto:I.filter(i=>II[i.id].driver==='gpio'&&!II[i.id].bound).map(i=>({isr:i.id,gpio:II[i.id].pin}))}};
  T.forEach(t=>{const w=TI[t.id].wait;if(w&&w.o){const o=byId(w.o);TI[t.id].waitName=o?o.name:null;TI[t.id].evwait=w.k==='waitbits';}});
  return {ok:!issues.some(i=>i.st==='fail'),issues,files:[{name:'src/main.c',lang:'cpp',text:main},{name:'platformio.ini',lang:'plaintext',text:ini},{name:'diagram.json',lang:'json',text:diagram}],
    run:{durationMs:total,name,stimuli,watchPins:watch},map};}

return {genEmulador,isTick,nid,byId,kindOf,outs,ins,daemonNeeded,daemon,genFreeRTOS,genZephyr,genFreeRTOSConfig,genZephyrConf,genZephyrCMake,genProject,zephyrToFreeRTOS,rate,TM,TSRC,Tof,actLabel,analyze,genCode,parseC,layout,derivedSteps,stepsOf,modelOf,syncSteps,stepLabel,lockEdges,outEdges,simulateDesign};
}

/* ---------- linter de C para FreeRTOS y Zephyr ----------
   Revisa reglas de uso del RTOS que el compilador no ve: qué se puede llamar desde una ISR,
   candados sin soltar, tareas que retornan, bloqueos dentro de secciones críticas…
   Devuelve [{line,col,endCol,sev:'error'|'warn'|'info',rule,msg}] (line y col desde 1). */
function lintC(src){
  const out=[];if(!src)return out;
  // comentarios y cadenas → espacios (se conservan posiciones y saltos de línea)
  let c='';{let i=0;const n=src.length;while(i<n){const ch=src[i],nx=src[i+1];
    if(ch==='/'&&nx==='*'){const j=src.indexOf('*/',i+2),e=j<0?n:j+2;c+=src.slice(i,e).replace(/[^\n]/g,' ');i=e;}
    else if(ch==='/'&&nx==='/'){let e=src.indexOf('\n',i);if(e<0)e=n;c+=' '.repeat(e-i);i=e;}
    else if(ch==='"'||ch==="'"){let j=i+1;while(j<n&&src[j]!==ch&&src[j]!=='\n'){if(src[j]==='\\')j++;j++;}c+=ch+' '.repeat(Math.max(0,j-i-1))+(j<n&&src[j]===ch?ch:'');i=Math.min(n,j+1);}
    else{c+=ch;i++;}}}
  const lineStart=[0];for(let i=0;i<c.length;i++)if(c[i]==='\n')lineStart.push(i+1);
  const pos=ix=>{let lo=0,hi=lineStart.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(lineStart[m]<=ix)lo=m;else hi=m-1;}return {line:lo+1,col:ix-lineStart[lo]+1};};
  const add=(ix,len,sev,rule,msg)=>{const p=pos(ix);out.push({line:p.line,col:p.col,endCol:p.col+len,sev,rule,msg});};
  const zephyr=/\bk_(sem|mutex|msgq|pipe|event|timer|thread|sleep|msleep)\w*\s*\(|K_THREAD_DEFINE|<zephyr\//.test(c);
  // funciones definidas en el nivel superior
  const fns=[];{const re=/(^|[;}\n])\s*((?:static\s+|inline\s+|extern\s+)*[A-Za-z_][\w\s\*]*?[\s\*])([A-Za-z_]\w*)\s*\(([^;{}()]*)\)\s*\{/g;let m;
    while((m=re.exec(c))){const name=m[3];if(/^(if|for|while|switch|return|else|do|sizeof)$/.test(name))continue;const open=m.index+m[0].length-1;let d=1,j=open+1;while(j<c.length&&d){if(c[j]==='{')d++;else if(c[j]==='}')d--;j++;}
      fns.push({name,ret:m[2].trim(),nameIx:m.index+m[0].lastIndexOf(name+'(')<0?m.index:m.index+m[0].indexOf(name,m[1].length),start:open,end:j,body:c.slice(open,j)});re.lastIndex=j;}}
  // quién corre en qué contexto
  const names=(re,g)=>{const s=new Set();let m;while((m=re.exec(c)))s.add(m[g]);return s;};
  const taskFns=new Set([...names(/\bxTaskCreate(?:PinnedToCore|Static)?\s*\(\s*&?\s*(\w+)/g,1),...names(/\bK_THREAD_DEFINE\s*\(\s*\w+\s*,[^,]+,\s*(\w+)/g,1),...names(/\bk_thread_create\s*\([^,]+,[^,]+,[^,]+,\s*(\w+)/g,1)]);
  const tmrFns=names(/\bxTimerCreate(?:Static)?\s*\((?:[^,()]|\([^()]*\))*,(?:[^,()]|\([^()]*\))*,(?:[^,()]|\([^()]*\))*,(?:[^,()]|\([^()]*\))*,\s*(\w+)/g,1);
  const isrFns=new Set([...names(/\bIRQ_(?:DIRECT_)?CONNECT\s*\([^,]+,[^,]+,\s*(\w+)/g,1),...names(/\bK_TIMER_DEFINE\s*\(\s*\w+\s*,\s*(\w+)/g,1),...names(/\bk_timer_init\s*\([^,]+,\s*(\w+)/g,1),...names(/\bgpio_init_callback\s*\([^,]+,\s*(\w+)/g,1)]);
  isrFns.delete('NULL');tmrFns.delete('NULL');
  const ctxOf=f=>isrFns.has(f.name)||/(_IRQHandler|_isr|_ISR|_Handler)$|^ISR_/.test(f.name)?'isr':tmrFns.has(f.name)?'timer':taskFns.has(f.name)?'task':'';
  const mutexes=new Set([...names(/\b(\w+)\s*=\s*xSemaphoreCreate(?:Recursive)?Mutex(?:Static)?\s*\(/g,1),...names(/\bK_MUTEX_DEFINE\s*\(\s*(\w+)/g,1)]);
  const each=(f,re,cb)=>{let m;re.lastIndex=0;while((m=re.exec(f.body)))cb(m,f.start+m.index);};
  const BLOCK=/\b(xQueueSend(?:ToBack|ToFront)?|xQueueReceive|xQueuePeek|xSemaphoreTake|xSemaphoreGive|vTaskDelay|vTaskDelayUntil|xTaskDelayUntil|xTaskNotifyGive|xTaskNotify|ulTaskNotifyTake|xTaskNotifyWait|xEventGroupSetBits|xEventGroupClearBits|xEventGroupWaitBits|xEventGroupSync|xStreamBufferSend|xStreamBufferReceive|xMessageBufferSend|xMessageBufferReceive|xTimerStart|xTimerStop|xTimerReset|xTimerChangePeriod|taskENTER_CRITICAL|taskEXIT_CRITICAL)\s*\(/g;
  const FROMISR=/\b(x|v|ul|ux)\w+FromISR\s*\(|\b(portYIELD_FROM_ISR|portEND_SWITCHING_ISR)\s*\(/g;
  const WAITS=/\b(xQueueSend(?:ToBack|ToFront)?|xQueueReceive|xSemaphoreTake|ulTaskNotifyTake|xTaskNotifyWait|xEventGroupWaitBits|xStreamBufferReceive|xStreamBufferSend|xMessageBufferReceive|vTaskDelay|vTaskDelayUntil|xTaskDelayUntil)\s*\(/g;
  const argsAt=(text,ix)=>{let d=0,j=text.indexOf('(',ix);const s=j;for(;j<text.length;j++){if(text[j]==='(')d++;else if(text[j]===')'&&!--d)break;}return text.slice(s+1,j);};
  fns.forEach(f=>{const ctx=ctxOf(f);
    if(ctx==='isr'){
      each(f,BLOCK,(m,ix)=>{const isCrit=/CRITICAL/.test(m[1]);add(ix,m[1].length,'error','isr-api',isCrit?m[1]+'() no se usa en una ISR: usa taskENTER_CRITICAL_FROM_ISR() / taskEXIT_CRITICAL_FROM_ISR().':m[1]+'() no se puede llamar desde una ISR ('+f.name+'): puede bloquear o corromper el kernel. Usa la variante …FromISR.');});
      const woken=/\b\w+FromISR\s*\((?:[^()]|\([^()]*\))*&\s*\w+/.test(f.body),yields=/\bport(YIELD_FROM_ISR|END_SWITCHING_ISR)\s*\(/.test(f.body);
      if(woken&&!yields){const m=/\b\w+FromISR\b/.exec(f.body);add(f.start+m.index,m[0].length,'warn','isr-yield','La ISR '+f.name+' despierta una tarea pero no llama portYIELD_FROM_ISR(): la tarea espera hasta el siguiente tick.');}
      each(f,/\b(printf|puts|malloc|free|pvPortMalloc|vPortFree)\s*\(/g,(m,ix)=>add(ix,m[1].length,'warn','isr-libc',m[1]+'() dentro de una ISR: no es reentrante y puede tardar mucho. Difiere el trabajo a una tarea.'));
      each(f,/\b(k_mutex_lock|k_mutex_unlock|k_sleep|k_msleep|k_usleep|k_thread_join|k_condvar_wait)\s*\(/g,(m,ix)=>add(ix,m[1].length,'error','isr-api',m[1]+'() no se puede llamar desde una ISR ('+f.name+').'));
      each(f,/\b(k_sem_take|k_msgq_put|k_msgq_get|k_pipe_write|k_pipe_read|k_event_wait|k_queue_get|k_fifo_get)\s*\(/g,(m,ix)=>{const a=argsAt(f.body,ix-f.start);if(/\bK_(FOREVER|MSEC|SECONDS|USEC|TICKS)\b/.test(a))add(ix,m[1].length,'error','isr-wait',m[1]+'() con espera dentro de una ISR ('+f.name+'): en contexto de interrupción solo se permite K_NO_WAIT.');});
      each(f,/\b(\w+FromISR)\s*\(\s*(\w+)/g,(m,ix)=>{if(mutexes.has(m[2]))add(ix,m[1].length,'error','isr-mutex','Un mutex ('+m[2]+') no se puede usar desde una ISR: la herencia de prioridad no tiene sentido ahí. Usa un semáforo binario.');});
    }else{
      each(f,FROMISR,(m,ix)=>{if(ctx==='task'||ctx==='timer')add(ix,m[0].replace(/\s*\($/,'').length,'error','task-fromisr',m[0].replace(/\s*\($/,'')+'() es para interrupciones; '+f.name+' corre como '+(ctx==='task'?'tarea':'callback de timer')+'. Usa la variante normal.');});
    }
    if(ctx==='timer'){
      each(f,WAITS,(m,ix)=>{const a=argsAt(f.body,ix-f.start);if(/^vTaskDelay|DelayUntil/.test(m[1])||/portMAX_DELAY|pdMS_TO_TICKS/.test(a))add(ix,m[1].length,'warn','timer-block',m[1]+'() bloquea dentro de un callback de timer: detiene la tarea daemon y retrasa todos los timers. Usa espera 0 o difiere a una tarea.');});
    }
    if(ctx==='task'){
      const loops=/\bfor\s*\(\s*;\s*;\s*\)|\bwhile\s*\(\s*(1|true|TRUE|pdTRUE)\s*\)/.test(f.body),del=/\b(vTaskDelete\s*\(\s*NULL|k_thread_abort)\b/.test(f.body);
      if(!loops&&!del&&!zephyr)add(f.nameIx,f.name.length,'error','task-return','La tarea '+f.name+' no tiene lazo infinito ni vTaskDelete(NULL): si la función retorna, FreeRTOS falla.');
      if(loops&&!zephyr){const blocks=/\b(vTaskDelay|vTaskDelayUntil|xTaskDelayUntil|xQueueReceive|xSemaphoreTake|ulTaskNotifyTake|xTaskNotifyWait|xEventGroupWaitBits|xStreamBufferReceive|xMessageBufferReceive|xQueueSend|taskYIELD)\s*\(/.test(f.body);
        if(!blocks)add(f.nameIx,f.name.length,'warn','task-busy','La tarea '+f.name+' nunca se bloquea: las tareas de menor prioridad no correrán jamás.');
        const onlyDelay=/\bvTaskDelay\s*\(/.test(f.body)&&!/\b(vTaskDelayUntil|xTaskDelayUntil|xQueueReceive|xSemaphoreTake|ulTaskNotifyTake|xTaskNotifyWait|xEventGroupWaitBits|xStreamBufferReceive|xMessageBufferReceive)\s*\(/.test(f.body);
        if(onlyDelay){const m=/\bvTaskDelay\b/.exec(f.body);add(f.start+m.index,m[0].length,'info','delay-drift','vTaskDelay() cuenta desde que termina el trabajo: el periodo se corre. Para una tarea periódica usa vTaskDelayUntil().');}}
      if(loops&&zephyr){const blocks=/\bk_(sleep|msleep|usleep|sem_take|msgq_get|msgq_put|pipe_read|event_wait|mutex_lock|yield|timer_status_sync|poll|condvar_wait|queue_get|fifo_get)\s*\(/.test(f.body);
        if(!blocks)add(f.nameIx,f.name.length,'warn','task-busy','El hilo '+f.name+' nunca se bloquea: los hilos de menor prioridad no correrán jamás.');}
    }
    // candados: cada toma con su liberación en la misma función
    const bal={};
    each(f,/\b(xSemaphoreTake|xSemaphoreGive|k_mutex_lock|k_mutex_unlock)\s*\(\s*&?\s*(\w+)/g,(m,ix)=>{if(!mutexes.has(m[2]))return;const b=bal[m[2]]||(bal[m[2]]={t:0,g:0,ix,len:m[1].length});if(/Take|lock$/.test(m[1])&&!/unlock/.test(m[1])){b.t++;b.ix=ix;b.len=m[1].length;}else b.g++;});
    Object.keys(bal).forEach(k=>{const b=bal[k];if(b.t>b.g)add(b.ix,b.len,'warn','mutex-unbalanced','El mutex '+k+' se toma en '+f.name+' y no se libera en la misma función: quien lo espere queda bloqueado.');
      else if(b.g>b.t)add(b.ix,b.len,'warn','mutex-unbalanced','El mutex '+k+' se libera en '+f.name+' sin haberlo tomado ahí: solo su dueño puede soltarlo.');});
    // secciones críticas: sin bloqueos dentro y siempre cerradas
    {const re=/\btask(ENTER|EXIT)_CRITICAL\s*\(|\b(irq_lock)\s*\(|\b(irq_unlock)\s*\(/g;let m,open=-1,depth=0;re.lastIndex=0;
      while((m=re.exec(f.body))){const enter=m[1]==='ENTER'||!!m[2];if(enter){if(!depth)open=m.index;depth++;}else{depth--;if(depth===0&&open>=0){const seg=f.body.slice(open,m.index);let w;WAITS.lastIndex=0;
        const ZW=/\bk_(sleep|msleep|sem_take|msgq_get|mutex_lock|event_wait|pipe_read)\s*\(/g;
        while((w=WAITS.exec(seg))||(w=ZW.exec(seg)))add(f.start+open+w.index,w[0].replace(/\s*\($/,'').length,'error','critical-block',w[0].replace(/\s*\($/,'')+'() dentro de una sección crítica: con las interrupciones deshabilitadas no se puede bloquear.');open=-1;}if(depth<0)depth=0;}}
      if(depth>0)add(f.start+open,20,'warn','critical-open','La sección crítica abierta en '+f.name+' no se cierra en la misma función.');}
  });
  // manejadores declarados que nadie usa
  {const re=/\b(?:static\s+)?(QueueHandle_t|SemaphoreHandle_t|TimerHandle_t|EventGroupHandle_t|StreamBufferHandle_t|MessageBufferHandle_t|TaskHandle_t)\s+(\w+)\s*(?:=\s*NULL\s*)?;/g;let m;
    while((m=re.exec(c))){const w=new RegExp('\\b'+m[2]+'\\b','g');if((c.match(w)||[]).length<2)add(m.index+m[0].indexOf(m[2]),m[2].length,'warn','unused-handle','El manejador '+m[2]+' se declara pero no se usa.');
      else if(!new RegExp('\\b'+m[2]+'\\s*=|&\\s*'+m[2]+'\\b').test(c.slice(0,m.index)+c.slice(m.index+m[0].length)))add(m.index+m[0].indexOf(m[2]),m[2].length,'warn','null-handle','El manejador '+m[2]+' se usa pero nunca se crea (queda en NULL).');}}
  out.sort((a,b)=>a.line-b.line||a.col-b.col);return out;}

/* ---------- ZIP sin compresión (para descargar el proyecto) ---------- */
function zipStore(files,date){
  const enc=s=>{if(typeof s!=='string')return s;if(typeof TextEncoder!=='undefined')return new TextEncoder().encode(s);return Uint8Array.from(Buffer.from(s,'utf8'));};
  const T=zipStore.T||(zipStore.T=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let k=n;for(let i=0;i<8;i++)k=k&1?0xEDB88320^(k>>>1):k>>>1;t[n]=k>>>0;}return t;})());
  const crc=b=>{let k=0xFFFFFFFF;for(let i=0;i<b.length;i++)k=T[(k^b[i])&255]^(k>>>8);return (k^0xFFFFFFFF)>>>0;};
  const d=date||new Date(),dt=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate(),tm=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1);
  const parts=[],cen=[];let off=0;
  const u16=v=>[v&255,(v>>>8)&255],u32=v=>[v&255,(v>>>8)&255,(v>>>16)&255,(v>>>24)&255];
  files.forEach(f=>{const name=enc(f.name),data=enc(f.text!=null?f.text:f.data),k=crc(data);
    const head=[0x50,0x4B,3,4,...u16(20),...u16(0x0800),...u16(0),...u16(tm),...u16(dt),...u32(k),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0)];
    parts.push(Uint8Array.from(head),name,data);
    cen.push(Uint8Array.from([0x50,0x4B,1,2,...u16(20),...u16(20),...u16(0x0800),...u16(0),...u16(tm),...u16(dt),...u32(k),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(off)]),name);
    off+=head.length+name.length+data.length;});
  const cenLen=cen.reduce((a,b)=>a+b.length,0);
  const end=Uint8Array.from([0x50,0x4B,5,6,...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(cenLen),...u32(off),...u16(0)]);
  const all=[...parts,...cen,end],res=new Uint8Array(all.reduce((a,b)=>a+b.length,0));let p=0;all.forEach(b=>{res.set(b,p);p+=b.length;});return res;}

/* ---------- versiones: firma, diferencias y resumen de un diseño (sin tocar el estado vivo) ---------- */
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v===undefined?null:v);
const propsOf=n=>Object.assign({},DEF[n.kind],n.p);
const edgeProps=e=>{const o={};for(const k in e)if(!['id','from','to','via'].includes(k))o[k]=e[k];return o;};
/* ---------- el circuito del proyecto (diagram.json del Pico) en las versiones ----------
   La lógica que entiende el circuito vive en circuito.js, que se registra aquí con useCircuit (si no está, el circuito se guarda y se compara igual,
   pero sin mapa de pines). Lo de aquí es puro: firma y diferencias por pieza y por cable, sin posiciones ni trazado ni color de los cables. */
let CIRC=null;
function useCircuit(h){CIRC=h||null;}
const cParts=c=>c&&Array.isArray(c.parts)?c.parts:[],cWires=c=>c&&Array.isArray(c.connections)?c.connections:[];
const wireKey=w=>[String(w[0]),String(w[1])].sort().join(' ↔ ');
/* null si no hay circuito o si solo está la placa, sin cables: así un diseño sin circuito conserva la firma de siempre */
function circuitCanon(c){const P=cParts(c),W=cWires(c);if(!P.some(p=>!BOARD_TYPES.has(p.type))&&!W.length)return null;
  return [P.map(p=>stable([p.id,p.type,p.attrs||{}])).sort(),W.map(wireKey).sort()];}
/* Diferencias del circuito de a (antes) a b (después): piezas por id (tipo y atributos), cables por sus dos extremos (color aparte); moved: piezas que solo se movieron */
function circuitDiff(a,b){const A=new Map(cParts(a).map(p=>[p.id,p])),B=new Map(cParts(b).map(p=>[p.id,p])),brief=p=>Object.assign({id:p.id,type:p.type},p.attrs&&Object.keys(p.attrs).length?{attrs:clone(p.attrs)}:{});
  const res={partsAdded:cParts(b).filter(p=>!A.has(p.id)).map(brief),partsRemoved:cParts(a).filter(p=>!B.has(p.id)).map(brief),partsChanged:[],wiresAdded:[],wiresRemoved:[],wiresChanged:[],moved:0};
  cParts(b).forEach(p=>{const o=A.get(p.id);if(!o)return;const props=[];if(o.type!==p.type)props.push({k:'type',from:o.type,to:p.type});
    diffProps(o.attrs||{},p.attrs||{}).forEach(x=>props.push({k:'attr:'+x.k,from:x.from,to:x.to}));if(props.length)res.partsChanged.push(Object.assign(brief(p),{props}));
    else if((o.top||0)!==(p.top||0)||(o.left||0)!==(p.left||0)||(o.rotate||0)!==(p.rotate||0))res.moved++;});
  const WA=new Map(cWires(a).map(w=>[wireKey(w),w])),WB=new Map(cWires(b).map(w=>[wireKey(w),w])),we=w=>({key:wireKey(w),from:String(w[0]),to:String(w[1]),color:w[2]||''});
  WB.forEach((w,k)=>{const o=WA.get(k);if(!o)res.wiresAdded.push(we(w));else if((o[2]||'')!==(w[2]||''))res.wiresChanged.push(Object.assign(we(w),{props:[{k:'color',from:o[2]||'',to:w[2]||''}]}));});
  WA.forEach((w,k)=>{if(!WB.has(k))res.wiresRemoved.push(we(w));});
  res.n=res.partsAdded.length+res.partsRemoved.length+res.partsChanged.length+res.wiresAdded.length+res.wiresRemoved.length+res.wiresChanged.length;
  return res;}
/* Firma del diseño sin posiciones, vista, selección ni orden: mover bloques (o piezas del circuito) no cambia la firma */
function designSig(d){d=d||{};
  const N=(d.nodes||[]).map(n=>stable([n.id,n.kind,n.name,propsOf(n)])).sort(),E=(d.edges||[]).map(e=>stable([e.from,e.to,edgeProps(e)])).sort(),C=circuitCanon(d.circuit);
  return C?stable([N,E,d.cfg||{},C]):stable([N,E,d.cfg||{}]);}
function diffProps(a,b){const out=[];[...new Set(Object.keys(a).concat(Object.keys(b)))].sort().forEach(k=>{if(stable(a[k])!==stable(b[k]))out.push({k,from:a[k],to:b[k]});});return out;}
/* Diferencias de a (antes) a b (después): los bloques se emparejan por id; x, y y el trazado de las conexiones no cuentan */
function designDiff(a,b){a=a||{};b=b||{};const an=a.nodes||[],bn=b.nodes||[],ae=a.edges||[],be=b.edges||[];
  const A=new Map(an.map(n=>[n.id,n])),B=new Map(bn.map(n=>[n.id,n])),brief=n=>({id:n.id,name:n.name,kind:n.kind});
  const res={added:bn.filter(n=>!A.has(n.id)).map(brief),removed:an.filter(n=>!B.has(n.id)).map(brief),changed:[],edgesAdded:[],edgesRemoved:[],edgesChanged:[],cfg:diffProps(a.cfg||{},b.cfg||{})};
  bn.forEach(n=>{const o=A.get(n.id);if(!o)return;const props=[];if(o.kind!==n.kind)props.push({k:'kind',from:o.kind,to:n.kind});if(o.name!==n.name)props.push({k:'name',from:o.name,to:n.name});
    diffProps(propsOf(o),propsOf(n)).forEach(x=>props.push(x));if(props.length)res.changed.push({id:n.id,name:n.name,kind:n.kind,props});});
  const key=e=>e.from+'→'+e.to,EA=new Map(ae.map(e=>[key(e),e])),EB=new Map(be.map(e=>[key(e),e]));
  const ent=(e,M)=>{const x=M.get(e.from),y=M.get(e.to);return {id:e.id,from:e.from,to:e.to,fromName:x?x.name:e.from,toName:y?y.name:e.to,kind:x&&y?edgeKind(x,y):null};};
  be.forEach(e=>{const o=EA.get(key(e));if(!o){res.edgesAdded.push(ent(e,B));return;}const props=diffProps(edgeProps(o),edgeProps(e));if(props.length)res.edgesChanged.push(Object.assign(ent(e,B),{props}));});
  ae.forEach(e=>{if(!EB.has(key(e)))res.edgesRemoved.push(ent(e,A));});
  if(a.circuit||b.circuit)res.circuit=circuitDiff(a.circuit,b.circuit);   // solo si alguno tiene circuito: los diseños de siempre comparan igual que antes
  return res;}
/* Marca de cada bloque y conexión para dibujar la comparación: en a (antes) 'del' | 'chg' | 'same'; en b (después) 'add' | 'chg' | 'same'.
   Las conexiones se emparejan por origen→destino y se marcan por su id en cada lado. moved: bloques comunes que cambiaron de posición;
   same: los dos diseños tienen los mismos bloques y conexiones (la configuración va aparte, en counts.cfg). */
function diffMarks(a,b,D){a=a||{};b=b||{};D=D||designDiff(a,b);
  const ids=L=>new Set(L.map(x=>x.id)),key=e=>e.from+'→'+e.to,keys=L=>new Set(L.map(key)),add=ids(D.added),del=ids(D.removed),chg=ids(D.changed),ea=keys(D.edgesAdded),er=keys(D.edgesRemoved),ec=keys(D.edgesChanged);
  const side=(d,only,onlyE,st)=>{const nodes={},edges={};(d.nodes||[]).forEach(n=>{nodes[n.id]=only.has(n.id)?st:chg.has(n.id)?'chg':'same';});(d.edges||[]).forEach(e=>{edges[e.id]=onlyE.has(key(e))?st:ec.has(key(e))?'chg':'same';});return {nodes,edges};};
  const B=new Map((b.nodes||[]).map(n=>[n.id,n])),moved=(a.nodes||[]).filter(n=>{const o=B.get(n.id);return !!o&&(o.x!==n.x||o.y!==n.y);}).length;
  const counts={added:D.added.length,removed:D.removed.length,changed:D.changed.length,edgesAdded:D.edgesAdded.length,edgesRemoved:D.edgesRemoved.length,edgesChanged:D.edgesChanged.length,cfg:D.cfg.length};if(D.circuit)counts.circuit=D.circuit.n;
  return {a:side(a,del,er,'del'),b:side(b,add,ea,'add'),counts,moved,same:!(counts.added+counts.removed+counts.changed+counts.edgesAdded+counts.edgesRemoved+counts.edgesChanged)};}
/* Estado de trabajo aislado a partir de un diseño guardado: sirve para analizar o generar código sin tocar el diseño abierto */
function designState(d){d=d||{};const S={nodes:clone(d.nodes||[]),edges:clone(d.edges||[]),cfg:Object.assign(clone(CFG0),clone(d.cfg||{})),circuit:d.circuit?clone(d.circuit):null};S.nodes.forEach(n=>n.p=Object.assign({},DEF[n.kind],n.p));return S;}
/* Problemas del circuito de un diseño (vacío si no hay circuito o si circuito.js no está cargado) */
function circuitIssues(d){if(!CIRC||!CIRC.has())return [];try{return CIRC.issues(d,CIRC.pinMap(d.circuit));}catch(_){return [];}}
/* Resumen ligero con el mismo análisis de la barra de estado: errores, avisos (también los del circuito), utilización, piezas y cables */
function designMetrics(d){const S=designState(d);let A=null;try{A=createCore(S).analyze();}catch(_){}const CI=circuitIssues(S),P=cParts(S.circuit).filter(p=>!BOARD_TYPES.has(p.type));
  const m={rtos:S.cfg.rtos||'freertos',blocks:S.nodes.length,edges:S.edges.length,errors:(A?A.issues.filter(i=>i.st==='fail').length:0)+CI.filter(i=>i.st==='fail').length,warnings:(A?A.issues.filter(i=>i.st==='warn').length:0)+CI.filter(i=>i.st==='warn').length,U:A&&isFinite(A.U)?A.U:0};
  if(S.circuit){m.parts=P.length;m.wires=cWires(S.circuit).length;}if(boardOf(S.cfg).id!=='pico')m.board=boardOf(S.cfg).id;return m;}
/* Archivos generados de un diseño guardado (main.c primero), también en un estado aislado */
function designFiles(d,name){const S=designState(d),C=createCore(S);try{C.analyze();return C.genProject(name||S.cfg.name||'Mi firmware');}catch(_){return [];}}

/* Diferencia por líneas de dos textos (subsecuencia común más larga): [{t:' '|'+'|'-',s}] y cuántas líneas entran y salen */
function lineDiff(a,b){const A=String(a==null?'':a).split('\n'),B=String(b==null?'':b).split('\n');let s=0,ea=A.length,eb=B.length;
  while(s<ea&&s<eb&&A[s]===B[s])s++;while(ea>s&&eb>s&&A[ea-1]===B[eb-1]){ea--;eb--;}
  const X=A.slice(s,ea),Y=B.slice(s,eb),n=X.length,m=Y.length,W=m+1,lines=A.slice(0,s).map(x=>({t:' ',s:x}));let i=0,j=0;
  if(n*m<=4e6){const L=new Uint32Array((n+1)*W);for(let p=n-1;p>=0;p--)for(let q=m-1;q>=0;q--)L[p*W+q]=X[p]===Y[q]?L[(p+1)*W+q+1]+1:Math.max(L[(p+1)*W+q],L[p*W+q+1]);
    while(i<n&&j<m){if(X[i]===Y[j]){lines.push({t:' ',s:X[i]});i++;j++;}else if(L[(i+1)*W+j]>=L[i*W+j+1])lines.push({t:'-',s:X[i++]});else lines.push({t:'+',s:Y[j++]});}}
  while(i<n)lines.push({t:'-',s:X[i++]});while(j<m)lines.push({t:'+',s:Y[j++]});A.slice(ea).forEach(x=>lines.push({t:' ',s:x}));
  return {lines,added:lines.filter(l=>l.t==='+').length,removed:lines.filter(l=>l.t==='-').length};}

const RTOS={svNameMap,svRename,BOARDS,boardOf,HW,hwType,hwVal,hwSummary,isrEvent,lintC,zipStore,fmt,lb,TYPE,GROUP,GLYPH,traceDerive,traceAnalyze,KIND,PRIOC,r2,fms,SRC,OBJ,EK,edgeKind,whyNot,CFG0,TPL,clone,DEF,cid,SAMPLE,SAMPLE2,mulberry32,measure,stat,createCore,designSig,designDiff,diffMarks,designMetrics,designState,designFiles,lineDiff,EMU,emuladorTrace,emuladorCompare,designEmulador,useCircuit,circuitCanon,circuitDiff,circuitIssues};
if(typeof module==='object'&&module.exports)module.exports=RTOS;else root.RTOS=RTOS;
})(typeof globalThis!=='undefined'?globalThis:this);
