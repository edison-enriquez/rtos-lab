/* Circuito del proyecto: el diagram.json (formato de Wokwi) de la placa del proyecto (Raspberry Pi Pico, o una Nordic solo visual: nRF52840 DK, nRF54L15 Connect Kit, XIAO nRF54L15),
   su mapa de pines y lo que RTOS Lab cruza con el diseño.
   El mapa de pines lo deduce la lógica del emulador (vendor/emulador-circuito/emulador-circuito-logica.js, global EmuladorCircuitoLogica);
   aquí está lo que solo RTOS Lab puede hacer porque conoce los bloques:
   - enlaces: una ISR de GPIO con un pin de entrada, una tarea con una salida (LED, zumbador), un periférico con su bus o su pin.
     El enlace vive en las propiedades del bloque: p.pin ('GP2', 'I2C0', 'UART0') y p.part (la pieza, opcional);
   - problemas del circuito (los avisos del mapa de pines y los cruces con el diseño), con su arreglo cuando existe;
   - el circuito inicial que se deriva del diseño, y arreglos que editan el circuito (resistencia en serie, terminal a GND);
   - los pines que usa la corrida real (genEmulador) y la repetición de una corrida terminada sobre el dibujo.
   Todo es puro (sin DOM): sirve en el navegador (window.RTOSCircuito) y en Node (require). */
(function(root){
'use strict';
const NODE=typeof module==='object'&&module.exports;
const RTOS=NODE?require('./core.js'):root.RTOS;
let LOGIC=null;try{LOGIC=NODE?require('../vendor/emulador-circuito/emulador-circuito-logica.js'):(root.EmuladorCircuitoLogica||null);}catch(_){LOGIC=null;}
const clone=o=>o==null?o:JSON.parse(JSON.stringify(o));
const BOARD_TYPE='wokwi-pi-pico';
/* placas del catálogo del emulador (las de proyectos de RTOS Lab: pico y las Nordic); sin la lógica, solo la Pico */
const BOARDS=()=>LOGIC?LOGIC.catalog.boards:[{id:'pico',type:BOARD_TYPE,partId:'pico',label:'Raspberry Pi Pico',pins:[],onboard:[]}];
const isBoardType=t=>BOARDS().some(b=>b.type===t);
const boardCat=id=>BOARDS().find(b=>b.id===id)||BOARDS()[0];
const NRF='nrf52840dk';
/* placas Nordic (solo visuales, con Zephyr): el DK y las del nRF54L15 */
const NORDIC=['nrf52840dk','nrf54l15_connectkit','xiao_nrf54l15'];
const isNordic=id=>NORDIC.includes(id);
const isTickN=n=>!!n&&n.kind==='isr'&&(n.p.tick===true||(n.p.tick!==false&&/tick/i.test(n.name||'')));
const plural=(n,s,p)=>n+' '+(n===1?s:(p||s+'s'));
const list=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' y '+a[a.length-1];

/* ---------- el diagrama ---------- */
/* El circuito se guarda como objeto (el diagram.json leído). Vacío o ilegible: null, que equivale a «solo la placa». */
function norm(c){if(c==null||c==='')return null;let o=c;if(typeof c==='string'){try{o=JSON.parse(c);}catch(_){return null;}}
  if(!o||typeof o!=='object'||!Array.isArray(o.parts))return null;return {version:o.version||1,author:o.author||'RTOS Lab',editor:o.editor||'emulador',parts:clone(o.parts),connections:clone(Array.isArray(o.connections)?o.connections:[])};}
const partsOf=c=>(c&&Array.isArray(c.parts)?c.parts:[]);
const wiresOf=c=>(c&&Array.isArray(c.connections)?c.connections:[]);
const boardPart=c=>partsOf(c).find(p=>isBoardType(p.type))||null;
/* id de catálogo de la placa del circuito ('pico' si no tiene placa) */
const boardOf=c=>{const b=boardPart(c);const cat=b&&BOARDS().find(x=>x.type===b.type);return cat?cat.id:'pico';};
/* sin piezas además de la placa y sin cables */
const isEmpty=c=>!partsOf(c).some(p=>!isBoardType(p.type))&&!wiresOf(c).length;
/* El circuito que trae un diseño que reemplaza al abierto (otro proyecto, una plantilla, un archivo, una versión): el suyo, como copia,
   o null (solo la placa) si no trae uno legible o si el proyecto es guiado. Nunca se hereda el circuito del diseño anterior.
   Un diseño para el nRF52840 DK (cfg.board) sin circuito empieza con el DK solo. */
function circuitOf(design,o){if(o&&o.guided)return null;const c=norm(design&&design.circuit);if(c)return c;const b=design&&design.cfg&&design.cfg.board;return b&&b!=='pico'?empty(b):null;}
function empty(board){if(LOGIC)return norm(LOGIC.emptyDiagram(board&&BOARDS().some(x=>x.id===board)?board:'pico'));return {version:1,author:'RTOS Lab',editor:'emulador',parts:[{type:BOARD_TYPE,id:'pico',top:10,left:250,attrs:{}}],connections:[]};}
function text(c,board){c=norm(c)||empty(board);return LOGIC?LOGIC.serializeDiagram(c):JSON.stringify(c,null,2)+'\n';}

/* ---------- mapa de pines (con caché: el mismo circuito se consulta muchas veces por refresco) ---------- */
const PMC=new Map();
function pinMap(c,board){if(!LOGIC)return null;const o=norm(c)||empty(board),k=JSON.stringify(o);if(PMC.has(k))return PMC.get(k);
  let pm=null;try{pm=LOGIC.derivePinMap(o);}catch(_){pm=null;}PMC.set(k,pm);if(PMC.size>12)PMC.delete(PMC.keys().next().value);return pm;}
const pinEntry=(pm,pin)=>pm&&pm.pins.find(p=>p.pin===pin)||null;
const partEntry=(pm,id)=>pm&&pm.parts.find(p=>p.id===id)||null;
/* número de GPIO de un pin: GP15 → 15 (Pico); P0.13 → 13 y P1.07 → 39 (nRF52840: puerto × 32 + pin) */
const gpioOf=pin=>{const s=String(pin||''),m=/^GP(\d+)$/.exec(s);if(m)return +m[1];const n=/^P(\d)\.(\d\d)$/.exec(s);return n?+n[1]*32+(+n[2]):null;};

/* ---------- textos ---------- */
const USE={'digital-output':'Salida digital',pwm:'Salida PWM','digital-input':'Entrada digital',adc:'Entrada analógica',i2c:'I2C',uart:'UART','one-wire':'Un hilo',power:'Alimentación',reserved:'Reservado',conflict:'Conflicto',unknown:'Sin función clara'};
const KINDTXT={led:'LED',pushbutton:'pulsador','slide-switch':'interruptor',buzzer:'zumbador',potentiometer:'potenciómetro',resistor:'resistencia','i2c-device':'dispositivo I2C',servo:'servo','rgb-led':'LED RGB'};
const EDGE={falling:'flanco de bajada',rising:'flanco de subida',both:'ambos flancos'};
const PULL={up:'pull-up interno',down:'pull-down interno',none:'sin pull interno'};
/* título corto de cada aviso del mapa de pines */
const WTITLE={'board-visual-only':'Placa solo visual','input-floating':'Entrada flotante','led-no-resistor':'LED sin resistencia','i2c-address-conflict':'Dirección I2C repetida','pin-conflict':'Pin con dos usos incompatibles','reserved-pin-used':'Pin reservado por el emulador',
  'i2c-pin-mismatch':'I2C en un pin que no lo ofrece','short-rails':'Cortocircuito entre alimentaciones','button-shorts-rails':'Pulsador que une dos alimentaciones','adc-not-available':'ADC en un pin sin ADC','adc-over-voltage':'ADC por encima de 3,3 V',
  'pin-over-voltage':'5 V en un pin de 3,3 V','output-on-input-only':'Salida en un pin solo de entrada','power-pin-wrong':'Alimentación mal conectada','diagram-invalid':'El circuito no se puede leer','input-stuck':'Entrada que no cambia',
  'no-internal-pull':'Pin sin pull interno','stdio-pin-used':'Pin de la salida serie en uso','pins-shorted':'Dos pines unidos','pin-tied-to-rail':'Pin unido a una alimentación','led-reversed':'LED al revés','transistor-no-base-resistor':'Transistor sin resistencia de base',
  'transistor-no-load':'Transistor sin carga','pwm-not-available':'PWM no disponible','pwm-slice-shared':'Dos salidas PWM en el mismo slice','i2c-bus-split':'Bus I2C partido','i2c-incomplete':'Bus I2C incompleto','part-pin-unconnected':'Pieza con pines sin conectar',
  'part-shorted':'Pieza en cortocircuito','dangling-wire':'Cable suelto','part-unknown':'Pieza desconocida','no-board':'Circuito sin placa','part-visual-only':'Pieza solo visual','part-not-emulated-on-board':'Pieza no emulada en esta placa',
  'pin-not-emulated':'Pin no emulado','pinctrl-invalid':'Periférico en un pin que no lo admite','pinctrl-clock-pin':'SCL fuera de un pin de reloj','i2c-address-not-emulated':'Dirección I2C no emulada','part-unconnected':'Pieza sin conectar'};
const SEV={error:'fail',warning:'warn',info:'info'};

/* ---------- enlaces de bloques con el circuito ---------- */
/* Qué puede enlazar un bloque: 'input' (pin de entrada: pulsador, interruptor), 'output' (LED o zumbador), 'pwm', 'adc', 'i2c', 'uart'; null si nada */
function bindKind(n){if(!n||!n.p||n.p.daemon)return null;
  if(n.kind==='isr'){if(isTickN(n))return null;return !n.p.hw||n.p.hw==='gpio'?'input':null;}
  if(n.kind==='task')return 'output';
  if(n.kind==='periph'){const t=RTOS.hwType(n);if(t==='i2c'||t==='adc'||t==='uart'||t==='pwm')return t;if(t==='gpio')return RTOS.hwVal(n,'mode')==='Salida'?'output':'input';}
  return null;}
/* una ISR que viene de un pin (fuente GPIO, o sin fuente y con nombre de pin o botón): es la que debería tener su pulsador */
const GPIO_RX=/gpio|bot[oó]n|btn|button|exti|puls|tecla|key|switch|interruptor|alarma|sensor|pin\b|irq\d/i;
const gpioLike=n=>bindKind(n)==='input'&&n.kind==='isr'&&(n.p.hw==='gpio'||GPIO_RX.test(n.name||''));
const bindOf=n=>n&&n.p&&n.p.pin?{pin:String(n.p.pin),part:n.p.part?String(n.p.part):null}:null;
const isBus=pin=>/^(I2C|UART)\d+$/.test(pin);   // I2C0 (Pico, DK), I2C22 (XIAO nRF54L15), UART30
/* lo que el circuito ofrece para un tipo de enlace: [{pin, part, label, detail}] */
function candidates(kind,pm){if(!pm||!kind)return [];const out=[];
  const pins=pm.pins.filter(p=>p.kind==='gpio');
  if(kind==='input')pins.filter(p=>p.use==='digital-input').forEach(p=>p.inputs.forEach(i=>out.push({pin:p.pin,part:i.part,label:p.pin+' · '+(i.onboard?i.part+' de la placa':(KINDTXT[i.kind]||i.kind)+' '+i.part),detail:inputTxt(i),onboard:!!i.onboard})));
  if(kind==='output'||kind==='pwm')pins.filter(p=>(p.use==='digital-output'||p.use==='pwm')&&p.output).forEach(p=>{if(kind==='pwm'&&!p.output.pwmCapable)return;p.output.loads.forEach(l=>out.push({pin:p.pin,part:l.part,label:p.pin+' · '+(l.onboard?l.part+' de la placa':(KINDTXT[l.kind]||l.kind)+' '+l.part),detail:'activo en '+(l.activeLevel==='low'?'bajo':'alto')+(l.needsPwm?' · necesita PWM':''),onboard:!!l.onboard}));});
  if(kind==='adc')pins.filter(p=>p.use==='adc'&&p.adc).forEach(p=>out.push({pin:p.pin,part:p.adc.part,label:p.pin+' · canal '+p.adc.channel+' · '+p.adc.part,detail:'canal '+p.adc.channel+' del ADC'}));
  if(kind==='i2c')(pm.buses.i2c||[]).forEach(b=>{const bus='I2C'+b.bus,pins=b.sda.concat(b.scl).join('/');out.push({pin:bus,part:null,label:bus+' ('+pins+') · '+plural(b.devices.length,'dispositivo'),detail:b.devices.map(d=>d.part+' '+d.addressHex).join(', ')});
    b.devices.forEach(d=>out.push({pin:bus,part:d.part,label:bus+' · '+d.part+' ('+d.addressHex+')',detail:'dirección '+d.addressHex+(d.emulated?'':' · solo visual')}));});
  if(kind==='uart')(pm.buses.uart||[]).filter(b=>b.role!=='trace').forEach(b=>out.push({pin:'UART'+b.bus,part:null,label:'UART'+b.bus+' ('+b.tx+'/'+b.rx+')'+(b.role==='stdio'?' · salida serie':''),detail:b.note||''}));
  return out;}
function inputTxt(i){return EDGE[i.edge]?EDGE[i.edge]+(i.externalPull?' · pull externo a '+i.externalPull.to.toUpperCase():PULL[i.internalPull]?' · '+PULL[i.internalPull]:'')+(i.bounces?' · rebota':''):'';}
/* Estado de un enlace frente al mapa de pines.
   st: 'ok' | 'reserved' (pin reservado) | 'missing' (el pin o el bus ya no tiene esa función) | 'gone' (la pieza ya no está en el circuito)
       | 'moved' (la pieza sigue, en otro pin: to) | 'wrong' (el pin tiene otra función) | 'visual' (pieza solo visual; el enlace vale) */
/* la placa del mapa se emula (la Pico); el nRF52840 DK es solo visual entero: sus piezas no se marcan «visual» una por una */
const boardEmulated=pm=>!pm||!pm.board||boardCat(pm.board.id).emulated!==false;
function resolve(n,pm){const b=bindOf(n),kind=bindKind(n);if(!b||!pm)return null;const r={pin:b.pin,part:b.part,kind,gpio:gpioOf(b.pin)},emu=boardEmulated(pm);
  const partIn=id=>!!partEntry(pm,id);
  if(isBus(b.pin)){const m=/^(I2C|UART)(\d+)$/.exec(b.pin),bus=(m[1]==='I2C'?pm.buses.i2c:pm.buses.uart).find(x=>x.bus===+m[2]&&x.role!=='trace');
    if(!bus)return Object.assign(r,{st:b.part&&!partIn(b.part)?'gone':'missing'});
    r.bus=bus;if(b.part&&m[1]==='I2C'){r.device=bus.devices.find(d=>d.part===b.part)||null;if(!r.device)return Object.assign(r,{st:partIn(b.part)?'missing':'gone'});if(!r.device.emulated&&emu)return Object.assign(r,{st:'visual'});}
    if(kind&&kind!==m[1].toLowerCase())return Object.assign(r,{st:'wrong'});
    return Object.assign(r,{st:'ok'});}
  const e=pinEntry(pm,b.pin);r.entry=e;
  if(!e)return Object.assign(r,{st:'missing'});
  if(e.use==='reserved'||e.uart&&e.uart.role==='trace')return Object.assign(r,{st:'reserved'});
  const match=(p,part)=>{if(kind==='input')return (p.inputs||[]).find(i=>!part||i.part===part)||null;
    if(kind==='output'||kind==='pwm')return p.output&&(p.output.loads||[]).find(l=>!part||l.part===part)||null;
    if(kind==='adc')return p.adc&&(!part||p.adc.part===part)?p.adc:null;return null;};
  const hit=match(e,b.part);
  if(hit){r.input=kind==='input'?hit:null;r.load=kind==='output'||kind==='pwm'?hit:null;r.adc=kind==='adc'?hit:null;const pe=partEntry(pm,hit.part);
    if(kind==='pwm'&&!e.output.pwmCapable)return Object.assign(r,{st:'wrong'});
    return Object.assign(r,{st:pe&&pe.emulated===false&&emu?'visual':'ok',part:b.part||hit.part});}
  if(b.part){if(!partIn(b.part))return Object.assign(r,{st:'gone'});
    const other=pm.pins.filter(p=>p.kind==='gpio'&&p.pin!==b.pin&&match(p,b.part));if(other.length===1)return Object.assign(r,{st:'moved',to:other[0].pin});
    return Object.assign(r,{st:'missing'});}
  return Object.assign(r,{st:e.use?'wrong':'missing'});}
/* texto breve del enlace, para el bloque: «GP2 · btn1», «I2C0 · eeprom» */
function bindShort(n){const b=bindOf(n);if(!b)return '';return b.pin+(b.part?' · '+b.part:'');}
/* lo que implica el enlace para el firmware, en frases (de los hechos del mapa de pines) */
function bindFacts(n,pm){const r=resolve(n,pm);if(!r)return [];const out=[];
  if(r.entry)r.entry.facts.filter(f=>!f.part||f.part===r.part).forEach(f=>{if(f.kind!=='board-role'&&f.kind!=='pwm-capable')out.push(f.message);});
  if(r.bus&&r.bus.devices)r.bus.devices.filter(d=>!r.part||d.part===r.part).forEach(d=>out.push(d.part+' responde en '+d.addressHex+' de I2C'+r.bus.bus+' ('+d.sda+' SDA, '+d.scl+' SCL)'+(d.emulated||!boardEmulated(pm)?'.':': es solo visual, el firmware no la verá.')));
  if(r.bus&&r.bus.overlay&&r.bus.node)out.push(r.bus.node+' va por pines que no son los del devicetree de la placa (o está desactivado): Zephyr necesita el overlay app.overlay que RTOS Lab genera.');
  if(r.bus&&r.bus.note&&/^UART/.test(r.pin))out.push(r.bus.note+'.');
  return out;}
/* Enlaces que siguen a su pieza: si la pieza enlazada pasó a otro pin (y solo a uno), el enlace se actualiza. Devuelve [{id, pin, from, part}] */
function reconcile(nodes,pm){if(!pm)return [];const out=[];(nodes||[]).forEach(n=>{const r=resolve(n,pm);if(r&&r.st==='moved')out.push({id:n.id,name:n.name,pin:r.to,from:r.pin,part:r.part});});return out;}
/* los bloques enlazados a un pin, a un bus o a una pieza */
function boundTo(nodes,o){o=o||{};return (nodes||[]).filter(n=>{const b=bindOf(n);if(!b)return false;if(o.part&&b.part===o.part)return true;if(o.pin&&b.pin===o.pin&&(!b.part||!o.part))return true;if(o.pin&&b.pin===o.pin&&!o.part)return true;return false;});}

/* ---------- debounce: ¿el diseño filtra el rebote de una ISR? ---------- */
/* Sí si la ISR declara un antirrebote (p.debounce en ms) o si arranca un timer de software (el patrón clásico: la ISR lo arranca y el callback lee el pin) */
function debounced(n,design){if(+n.p.debounce>0)return true;const by=id=>(design.nodes||[]).find(x=>x.id===id);return (design.edges||[]).some(e=>e.from===n.id&&(by(e.to)||{}).kind==='timer');}

/* ---------- problemas del circuito ----------
   Cada problema: {st:'fail'|'warn'|'info', title, text, ids:[bloques], parts:[piezas], pins:[pines de la placa], circ:true, fix?:{label, op}}.
   op es una orden que la app ejecuta: {type:'bind', id, pin, part} · {type:'unbind', id} · {type:'debounce', id, ms} · {type:'mutex', bus, users:[ids], periphs:[ids]}
   · {type:'resistor', part, pin} · {type:'ground', part, partPin} · {type:'new-isr', pin, part} · {type:'add-for', id} */
function issues(design,pm,o){o=o||{};design=design||{};const out=[];if(!pm)return out;const nodes=design.nodes||[],edges=design.edges||[],c=norm(design.circuit);
  const want=(design.cfg&&design.cfg.board)||'pico',cat=boardCat(want);
  /* las placas Nordic van con Zephyr: con FreeRTOS, una nota (no un error) */
  if(isNordic(want)&&(design.cfg&&design.cfg.rtos||'freertos')!=='zephyr'){const rb=RTOS.boardOf({board:want});
    out.push({st:'info',title:(rb.art||'El')+' '+rb.short+' va mejor con Zephyr',text:'Zephyr trae la placa ('+(cat.zephyrBoard||rb.zephyr)+'), sus LEDs y pulsadores en el devicetree y el pinctrl de sus buses: RTOS Lab genera el overlay. Con FreeRTOS el código sale igual, pero el port de la placa ('+(rb.port||'nrfx')+') queda por tu cuenta.'+(rb.bsp?' '+rb.bsp:''),ids:[],parts:[],pins:[],circ:true,kind:'board-rtos'});}
  /* el circuito guardado es de otra placa (se conservó al cambiar la placa del proyecto) */
  if(c&&boardPart(c)&&boardOf(c)!==want)out.push({st:'warn',title:'El circuito es de otra placa',text:'El proyecto es para '+cat.label+', pero el circuito es de '+boardCat(boardOf(c)).label+': el mapa de pines, los enlaces y el código salen de ese circuito. Empieza uno nuevo para '+cat.label+' (deshacer lo recupera).',ids:[],parts:[],pins:[],circ:true,kind:'board-mismatch',fix:{label:'Circuito nuevo para '+(cat.label.replace(/^Nordic /,'')),op:{type:'new-circuit',board:want}}});
  if(isEmpty(c)&&!nodes.some(bindOf))return out;   // sin circuito no hay nada que cruzar
  const by=id=>nodes.find(n=>n.id===id),push=x=>{x.circ=true;x.ids=x.ids||[];x.parts=x.parts||[];x.pins=x.pins||[];out.push(x);};
  const blocksOn=(pins,parts)=>nodes.filter(n=>{const b=bindOf(n);return b&&(pins.includes(b.pin)||(b.part&&parts.includes(b.part)));});
  /* 1. los avisos del mapa de pines */
  pm.warnings.forEach(w=>{let st=SEV[w.severity]||'info';const bl=blocksOn(w.pins||[],w.parts||[]),names=bl.map(n=>n.name);let text=w.message,fix=null;
    if(w.kind==='board-visual-only')return;   // lo dice el motor «Emulador» desactivado, con su motivo
    if(w.kind==='part-visual-only'||w.kind==='i2c-address-not-emulated'){if(!bl.length)return;st='warn';text+=' El diseño la usa ('+list(names)+'): en la corrida real el firmware no la verá.';}
    else if(w.kind==='part-unconnected'||w.kind==='part-pin-unconnected'){if(pm.warnings.some(x=>x.kind==='input-floating'&&x.parts[0]===w.parts[0]))return;}   // lo dice mejor la entrada flotante
    else if(names.length)text+=' Lo usa '+list(names)+'.';
    if(w.kind==='led-no-resistor'&&w.parts[0]&&w.pins[0])fix={label:'Agregar 220 Ω en serie',op:{type:'resistor',part:w.parts[0],pin:w.pins[0]}};
    if(w.kind==='input-floating'&&w.parts[0]){const other=otherSide(c,pm,w.parts[0]);if(other)fix={label:'Llevar '+w.parts[0]+':'+other+' a GND',op:{type:'ground',part:w.parts[0],partPin:other}};}
    push({st,title:(WTITLE[w.kind]||'Aviso del circuito')+': '+(w.pins[0]||w.parts[0]||'circuito'),text,ids:bl.map(n=>n.id),parts:w.parts||[],pins:w.pins||[],fix,kind:w.kind});});
  /* 2. enlaces: pin reservado, enlace roto, pieza que se movió */
  nodes.forEach(n=>{const r=resolve(n,pm);if(!r)return;const cand=candidates(bindKind(n),pm).filter(x=>!x.part||!nodes.some(m=>m!==n&&bindOf(m)&&bindOf(m).part===x.part));
    const one=cand.length===1?cand[0]:null,rebind=one?{label:'Enlazar a '+one.pin+(one.part?' ('+one.part+')':''),op:{type:'bind',id:n.id,pin:one.pin,part:one.part}}:{label:'Quitar el enlace',op:{type:'unbind',id:n.id}};
    if(r.st==='reserved')push({st:'fail',title:'Bloque en un pin reservado: '+n.name,text:n.name+' está enlazado a '+r.pin+(r.entry&&r.entry.reserved&&r.entry.reserved!=='trace'?', que ocupa la placa ('+(r.entry.note||r.entry.reserved)+'): el firmware no debe usarlo como GPIO. Usa otro pin.':', que el emulador reserva para la traza del RTOS (UART1 de SystemView): el firmware no debe configurarlo y la corrida no admite estímulos ahí. Usa otro pin.'),ids:[n.id],pins:[r.pin],fix:rebind});
    else if(r.st==='gone')push({st:'warn',title:'Enlace a una pieza que ya no está: '+n.name,text:n.name+' estaba enlazado a '+r.part+' en '+r.pin+', pero esa pieza ya no está en el circuito. En la corrida real se le asignará un pin libre.',ids:[n.id],pins:isBus(r.pin)?[]:[r.pin],fix:rebind});
    else if(r.st==='missing'||r.st==='wrong')push({st:'warn',title:'Enlace sin pieza en el circuito: '+n.name,text:n.name+' está enlazado a '+r.pin+(r.part?' ('+r.part+')':'')+', pero '+(r.st==='wrong'?'ese pin tiene otra función en el circuito ('+(USE[r.entry&&r.entry.use]||'otra')+')':'ahí ya no hay '+({input:'una entrada',output:'una salida',pwm:'una salida PWM',adc:'una entrada analógica',i2c:'un bus I2C',uart:'una UART'}[r.kind]||'nada que le sirva'))+'.',ids:[n.id],pins:isBus(r.pin)?[]:[r.pin],parts:r.part?[r.part]:[],fix:rebind});
    else if(r.st==='moved')push({st:'warn',title:'La pieza enlazada cambió de pin: '+n.name,text:r.part+' ahora está en '+r.to+' y '+n.name+' sigue enlazado a '+r.pin+'.',ids:[n.id],pins:[r.pin,r.to],parts:[r.part],fix:{label:'Enlazar a '+r.to,op:{type:'bind',id:n.id,pin:r.to,part:r.part}}});});
  /* 2b. nRF54L15: los pines de P2 no tienen GPIOTE ni detección: una ISR de GPIO no puede venir de ahí */
  if(cat.mcu==='nRF54L15')nodes.forEach(n=>{if(bindKind(n)!=='input'||n.kind!=='isr')return;const b=bindOf(n);if(!b||!/^P2\./.test(b.pin))return;
    push({st:'fail',title:'ISR de GPIO en un pin de P2: '+n.name,text:n.name+' está enlazada a '+b.pin+', pero en el nRF54L15 los pines de P2 no tienen GPIOTE ni detección de flancos: no pueden disparar una interrupción. Usa un pin de P1 o de P0.',ids:[n.id],pins:[b.pin],parts:b.part?[b.part]:[],kind:'gpio-p2-irq'});});
  /* 3. ISR de un contacto mecánico sin antirrebote en el diseño */
  nodes.forEach(n=>{if(bindKind(n)!=='input'||n.kind!=='isr')return;const r=resolve(n,pm);if(!r||(r.st!=='ok'&&r.st!=='visual')||!r.input||!r.input.bounces||debounced(n,design))return;
    push({st:'warn',title:'ISR de un contacto mecánico sin antirrebote: '+n.name,text:r.input.part+' rebota al presionarlo y '+n.name+' se dispararía varias veces en pocos milisegundos. Filtra unos 20 ms: ignora los flancos que llegan antes (antirrebote en la ISR) o arranca un timer de software que lea el pin después.',ids:[n.id],pins:[r.pin],parts:[r.input.part],fix:{label:'Antirrebote de 20 ms en la ISR',op:{type:'debounce',id:n.id,ms:20}}});});
  /* 4. un bus o un dispositivo que usan dos o más tareas sin un mutex común */
  const buses={};nodes.forEach(n=>{const b=bindOf(n);if(!b||n.kind!=='periph')return;const key=isBus(b.pin)?b.pin:b.pin;(buses[key]=buses[key]||[]).push(n);});
  Object.keys(buses).forEach(key=>{const P=buses[key],acc=[];   // acceso de cada tarea: directo o a través de candados
    P.forEach(pf=>edges.filter(e=>e.to===pf.id).forEach(e=>{const a=by(e.from);if(!a)return;
      if(a.kind==='task'&&!a.p.daemon)acc.push({t:a,m:null,pf});
      else if(a.kind==='mutex')edges.filter(x=>x.to===a.id).map(x=>by(x.from)).filter(t=>t&&t.kind==='task'&&!t.p.daemon).forEach(t=>acc.push({t,m:a,pf}));}));
    const tasks=[...new Set(acc.map(x=>x.t))];if(tasks.length<2)return;
    const sets=tasks.map(t=>new Set(acc.filter(x=>x.t===t&&x.m).map(x=>x.m.id)));   // un mutex común: lo toman todas las tareas y ninguna entra sin él
    if(!acc.some(x=>!x.m)&&[...sets[0]].some(id=>sets.every(z=>z.has(id))))return;
    const direct=acc.filter(x=>!x.m).map(x=>x.t.name);
    push({st:'warn',title:'Bus compartido sin mutex: '+key,text:key+' lo usan '+list(tasks.map(t=>t.name))+(P.length>1?' a través de '+list(P.map(p=>p.name)):'')+' sin un mutex común'+(direct.length?' ('+list([...new Set(direct)])+' sin candado)':'')+'. Una transacción puede cortar a otra a la mitad: protege el bus con un solo mutex.',ids:tasks.map(t=>t.id).concat(P.map(p=>p.id)),pins:[],parts:P.map(p=>bindOf(p).part).filter(Boolean),
      fix:{label:'Proteger '+key+' con un mutex',op:{type:'mutex',bus:key,users:tasks.map(t=>t.id),periphs:P.map(p=>p.id)}}});});
  /* 5. bloques sin contraparte física y entradas que nadie escucha (solo si hay circuito) */
  if(!isEmpty(c)){
    nodes.forEach(n=>{if(bindOf(n))return;const k=bindKind(n);if(!(gpioLike(n)||(n.kind==='periph'&&k)))return;
      const cand=candidates(k,pm).filter(x=>!nodes.some(m=>bindOf(m)&&(x.part?bindOf(m).part===x.part:bindOf(m).pin===x.pin)));
      const what=n.kind==='isr'?'un pin de entrada':{i2c:'un bus I2C',adc:'un canal del ADC',uart:'una UART',pwm:'una salida PWM',output:'una salida',input:'una entrada'}[k];
      push({st:n.kind==='isr'?'warn':'info',title:'Bloque sin contraparte en el circuito: '+n.name,text:n.name+' no está enlazado a '+what+' del circuito.'+(n.kind==='isr'?' En la corrida real se disparará desde un pin libre que nadie cableó.':'')+(cand.length>1?' Elígelo en el inspector: hay '+cand.length+' opciones.':''),ids:[n.id],
        fix:cand.length===1?{label:'Enlazar a '+cand[0].pin+(cand[0].part?' ('+cand[0].part+')':''),op:{type:'bind',id:n.id,pin:cand[0].pin,part:cand[0].part}}:cand.length?null:{label:addLabel(n),op:{type:'add-for',id:n.id}}});});
    pm.pins.filter(p=>p.use==='digital-input').forEach(p=>p.inputs.forEach(i=>{if(i.onboard)return;   // los pulsadores de la placa están siempre: no hace falta escucharlos todos
      if(nodes.some(n=>{const b=bindOf(n);return b&&(b.part===i.part||(!b.part&&b.pin===p.pin));}))return;
      const free=nodes.filter(n=>gpioLike(n)&&!bindOf(n));
      push({st:'warn',title:'Entrada que ningún bloque escucha: '+i.part,text:i.part+' ('+(KINDTXT[i.kind]||i.kind)+') llega a '+p.pin+', pero ninguna ISR del diseño atiende ese pin: el firmware no reaccionará a él.',pins:[p.pin],parts:[i.part],
        fix:free.length===1?{label:'Enlazar '+free[0].name+' a '+p.pin,op:{type:'bind',id:free[0].id,pin:p.pin,part:i.part}}:{label:'Crear una ISR para '+i.part,op:{type:'new-isr',pin:p.pin,part:i.part}}});}));}
  return out;}
const addLabel=n=>({isr:'Agregar un pulsador',task:'Agregar un LED'}[n.kind]||{i2c:'Agregar una EEPROM I2C',adc:'Agregar un potenciómetro',pwm:'Agregar un zumbador',output:'Agregar un LED',input:'Agregar un pulsador',uart:null}[bindKind(n)])||'Agregar al circuito';
/* el terminal que falta conectar de una entrada (el otro lado del contacto) */
function otherSide(c,pm,part){const w=pm.warnings.find(x=>x.kind==='part-pin-unconnected'&&x.parts[0]===part);if(w&&w.data&&w.data.pins&&w.data.pins[0])return w.data.pins[0][0];
  const p=partsOf(c).find(x=>x.id===part);if(!p)return null;const wired=new Set();wiresOf(c).forEach(x=>[x[0],x[1]].forEach(r=>{const [a,b]=String(r).split(':');if(a===part)wired.add(b);}));
  const pins=LOGIC?LOGIC.pinsOfPart(p):[];const free=pins.filter(x=>!wired.has(x));if(p.type==='wokwi-pushbutton'){const side=[...wired].some(x=>/^1/.test(x))?'2':'1';return free.find(x=>x[0]===side)||null;}return free[0]||null;}

/* ---------- editar el circuito (arreglos y circuito inicial) ---------- */
function newId(c,prefix){const ids=new Set(partsOf(c).map(p=>p.id));let i=1;while(ids.has(prefix+i))i++;return prefix+i;}
const gndPins=['GND.1','GND.2','GND.3','GND.4','GND.5','GND.6','GND.7','GND.8'];
/* un GND de la placa del circuito: GND.3 en la Pico (el de siempre), el primero del catálogo en las demás */
const gndPin=c=>{const id=boardOf(c);if(id==='pico')return 'GND.3';const b=boardCat(id),g=b.pins.find(p=>(p.functions||[]).some(f=>f.type==='power'&&f.signal==='GND'));return g?g.name:'GND.1';};
/* una resistencia de 220 Ω entre el pin y el LED */
function addResistor(c,part,pin){c=norm(c);if(!c)return null;const bp=boardPart(c)||{id:'pico'},ref=bp.id+':'+pin,led=partsOf(c).find(p=>p.id===part);if(!led)return null;
  const ix=wiresOf(c).findIndex(w=>(w[0]===ref&&String(w[1]).split(':')[0]===part)||(w[1]===ref&&String(w[0]).split(':')[0]===part));if(ix<0)return null;
  const w=c.connections[ix],ledRef=w[0]===ref?w[1]:w[0],id=newId(c,'r');
  c.parts.push({type:'wokwi-resistor',id,top:Math.round((led.top||0)-24),left:Math.round((led.left||0)-10),attrs:{value:'220'}});
  c.connections.splice(ix,1,[ref,id+':2',w[2]||'green',[]],[id+':1',ledRef,w[2]||'green',[]]);return {circuit:c,id};}
/* el terminal libre de una entrada a GND */
function wireToGround(c,part,partPin){c=norm(c);if(!c)return null;const bp=boardPart(c)||{id:'pico'};c.connections.push([part+':'+partPin,bp.id+':'+gndPin(c),'black',[]]);return {circuit:c};}
/* ---------- circuito inicial: disposición ----------
   Las piezas se ordenan en filas a los lados de la placa, con los cables por canales ortogonales que no se cruzan:
   - arriba de la placa, las entradas (pulsadores) y los dispositivos I2C; abajo, las salidas (LED con su resistencia, zumbador);
   - a la izquierda las de los pines de la izquierda y a la derecha las de la derecha;
   - en cada fila, la pieza del pin más cercano a la fila va más cerca de la placa: así los cables quedan anidados (forma de L) sin cruzarse;
   - un riel de GND por fila (arriba de los pulsadores, abajo de los LED) que llega a la placa por un solo pin GND.
   La geometría de la placa y de las piezas sale de la lógica del emulador (partGeometry); escala a más piezas sin que se encimen.
   Pines (los de la placa de los retos primero): entradas GP2, GP3, GP22, GP26–28; LED GP15, 14, 13 y luego GP16–18; I2C0 en GP4/GP5. */
const IN_PINS=[2,3,22,26,27,28,6,7],LED_PINS=[15,14,13,16,17,18,12,11,10,19,20,21],ADC_PINS=[26,27,28],PWM_PINS=[16,18,20,21,19,17];
const BTN_COLORS=['green','blue','yellow','red','black'],LED_COLORS=['red','yellow','blue','green','orange','white'];
const lbl=n=>{const s=String(n.name||'');return s.length>12?s.slice(0,11)+'…':s;};
/* geometría de una pieza: la del emulador, o una tabla mínima si la lógica vendida es anterior */
const GEO0={'wokwi-pushbutton':{w:67,h:48},'wokwi-led':{w:40,h:50},'wokwi-resistor':{w:59,h:11},'wokwi-buzzer':{w:75,h:84},'chip-24c32':{w:52,h:46},'wokwi-potentiometer':{w:76,h:71}};
function geo(type,pm){if(LOGIC&&LOGIC.partGeometry){const g=LOGIC.partGeometry(type);if(g)return g;}
  if(type===BOARD_TYPE&&pm)return {w:79.37,h:192.76,pins:pm.pins.map(p=>({name:p.pin,x:p.side==='left'?6.05:73.32,y:5.18+9.6*p.index}))};
  return GEO0[type]?Object.assign({pins:[]},GEO0[type]):{w:60,h:60,pins:[]};}
/* instrucciones de Wokwi («h…», «v…») para un recorrido de puntos absolutos; el último tramo lo cierra el codo automático */
function toRoute(P){if(LOGIC&&LOGIC.routeFromPoints)return LOGIC.routeFromPoints(P);const q=[];P.forEach(p=>{const l=q[q.length-1];if(!l||Math.abs(l.x-p.x)>.05||Math.abs(l.y-p.y)>.05)q.push({x:p.x,y:p.y});});
  for(let i=1;i<q.length-1;){const a=q[i-1],b=q[i],c=q[i+1];if((Math.abs(a.x-b.x)<.05&&Math.abs(b.x-c.x)<.05)||(Math.abs(a.y-b.y)<.05&&Math.abs(b.y-c.y)<.05))q.splice(i,1);else i++;}
  const out=[],r=v=>Math.round(v*10)/10;for(let i=1;i<q.length-1;i++){const dx=r(q[i].x-q[i-1].x),dy=r(q[i].y-q[i-1].y);if(dx)out.push('h'+dx);if(dy)out.push('v'+dy);}return out;}
/* Celdas: ancho, alto, etiqueta, y en coordenadas locales (desde la esquina izquierda de la celda y desde la altura T de la fila)
   los puntos de entrada de cada cable. Las celdas de abajo reciben los cables desde arriba; las de arriba, desde abajo. */
const CELL={btnL:{w:85,h:48,lab:18},btnR:{w:85,h:48,lab:18},i2c:{w:82,h:46,lab:0},i2cR:{w:92,h:46,lab:0},led:{w:92,h:50,lab:16},bz:{w:83,h:84,lab:18},pot:{w:76,h:72,lab:0},gnd:{w:14,h:0,lab:0},vcc:{w:14,h:0,lab:0}};
const GAP=18;
/* Arma el circuito inicial sobre la placa sola. plan: [{n, kind:'input'|'i2c'|'output'|'pwm'|'adc', gpio}] ya con pines asignados */
/* Perfil de la placa para el circuito inicial de pines a los lados (la Pico; las Nordic almenadas en SIDE, más abajo):
   nombre de un GPIO, el bus I2C (pines, lado, GND propio o por el riel, nombre del enlace), los GND de cada fila, el pin de 3,3 V y el GND del potenciómetro */
const PICO_PROF={pin:g=>'GP'+g,i2c:{sda:'GP4',scl:'GP5',gnd:'GND.2',side:'L',bus:'I2C0'},anchor:{Ltop:'GND.1',Lbottom:'GND.4',Rtop:'GND.7',Rbottom:'GND.5'},vcc:'3V3',potGnd:'GND.6'};
function layoutStarter(c,plan,pm,prof){prof=prof||PICO_PROF;const B=boardPart(c),BID=B.id,G=geo(B.type,pm),W=G.w,parts=[],wires=[],binds=[],I2=prof.i2c;
  const P=name=>{const q=G.pins.find(x=>x.name===name);return q?{x:q.x,y:q.y}:null;},sideOf=name=>P(name).x<W/2?'L':'R';
  const rows={};const put=(side,dir,s)=>{const k=side+dir;(rows[k]=rows[k]||{side,dir,slots:[]}).slots.push(s);};
  const ids=new Set(partsOf(c).map(p=>p.id)),nid=pre=>{let i=1;while(ids.has(pre+i))i++;ids.add(pre+i);return pre+i;};
  let needVcc=false,nb=0,nl=0;
  plan.forEach(it=>{const n=it.n,pin=it.gpio!=null?prof.pin(it.gpio):null,side=pin?sideOf(pin):'L';
    if(it.kind==='input'){const id=nid('btn');put(side,'top',{t:side==='L'?'btnL':'btnR',pins:[pin],y:P(pin).y,id,label:lbl(n),color:BTN_COLORS[nb++%5],n});binds.push({id:n.id,pin,part:id});}
    else if(it.kind==='i2c'){const id=nid('eeprom');
      /* EEPROM a la izquierda (sus pines SDA/SCL miran a la placa) o, si el bus está a la derecha, girada 180° */
      if(I2.side==='R')put('R','top',{t:'i2cR',pins:[I2.sda,I2.scl],y:Math.min(P(I2.sda).y,P(I2.scl).y),id,n});
      else{put('L','top',{t:'i2c',pins:[I2.sda,I2.scl].concat(I2.gnd?[I2.gnd]:[]),y:P(I2.sda).y,id,n});needVcc=true;}
      binds.push({id:n.id,pin:I2.bus,part:id});}
    else if(it.kind==='output'){const id=nid('led'),rid=nid('r');put(side,'bottom',{t:'led',pins:[pin],y:P(pin).y,id,rid,label:lbl(n),color:LED_COLORS[nl++%6],n});binds.push({id:n.id,pin,part:id});}
    else if(it.kind==='pwm'){const id=nid('bz');put(side,'bottom',{t:'bz',pins:[pin],y:P(pin).y,id,label:lbl(n),n});binds.push({id:n.id,pin,part:id});}
    else if(it.kind==='adc'){const id=nid('pot');put(side,'top',{t:'pot',pins:[pin],y:P(pin).y,id,n});needVcc=true;binds.push({id:n.id,pin,part:id});}});
  /* un pin GND por fila que tiene piezas con GND en el riel, y la bajada de 3V3 en la fila de arriba a la derecha */
  const ANCHOR=prof.anchor;
  Object.keys(rows).forEach(k=>{const r=rows[k];if(r.slots.some(s=>s.t==='btnL'||s.t==='btnR'||s.t==='led'||s.t==='bz'||s.t==='i2cR'||(s.t==='i2c'&&!I2.gnd))){
    /* el GND de la fila: un pin de su lado, o el del otro lado (XIAO: solo hay GND a la derecha), que llega por fuera de la placa */
    const far=sideOf(ANCHOR[k])!==r.side;r.slots.push({t:'gnd',pins:[ANCHOR[k]],y:far?(r.dir==='top'?-1e6:1e6):P(ANCHOR[k]).y,far});}});
  if(needVcc){const vs=sideOf(prof.vcc);put(vs,'top',{t:'vcc',pins:[prof.vcc],y:P(prof.vcc).y});}
  /* orden (de la placa hacia afuera) y posición de cada celda */
  const X0=(side,u,w)=>side==='L'?-(u+w):W+u;
  Object.values(rows).forEach(r=>{r.slots.sort((a,b)=>r.dir==='top'?a.y-b.y:b.y-a.y);let u=14;
    r.slots.forEach((s,i)=>{if(s.far){s.u=0;s.x=0;return;}const w=CELL[s.t].w;s.u=u;s.x=X0(r.side,u,w);u+=w+(s.t==='gnd'||s.t==='vcc'?12:GAP);});
    /* altura T de la fila: cada celda queda fuera del paso de los cables de las celdas más lejanas, y sus entradas del lado de su pin */
    const ys=s=>s.far?[]:s.pins.map(p=>P(p).y);
    if(r.dir==='top'){let T=-12;r.slots.forEach((s,i)=>{const C=CELL[s.t];if(!C.h)return;const F=Math.min(...r.slots.slice(i+1).flatMap(ys),Infinity);
        T=Math.min(T,F-8-C.h-C.lab,Math.min(...ys(s))-10-(s.t==='pot'?68.5:s.t==='i2c'||s.t==='i2cR'?38:32));});r.T=T;r.rail=T-11;}
    else{let T=0;r.slots.forEach((s,i)=>{const C=CELL[s.t];if(!C.h)return;
        /* a la derecha, el cable de un LED llega por el extremo lejano de su celda y pasa sobre su propio LED; el del zumbador, sobre su mitad */
        const own=(r.side==='R'&&s.t==='led')||s.t==='bz',F=Math.max(...r.slots.slice(i+1).flatMap(ys),...(own?ys(s):[]),-Infinity);
        T=Math.max(T,F+8+C.lab+(s.t==='bz'?6:0),Math.max(...ys(s))+10-(s.t==='led'?42:0));});r.T=T;
      r.rail=T+Math.max(...r.slots.map(s=>s.t==='bz'?84+CELL.bz.lab+10:s.t==='led'?57:0));}});
  /* las filas de arriba (y las de abajo) de los dos lados, a la misma altura: el circuito se lee como una sola grilla */
  const align=(dir,f)=>{const R0=Object.values(rows).filter(r=>r.dir===dir&&r.slots.some(s=>CELL[s.t].h));if(!R0.length)return;const T=f(...R0.map(r=>r.T));
    R0.forEach(r=>{const d=T-r.T;r.T=T;r.rail+=d;});};
  align('top',Math.min);align('bottom',Math.max);
  const tops=Object.values(rows).filter(r=>r.dir==='top'),vccTop=Math.min(-8,...tops.map(r=>r.rail))-10;
  const wire=(a,b,color,pts)=>wires.push([a,b,color,toRoute(pts)]),pin=name=>P(name);
  const vccSlot=(rows.Rtop&&rows.Rtop.slots.find(s=>s.t==='vcc'))||null,vccX=vccSlot?vccSlot.x+7:W+21,vccPin=prof.vcc;
  Object.values(rows).forEach(r=>{const T=r.T,gp=[];
    r.slots.forEach(s=>{const x=s.x;
      if(s.t==='btnL'||s.t==='btnR'){const L=s.t==='btnL',bl=L?x+8:x+10,p=pin(s.pins[0]),ch=L?x+85:x,sig=L?{x:x+75,y:T+32}:{x:x+10,y:T+32};
        parts.push({type:'wokwi-pushbutton',id:s.id,top:T,left:bl,attrs:{color:s.color,label:s.label}});
        wire(BID+':'+s.pins[0],s.id+(L?':2.r':':2.l'),'violet',[p,{x:ch,y:p.y},{x:ch,y:sig.y},sig]);
        const g=L?{x:x+8,y:T+13}:{x:x+77,y:T+13},jx=L?x:x+85;gp.push({ref:s.id+(L?':1.l':':1.r'),path:[g,{x:jx,y:g.y},{x:jx,y:r.rail}]});}
      else if(s.t==='i2c'){const cx=x+10;parts.push({type:'chip-24c32',id:s.id,top:T,left:cx,attrs:{}});
        const sda=pin(I2.sda),scl=pin(I2.scl),v3=pin(vccPin);
        wire(BID+':'+I2.sda,s.id+':SDA','blue',[sda,{x:x+82,y:sda.y},{x:x+82,y:T+38},{x:cx+52,y:T+38}]);
        wire(BID+':'+I2.scl,s.id+':SCL','yellow',[scl,{x:x+72,y:scl.y},{x:x+72,y:T+28},{x:cx+52,y:T+28}]);
        if(I2.gnd){const gnd=pin(I2.gnd);wire(BID+':'+I2.gnd,s.id+':GND','black',[gnd,{x:x,y:gnd.y},{x:x,y:T+38},{x:cx,y:T+38}]);}
        else gp.push({ref:s.id+':GND',path:[{x:cx,y:T+38},{x:x,y:T+38},{x:x,y:r.rail}]});   // sin GND a este lado: al riel de la fila
        wire(s.id+':VCC',BID+':'+vccPin,'red',[{x:cx+52,y:T+8},{x:cx+57,y:T+8},{x:cx+57,y:vccTop},{x:vccX,y:vccTop},{x:vccX,y:v3.y},v3]);}
      else if(s.t==='i2cR'){
        /* EEPROM girada 180° a la derecha de la placa: SDA (y+8), SCL (y+18) y VCC (y+38) miran a la placa; GND va al riel por el lado de afuera.
           VCC rodea la EEPROM por abajo y llega al pin de 3,3 V por arriba, sin cruzar SDA ni SCL. */
        const cx=x+20;parts.push({type:'chip-24c32',id:s.id,top:T,left:cx,rotate:180,attrs:{}});
        const sda=pin(I2.sda),scl=pin(I2.scl),v3=pin(vccPin),hi=sda.y<=scl.y;
        const [a,b]=hi?[[I2.sda,'SDA','blue',sda,8],[I2.scl,'SCL','yellow',scl,18]]:[[I2.scl,'SCL','yellow',scl,18],[I2.sda,'SDA','blue',sda,8]];
        wire(BID+':'+a[0],s.id+':'+a[1],a[2],[a[3],{x:x+2,y:a[3].y},{x:x+2,y:T+a[4]},{x:cx,y:T+a[4]}]);
        wire(BID+':'+b[0],s.id+':'+b[1],b[2],[b[3],{x:x+10,y:b[3].y},{x:x+10,y:T+b[4]},{x:cx,y:T+b[4]}]);
        gp.push({ref:s.id+':GND',path:[{x:cx+52,y:T+8},{x:cx+60,y:T+8},{x:cx+60,y:r.rail}]});
        wire(s.id+':VCC',BID+':'+vccPin,'red',[{x:cx,y:T+38},{x:x+17,y:T+38},{x:x+17,y:T+54},{x:cx+66,y:T+54},{x:cx+66,y:vccTop},{x:W+4,y:vccTop},{x:W+4,y:v3.y},v3]);}
      else if(s.t==='led'){const p=pin(s.pins[0]);parts.push({type:'wokwi-resistor',id:s.rid,top:+(T+42-5.65).toFixed(2),left:x+33,attrs:{value:'220'}},{type:'wokwi-led',id:s.id,top:T,left:x,attrs:{color:s.color,label:s.label}});
        wire(BID+':'+s.pins[0],s.rid+':2','green',[p,{x:x+91.8,y:p.y},{x:x+91.8,y:T+42}]);
        wire(s.rid+':1',s.id+':A','green',[{x:x+33,y:T+42},{x:x+25,y:T+42}]);
        gp.push({ref:s.id+':C',path:[{x:x+15,y:T+42},{x:x+15,y:r.rail}]});}
      else if(s.t==='bz'){const p=pin(s.pins[0]);parts.push({type:'wokwi-buzzer',id:s.id,top:T,left:x,rotate:180,attrs:{label:s.label}});
        wire(BID+':'+s.pins[0],s.id+':2','green',[p,{x:x+38,y:p.y},{x:x+38,y:T}]);
        gp.push({ref:s.id+':1',path:[{x:x+48,y:T},{x:x+48,y:T-6},{x:x+83,y:T-6},{x:x+83,y:r.rail}]});}
      else if(s.t==='pot'){const p=pin(s.pins[0]);parts.push({type:'wokwi-potentiometer',id:s.id,top:T,left:x,attrs:{value:'512'}});
        wire(BID+':'+s.pins[0],s.id+':SIG','orange',[p,{x:x+39,y:p.y},{x:x+39,y:T+68.5}]);
        wire(s.id+':GND',BID+':'+prof.potGnd,'black',[]);wire(s.id+':VCC',BID+':'+vccPin,'red',[]);}
      else if(s.t==='gnd'&&s.far){const p=pin(s.pins[0]),fx=p.x<W/2?-6:W+6;gp.push({ref:BID+':'+s.pins[0],path:[p,{x:fx,y:p.y},{x:fx,y:r.rail}]});}
      else if(s.t==='gnd'){const p=pin(s.pins[0]);gp.push({ref:BID+':'+s.pins[0],path:[p,{x:x+7,y:p.y},{x:x+7,y:r.rail}]});}});
    /* el riel: cada punto de GND con el siguiente, por la línea del riel */
    for(let i=0;i+1<gp.length;i++){const a=gp[i],b=gp[i+1];wire(a.ref,b.ref,'black',a.path.concat(b.path.slice().reverse()));}});
  /* todo a coordenadas positivas, con margen */
  let mx=0,my=0;parts.forEach(p=>{const g=geo(p.type,pm);mx=Math.min(mx,p.left);my=Math.min(my,p.top-(p.type==='wokwi-led'?18:0));});my=Math.min(my,vccTop);
  const dx=Math.round(24-mx),dy=Math.round(24-my);B.left=dx;B.top=dy;
  parts.forEach(p=>{p.left=Math.round((p.left+dx)*100)/100;p.top=Math.round((p.top+dy)*100)/100;c.parts.push(p);});
  wires.forEach(w=>c.connections.push(w));
  return binds;}
/* pines para cada bloque del diseño, en el orden del circuito inicial; used: GPIO ya tomados (se actualiza) */
function planFor(nodes,used){const plan=[],skipped=[],take=L=>{const g=L.find(x=>!used.has(x));if(g!=null)used.add(g);return g;};let i2c=null;
  nodes.forEach(n=>{const k=bindKind(n);
    if(n.kind==='isr'||k==='input'){const g=take(IN_PINS);if(g==null)skipped.push(n.name);else plan.push({n,kind:'input',gpio:g});}
    else if(k==='i2c'){if(i2c){plan.push({n,kind:'i2c-shared'});return;}if(used.has(4)||used.has(5)){skipped.push(n.name);return;}used.add(4);used.add(5);i2c=n;plan.push({n,kind:'i2c',gpio:4});}
    else if(n.kind==='task'||k==='output'){const g=take(LED_PINS);if(g==null)skipped.push(n.name);else plan.push({n,kind:'output',gpio:g});}
    else if(k==='adc'){const g=take(ADC_PINS);if(g==null)skipped.push(n.name);else plan.push({n,kind:'adc',gpio:g});}
    else if(k==='pwm'){const g=take(PWM_PINS);if(g==null)skipped.push(n.name);else plan.push({n,kind:'pwm',gpio:g});}
    else skipped.push(n.name);});
  return {plan,skipped};}
function freePins(pm,c){const used=new Set([0,1,8,9]);if(pm)pm.pins.forEach(p=>{if(p.gpio!=null&&(p.used||p.use==='reserved'))used.add(p.gpio);});wiresOf(c).forEach(w=>[w[0],w[1]].forEach(r=>{const m=/:GP(\d+)$/.exec(String(r));if(m)used.add(+m[1]);}));return used;}
/* Circuito inicial a partir del diseño: un pulsador por ISR de GPIO, un LED (con su resistencia) por tarea, una EEPROM por periférico I2C,
   un potenciómetro por ADC y un zumbador por PWM, en pines libres. Se arma sobre la placa sola (si ya hay piezas, no hace nada).
   Respeta los enlaces que ya existen. Devuelve {circuit, binds:[{id, pin, part}], skipped:[nombres]} */
function starter(design,base){const want=design&&design.cfg&&design.cfg.board;let c=norm(base)||empty(want);if(!boardPart(c))c.parts.unshift(empty(want).parts[0]);if(!isEmpty(c))return {circuit:c,binds:[],skipped:[]};
  if(boardOf(c)===NRF)return starterNrf(design,c);
  if(SIDE[boardOf(c)])return starterSide(design,c,SIDE[boardOf(c)]);
  const pm=pinMap(c),used=freePins(pm,c);
  const nodes=(design&&design.nodes||[]).filter(n=>!bindOf(n));
  const order=nodes.filter(gpioLike).concat(nodes.filter(n=>n.kind==='periph'&&bindKind(n)==='i2c'),nodes.filter(n=>n.kind==='task'&&!n.p.daemon).sort((a,b)=>(+b.p.prio||0)-(+a.p.prio||0)),nodes.filter(n=>n.kind==='periph'&&['adc','pwm','output'].includes(bindKind(n))));
  const {plan,skipped}=planFor(order,used),shared=plan.filter(x=>x.kind==='i2c-shared');
  const binds=layoutStarter(c,plan.filter(x=>x.kind!=='i2c-shared'),pm);
  shared.forEach(x=>binds.push({id:x.n.id,pin:'I2C0',part:null}));   // varios periféricos I2C comparten el mismo bus
  /* en el orden del diseño (el de order) */
  const rank=new Map(order.map((n,i)=>[n.id,i]));binds.sort((a,b)=>rank.get(a.id)-rank.get(b.id));
  return {circuit:c,binds,skipped};}
/* La pieza de un solo bloque (arreglo «Agregar un pulsador») en un circuito que ya tiene piezas: en un pin libre, al lado de la placa,
   en el primer hueco hacia afuera a la altura de su pin, con los cables del color de su red. */
function addFor(c,n,board,nodes){c=norm(c)||empty(board);if(!boardPart(c))c.parts.unshift(empty(board).parts[0]);if(isEmpty(c)){const r=starter({nodes:[n],cfg:{board:boardOf(c)}},c);return r.binds.length?{circuit:r.circuit,bind:{pin:r.binds[0].pin,part:r.binds[0].part}}:null;}
  if(boardOf(c)===NRF)return addForNrf(c,n,nodes);
  if(SIDE[boardOf(c)])return addForSide(c,n,nodes,SIDE[boardOf(c)]);
  const pm=pinMap(c),used=freePins(pm,c),{plan}=planFor([n],used),it=plan[0];if(!it||it.kind==='i2c-shared')return null;
  const B=boardPart(c),G=geo(B.type,pm),bx=B.left||0,by=B.top||0,BID=B.id,pinAt=name=>{const q=G.pins.find(x=>x.name===name);return {x:bx+q.x,y:by+q.y};};
  const boxes=partsOf(c).map(p=>{const g=geo(p.type,pm),t=((p.rotate||0)%180+180)%180===90;const w=t?g.h:g.w,h=t?g.w:g.h;return {x:p.left+(g.w-w)/2,y:p.top+(g.h-h)/2-(p.type==='wokwi-led'?18:0),w,h:h+30};});
  const spot=(pin,w,h,dy)=>{const p=pinAt(pin),L=p.x<bx+G.w/2;for(let k=0;k<60;k++){const x=L?bx-40-w-k*16:bx+G.w+40+k*16,y=p.y-dy;
      if(boxes.every(b=>x+w+16<=b.x||b.x+b.w+16<=x||y+h+16<=b.y||b.y+b.h+16<=y))return {x,y,L};}return {x:L?bx-40-w:bx+G.w+40,y:p.y-dy,L};};
  const ids=new Set(partsOf(c).map(p=>p.id)),nid=pre=>{let i=1;while(ids.has(pre+i))i++;ids.add(pre+i);return pre+i;},R=Math.round;
  const gndOf=pin=>{const p=pinAt(pin),L=p.x<bx+G.w/2,cand=L?['GND.1','GND.2','GND.3','GND.4']:['GND.8','GND.7','GND.6','GND.5'];return cand.sort((a,b)=>Math.abs(pinAt(a).y-p.y)-Math.abs(pinAt(b).y-p.y))[0];};
  if(it.kind==='input'){const pin='GP'+it.gpio,id=nid('btn'),s=spot(pin,67,48,32);c.parts.push({type:'wokwi-pushbutton',id,top:R(s.y),left:R(s.x),attrs:{color:BTN_COLORS[partsOf(c).filter(p=>p.type==='wokwi-pushbutton').length%5],label:lbl(n)}});
    c.connections.push([id+(s.L?':2.r':':2.l'),BID+':'+pin,'violet',[]],[id+(s.L?':1.l':':1.r'),BID+':'+gndOf(pin),'black',[s.L?'h-10':'h10']]);return {circuit:c,bind:{pin,part:id}};}
  if(it.kind==='output'){const pin='GP'+it.gpio,id=nid('led'),rid=nid('r'),s=spot(pin,92,50,42);c.parts.push({type:'wokwi-resistor',id:rid,top:+(s.y+42-5.65).toFixed(2),left:R(s.x+33),attrs:{value:'220'}},{type:'wokwi-led',id,top:R(s.y),left:R(s.x),attrs:{color:LED_COLORS[partsOf(c).filter(p=>p.type==='wokwi-led').length%6],label:lbl(n)}});
    c.connections.push([BID+':'+pin,rid+':2','green',[]],[rid+':1',id+':A','green',[]],[id+':C',BID+':'+gndOf(pin),'black',['v20']]);return {circuit:c,bind:{pin,part:id}};}
  if(it.kind==='i2c'){const id=nid('eeprom'),s=spot('GP4',52,46,38);c.parts.push({type:'chip-24c32',id,top:R(s.y),left:R(s.x),attrs:{}});
    c.connections.push([BID+':GP4',id+':SDA','blue',[]],[BID+':GP5',id+':SCL','yellow',[]],[id+':GND',BID+':GND.2','black',['h-10']],[id+':VCC',BID+':3V3','red',['h6','v-60']]);return {circuit:c,bind:{pin:'I2C0',part:id}};}
  if(it.kind==='adc'){const pin='GP'+it.gpio,id=nid('pot'),s=spot(pin,76,72,60);c.parts.push({type:'wokwi-potentiometer',id,top:R(s.y),left:R(s.x),attrs:{value:'512'}});
    c.connections.push([id+':SIG',BID+':'+pin,'orange',[]],[id+':GND',BID+':'+gndOf(pin),'black',[]],[id+':VCC',BID+':3V3','red',[]]);return {circuit:c,bind:{pin,part:id}};}
  if(it.kind==='pwm'){const pin='GP'+it.gpio,id=nid('bz'),s=spot(pin,75,84,0);c.parts.push({type:'wokwi-buzzer',id,top:R(s.y),left:R(s.x),rotate:180,attrs:{}});
    c.connections.push([BID+':'+pin,id+':2','green',[]],[id+':1',BID+':'+gndOf(pin),'black',['v-8']]);return {circuit:c,bind:{pin,part:id}};}
  return null;}

/* ---------- nRF52840 DK: circuito inicial, una pieza más y el devicetree de Zephyr ----------
   La placa trae LED1–LED4 y BUTTON1–BUTTON4 (en el mapa de pines sin cablear nada): el circuito inicial los usa primero, solo con enlaces, y
   después pone piezas en el conector. El DK es apaisado (conectores arriba y abajo): las piezas van arriba o abajo de la placa, y el sensor
   I2C (en los pines por omisión del devicetree, P0.26/P0.27) abajo, cerca de VDD y GND, con SDA y SCL rodeando la placa por la izquierda. */
const nrfPin=g=>'P'+(g>>5)+'.'+String(g&31).padStart(2,'0');
const DK_PLAN={btn:[11,12,24,25],led:[13,14,15,16],in:[36,37,38,39,40,43],out:[42,44,45,46,47,41],adc:[3,4,28,29],pwm:[35,34,33],i2c:[26,27]};
/* GPIO ocupados: con cables, reservados, la consola (UART0) y los enlazados a un LED o pulsador de la placa */
function usedNrf(pm,c,nodes){const used=new Set();if(pm)pm.pins.forEach(p=>{if(p.gpio!=null&&(p.used||p.use==='reserved'||p.role==='stdio'))used.add(p.gpio);});
  wiresOf(c).forEach(w=>[w[0],w[1]].forEach(r=>{const g=gpioOf(String(r).split(':')[1]);if(g!=null)used.add(g);}));
  (nodes||[]).forEach(n=>{const b=bindOf(n);if(b){const g=gpioOf(b.pin);if(g!=null)used.add(g);}});return used;}
/* pines para cada bloque en una placa Nordic: primero los LEDs y pulsadores de la placa (solo enlaces), después el conector.
   P: {btn, led, in, out, adc, pwm: GPIO en orden de preferencia; i2c: [SDA, SCL] (los del bus del circuito inicial)} */
function planNrf(nodes,used,pm,P){P=P||DK_PLAN;const plan=[],skipped=[],take=L=>{const g=L.find(x=>!used.has(x));if(g!=null)used.add(g);return g;};let i2c=null;
  const ob=g=>(pm.board.onboard||[]).find(o=>o.pin===nrfPin(g));
  nodes.forEach(n=>{const k=bindKind(n);
    if(n.kind==='isr'||k==='input'){let g=take(P.btn);if(g!=null){plan.push({n,kind:'onboard',gpio:g,part:ob(g).name});return;}g=take(P.in);if(g==null)skipped.push(n.name);else plan.push({n,kind:'input',gpio:g});}
    else if(k==='i2c'){if(i2c){plan.push({n,kind:'i2c-shared'});return;}if(used.has(P.i2c[0])||used.has(P.i2c[1])){skipped.push(n.name);return;}used.add(P.i2c[0]);used.add(P.i2c[1]);i2c=n;plan.push({n,kind:'i2c',gpio:P.i2c[0]});}
    else if(n.kind==='task'||k==='output'){let g=take(P.led);if(g!=null){plan.push({n,kind:'onboard',gpio:g,part:ob(g).name});return;}g=take(P.out);if(g==null)skipped.push(n.name);else plan.push({n,kind:'output',gpio:g});}
    else if(k==='adc'){const g=take(P.adc);if(g==null)skipped.push(n.name);else plan.push({n,kind:'adc',gpio:g});}
    else if(k==='pwm'){const g=take(P.pwm);if(g==null)skipped.push(n.name);else plan.push({n,kind:'pwm',gpio:g});}
    else skipped.push(n.name);});
  return {plan,skipped};}
/* el dispositivo I2C de un periférico en el DK: un sensor BME280 en su placa (su conector queda frente a VDD y GND) */
const i2cPartFor=()=>({type:'chip-bme280',pre:'bme',attrs:{i2cAddress:'0x76'}});
function starterNrf(design,c){const pm=pinMap(c),all=design&&design.nodes||[],used=usedNrf(pm,c,all),nodes=all.filter(n=>!bindOf(n));
  const order=nodes.filter(gpioLike).concat(nodes.filter(n=>n.kind==='periph'&&bindKind(n)==='i2c'),nodes.filter(n=>n.kind==='task'&&!n.p.daemon).sort((a,b)=>(+b.p.prio||0)-(+a.p.prio||0)),nodes.filter(n=>n.kind==='periph'&&['adc','pwm','output'].includes(bindKind(n))));
  const {plan,skipped}=planNrf(order,used,pm),binds=[];
  const B=boardPart(c),BID=B.id,G=geo(B.type,pm),H=G.h,P=name=>{const q=G.pins.find(x=>x.name===name);return q?{x:q.x,y:q.y}:null;};
  const ids=new Set(partsOf(c).map(p=>p.id)),nid=pre=>{let i=1;while(ids.has(pre+i))i++;ids.add(pre+i);return pre+i;};
  const parts=[],wires=[],wire=(a,b,color,pts)=>wires.push([a,b,color,pts?toRoute(pts):[]]);
  let topX=-Infinity,botX=-Infinity;const R2=v=>Math.round(v*100)/100;
  plan.forEach(it=>{const n=it.n,pin=it.gpio!=null?nrfPin(it.gpio):null,at=pin?P(pin):null;
    if(it.kind==='onboard'){binds.push({id:n.id,pin,part:it.part});return;}
    if(it.kind==='i2c'){const q=i2cPartFor(n),id=nid(q.pre),bme=q.type==='chip-bme280',g=geo(q.type,pm),left=60,top=H+40;
      parts.push({type:q.type,id,top,left,attrs:q.attrs||{}});binds.push({id:n.id,pin:'I2C0',part:id});
      const sda=P('P0.26'),scl=P('P0.27'),vdd=P('VDD'),gnd=P('GND.2'),pp=nm=>{const x=g.pins.find(y=>y.name===nm);return x?{x:left+x.x,y:top+x.y}:{x:left,y:top};};
      if(bme){const a=pp('SDA'),b=pp('SCL'),v=pp('VCC'),z=pp('GND');
        // SDA por fuera y SCL por dentro: los dos rodean la placa por la izquierda y bajan a su pin desde arriba
        wire(id+':SDA',BID+':P0.26','blue',[a,{x:a.x,y:H+26},{x:-30,y:H+26},{x:-30,y:-30},{x:sda.x,y:-30},sda]);
        wire(id+':SCL',BID+':P0.27','yellow',[b,{x:b.x,y:H+16},{x:-20,y:H+16},{x:-20,y:-20},{x:scl.x,y:-20},scl]);
        wire(id+':VCC',BID+':VDD','red',[v,{x:v.x,y:H+8},{x:vdd.x,y:H+8},vdd]);
        wire(id+':GND',BID+':GND.2','black',[z,{x:z.x,y:H+18},{x:gnd.x,y:H+18},gnd]);}
      else{wire(id+':SDA',BID+':P0.26','blue');wire(id+':SCL',BID+':P0.27','yellow');wire(id+':VCC',BID+':VDD','red');wire(id+':GND',BID+':GND.2','black');}
      botX=Math.max(botX,left+g.w);return;}
    const top=at.y<H/2,place=w=>{let x=Math.max(at.x-w/2,(top?topX:botX)+18);if(top)topX=x+w;else botX=x+w;return x;};
    if(it.kind==='input'){const id=nid('btn'),x=place(67),y=top?-90:H+40;parts.push({type:'wokwi-pushbutton',id,top:y,left:R2(x),attrs:{color:BTN_COLORS[binds.length%5],label:lbl(n)}});
      wire(id+':2.l',BID+':'+pin,'violet');wire(id+':1.r',BID+':'+(top?'GND.1':'GND.4'),'black');binds.push({id:n.id,pin,part:id});}
    else if(it.kind==='output'){const id=nid('led'),rid=nid('r'),x=place(40),cx=at.x;
      // la resistencia vertical sobre el pin y el LED encima
      parts.push({type:'wokwi-resistor',id:rid,top:R2(top?at.y-71.3:at.y+12),left:R2(cx-29.35),rotate:90,attrs:{value:'220'}},{type:'wokwi-led',id,top:R2(top?at.y-131.6:at.y+90),left:R2(cx-25),attrs:{color:LED_COLORS[binds.length%6],label:lbl(n)}});
      wire(rid+':2',BID+':'+pin,'green');wire(id+':A',rid+':1','green');wire(id+':C',BID+':'+(top?'GND.1':'GND.4'),'black');binds.push({id:n.id,pin,part:id});void x;}
    else if(it.kind==='adc'){const id=nid('pot'),x=place(76);parts.push({type:'wokwi-potentiometer',id,top:top?-100:H+40,left:R2(x),attrs:{value:'512'}});
      wire(id+':SIG',BID+':'+pin,'orange');wire(id+':GND',BID+':GND.3','black');wire(id+':VCC',BID+':VDD','red');binds.push({id:n.id,pin,part:id});}
    else if(it.kind==='pwm'){const id=nid('bz'),x=place(75);parts.push({type:'wokwi-buzzer',id,top:top?-110:H+40,left:R2(x),attrs:{label:lbl(n)}});
      wire(id+':2',BID+':'+pin,'green');wire(id+':1',BID+':'+(top?'GND.1':'GND.4'),'black');binds.push({id:n.id,pin,part:id});}});
  plan.filter(x=>x.kind==='i2c-shared').forEach(x=>binds.push({id:x.n.id,pin:'I2C0',part:null}));
  /* todo a coordenadas positivas, con margen (los cables que rodean la placa llegan a x = −30, y = −30) */
  const hasWrap=wires.some(w=>(w[3]||[]).length>2);let mx=hasWrap?-30:0,my=hasWrap?-30:0;
  parts.forEach(p=>{mx=Math.min(mx,p.left);my=Math.min(my,p.top-(p.type==='wokwi-led'?18:0));});
  const dx=Math.round(24-mx),dy=Math.round(24-my);B.left=dx;B.top=dy;
  parts.forEach(p=>{p.left=R2(p.left+dx);p.top=R2(p.top+dy);c.parts.push(p);});wires.forEach(w=>c.connections.push(w));
  const rank=new Map(order.map((n,i)=>[n.id,i]));binds.sort((a,b)=>rank.get(a.id)-rank.get(b.id));
  return {circuit:c,binds,skipped};}
/* una pieza más en un circuito del DK que ya tiene piezas: un LED o pulsador libre de la placa si lo hay (solo el enlace); si no, en el conector */
function addForNrf(c,n,nodes){const pm=pinMap(c),used=usedNrf(pm,c,nodes||[]),{plan}=planNrf([n],used,pm),it=plan[0];if(!it||it.kind==='i2c-shared')return null;
  if(it.kind==='onboard')return {circuit:c,bind:{pin:nrfPin(it.gpio),part:it.part}};
  const B=boardPart(c),G=geo(B.type,pm),bx=B.left||0,by=B.top||0,BID=B.id,pin=it.gpio!=null?nrfPin(it.gpio):'P0.26',q=G.pins.find(x=>x.name===pin),top=q.y<G.h/2;
  const ids=new Set(partsOf(c).map(p=>p.id)),nid=pre=>{let i=1;while(ids.has(pre+i))i++;return pre+i;},x=bx+q.x-30,y=top?by-110:by+G.h+50,R=Math.round;
  if(it.kind==='input'){const id=nid('btn');c.parts.push({type:'wokwi-pushbutton',id,top:R(y),left:R(x),attrs:{color:'green',label:lbl(n)}});c.connections.push([id+':2.l',BID+':'+pin,'violet',[]],[id+':1.r',BID+':'+(top?'GND.1':'GND.4'),'black',[]]);return {circuit:c,bind:{pin,part:id}};}
  if(it.kind==='output'){const id=nid('led'),rid=nid('r');c.parts.push({type:'wokwi-resistor',id:rid,top:R(y+50),left:R(x),attrs:{value:'220'}},{type:'wokwi-led',id,top:R(y),left:R(x+60),attrs:{color:'red',label:lbl(n)}});
    c.connections.push([BID+':'+pin,rid+':1','green',[]],[rid+':2',id+':A','green',[]],[id+':C',BID+':'+(top?'GND.1':'GND.4'),'black',[]]);return {circuit:c,bind:{pin,part:id}};}
  if(it.kind==='i2c'){const q2=i2cPartFor(n),id=nid(q2.pre);c.parts.push({type:q2.type,id,top:R(by+G.h+50),left:R(bx+40),attrs:q2.attrs||{}});
    c.connections.push([id+':SDA',BID+':P0.26','blue',[]],[id+':SCL',BID+':P0.27','yellow',[]],[id+':VCC',BID+':VDD','red',[]],[id+':GND',BID+':GND.2','black',[]]);return {circuit:c,bind:{pin:'I2C0',part:id}};}
  if(it.kind==='adc'){const id=nid('pot');c.parts.push({type:'wokwi-potentiometer',id,top:R(y),left:R(x),attrs:{value:'512'}});c.connections.push([id+':SIG',BID+':'+pin,'orange',[]],[id+':GND',BID+':GND.3','black',[]],[id+':VCC',BID+':VDD','red',[]]);return {circuit:c,bind:{pin,part:id}};}
  if(it.kind==='pwm'){const id=nid('bz');c.parts.push({type:'wokwi-buzzer',id,top:R(y),left:R(x),attrs:{}});c.connections.push([BID+':'+pin,id+':2','green',[]],[id+':1',BID+':'+(top?'GND.1':'GND.4'),'black',[]]);return {circuit:c,bind:{pin,part:id}};}
  return null;}

/* ---------- placas Nordic almenadas (nRF54L15 Connect Kit, XIAO nRF54L15): circuito inicial y una pieza más ----------
   Pines a los lados, como la Pico: el mismo trazado (layoutStarter) con su perfil. Primero el LED y el pulsador de la placa (solo enlaces).
   Connect Kit: entradas en P1.08–P1.10 (derecha), LEDs en P2 (izquierda), PWM solo en P1; la EEPROM en P1.12/P1.11 (i2c20, pines de reloj),
   girada a la derecha. XIAO: entradas en D1–D3, LEDs en D10–D7, la EEPROM en D4/D5 (xiao_i2c, i2c22); su único GND está a la derecha. */
const SIDE={
  nrf54l15_connectkit:{plan:{btn:[3],led:[2],in:[40,41,42,4],out:[64,65,66,67,68,69,70,71,72,73,74],adc:[39,38,37,36,46,45],pwm:[45,46,44,43],i2c:[44,43]},
    pin:g=>nrfPin(g),i2c:{sda:'P1.12',scl:'P1.11',side:'R',bus:'I2C20'},anchor:{Ltop:'GND.1',Lbottom:'GND.1',Rtop:'GND.2',Rbottom:'GND.2'},vcc:'VDD_GPIO',potGnd:'GND.2',gnd:{L:'GND.1',R:'GND.2'}},
  xiao_nrf54l15:{plan:{btn:[0],led:[64],in:[37,38,39,36],out:[66,68,65,71],adc:[36,37,38,39],pwm:[39,38,37,36],i2c:[42,43]},
    pin:g=>nrfPin(g),i2c:{sda:'P1.10',scl:'P1.11',gnd:null,side:'L',bus:'I2C22'},anchor:{Ltop:'GND',Lbottom:'GND',Rtop:'GND',Rbottom:'GND'},vcc:'3V3',potGnd:'GND',gnd:{L:'GND',R:'GND'}}};
function starterSide(design,c,prof){const pm=pinMap(c),all=design&&design.nodes||[],used=usedNrf(pm,c,all),nodes=all.filter(n=>!bindOf(n));
  const order=nodes.filter(gpioLike).concat(nodes.filter(n=>n.kind==='periph'&&bindKind(n)==='i2c'),nodes.filter(n=>n.kind==='task'&&!n.p.daemon).sort((a,b)=>(+b.p.prio||0)-(+a.p.prio||0)),nodes.filter(n=>n.kind==='periph'&&['adc','pwm','output'].includes(bindKind(n))));
  const {plan,skipped}=planNrf(order,used,pm,prof.plan),binds=[];
  plan.filter(x=>x.kind==='onboard').forEach(x=>binds.push({id:x.n.id,pin:nrfPin(x.gpio),part:x.part}));
  const wired=plan.filter(x=>x.kind!=='onboard'&&x.kind!=='i2c-shared');
  if(wired.length)layoutStarter(c,wired,pm,prof).forEach(b=>binds.push(b));
  plan.filter(x=>x.kind==='i2c-shared').forEach(x=>binds.push({id:x.n.id,pin:prof.i2c.bus,part:null}));
  const rank=new Map(order.map((n,i)=>[n.id,i]));binds.sort((a,b)=>rank.get(a.id)-rank.get(b.id));
  return {circuit:c,binds,skipped};}
/* una pieza más en un circuito que ya tiene piezas: el LED o pulsador libre de la placa (solo el enlace) o, si no, en el conector,
   al lado de la placa en el primer hueco hacia afuera a la altura de su pin */
function addForSide(c,n,nodes,prof){const pm=pinMap(c),used=usedNrf(pm,c,nodes||[]),{plan}=planNrf([n],used,pm,prof.plan),it=plan[0];if(!it||it.kind==='i2c-shared')return null;
  if(it.kind==='onboard')return {circuit:c,bind:{pin:nrfPin(it.gpio),part:it.part}};
  const B=boardPart(c),G=geo(B.type,pm),bx=B.left||0,by=B.top||0,BID=B.id,pinAt=name=>{const q=G.pins.find(x=>x.name===name);return {x:bx+q.x,y:by+q.y};};
  const boxes=partsOf(c).map(p=>{const g=geo(p.type,pm),t=((p.rotate||0)%180+180)%180===90;const w=t?g.h:g.w,h=t?g.w:g.h;return {x:p.left+(g.w-w)/2,y:p.top+(g.h-h)/2-(p.type==='wokwi-led'?18:0),w,h:h+30};});
  const spot=(pin,w,h,dy)=>{const p=pinAt(pin),L=p.x<bx+G.w/2;for(let k=0;k<60;k++){const x=L?bx-40-w-k*16:bx+G.w+40+k*16,y=p.y-dy;
      if(boxes.every(b=>x+w+16<=b.x||b.x+b.w+16<=x||y+h+16<=b.y||b.y+b.h+16<=y))return {x,y,L};}return {x:L?bx-40-w:bx+G.w+40,y:p.y-dy,L};};
  const ids=new Set(partsOf(c).map(p=>p.id)),nid=pre=>{let i=1;while(ids.has(pre+i))i++;ids.add(pre+i);return pre+i;},R=Math.round;
  const gndOf=pin=>prof.gnd[pinAt(pin).x<bx+G.w/2?'L':'R'];
  if(it.kind==='input'){const pin=nrfPin(it.gpio),id=nid('btn'),s=spot(pin,67,48,32);c.parts.push({type:'wokwi-pushbutton',id,top:R(s.y),left:R(s.x),attrs:{color:BTN_COLORS[partsOf(c).filter(p=>p.type==='wokwi-pushbutton').length%5],label:lbl(n)}});
    c.connections.push([id+(s.L?':2.r':':2.l'),BID+':'+pin,'violet',[]],[id+(s.L?':1.l':':1.r'),BID+':'+gndOf(pin),'black',[s.L?'h-10':'h10']]);return {circuit:c,bind:{pin,part:id}};}
  if(it.kind==='output'){const pin=nrfPin(it.gpio),id=nid('led'),rid=nid('r'),s=spot(pin,92,50,42);c.parts.push({type:'wokwi-resistor',id:rid,top:+(s.y+42-5.65).toFixed(2),left:R(s.x+33),attrs:{value:'220'}},{type:'wokwi-led',id,top:R(s.y),left:R(s.x),attrs:{color:LED_COLORS[partsOf(c).filter(p=>p.type==='wokwi-led').length%6],label:lbl(n)}});
    c.connections.push([BID+':'+pin,rid+':2','green',[]],[rid+':1',id+':A','green',[]],[id+':C',BID+':'+gndOf(pin),'black',['v20']]);return {circuit:c,bind:{pin,part:id}};}
  if(it.kind==='i2c'){const I2=prof.i2c,id=nid('eeprom'),s=spot(I2.sda,52,46,38);c.parts.push({type:'chip-24c32',id,top:R(s.y),left:R(s.x),attrs:{}});
    c.connections.push([BID+':'+I2.sda,id+':SDA','blue',[]],[BID+':'+I2.scl,id+':SCL','yellow',[]],[id+':GND',BID+':'+gndOf(I2.sda),'black',[]],[id+':VCC',BID+':'+prof.vcc,'red',[]]);return {circuit:c,bind:{pin:I2.bus,part:id}};}
  if(it.kind==='adc'){const pin=nrfPin(it.gpio),id=nid('pot'),s=spot(pin,76,72,60);c.parts.push({type:'wokwi-potentiometer',id,top:R(s.y),left:R(s.x),attrs:{value:'512'}});
    c.connections.push([id+':SIG',BID+':'+pin,'orange',[]],[id+':GND',BID+':'+gndOf(pin),'black',[]],[id+':VCC',BID+':'+prof.vcc,'red',[]]);return {circuit:c,bind:{pin,part:id}};}
  if(it.kind==='pwm'){const pin=nrfPin(it.gpio),id=nid('bz'),s=spot(pin,75,84,0);c.parts.push({type:'wokwi-buzzer',id,top:R(s.y),left:R(s.x),rotate:180,attrs:{}});
    c.connections.push([BID+':'+pin,id+':2','green',[]],[id+':1',BID+':'+gndOf(pin),'black',['v-8']]);return {circuit:c,bind:{pin,part:id}};}
  return null;}

/* Zephyr en el nRF52840 DK: lo que el circuito y los enlaces piden del devicetree.
   Devuelve null si la placa no es el DK; si no, {board, overlay (texto de app.overlay, o null si la placa basta), conf:[líneas de prj.conf],
   bind:{id de bloque: {kind:'input'|'output'|'i2c', spec, label, pin, part, onboard, alias?, node?, flags?}}, keys, leds, buses}.
   - LEDs y pulsadores de la placa: sus alias del devicetree (led0–led3, sw0–sw3), sin overlay.
   - Pulsadores y LEDs externos: nodos gpio-keys y gpio-leds con su alias, sus flags (pull y nivel activo) y su pin.
   - I2C: el nodo del bus (i2c0, i2c1) con su pinctrl si va por otros pines o su activación, y un nodo por dispositivo con su compatible y su dirección. */
/* propiedades obligatorias de algunos bindings (la EEPROM 24C32 del catálogo: 4 KB, páginas de 32 B, direcciones de 16 bits) */
const DT_PROPS={'atmel,at24':['size = <4096>;','pagesize = <32>;','address-width = <16>;','timeout = <5>;'],'solomon,ssd1306fb':['/* completa las propiedades obligatorias del binding: width, height, segment-offset, page-offset, display-offset, multiplex-ratio, prechargep */']};
const dtId=s=>{const x=String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'');return /^[a-z]/.test(x)?x:'n_'+x;};
const dtAlias=s=>dtId(s).replace(/_/g,'-');
/* carpeta de los archivos de la placa en Zephyr (o en el BSP del fabricante) */
const DTDIR={nrf52840dk:'boards/nordic/nrf52840dk',nrf54l15_connectkit:'boards/makerdiary/nrf54l15_connectkit, del BSP de MakerDiary',xiao_nrf54l15:'boards/seeed/xiao_nrf54l15'};
function zephyrDT(design,pm){if(!pm||!pm.board||!isNordic(pm.board.id))return null;design=design||{};const cat=boardCat(pm.board.id),nodes=design.nodes||[],n54=cat.mcu==='nRF54L15';
  const keys=[],leds=[],bind={},conf=new Set(),comp=new Map(),port=pin=>{const m=/^P(\d)\.(\d\d)$/.exec(pin);return m?{gpio:'&gpio'+m[1],n:+m[2]}:null;};
  const keyFlags=i=>(i.internalPull==='up'?'GPIO_PULL_UP | ':i.internalPull==='down'?'GPIO_PULL_DOWN | ':'')+(i.activeLevel==='low'?'GPIO_ACTIVE_LOW':'GPIO_ACTIVE_HIGH');
  /* el hardware del circuito: pulsadores y LEDs externos */
  pm.pins.filter(p=>p.kind==='gpio').forEach(p=>{(p.inputs||[]).filter(i=>!i.onboard&&(i.source==='pushbutton'||i.source==='slide-switch')).forEach(i=>{if(!keys.some(k=>k.part===i.part))keys.push({part:i.part,label:dtId(i.part),alias:dtAlias(i.part),pin:p.pin,flags:'('+keyFlags(i)+')'});});
    ((p.output&&p.output.loads)||[]).filter(l=>!l.onboard&&(l.kind==='led'||l.kind==='buzzer')&&!l.through).forEach(l=>{if(!leds.some(k=>k.part===l.part))leds.push({part:l.part,label:dtId(l.part),alias:dtAlias(l.part),pin:p.pin,kind:l.kind,flags:l.activeLevel==='low'?'GPIO_ACTIVE_LOW':'GPIO_ACTIVE_HIGH'});});});
  /* los enlaces de los bloques */
  nodes.forEach(n=>{const r=resolve(n,pm);if(!r||(r.st!=='ok'&&r.st!=='visual'))return;
    if(r.input){const o=r.input.onboard?(pm.board.onboard||[]).find(x=>x.name===r.input.part):null,k=keys.find(x=>x.part===r.input.part);
      if(o)bind[n.id]={kind:'input',onboard:true,part:o.name,pin:r.pin,alias:o.alias||o.dt,spec:'DT_ALIAS('+(o.alias||o.dt)+')',edge:r.input.edge,activeLevel:r.input.activeLevel};
      else if(k)bind[n.id]={kind:'input',onboard:false,part:k.part,pin:r.pin,alias:k.alias,spec:'DT_ALIAS('+k.alias+')',edge:r.input.edge,activeLevel:r.input.activeLevel};
      conf.add('CONFIG_GPIO=y');}
    else if(r.load){const o=r.load.onboard?(pm.board.onboard||[]).find(x=>x.name===r.load.part):null,k=leds.find(x=>x.part===r.load.part);
      if(o)bind[n.id]={kind:'output',onboard:true,part:o.name,pin:r.pin,alias:o.alias||o.dt,spec:'DT_ALIAS('+(o.alias||o.dt)+')',activeLevel:o.activeLevel||'high'};
      else if(k)bind[n.id]={kind:'output',onboard:false,part:k.part,pin:r.pin,alias:k.alias,spec:'DT_ALIAS('+k.alias+')'};
      conf.add('CONFIG_GPIO=y');}
    else if(r.bus&&/^I2C/.test(r.pin)){const dev=r.device||null,node=dev?dtId(dev.part):null;bind[n.id]={kind:'i2c',bus:'i2c'+r.bus.bus,part:dev?dev.part:null,node,addr:dev?dev.addressHex:null};conf.add('CONFIG_I2C=y');}});
  if(keys.length||leds.length)conf.add('CONFIG_GPIO=y');
  /* los buses I2C del circuito: el nodo, su pinctrl y sus dispositivos */
  const buses=((pm.pinctrl&&pm.pinctrl.uses)||[]).filter(u=>u.type==='i2c').map(u=>{const devs=u.devices.map(d=>{const z=LOGIC&&LOGIC.catalog.part(d.type)&&LOGIC.catalog.part(d.type).zephyr;
      if(z){if(/bme280/.test(z.compatible)){conf.add('CONFIG_SENSOR=y');comp.set('sensor',1);}if(/ssd1306/.test(z.compatible))conf.add('CONFIG_DISPLAY=y');if(/at24/.test(z.compatible))conf.add('CONFIG_EEPROM=y');}
      return {part:d.part,label:dtId(d.part),addr:d.address,addressHex:d.addressHex,compatible:z?z.compatible:null,node:z?z.node:null};});
    if(devs.length)conf.add('CONFIG_I2C=y');return Object.assign({},u,{devices:devs});});
  const need=keys.length||leds.length||buses.some(b=>b.moved||b.enable||b.devices.length);
  let overlay=null;
  if(need){const o=['/* app.overlay · generado por RTOS Lab desde el circuito · '+cat.label+' ('+cat.zephyrBoard+')',' * Se suma al devicetree de la placa ('+(DTDIR[cat.id]||'boards')+'): solo cambia lo que el circuito pide. */',''];
    if(keys.length||leds.length){o.push('/ {');
      if(keys.length){o.push('\t/* pulsadores del circuito (fuera de la placa) */','\tpulsadores_externos {','\t\tcompatible = "gpio-keys";');
        keys.forEach(k=>{const g=port(k.pin);o.push('\t\t'+k.label+': '+k.label+' {','\t\t\tgpios = <'+g.gpio+' '+g.n+' '+k.flags+'>;','\t\t\tlabel = "'+k.part+' ('+k.pin+')";','\t\t};');});o.push('\t};');}
      if(leds.length){o.push('\t/* LEDs del circuito (fuera de la placa) */','\tleds_externos {','\t\tcompatible = "gpio-leds";');
        leds.forEach(k=>{const g=port(k.pin);o.push('\t\t'+k.label+': '+k.label+' {','\t\t\tgpios = <'+g.gpio+' '+g.n+' '+k.flags+'>;','\t\t\tlabel = "'+k.part+' ('+k.pin+')'+(k.kind==='buzzer'?' · zumbador manejado como salida':'')+'";','\t\t};');});o.push('\t};');}
      o.push('\taliases {');keys.concat(leds).forEach(k=>o.push('\t\t'+k.alias+' = &'+k.label+';'));o.push('\t};','};','');}
    const moved=buses.filter(b=>b.moved);
    if(moved.length){o.push(n54?'/* I2C por otros pines: pinctrl (en el nRF54L15 i2c20–i2c22 van en P1 e i2c30 en P0; SCL en un pin de reloj) */':'/* I2C por otros pines: pinctrl (el nRF52840 lleva TWIM a casi cualquier pin) */','&pinctrl {');
      moved.forEach(b=>{const ps=['SDA','SCL'].map(sg=>b.signals[sg]).filter(Boolean).map(x=>'<'+x.psel+'>').join(',\n\t\t\t\t')+';',was=['SDA','SCL'].some(sg=>b.signals[sg]&&b.signals[sg].default)?['SDA','SCL'].filter(sg=>b.signals[sg]).map(sg=>sg+' en '+(b.signals[sg].default||'—')).join(', '):b.node+' sin pines asignados';
        o.push('\t'+b.node+'_default_rtoslab: '+b.node+'_default_rtoslab {','\t\tgroup1 {','\t\t\tpsels = '+ps+'   /* en la placa: '+was+' */','\t\t};','\t};',
          '\t'+b.node+'_sleep_rtoslab: '+b.node+'_sleep_rtoslab {','\t\tgroup1 {','\t\t\tpsels = '+ps,'\t\t\tlow-power-enable;','\t\t};','\t};');});
      o.push('};','');}
    buses.forEach(b=>{if(!(b.moved||b.enable||b.devices.length))return;o.push('&'+b.node+' {');const open=o.length;
      if(b.enable)o.push('\tstatus = "okay";   /* desactivado en la placa: lo activa el circuito */');
      if(b.moved)o.push('\tpinctrl-0 = <&'+b.node+'_default_rtoslab>;','\tpinctrl-1 = <&'+b.node+'_sleep_rtoslab>;','\tpinctrl-names = "default", "sleep";');
      b.devices.forEach(d=>{if(!d.compatible){o.push('\t/* '+d.part+' en '+(d.addressHex||'?')+': sin binding conocido de Zephyr; agrega su nodo a mano */');return;}
        if(o.length>open)o.push('');
        o.push('\t'+d.label+': '+d.node+'@'+(d.addr!=null?d.addr.toString(16):'0')+' {','\t\tcompatible = "'+d.compatible+'";','\t\treg = <'+(d.addressHex||'0x0').toLowerCase()+'>;');(DT_PROPS[d.compatible]||[]).forEach(x=>o.push('\t\t'+x));o.push('\t};');});
      o.push('};','');
      if(b.enable&&b.bus===1&&cat.id===NRF)o.push('/* i2c1 comparte la instancia de hardware con spi1, que la placa deja activo: se apaga */','&spi1 {','\tstatus = "disabled";','};','');
      if(b.enable)(b.shares||[]).forEach(x=>o.push('/* '+b.node+' comparte la instancia de hardware con '+x+', que la placa deja activo: se apaga */','&'+x+' {','\tstatus = "disabled";','};',''));});
    overlay=o.join('\n');}
  return {board:cat.zephyrBoard,label:cat.label,overlay,conf:[...conf],bind,keys,leds,buses};}

/* ---------- la corrida real: qué pines usa ----------
   Para genEmulador: las ISR enlazadas a una entrada (pin, flanco, pull, nivel activo), las salidas que maneja el diseño (tareas y
   periféricos enlazados a un LED o zumbador) y todos los GPIO que el circuito ya ocupa (para no asignarlos a las ISR sin enlace). */
function emuBindings(design,pm){if(!pm)return null;const nodes=design.nodes||[],inputs={},outputs={},periphOut={};
  nodes.forEach(n=>{const r=resolve(n,pm);if(!r||(r.st!=='ok'&&r.st!=='visual')||r.gpio==null)return;
    if(n.kind==='isr'&&r.input)inputs[n.id]={gpio:r.gpio,pin:r.pin,part:r.input.part,edge:r.input.edge,pull:r.input.externalPull?'none':r.input.internalPull,activeLevel:r.input.activeLevel,bounces:!!r.input.bounces,source:r.input.source};
    else if(n.kind==='task'&&r.load)outputs[n.id]={gpio:r.gpio,pin:r.pin,part:r.load.part,activeLevel:r.load.activeLevel,kind:r.load.kind};
    else if(n.kind==='periph'&&r.load)periphOut[n.id]={gpio:r.gpio,pin:r.pin,part:r.load.part,activeLevel:r.load.activeLevel,kind:r.load.kind};});
  const used=new Set();pm.pins.forEach(p=>{if(p.gpio!=null&&(p.used||p.use==='reserved'))used.add(p.gpio);});
  return {inputs,outputs,periphOut,used:[...used].sort((a,b)=>a-b)};}

/* ---------- repetición de una corrida terminada sobre el circuito ----------
   res: el resultado de la corrida (gpio.changes en µs del reloj del emulador, gpio.final, gpio.frequency); map: el de genEmulador
   (map.circuit: entradas y salidas enlazadas); o.tz: el instante del emulador que es el 0 de la traza (tr.meta.emulador.tz);
   o.stimuli: los estímulos de la petición de corrida (los pulsadores; el registro de GPIO no trae los niveles que pone el emulador).
   Devuelve {dur, pins:{gpio:{init, ev:[[t, nivel]]}}, inputs, outputs, freq} con t en µs de la traza (el 0 es el origen común). */
function replayTimeline(res,map,o){o=o||{};const g=(res&&res.gpio)||{},tz=+o.tz||0,dur=+o.dur||0,pins={},mc=(map&&map.circuit)||{inputs:[],outputs:[]};
  const watched=new Set([].concat(mc.inputs.map(x=>x.gpio),mc.outputs.map(x=>x.gpio))),ins=new Set(mc.inputs.map(x=>x.gpio));
  const at=(t,gp,l)=>{(pins[gp]=pins[gp]||{init:null,ev:[]}).ev.push([Math.round((t-tz)*10)/10,l?1:0]);};
  /* las entradas salen de los estímulos de la petición (atMs desde el arranque, el mismo reloj de gpio.changes, que solo trae lo que maneja el firmware);
     las salidas, de gpio.changes */
  (o.stimuli||[]).forEach(s=>{if(ins.has(s.pin))at(s.atMs*1000,s.pin,s.value);});
  (g.changes||[]).forEach(ch=>{const [t,gp,l]=ch;if(!watched.has(gp)||(ins.has(gp)&&o.stimuli))return;at(t,gp,l);});
  const fin={};(g.final||[]).forEach(f=>{fin[f.pin]=f.high?1:0;});
  watched.forEach(gp=>{const P=pins[gp]=pins[gp]||{init:null,ev:[]};P.ev.sort((a,b)=>a[0]-b[0]);
    const inp=mc.inputs.find(x=>x.gpio===gp),out=mc.outputs.find(x=>x.gpio===gp);
    P.init=P.ev.length?1-P.ev[0][1]:fin[gp]!=null?fin[gp]:inp?(inp.activeLevel==='low'?1:0):out?(out.activeLevel==='low'?1:0):0;});
  return {dur,tz,pins,inputs:mc.inputs,outputs:mc.outputs,freq:Object.assign({},g.frequency||{})};}
const levelAt=(P,t)=>{if(!P)return null;let lo=0,hi=P.ev.length-1,v=P.init;while(lo<=hi){const m=(lo+hi)>>1;if(P.ev[m][0]<=t){v=P.ev[m][1];lo=m+1;}else hi=m-1;}return v;};
/* El estado del dibujo en el instante t (µs de la traza): niveles de los pines, pulsadores presionados y frecuencia de los zumbadores */
function replayAt(R,t){const levels={},pressed={},freqs={},active={};if(!R)return {levels,pressed,freqs,active};
  Object.keys(R.pins).forEach(gp=>{levels[gp]=levelAt(R.pins[gp],t);});
  R.inputs.forEach(x=>{const l=levels[x.gpio];pressed[x.part]=l!=null&&l===(x.activeLevel==='low'?0:1);});
  R.outputs.forEach(x=>{const l=levels[x.gpio];active[x.part]=l!=null&&l===(x.activeLevel==='low'?0:1);
    if(x.kind==='buzzer'){const P=R.pins[x.gpio];if(R.freq[x.gpio]>0)freqs[x.gpio]=R.freq[x.gpio];
      else if(P){const rise=P.ev.filter(e=>e[1]===1&&e[0]<=t);if(rise.length>=2){const a=rise[rise.length-2][0],b=rise[rise.length-1][0],per=b-a;freqs[x.gpio]=per>0&&t-b<=2*per?Math.round(1e7/per)/10:0;}else freqs[x.gpio]=0;}}});
  return {levels,pressed,freqs,active};}
/* cuántos cambios de nivel hubo en los pines de las salidas (para decir si la corrida movió algo) */
const replayActivity=R=>R?R.outputs.reduce((s,x)=>s+((R.pins[x.gpio]||{ev:[]}).ev.length),0):0;

/* ---------- lo que implica una pieza o un cable seleccionado ---------- */
function selectionInfo(sel,c,pm,nodes){if(!sel||!pm)return null;c=norm(c)||empty();
  if(sel.kind==='part'){const p=partsOf(c).find(x=>x.id===sel.id);if(!p)return null;const pe=partEntry(pm,p.id),cat=LOGIC&&LOGIC.catalog.part(p.type);
    if(isBoardType(p.type)){const bc=boardCat(pm.board.id),ob=(pm.board.onboard||[]).filter(o=>o.pin).map(o=>o.name+' en '+o.pin+((o.kind||'led')==='led'?' (activo en '+(o.activeLevel==='low'?'bajo':'alto')+')':' (pull-up, activo en bajo)')+'.');
      return {kind:'board',id:p.id,title:pm.board.label,sub:pm.board.mcu+' · '+plural(pm.pins.filter(x=>x.kind==='gpio'&&x.used).length,'GPIO en uso','GPIO en uso')+(bc.emulated===false?' · solo visual':''),facts:(bc.emulated===false&&bc.visualOnly?['Solo visual: '+bc.visualOnly+'.']:[]).concat(ob),pins:[],blocks:[],warnings:[]};}
    const pins=pe?pe.boardPins:[],facts=[];pins.forEach(pin=>{const e=pinEntry(pm,pin);if(e)e.facts.filter(f=>!f.part||f.part===p.id).forEach(f=>{if(f.kind!=='board-role')facts.push(f.message);});});
    const devs=[];(pm.buses.i2c||[]).forEach(b=>b.devices.filter(d=>d.part===p.id).forEach(d=>devs.push('Responde en '+d.addressHex+' de I2C'+b.bus+'.')));
    const blocks=boundTo(nodes,{part:p.id}).concat(nodes.filter(n=>{const b=bindOf(n);return b&&!b.part&&pins.includes(b.pin);}));
    return {kind:'part',id:p.id,type:p.type,title:p.id,sub:(cat?cat.label:p.type)+(pe&&pe.emulated===false?' · solo visual':''),emulated:!pe||pe.emulated!==false,emulation:cat&&cat.emulation||'',pins,facts:devs.concat(facts),
      blocks:[...new Set(blocks)].map(n=>({id:n.id,name:n.name,kind:n.kind})),warnings:pm.warnings.filter(w=>w.parts.includes(p.id)).map(w=>({st:SEV[w.severity],text:w.message})),unconnected:pe?pe.unconnected:[]};}
  if(sel.kind==='wire'){const w=wiresOf(c)[sel.index];if(!w)return null;const ends=[w[0],w[1]],bp=boardPart(c),bid=bp?bp.id:'pico',pins=ends.filter(r=>String(r).split(':')[0]===bid).map(r=>String(r).split(':')[1]);
    let net=null;if(LOGIC){try{const nl=LOGIC.buildNetlist(c);net=nl.nets.find(x=>x.pins.includes(String(w[0])))||null;}catch(_){}}
    const facts=[];pins.forEach(pin=>{const e=pinEntry(pm,pin);if(e){facts.push(e.pin+': '+e.summary);e.facts.forEach(f=>{if(f.kind!=='board-role')facts.push(f.message);});}});
    if(!pins.length&&net&&net.boardPins.length)net.boardPins.forEach(pin=>{const e=pinEntry(pm,pin);if(e)facts.push('En la red de '+e.pin+': '+e.summary);});
    const blocks=nodes.filter(n=>{const b=bindOf(n);return b&&(pins.includes(b.pin)||(net&&net.boardPins.includes(b.pin)));});
    return {kind:'wire',index:sel.index,title:ends.join(' → '),sub:'Cable'+(net?' · red '+net.id:''),pins:pins.length?pins:net?net.boardPins:[],facts,blocks:blocks.map(n=>({id:n.id,name:n.name,kind:n.kind})),warnings:[]};}
  return null;}

const API={has:()=>!!LOGIC,logic:()=>LOGIC,version:()=>LOGIC&&LOGIC.version||null,BOARD_TYPE,USE,EDGE,PULL,KINDTXT,WTITLE,
  norm,circuitOf,isEmpty,empty,text,boardPart,partsOf,wiresOf,pinMap,pinEntry,partEntry,gpioOf,
  bindKind,gpioLike,bindOf,bindShort,bindFacts,candidates,resolve,reconcile,boundTo,debounced,isBus,
  issues,addResistor,wireToGround,starter,addFor,emuBindings,replayTimeline,replayAt,replayActivity,selectionInfo,
  NRF,NORDIC,isNordic,SIDE,boards:BOARDS,boardCat,boardOf,isBoardType,gndPin,zephyrDT};
if(RTOS&&RTOS.useCircuit)RTOS.useCircuit(API);
if(NODE)module.exports=API;else root.RTOSCircuito=API;
})(typeof globalThis!=='undefined'?globalThis:this);
