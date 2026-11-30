/* Circuito del proyecto: el diagram.json (formato de Wokwi) del Raspberry Pi Pico, su mapa de pines y lo que RTOS Lab cruza con el diseño.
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
const isTickN=n=>!!n&&n.kind==='isr'&&(n.p.tick===true||(n.p.tick!==false&&/tick/i.test(n.name||'')));
const plural=(n,s,p)=>n+' '+(n===1?s:(p||s+'s'));
const list=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' y '+a[a.length-1];

/* ---------- el diagrama ---------- */
/* El circuito se guarda como objeto (el diagram.json leído). Vacío o ilegible: null, que equivale a «solo la placa». */
function norm(c){if(c==null||c==='')return null;let o=c;if(typeof c==='string'){try{o=JSON.parse(c);}catch(_){return null;}}
  if(!o||typeof o!=='object'||!Array.isArray(o.parts))return null;return {version:o.version||1,author:o.author||'RTOS Lab',editor:o.editor||'emulador',parts:clone(o.parts),connections:clone(Array.isArray(o.connections)?o.connections:[])};}
const partsOf=c=>(c&&Array.isArray(c.parts)?c.parts:[]);
const wiresOf=c=>(c&&Array.isArray(c.connections)?c.connections:[]);
const boardPart=c=>partsOf(c).find(p=>p.type===BOARD_TYPE)||null;
/* sin piezas además de la placa y sin cables */
const isEmpty=c=>!partsOf(c).some(p=>p.type!==BOARD_TYPE)&&!wiresOf(c).length;
function empty(){return LOGIC?norm(LOGIC.emptyDiagram('pico')):{version:1,author:'RTOS Lab',editor:'emulador',parts:[{type:BOARD_TYPE,id:'pico',top:10,left:250,attrs:{}}],connections:[]};}
function text(c){c=norm(c)||empty();return LOGIC?LOGIC.serializeDiagram(c):JSON.stringify(c,null,2)+'\n';}

/* ---------- mapa de pines (con caché: el mismo circuito se consulta muchas veces por refresco) ---------- */
const PMC=new Map();
function pinMap(c){if(!LOGIC)return null;const o=norm(c)||empty(),k=JSON.stringify(o);if(PMC.has(k))return PMC.get(k);
  let pm=null;try{pm=LOGIC.derivePinMap(o);}catch(_){pm=null;}PMC.set(k,pm);if(PMC.size>12)PMC.delete(PMC.keys().next().value);return pm;}
const pinEntry=(pm,pin)=>pm&&pm.pins.find(p=>p.pin===pin)||null;
const partEntry=(pm,id)=>pm&&pm.parts.find(p=>p.id===id)||null;
const gpioOf=pin=>{const m=/^GP(\d+)$/.exec(String(pin||''));return m?+m[1]:null;};

/* ---------- textos ---------- */
const USE={'digital-output':'Salida digital',pwm:'Salida PWM','digital-input':'Entrada digital',adc:'Entrada analógica',i2c:'I2C',uart:'UART','one-wire':'Un hilo',power:'Alimentación',reserved:'Reservado',conflict:'Conflicto',unknown:'Sin función clara'};
const KINDTXT={led:'LED',pushbutton:'pulsador','slide-switch':'interruptor',buzzer:'zumbador',potentiometer:'potenciómetro',resistor:'resistencia','i2c-device':'dispositivo I2C',servo:'servo','rgb-led':'LED RGB'};
const EDGE={falling:'flanco de bajada',rising:'flanco de subida',both:'ambos flancos'};
const PULL={up:'pull-up interno',down:'pull-down interno',none:'sin pull interno'};
/* título corto de cada aviso del mapa de pines */
const WTITLE={'input-floating':'Entrada flotante','led-no-resistor':'LED sin resistencia','i2c-address-conflict':'Dirección I2C repetida','pin-conflict':'Pin con dos usos incompatibles','reserved-pin-used':'Pin reservado por el emulador',
  'i2c-pin-mismatch':'I2C en un pin que no lo ofrece','short-rails':'Cortocircuito entre alimentaciones','button-shorts-rails':'Pulsador que une dos alimentaciones','adc-not-available':'ADC en un pin sin ADC','adc-over-voltage':'ADC por encima de 3,3 V',
  'pin-over-voltage':'5 V en un pin de 3,3 V','output-on-input-only':'Salida en un pin solo de entrada','power-pin-wrong':'Alimentación mal conectada','diagram-invalid':'El circuito no se puede leer','input-stuck':'Entrada que no cambia',
  'no-internal-pull':'Pin sin pull interno','stdio-pin-used':'Pin de la salida serie en uso','pins-shorted':'Dos pines unidos','pin-tied-to-rail':'Pin unido a una alimentación','led-reversed':'LED al revés','transistor-no-base-resistor':'Transistor sin resistencia de base',
  'transistor-no-load':'Transistor sin carga','pwm-not-available':'PWM no disponible','pwm-slice-shared':'Dos salidas PWM en el mismo slice','i2c-bus-split':'Bus I2C partido','i2c-incomplete':'Bus I2C incompleto','part-pin-unconnected':'Pieza con pines sin conectar',
  'part-shorted':'Pieza en cortocircuito','dangling-wire':'Cable suelto','part-unknown':'Pieza desconocida','no-board':'Circuito sin placa','part-visual-only':'Pieza solo visual','part-not-emulated-on-board':'Pieza no emulada en esta placa',
  'pin-not-emulated':'Pin no emulado','i2c-address-not-emulated':'Dirección I2C no emulada','part-unconnected':'Pieza sin conectar'};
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
const isBus=pin=>/^(I2C|UART)\d$/.test(pin);
/* lo que el circuito ofrece para un tipo de enlace: [{pin, part, label, detail}] */
function candidates(kind,pm){if(!pm||!kind)return [];const out=[];
  const pins=pm.pins.filter(p=>p.kind==='gpio');
  if(kind==='input')pins.filter(p=>p.use==='digital-input').forEach(p=>p.inputs.forEach(i=>out.push({pin:p.pin,part:i.part,label:p.pin+' · '+(KINDTXT[i.kind]||i.kind)+' '+i.part,detail:inputTxt(i)})));
  if(kind==='output'||kind==='pwm')pins.filter(p=>(p.use==='digital-output'||p.use==='pwm')&&p.output).forEach(p=>{if(kind==='pwm'&&!p.output.pwmCapable)return;p.output.loads.forEach(l=>out.push({pin:p.pin,part:l.part,label:p.pin+' · '+(KINDTXT[l.kind]||l.kind)+' '+l.part,detail:'activo en '+(l.activeLevel==='low'?'bajo':'alto')+(l.needsPwm?' · necesita PWM':'')}));});
  if(kind==='adc')pins.filter(p=>p.use==='adc'&&p.adc).forEach(p=>out.push({pin:p.pin,part:p.adc.part,label:p.pin+' · canal '+p.adc.channel+' · '+p.adc.part,detail:'canal '+p.adc.channel+' del ADC'}));
  if(kind==='i2c')(pm.buses.i2c||[]).forEach(b=>{const bus='I2C'+b.bus,pins=b.sda.concat(b.scl).join('/');out.push({pin:bus,part:null,label:bus+' ('+pins+') · '+plural(b.devices.length,'dispositivo'),detail:b.devices.map(d=>d.part+' '+d.addressHex).join(', ')});
    b.devices.forEach(d=>out.push({pin:bus,part:d.part,label:bus+' · '+d.part+' ('+d.addressHex+')',detail:'dirección '+d.addressHex+(d.emulated?'':' · solo visual')}));});
  if(kind==='uart')(pm.buses.uart||[]).filter(b=>b.role!=='trace').forEach(b=>out.push({pin:'UART'+b.bus,part:null,label:'UART'+b.bus+' ('+b.tx+'/'+b.rx+')'+(b.role==='stdio'?' · salida serie':''),detail:b.note||''}));
  return out;}
function inputTxt(i){return EDGE[i.edge]?EDGE[i.edge]+(i.externalPull?' · pull externo a '+i.externalPull.to.toUpperCase():PULL[i.internalPull]?' · '+PULL[i.internalPull]:'')+(i.bounces?' · rebota':''):'';}
/* Estado de un enlace frente al mapa de pines.
   st: 'ok' | 'reserved' (pin reservado) | 'missing' (el pin o el bus ya no tiene esa función) | 'gone' (la pieza ya no está en el circuito)
       | 'moved' (la pieza sigue, en otro pin: to) | 'wrong' (el pin tiene otra función) | 'visual' (pieza solo visual; el enlace vale) */
function resolve(n,pm){const b=bindOf(n),kind=bindKind(n);if(!b||!pm)return null;const r={pin:b.pin,part:b.part,kind,gpio:gpioOf(b.pin)};
  const partIn=id=>!!partEntry(pm,id);
  if(isBus(b.pin)){const m=/^(I2C|UART)(\d)$/.exec(b.pin),bus=(m[1]==='I2C'?pm.buses.i2c:pm.buses.uart).find(x=>x.bus===+m[2]&&x.role!=='trace');
    if(!bus)return Object.assign(r,{st:b.part&&!partIn(b.part)?'gone':'missing'});
    r.bus=bus;if(b.part&&m[1]==='I2C'){r.device=bus.devices.find(d=>d.part===b.part)||null;if(!r.device)return Object.assign(r,{st:partIn(b.part)?'missing':'gone'});if(!r.device.emulated)return Object.assign(r,{st:'visual'});}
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
    return Object.assign(r,{st:pe&&pe.emulated===false?'visual':'ok',part:b.part||hit.part});}
  if(b.part){if(!partIn(b.part))return Object.assign(r,{st:'gone'});
    const other=pm.pins.filter(p=>p.kind==='gpio'&&p.pin!==b.pin&&match(p,b.part));if(other.length===1)return Object.assign(r,{st:'moved',to:other[0].pin});
    return Object.assign(r,{st:'missing'});}
  return Object.assign(r,{st:e.use?'wrong':'missing'});}
/* texto breve del enlace, para el bloque: «GP2 · btn1», «I2C0 · eeprom» */
function bindShort(n){const b=bindOf(n);if(!b)return '';return b.pin+(b.part?' · '+b.part:'');}
/* lo que implica el enlace para el firmware, en frases (de los hechos del mapa de pines) */
function bindFacts(n,pm){const r=resolve(n,pm);if(!r)return [];const out=[];
  if(r.entry)r.entry.facts.filter(f=>!f.part||f.part===r.part).forEach(f=>{if(f.kind!=='board-role'&&f.kind!=='pwm-capable')out.push(f.message);});
  if(r.bus&&r.bus.devices)r.bus.devices.filter(d=>!r.part||d.part===r.part).forEach(d=>out.push(d.part+' responde en '+d.addressHex+' de I2C'+r.bus.bus+' ('+d.sda+' SDA, '+d.scl+' SCL)'+(d.emulated?'.':': es solo visual, el firmware no la verá.')));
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
  if(isEmpty(c)&&!nodes.some(bindOf))return out;   // sin circuito no hay nada que cruzar
  const by=id=>nodes.find(n=>n.id===id),push=x=>{x.circ=true;x.ids=x.ids||[];x.parts=x.parts||[];x.pins=x.pins||[];out.push(x);};
  const blocksOn=(pins,parts)=>nodes.filter(n=>{const b=bindOf(n);return b&&(pins.includes(b.pin)||(b.part&&parts.includes(b.part)));});
  /* 1. los avisos del mapa de pines */
  pm.warnings.forEach(w=>{let st=SEV[w.severity]||'info';const bl=blocksOn(w.pins||[],w.parts||[]),names=bl.map(n=>n.name);let text=w.message,fix=null;
    if(w.kind==='part-visual-only'||w.kind==='i2c-address-not-emulated'){if(!bl.length)return;st='warn';text+=' El diseño la usa ('+list(names)+'): en la corrida real el firmware no la verá.';}
    else if(w.kind==='part-unconnected'||w.kind==='part-pin-unconnected'){if(pm.warnings.some(x=>x.kind==='input-floating'&&x.parts[0]===w.parts[0]))return;}   // lo dice mejor la entrada flotante
    else if(names.length)text+=' Lo usa '+list(names)+'.';
    if(w.kind==='led-no-resistor'&&w.parts[0]&&w.pins[0])fix={label:'Agregar 220 Ω en serie',op:{type:'resistor',part:w.parts[0],pin:w.pins[0]}};
    if(w.kind==='input-floating'&&w.parts[0]){const other=otherSide(c,pm,w.parts[0]);if(other)fix={label:'Llevar '+w.parts[0]+':'+other+' a GND',op:{type:'ground',part:w.parts[0],partPin:other}};}
    push({st,title:(WTITLE[w.kind]||'Aviso del circuito')+': '+(w.pins[0]||w.parts[0]||'circuito'),text,ids:bl.map(n=>n.id),parts:w.parts||[],pins:w.pins||[],fix,kind:w.kind});});
  /* 2. enlaces: pin reservado, enlace roto, pieza que se movió */
  nodes.forEach(n=>{const r=resolve(n,pm);if(!r)return;const cand=candidates(bindKind(n),pm).filter(x=>!x.part||!nodes.some(m=>m!==n&&bindOf(m)&&bindOf(m).part===x.part));
    const one=cand.length===1?cand[0]:null,rebind=one?{label:'Enlazar a '+one.pin+(one.part?' ('+one.part+')':''),op:{type:'bind',id:n.id,pin:one.pin,part:one.part}}:{label:'Quitar el enlace',op:{type:'unbind',id:n.id}};
    if(r.st==='reserved')push({st:'fail',title:'Bloque en un pin reservado: '+n.name,text:n.name+' está enlazado a '+r.pin+', que el emulador reserva para la traza del RTOS (UART1 de SystemView): el firmware no debe configurarlo y la corrida no admite estímulos ahí. Usa otro pin.',ids:[n.id],pins:[r.pin],fix:rebind});
    else if(r.st==='gone')push({st:'warn',title:'Enlace a una pieza que ya no está: '+n.name,text:n.name+' estaba enlazado a '+r.part+' en '+r.pin+', pero esa pieza ya no está en el circuito. En la corrida real se le asignará un pin libre.',ids:[n.id],pins:isBus(r.pin)?[]:[r.pin],fix:rebind});
    else if(r.st==='missing'||r.st==='wrong')push({st:'warn',title:'Enlace sin pieza en el circuito: '+n.name,text:n.name+' está enlazado a '+r.pin+(r.part?' ('+r.part+')':'')+', pero '+(r.st==='wrong'?'ese pin tiene otra función en el circuito ('+(USE[r.entry&&r.entry.use]||'otra')+')':'ahí ya no hay '+({input:'una entrada',output:'una salida',pwm:'una salida PWM',adc:'una entrada analógica',i2c:'un bus I2C',uart:'una UART'}[r.kind]||'nada que le sirva'))+'.',ids:[n.id],pins:isBus(r.pin)?[]:[r.pin],parts:r.part?[r.part]:[],fix:rebind});
    else if(r.st==='moved')push({st:'warn',title:'La pieza enlazada cambió de pin: '+n.name,text:r.part+' ahora está en '+r.to+' y '+n.name+' sigue enlazado a '+r.pin+'.',ids:[n.id],pins:[r.pin,r.to],parts:[r.part],fix:{label:'Enlazar a '+r.to,op:{type:'bind',id:n.id,pin:r.to,part:r.part}}});});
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
    pm.pins.filter(p=>p.use==='digital-input').forEach(p=>p.inputs.forEach(i=>{if(nodes.some(n=>{const b=bindOf(n);return b&&(b.part===i.part||(!b.part&&b.pin===p.pin));}))return;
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
/* una resistencia de 220 Ω entre el pin y el LED */
function addResistor(c,part,pin){c=norm(c);if(!c)return null;const bp=boardPart(c)||{id:'pico'},ref=bp.id+':'+pin,led=partsOf(c).find(p=>p.id===part);if(!led)return null;
  const ix=wiresOf(c).findIndex(w=>(w[0]===ref&&String(w[1]).split(':')[0]===part)||(w[1]===ref&&String(w[0]).split(':')[0]===part));if(ix<0)return null;
  const w=c.connections[ix],ledRef=w[0]===ref?w[1]:w[0],id=newId(c,'r');
  c.parts.push({type:'wokwi-resistor',id,top:Math.round((led.top||0)-24),left:Math.round((led.left||0)-10),attrs:{value:'220'}});
  c.connections.splice(ix,1,[ref,id+':2',w[2]||'green',[]],[id+':1',ledRef,w[2]||'green',[]]);return {circuit:c,id};}
/* el terminal libre de una entrada a GND */
function wireToGround(c,part,partPin){c=norm(c);if(!c)return null;const bp=boardPart(c)||{id:'pico'};c.connections.push([part+':'+partPin,bp.id+':GND.3','black',[]]);return {circuit:c};}
/* Lugares para las piezas nuevas, alrededor del Pico (en unidades del diagrama, desde su esquina; la disposición es la de la placa de los retos):
   pulsadores a la izquierda arriba y a la derecha, LED con su resistencia abajo a la izquierda (y después a la derecha), la EEPROM a la izquierda. */
const PICO_Y=i=>5.18+9.6*i;
const IN_SLOTS=[{g:2,side:'L',dx:-130,gnd:'GND.1'},{g:22,side:'R',dx:150,gnd:'GND.6'},{g:17,side:'R',dx:150,gnd:'GND.5'},{g:27,side:'R',dx:255,gnd:'GND.7'},{g:19,side:'R',dx:255,gnd:'GND.5'},{g:3,side:'L',dx:-300,gnd:'GND.1'}];
const LED_L=[15,14,13,12,11,10],LED_R=[16,18,20,21];
function freePins(pm,c){const used=new Set([0,1,8,9]);if(pm)pm.pins.forEach(p=>{if(p.gpio!=null&&(p.used||p.use==='reserved'))used.add(p.gpio);});wiresOf(c).forEach(w=>[w[0],w[1]].forEach(r=>{const m=/:GP(\d+)$/.exec(String(r));if(m)used.add(+m[1]);}));return used;}
const pinY=(pm,g)=>{const e=pm&&pm.pins.find(p=>p.gpio===g);return e?PICO_Y(e.index):5;};
/* Agrega a c la pieza que le corresponde a un bloque (pulsador, LED con resistencia, EEPROM, potenciómetro, zumbador) en un pin libre.
   Devuelve {bind:{pin, part}} o null si no hay lugar. used: GPIO ya tomados (se actualiza). */
function placeFor(c,n,pm,used){const k=bindKind(n),bp=boardPart(c),bx=bp.left||0,by=bp.top||0,B=bp.id,R=Math.round,lbl=String(n.name).slice(0,16);
  if(n.kind==='isr'||k==='input'){const sl=IN_SLOTS.find(x=>!used.has(x.g));if(!sl)return null;used.add(sl.g);const id=newId(c,'btn'),y=pinY(pm,sl.g),L=sl.side==='L';
    c.parts.push({type:'wokwi-pushbutton',id,top:R(by+y-32),left:R(bx+sl.dx),attrs:{color:['green','blue','yellow','red','black'][partsOf(c).filter(p=>p.type==='wokwi-pushbutton').length%5],label:lbl}});
    c.connections.push(L?[id+':1.r',B+':'+sl.gnd,'black',['h20']]:[id+':1.l',B+':'+sl.gnd,'black',['h-20']],L?[id+':2.r',B+':GP'+sl.g,'green',['h10']]:[id+':2.l',B+':GP'+sl.g,'green',['h-10']]);
    return {bind:{pin:'GP'+sl.g,part:id}};}
  if(n.kind==='task'||k==='output'){let g=LED_L.find(x=>!used.has(x)),L=true;if(g==null){g=LED_R.find(x=>!used.has(x));L=false;}if(g==null)return null;used.add(g);
    const id=newId(c,'led'),rid=newId({parts:partsOf(c).concat([{id}])},'r'),y=pinY(pm,g),col=['red','yellow','blue','green','orange','white'][partsOf(c).filter(p=>p.type==='wokwi-led').length%6];
    if(L){const ix=LED_L.indexOf(g),rl=R(bx-68-70*ix),ll=rl-15;
      c.parts.push({type:'wokwi-resistor',id:rid,top:+(by+y-5.65).toFixed(2),left:rl,attrs:{value:'220'}},{type:'wokwi-led',id,top:R(by+200),left:ll,rotate:180,attrs:{color:col,label:lbl}});
      c.connections.push([rid+':2',B+':GP'+g,'green',[]],[id+':A',rid+':1','green',[]],[id+':C',B+':GND.5','black',['h20','v57','h'+R(bx+45-ll)]]);}
    else{const ix=LED_R.indexOf(g),rl=R(bx+90+70*ix),ll=rl+44;
      c.parts.push({type:'wokwi-resistor',id:rid,top:+(by+y-5.65).toFixed(2),left:rl,attrs:{value:'220'}},{type:'wokwi-led',id,top:R(by+200),left:ll,rotate:180,attrs:{color:col,label:lbl}});
      c.connections.push([rid+':1',B+':GP'+g,'green',[]],[id+':A',rid+':2','green',[]],[id+':C',B+':GND.8','black',['h20','v57']]);}
    return {bind:{pin:'GP'+g,part:id}};}
  if(k==='i2c'){if(used.has(4)||used.has(5))return null;used.add(4);used.add(5);const id=newId(c,'eeprom');
    c.parts.push({type:'chip-24c32',id,top:R(by+20),left:R(bx-230),attrs:{}});
    c.connections.push([id+':SDA',B+':GP4','blue',['h20']],[id+':SCL',B+':GP5','yellow',['h30']],[id+':VCC',B+':3V3','red',['h10','v-36','h270']],[id+':GND',B+':GND.5','black',['h-12','v207','h332']]);
    return {bind:{pin:'I2C0',part:id}};}
  if(k==='adc'){const g=[26,27,28].find(x=>!used.has(x));if(g==null)return null;used.add(g);const id=newId(c,'pot'),y=pinY(pm,g);
    c.parts.push({type:'wokwi-potentiometer',id,top:R(by+y-60),left:R(bx+260),attrs:{value:'512'}});
    c.connections.push([id+':SIG',B+':GP'+g,'green',[]],[id+':GND',B+':GND.7','black',[]],[id+':VCC',B+':3V3','red',[]]);return {bind:{pin:'GP'+g,part:id}};}
  if(k==='pwm'){const g=[16,18,20,21,19].find(x=>!used.has(x));if(g==null)return null;used.add(g);const id=newId(c,'bz'),y=pinY(pm,g);
    c.parts.push({type:'wokwi-buzzer',id,top:R(by+y+10),left:R(bx+150),attrs:{}});
    c.connections.push([id+':2',B+':GP'+g,'green',[]],[id+':1',B+':GND.8','black',[]]);return {bind:{pin:'GP'+g,part:id}};}
  return null;}
/* Circuito inicial a partir del diseño: un pulsador por ISR de GPIO, un LED (con su resistencia) por tarea, una EEPROM por periférico I2C,
   un potenciómetro por ADC y un zumbador por PWM, en pines libres. Respeta los enlaces que ya existen. Devuelve {circuit, binds:[{id, pin, part}], skipped:[nombres]} */
function starter(design,base){let c=norm(base)||empty();if(!boardPart(c))c.parts.unshift(empty().parts[0]);const pm=pinMap(c),used=freePins(pm,c),binds=[],skipped=[];
  const nodes=(design&&design.nodes||[]).filter(n=>!bindOf(n));
  const order=nodes.filter(gpioLike).concat(nodes.filter(n=>n.kind==='periph'&&bindKind(n)==='i2c'),nodes.filter(n=>n.kind==='task'&&!n.p.daemon).sort((a,b)=>(+b.p.prio||0)-(+a.p.prio||0)),nodes.filter(n=>n.kind==='periph'&&['adc','pwm','output'].includes(bindKind(n))));
  const i2c={};order.forEach(n=>{if(bindKind(n)==='i2c'&&i2c.part){binds.push({id:n.id,pin:'I2C0',part:null});return;}   // varios periféricos I2C comparten el mismo bus
    const r=placeFor(c,n,pm,used);if(!r){skipped.push(n.name);return;}if(bindKind(n)==='i2c')i2c.part=r.bind.part;binds.push(Object.assign({id:n.id},r.bind));});
  return {circuit:c,binds,skipped};}
/* la pieza de un solo bloque (arreglo «Agregar un pulsador») */
function addFor(c,n){c=norm(c)||empty();if(!boardPart(c))c.parts.unshift(empty().parts[0]);const pm=pinMap(c),r=placeFor(c,n,pm,freePins(pm,c));return r?{circuit:c,bind:r.bind}:null;}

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
    if(p.type===BOARD_TYPE)return {kind:'board',id:p.id,title:pm.board.label,sub:pm.board.mcu+' · '+plural(pm.used.filter(x=>/^GP/.test(x)).length,'GPIO en uso','GPIO en uso'),facts:[],pins:[],blocks:[],warnings:[]};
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
  norm,isEmpty,empty,text,boardPart,partsOf,wiresOf,pinMap,pinEntry,partEntry,gpioOf,
  bindKind,gpioLike,bindOf,bindShort,bindFacts,candidates,resolve,reconcile,boundTo,debounced,isBus,
  issues,addResistor,wireToGround,starter,addFor,emuBindings,replayTimeline,replayAt,replayActivity,selectionInfo};
if(RTOS&&RTOS.useCircuit)RTOS.useCircuit(API);
if(NODE)module.exports=API;else root.RTOSCircuito=API;
})(typeof globalThis!=='undefined'?globalThis:this);
