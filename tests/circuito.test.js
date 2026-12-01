// El circuito del proyecto: la lógica del emulador (vendor/emulador-circuito) cargada en Node y lo que RTOS Lab cruza con el diseño:
// enlaces, problemas y arreglos, circuito inicial, firma y diferencias, genEmulador con los pines del circuito y la repetición de una corrida.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const R = require('../src/core.js');
const C = require('../src/circuito.js');
const L = require('../vendor/emulador-circuito/emulador-circuito-logica.js');
const { createStore, memBackend } = require('../src/store.js');

const clone = o => JSON.parse(JSON.stringify(o));
const byId = (d, id) => d.nodes.find(n => n.id === id);
const byName = (d, name) => d.nodes.find(n => n.name === name);
/* el diseño de ejemplo (Alarma con mutex I2C) con su circuito inicial ya enlazado */
function sample() {
  const d = clone(R.TPL.inv), st = C.starter(d, null);
  st.binds.forEach(b => { const n = byId(d, b.id); n.p.pin = b.pin; if (b.part) n.p.part = b.part; });
  d.circuit = st.circuit; return { d, st };
}
const titles = L2 => L2.map(i => i.title);

test('la lógica vendida carga en Node, con la versión de version.json, y circuito.js se registra en el núcleo', () => {
  const v = JSON.parse(fs.readFileSync(path.join(__dirname, '../vendor/emulador-circuito/version.json'), 'utf8'));
  assert.equal(L.version, v.version);
  assert.equal(C.has(), true);
  assert.equal(C.version(), v.version);
  for (const f of ['emulador-circuito.js', 'emulador-circuito-logica.js']) assert.ok(fs.existsSync(path.join(__dirname, '../vendor/emulador-circuito', f)), f);
  const pm = C.pinMap(null);
  assert.equal(pm.board.label, 'Raspberry Pi Pico');
  assert.deepEqual(pm.pins.filter(p => p.use === 'reserved').map(p => p.pin), ['GP8', 'GP9']);
  assert.equal(C.isEmpty(null), true);
  assert.equal(C.isEmpty(L.emptyDiagram('pico')), true);
});

test('circuito inicial: un pulsador por ISR de GPIO, un LED con resistencia por tarea y la EEPROM del periférico I2C, en pines libres', () => {
  const { d, st } = sample();
  assert.deepEqual(st.skipped, []);
  const bind = Object.fromEntries(st.binds.map(b => [byId(d, b.id).name, b.pin + (b.part ? '/' + b.part : '')]));
  assert.deepEqual(bind, { GPIO2: 'GP2/btn1', 'EEPROM I2C': 'I2C0/eeprom1', TaskHigh: 'GP15/led1', TaskMed: 'GP14/led2', TaskLow: 'GP13/led3' });
  const pm = C.pinMap(d.circuit);
  assert.deepEqual(pm.warnings, [], 'el circuito inicial no tiene avisos de cableado');
  const use = Object.fromEntries(pm.pins.filter(p => p.kind === 'gpio' && p.used).map(p => [p.pin, p.use]));
  assert.deepEqual(use, { GP2: 'digital-input', GP4: 'i2c', GP5: 'i2c', GP13: 'digital-output', GP14: 'digital-output', GP15: 'digital-output' });
  const gp2 = C.pinEntry(pm, 'GP2').inputs[0];
  assert.equal(gp2.edge, 'falling'); assert.equal(gp2.internalPull, 'up'); assert.equal(gp2.bounces, true);
  // no reemplaza enlaces existentes ni se repite sobre un circuito con piezas
  const again = C.starter(d, d.circuit);
  assert.equal(again.binds.length, 0);
  // un diseño sin nada que llevar al circuito
  assert.equal(C.starter({ nodes: [], edges: [] }, null).binds.length, 0);
});

test('enlaces: tipos, candidatos y estado (ok, reservado, pieza quitada, pieza movida) con reconciliación', () => {
  const { d } = sample(), pm = C.pinMap(d.circuit), isr = byName(d, 'GPIO2'), hi = byName(d, 'TaskHigh'), ee = byName(d, 'EEPROM I2C');
  assert.equal(C.bindKind(isr), 'input'); assert.equal(C.bindKind(hi), 'output'); assert.equal(C.bindKind(ee), 'i2c');
  assert.equal(C.bindKind(byName(d, 'SysTick')), null, 'el tick no se enlaza');
  assert.equal(C.bindKind(byName(d, 'i2cLock')), null);
  assert.deepEqual(C.candidates('input', pm).map(c => c.pin + '/' + c.part), ['GP2/btn1']);
  assert.deepEqual(C.candidates('output', pm).map(c => c.pin).sort(), ['GP13', 'GP14', 'GP15']);
  assert.deepEqual(C.candidates('i2c', pm).map(c => c.label), ['I2C0 (GP4/GP5) · 1 dispositivo', 'I2C0 · eeprom1 (0x50)']);
  assert.equal(C.resolve(isr, pm).st, 'ok');
  assert.equal(C.resolve(ee, pm).device.addressHex, '0x50');
  assert.match(C.bindFacts(isr, pm).join(' '), /pull-up interno.*flanco de bajada.*rebota/s);
  assert.equal(C.bindShort(isr), 'GP2 · btn1');
  // pin reservado por el emulador
  const bad = clone(isr); bad.p.pin = 'GP8'; delete bad.p.part;
  assert.equal(C.resolve(bad, pm).st, 'reserved');
  // la pieza del LED pasa de GP15 a GP16: el enlace la sigue
  const moved = clone(d.circuit); moved.connections.forEach(w => { [0, 1].forEach(k => { if (w[k] === 'pico:GP15') w[k] = 'pico:GP16'; }); });
  const pm2 = C.pinMap(moved), r = C.resolve(hi, pm2);
  assert.equal(r.st, 'moved'); assert.equal(r.to, 'GP16');
  assert.deepEqual(C.reconcile(d.nodes, pm2).map(x => x.name + ':' + x.from + '→' + x.pin), ['TaskHigh:GP15→GP16']);
  // la pieza se borra: el enlace queda roto y lo dice
  const gone = clone(d.circuit); gone.parts = gone.parts.filter(p => p.id !== 'led1'); gone.connections = gone.connections.filter(w => !w.some(x => String(x).startsWith('led1:')));
  assert.equal(C.resolve(hi, C.pinMap(gone)).st, 'gone');
  const iss = C.issues(Object.assign({}, d, { circuit: gone }), C.pinMap(gone)).find(i => i.title === 'Enlace a una pieza que ya no está: TaskHigh');
  assert.ok(iss); assert.deepEqual(iss.ids, [hi.id]); assert.equal(iss.fix.op.type, 'unbind');
});

test('problemas del circuito: antirrebote, enlace a pin reservado, entrada que nadie escucha, bloque sin contraparte, con sus arreglos', () => {
  const { d } = sample();
  let L1 = C.issues(d, C.pinMap(d.circuit));
  const deb = L1.find(i => i.title === 'ISR de un contacto mecánico sin antirrebote: GPIO2');
  assert.ok(deb); assert.equal(deb.st, 'warn'); assert.deepEqual(deb.parts, ['btn1']); assert.deepEqual(deb.pins, ['GP2']);
  assert.deepEqual(deb.fix.op, { type: 'debounce', id: byName(d, 'GPIO2').id, ms: 20 });
  byName(d, 'GPIO2').p.debounce = 20;
  assert.ok(!titles(C.issues(d, C.pinMap(d.circuit))).some(t => /antirrebote/.test(t)));
  // un timer de software que arranca la ISR también cuenta como antirrebote
  const d2 = clone(d); delete byName(d2, 'GPIO2').p.debounce;
  d2.nodes.push({ id: 'tm', kind: 'timer', name: 'antirrebote', x: 0, y: 0, p: { T: 20, auto: false } }); d2.edges.push({ id: 'et', from: byName(d2, 'GPIO2').id, to: 'tm' });
  assert.ok(!titles(C.issues(d2, C.pinMap(d2.circuit))).some(t => /antirrebote/.test(t)));
  // un bloque en un pin reservado
  const d3 = clone(d); byName(d3, 'TaskLow').p.pin = 'GP9'; delete byName(d3, 'TaskLow').p.part;
  const res = C.issues(d3, C.pinMap(d3.circuit)).find(i => i.title === 'Bloque en un pin reservado: TaskLow');
  assert.equal(res.st, 'fail');
  // un pulsador más que ninguna ISR escucha: se ofrece crear la ISR
  const d4 = clone(d); d4.circuit.parts.push({ type: 'wokwi-pushbutton', id: 'btn9', top: 0, left: 0, attrs: {} }); d4.circuit.connections.push(['btn9:1.l', 'pico:GP7', 'green', []], ['btn9:2.l', 'pico:GND.2', 'black', []]);
  const lis = C.issues(d4, C.pinMap(d4.circuit)).find(i => i.title === 'Entrada que ningún bloque escucha: btn9');
  assert.equal(lis.st, 'warn'); assert.deepEqual(lis.fix.op, { type: 'new-isr', pin: 'GP7', part: 'btn9' });
  // una ISR de GPIO sin enlace, con un solo pulsador libre: se ofrece enlazarla
  const d5 = clone(d4); d5.nodes.push({ id: 'i9', kind: 'isr', name: 'BOTON_2', x: 0, y: 0, p: Object.assign({}, R.DEF.isr, { hw: 'gpio', ev: 'edge' }) });
  const L5 = C.issues(d5, C.pinMap(d5.circuit));
  assert.deepEqual(L5.find(i => i.title === 'Bloque sin contraparte en el circuito: BOTON_2').fix.op, { type: 'bind', id: 'i9', pin: 'GP7', part: 'btn9' });
  assert.deepEqual(L5.find(i => i.title === 'Entrada que ningún bloque escucha: btn9').fix.op, { type: 'bind', id: 'i9', pin: 'GP7', part: 'btn9' });
  // sin circuito no hay nada que cruzar
  assert.deepEqual(C.issues(clone(R.TPL.inv), C.pinMap(null)), []);
});

test('problemas del circuito: avisos del mapa de pines (LED sin resistencia, entrada flotante, pieza solo visual) y arreglos que editan el circuito', () => {
  const d = { nodes: [{ id: 't', kind: 'task', name: 'Blink', x: 0, y: 0, p: Object.assign({}, R.DEF.task, { pin: 'GP6', part: 'led1' }) }, { id: 'i', kind: 'isr', name: 'BOTON', x: 0, y: 0, p: Object.assign({}, R.DEF.isr, { hw: 'gpio', ev: 'edge', pin: 'GP3', part: 'btn1' }) }], edges: [],
    circuit: { version: 1, parts: [{ type: 'wokwi-pi-pico', id: 'pico', top: 10, left: 250, attrs: {} }, { type: 'wokwi-led', id: 'led1', top: 0, left: 0, attrs: {} }, { type: 'wokwi-pushbutton', id: 'btn1', top: 0, left: 0, attrs: {} }, { type: 'wokwi-slide-switch', id: 'sw1', top: 0, left: 0, attrs: {} }],
      connections: [['led1:A', 'pico:GP6', 'green', []], ['led1:C', 'pico:GND.2', 'black', []], ['btn1:1.l', 'pico:GP3', 'green', []], ['sw1:2', 'pico:GP7', 'green', []], ['sw1:1', 'pico:GND.3', 'black', []]] } };
  const L1 = C.issues(d, C.pinMap(d.circuit));
  const led = L1.find(i => i.kind === 'led-no-resistor');
  assert.equal(led.st, 'fail'); assert.equal(led.title, 'LED sin resistencia: GP6'); assert.deepEqual(led.ids, ['t']); assert.deepEqual(led.fix.op, { type: 'resistor', part: 'led1', pin: 'GP6' });
  const fl = L1.find(i => i.kind === 'input-floating');
  assert.equal(fl.st, 'warn'); assert.deepEqual(fl.fix.op, { type: 'ground', part: 'btn1', partPin: '2.l' });
  assert.ok(L1.some(i => i.title === 'Entrada que ningún bloque escucha: sw1'));
  // los arreglos: resistencia de 220 Ω en serie y el otro terminal a GND
  let c = C.addResistor(d.circuit, 'led1', 'GP6').circuit;
  c = C.wireToGround(c, 'btn1', '2.l').circuit;
  const pm = C.pinMap(c), kinds = pm.warnings.map(w => w.kind);
  assert.ok(!kinds.includes('led-no-resistor')); assert.ok(!kinds.includes('input-floating'));
  assert.match(C.pinEntry(pm, 'GP6').summary, /220 Ω/);
  // una pieza solo visual que el diseño usa
  const d2 = clone(d); d2.circuit = c; d2.nodes.push({ id: 'i2', kind: 'isr', name: 'SW', x: 0, y: 0, p: Object.assign({}, R.DEF.isr, { hw: 'gpio', ev: 'edge', pin: 'GP7', part: 'sw1' }) });
  const vis = C.issues(d2, C.pinMap(c)).find(i => i.kind === 'part-visual-only');
  assert.equal(vis.st, 'warn'); assert.deepEqual(vis.ids, ['i2']); assert.match(vis.text, /el firmware no la verá/);
  assert.equal(C.resolve(d2.nodes[2], C.pinMap(c)).st, 'visual');
});

test('problemas del circuito: un bus que usan dos tareas sin un mutex común', () => {
  const { d } = sample(), ee = byName(d, 'EEPROM I2C');
  // un segundo periférico en el mismo bus, usado por TaskMed sin candado
  d.nodes.push({ id: 'imu', kind: 'periph', name: 'IMU', x: 0, y: 0, p: { type: 'i2c', pin: 'I2C0' } });
  d.edges.push({ id: 'em', from: byName(d, 'TaskMed').id, to: 'imu' });
  let iss = C.issues(d, C.pinMap(d.circuit)).find(i => i.title === 'Bus compartido sin mutex: I2C0');
  assert.ok(iss); assert.match(iss.text, /TaskMed sin candado/);
  assert.deepEqual(iss.fix.op.periphs.sort(), [ee.id, 'imu'].sort());
  assert.equal(iss.fix.op.users.length, 3);
  // con el mismo mutex para todo el bus, el problema desaparece
  d.edges = d.edges.filter(e => e.id !== 'em');
  d.edges.push({ id: 'e1', from: byName(d, 'i2cLock').id, to: 'imu' }, { id: 'e2', from: byName(d, 'TaskMed').id, to: byName(d, 'i2cLock').id, cs: 1 });
  assert.ok(!titles(C.issues(d, C.pinMap(d.circuit))).includes('Bus compartido sin mutex: I2C0'));
});

test('firma, diferencias y métricas: el circuito cuenta como cambio, mover piezas no', () => {
  const { d } = sample(), base = clone(R.TPL.inv);
  assert.equal(R.designSig(base), R.designSig(Object.assign(clone(base), { circuit: null })), 'sin circuito, la firma de siempre');
  assert.equal(R.designSig(base), R.designSig(Object.assign(clone(base), { circuit: L.emptyDiagram('pico') })), 'la placa sola tampoco cambia la firma');
  const s0 = R.designSig(d), moved = clone(d); moved.circuit.parts[1].left += 40; moved.circuit.connections[0][3] = ['h40'];
  assert.equal(R.designSig(moved), s0, 'mover piezas o rutear cables no cambia la firma');
  const ch = clone(d); ch.circuit.parts.find(p => p.id === 'r1').attrs.value = '330';
  ch.circuit.connections = ch.circuit.connections.filter(w => !(w[0] === 'pico:GND.1' && w[1] === 'btn1:1.l'));   // el riel de GND de los pulsadores
  ch.circuit.parts.push({ type: 'wokwi-buzzer', id: 'bz1', top: 0, left: 0, attrs: {} }); ch.circuit.connections.push(['bz1:2', 'pico:GP16', 'green', []]);
  assert.notEqual(R.designSig(ch), s0);
  const D = R.designDiff(d, ch).circuit;
  assert.deepEqual(D.partsAdded, [{ id: 'bz1', type: 'wokwi-buzzer' }]);
  assert.deepEqual(D.partsChanged, [{ id: 'r1', type: 'wokwi-resistor', attrs: { value: '330' }, props: [{ k: 'attr:value', from: '220', to: '330' }] }]);
  assert.deepEqual(D.wiresAdded.map(w => w.key), ['bz1:2 ↔ pico:GP16']);
  assert.deepEqual(D.wiresRemoved.map(w => w.key), ['btn1:1.l ↔ pico:GND.1']);
  assert.equal(D.n, 4);
  assert.equal(R.designDiff(d, moved).circuit.moved, 1);
  assert.equal(R.diffMarks(d, ch).counts.circuit, 4);
  assert.equal(R.designDiff(base, clone(base)).circuit, undefined, 'sin circuito en ninguno de los dos, la diferencia es la de siempre');
  // el diseño enlazado al bloque cuenta como cambio del bloque
  const nb = clone(d); delete byName(nb, 'TaskLow').p.pin; delete byName(nb, 'TaskLow').p.part;
  assert.deepEqual(R.designDiff(d, nb).changed.map(c => c.props.map(p => p.k).join(',')), ['part,pin']);
  const m = R.designMetrics(d);
  assert.equal(m.parts, 8); assert.equal(m.wires, 15);
  assert.equal(m.warnings, R.designMetrics(base).warnings + 1, 'el aviso del antirrebote entra en las métricas');
});

test('genEmulador con el circuito: la ISR en su pin con su flanco y su pull, estímulos de presionar y soltar, LED de cada tarea y el diagram.json', () => {
  const { d } = sample();
  const g = R.designEmulador(d, { name: 'Alarma' }), main = g.files[0].text;
  assert.equal(g.ok, true);
  assert.match(main, /gpio_set_irq_enabled_with_callback\(2, GPIO_IRQ_EDGE_FALL, true, em_gpio_irq\)/);
  assert.match(main, /gpio_pull_up\(2\);/);
  for (const [gp, t] of [[15, 'TaskHigh'], [14, 'TaskMed'], [13, 'TaskLow']]) {
    assert.match(main, new RegExp('gpio_init\\(' + gp + '\\);'));
    assert.match(main, new RegExp('gpio_put\\(' + gp + ', 1\\);   /\\* led\\d activo mientras ' + t + ' trabaja'));
  }
  const s2 = g.run.stimuli.filter(s => s.pin === 2);
  assert.equal(s2[0].value, false, 'presionar: el pulsador a GND baja el pin');
  assert.equal(s2[1].value, true); assert.equal(+(s2[1].atMs - s2[0].atMs).toFixed(3), 20, 'se suelta 20 ms después');
  assert.equal(+(s2[2].atMs - s2[0].atMs).toFixed(3), 41, 'un disparo por interarribo (T = 41 ms)');
  assert.deepEqual(g.run.watchPins, [2, 13, 14, 15, 25]);
  assert.deepEqual(JSON.parse(g.files.find(f => f.name === 'diagram.json').text), JSON.parse(C.text(d.circuit)));
  assert.deepEqual(g.map.circuit.inputs, [{ gpio: 2, part: 'btn1', activeLevel: 'low', isr: byName(d, 'GPIO2').id }]);
  assert.deepEqual(g.map.circuit.outputs.map(o => o.gpio + ':' + o.part), ['13:led3', '14:led2', '15:led1']);
  assert.match(g.issues.find(i => i.title === 'De dónde salen las interrupciones').text, /GPIO2 → GP2 \(btn1 en el circuito, flanco de bajada\)/);
  assert.ok(g.issues.some(i => i.title === 'Salidas del circuito en la corrida'));
  // el antirrebote llega al firmware
  byName(d, 'GPIO2').p.debounce = 20;
  assert.match(R.designEmulador(d).files[0].text, /if \(ultimo != 0 && ahora - ultimo < 20000u\) return;/);
  // una ISR sin enlace toma un pin libre que el circuito no usa
  const d2 = clone(d); d2.nodes.push({ id: 'i9', kind: 'isr', name: 'OTRA', x: 0, y: 0, p: Object.assign({}, R.DEF.isr, { T: 50 }) });
  const g2 = R.designEmulador(d2), auto = g2.map.circuit.auto[0];
  assert.equal(auto.gpio, 3, 'GP2 es del pulsador: la ISR sin enlace va a GP3');
  assert.match(g2.issues.find(i => i.title === 'De dónde salen las interrupciones').text, /OTRA → GP3 \(pin libre elegido\)/);
  // sin circuito, todo como antes
  const g0 = R.designEmulador(clone(R.TPL.inv));
  assert.deepEqual(g0.run.watchPins, [25]);
  assert.match(g0.files[0].text, /GPIO_IRQ_EDGE_RISE \| GPIO_IRQ_EDGE_FALL/);
  assert.match(g0.files.find(f => f.name === 'diagram.json').text, /"author": "RTOS Lab"/);
});

test('genEmulador: un periférico enlazado a un LED se enciende mientras una tarea tiene su mutex', () => {
  const d = { nodes: [{ id: 't', kind: 'task', name: 'Escritor', x: 0, y: 0, p: Object.assign({}, R.DEF.task, { act: 'periodic', T: 10, C: 1 }) }, { id: 'm', kind: 'mutex', name: 'lockOut', x: 0, y: 0, p: { type: 'mutex' } }, { id: 'p', kind: 'periph', name: 'Salida', x: 0, y: 0, p: { type: 'gpio', mode: 'Salida', pin: 'GP15', part: 'led1' } }],
    edges: [{ id: 'e1', from: 't', to: 'm', cs: 0.5 }, { id: 'e2', from: 'm', to: 'p' }], cfg: {} };
  d.circuit = C.starter({ nodes: [{ id: 'x', kind: 'periph', name: 'x', p: { type: 'gpio', mode: 'Salida' } }] }, null).circuit;
  const main = R.designEmulador(d).files[0].text;
  assert.match(main, /xSemaphoreTake\(lockOut, portMAX_DELAY\);\n\s+gpio_put\(15, 1\);   \/\* led1: lockOut tomado \*\//);
  assert.match(main, /gpio_put\(15, 0\);\n\s+xSemaphoreGive\(lockOut\);/);
});

test('repetición: la línea de tiempo de los pines sale de gpio.changes, en el reloj de la traza', () => {
  const map = { circuit: { inputs: [{ gpio: 2, part: 'btn1', activeLevel: 'low', isr: 'i' }], outputs: [{ gpio: 15, part: 'led1', activeLevel: 'high', kind: 'led', ids: ['t'] }, { gpio: 16, part: 'bz1', activeLevel: 'high', kind: 'buzzer', ids: ['t2'] }] } };
  const tz = 4000, res = { gpio: { final: [{ pin: 15, output: true, high: false }], changes: [[4500, 2, 0], [4600, 15, 1], [4900, 15, 0], [5000, 2, 1], [6000, 16, 1], [6500, 16, 0], [7000, 16, 1], [9999, 7, 1]], frequency: {} } };
  const T = C.replayTimeline(res, map, { tz, dur: 10000 });
  assert.deepEqual(T.pins[15].ev, [[600, 1], [900, 0]]);
  assert.equal(T.pins[2].init, 1, 'el pulsador empieza suelto (alto)');
  assert.equal(T.pins[7], undefined, 'solo los pines del circuito');
  let st = C.replayAt(T, 550);
  assert.deepEqual([st.levels[2], st.pressed.btn1, st.levels[15], st.active.led1], [0, true, 0, false]);
  st = C.replayAt(T, 700);
  assert.deepEqual([st.pressed.btn1, st.levels[15], st.active.led1], [true, 1, true]);
  st = C.replayAt(T, 1200);
  assert.deepEqual([st.pressed.btn1, st.levels[15]], [false, 0]);
  assert.equal(C.replayAt(T, 3100).freqs[16], 1000, 'dos flancos de subida a 1 ms: 1000 Hz');
  assert.equal(C.replayAt(T, 9000).freqs[16], 0, 'sin flancos recientes el zumbador calla');
  assert.equal(C.replayActivity(T), 5);
  assert.deepEqual(C.replayAt(null, 0).levels, {});
  // los pulsadores salen de los estímulos de la petición (el registro de GPIO solo trae lo que maneja el firmware)
  const T2 = C.replayTimeline({ gpio: { changes: [[1958, 2, 0], [4600, 15, 1]] } }, map, { tz, dur: 10000, stimuli: [{ atMs: 6, pin: 2, value: false }, { atMs: 6.5, pin: 2, value: true }, { atMs: 6, pin: 9, value: true }] });
  assert.deepEqual(T2.pins[2], { init: 1, ev: [[2000, 0], [2500, 1]] });
  assert.equal(C.replayAt(T2, 100).pressed.btn1, false);
  assert.equal(C.replayAt(T2, 2100).pressed.btn1, true);
});

test('el circuito se guarda con el proyecto, en las versiones y en la exportación', async () => {
  const { d } = sample(), st = createStore(memBackend());
  const p = await st.createProject({ name: 'Con circuito', design: d });
  assert.equal((await st.getProject(p.id)).design.circuit.parts.length, 9);
  const vid = await st.record(p.id, d, { mode: 'manual', name: 'Base' });
  const v = await st.getVersion(vid);
  assert.equal(v.design.circuit.connections.length, 15);
  assert.equal(v.metrics.parts, 8);
  // una versión automática igual no se repite; con un cable más, sí
  assert.equal(await st.record(p.id, d, { mode: 'auto' }), null);
  const d2 = clone(d); d2.circuit.connections.push(['led1:C', 'pico:GND.8', 'black', []]);
  assert.ok(await st.record(p.id, d2, { mode: 'auto' }));
  const exp = await st.exportProject(p.id), imp = await st.importProject(JSON.parse(JSON.stringify(exp)));
  assert.deepEqual((await st.getProject(imp.id)).design.circuit, d.circuit);
  assert.equal((await st.listVersions(imp.id)).filter(x => x.design.circuit).length, 2);
  // un diseño sin circuito sigue igual que antes
  const q = await st.createProject({ name: 'Sin circuito', design: clone(R.TPL.inv) });
  assert.equal('circuit' in (await st.getProject(q.id)).design, false);
});

test('un diseño que reemplaza al abierto trae su circuito o ninguno: nunca hereda el anterior', () => {
  const { d } = sample();
  // el suyo, como copia: cambiarlo no toca el diseño de origen
  const c = C.circuitOf(d);
  assert.equal(c.parts.length, 9);
  assert.notEqual(c, d.circuit);
  c.parts.pop(); c.connections.length = 0;
  assert.equal(d.circuit.parts.length, 9);
  assert.equal(d.circuit.connections.length, 15);
  // sin circuito (diseño vacío, plantilla, versión o archivo sin él): null, es decir, solo la placa
  assert.equal(C.circuitOf({ nodes: [], edges: [], cfg: {} }), null);
  assert.equal(C.circuitOf(clone(R.TPL.empty)), null);
  assert.equal(C.circuitOf(clone(R.TPL.inv)), null);
  assert.equal(C.circuitOf(null), null);
  assert.equal(C.circuitOf(undefined), null);
  // ilegible: null
  assert.equal(C.circuitOf({ circuit: { parts: 'x' } }), null);
  assert.equal(C.circuitOf({ circuit: '{roto' }), null);
  // como texto (diagram.json): se lee
  assert.equal(C.circuitOf({ circuit: JSON.stringify(d.circuit) }).connections.length, 15);
  // en un proyecto guiado no hay circuito
  assert.equal(C.circuitOf(d, { guided: true }), null);
  assert.equal(C.circuitOf(d, { guided: false }).parts.length, 9);
});

test('abrir otro proyecto no cruza los circuitos guardados de los dos', async () => {
  const { d } = sample(), st = createStore(memBackend());
  const a = await st.createProject({ name: 'A', design: d });
  const b = await st.createProject({ name: 'B', design: { nodes: [], edges: [], cfg: {} } });
  // el espejo del diseño abierto (B, vacío) no lleva el circuito de A, y guardar B no toca a A
  const live = { nodes: [], edges: [], cfg: { name: 'B' } }, cb = C.circuitOf((await st.getProject(b.id)).design);
  if (cb) live.circuit = cb;
  await st.saveDesign(b.id, live, 'B');
  assert.equal('circuit' in (await st.getProject(b.id)).design, false);
  assert.equal((await st.getProject(a.id)).design.circuit.parts.length, 9);
  // y volver a A trae su circuito entero
  assert.deepEqual(C.circuitOf((await st.getProject(a.id)).design), C.norm(d.circuit));
});
