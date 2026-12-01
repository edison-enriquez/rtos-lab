// Placas del nRF54L15 (solo visuales): MakerDiary nRF54L15 Connect Kit y Seeed Studio XIAO nRF54L15. La placa del proyecto, el
// circuito inicial (LED y pulsador de la placa, piezas en el conector), el mapa de pines con las reglas de pinctrl del nRF54L15,
// el proyecto Zephyr (board target, app.overlay con NRF_PSEL e instancias i2c2x/i2c30, prj.conf), FreeRTOS con su nota, la ISR en
// un pin de P2 y la corrida real que sigue siendo solo de la Raspberry Pi Pico.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/core.js');
const C = require('../src/circuito.js');

const clone = o => JSON.parse(JSON.stringify(o));
const byName = (d, name) => d.nodes.find(n => n.name === name);
const files = d => { const core = R.createCore(R.designState(d)); core.analyze(); return Object.fromEntries(core.genProject('Alarma').map(f => [f.name, f.text])); };
/* el diseño de ejemplo (Alarma con mutex I2C) en la placa, con el circuito inicial enlazado */
function on(board, rtos) {
  const d = clone(R.TPL.inv); d.cfg = Object.assign(clone(R.CFG0), d.cfg || {}, { board, rtos: rtos || 'zephyr' });
  const st = C.starter(d, null);
  st.binds.forEach(b => { const n = d.nodes.find(x => x.id === b.id); n.p.pin = b.pin; if (b.part) n.p.part = b.part; });
  d.circuit = st.circuit; return { d, st };
}
const wire = (d, id, ...w) => w.forEach(x => d.circuit.connections.push([x[0], x[1].replace(/^B:/, id + ':'), 'green', []]));
const nameOf = (d, id) => d.nodes.find(n => n.id === id).name;

test('las placas del nRF54L15: solo visuales, con su board target de Zephyr y el porqué', () => {
  const ck = R.boardOf({ board: 'nrf54l15_connectkit' }), x = R.boardOf({ board: 'xiao_nrf54l15' });
  assert.equal(ck.zephyr, 'nrf54l15_connectkit/nrf54l15/cpuapp');
  assert.equal(x.zephyr, 'xiao_nrf54l15/nrf54l15/cpuapp');
  for (const b of [ck, x]) { assert.equal(b.emulated, false); assert.equal(b.why, 'La emulación del nRF54L15 todavía no está disponible'); assert.equal(b.mcu, 'nRF54L15'); assert.equal(b.core, 'Cortex-M33'); }
  assert.match(ck.bsp, /makerdiary\/nrf54l15-connectkit/);
  for (const [id, type] of [['nrf54l15_connectkit', 'board-nrf54l15-connectkit'], ['xiao_nrf54l15', 'board-xiao-nrf54l15']]) {
    const c = C.circuitOf({ cfg: { board: id } });
    assert.deepEqual(c.parts.map(p => p.type), [type]);
    assert.equal(C.boardOf(c), id);
    assert.equal(C.circuitOf({ cfg: { board: id } }, { guided: true }), null, 'los retos son de la Pico');
    assert.equal(C.pinMap(null, id).board.id, id);
  }
  assert.equal(C.gpioOf('P2.00'), 64);
});

test('Connect Kit: circuito inicial con USR y LED0 de la placa, LEDs en P2 y la EEPROM en i2c20 (P1.12/P1.11)', () => {
  const { d, st } = on('nrf54l15_connectkit');
  assert.deepEqual(st.binds.map(b => [nameOf(d, b.id), b.pin, b.part]), [['GPIO2', 'P0.03', 'USR'], ['EEPROM I2C', 'I2C20', 'eeprom1'], ['TaskHigh', 'P0.02', 'LED0'], ['TaskMed', 'P2.00', 'led1'], ['TaskLow', 'P2.01', 'led2']]);
  assert.deepEqual(st.skipped, []);
  const pm = C.pinMap(d.circuit);
  assert.deepEqual(pm.warnings.map(w => w.kind), ['board-visual-only']);
  assert.deepEqual(pm.buses.i2c.map(b => [b.node, b.sda, b.scl, b.overlay]), [['i2c20', ['P1.12'], ['P1.11'], true]]);
  for (const n of ['GPIO2', 'TaskHigh', 'TaskMed', 'EEPROM I2C']) assert.equal(C.resolve(byName(d, n), pm).st, 'ok', n);
  // la EEPROM está girada a la derecha de la placa y ningún cable pasa sobre el dibujo de la placa
  const L = C.logic(), b = d.circuit.parts[0], g = L.partGeometry(b.type);
  assert.equal(d.circuit.parts.find(p => p.id === 'eeprom1').rotate, 180);
  for (const w of d.circuit.connections) {
    const P = r => { const [pid, pin] = r.split(':'); return L.pinPoint(d.circuit.parts.find(p => p.id === pid), pin); };
    const pts = L.routeWire(P(w[0]), P(w[1]), w[3]);
    const inside = pts.slice(1, -1).filter(q => q.x > b.left + 8 && q.x < b.left + g.w - 8 && q.y > b.top + 8 && q.y < b.top + g.h - 8);
    assert.deepEqual(inside, [], w[0] + ' → ' + w[1]);
  }
});

test('XIAO: USR y LED de la placa (pines que no salen al conector), LEDs en D10/D9 y la EEPROM en xiao_i2c', () => {
  const { d, st } = on('xiao_nrf54l15');
  assert.deepEqual(st.binds.map(b => [nameOf(d, b.id), b.pin, b.part]), [['GPIO2', 'P0.00', 'USR'], ['EEPROM I2C', 'I2C22', 'eeprom1'], ['TaskHigh', 'P2.00', 'LED'], ['TaskMed', 'P2.02', 'led1'], ['TaskLow', 'P2.04', 'led2']]);
  const pm = C.pinMap(d.circuit);
  assert.deepEqual(pm.warnings.map(w => w.kind), ['board-visual-only']);
  assert.deepEqual(pm.buses.i2c.map(b => [b.node, b.overlay]), [['i2c22', false]]);
  for (const n of ['GPIO2', 'TaskHigh', 'TaskLow', 'EEPROM I2C']) assert.equal(C.resolve(byName(d, n), pm).st, 'ok', n);
  // una pieza más: la placa ya no tiene LEDs libres → un LED en el conector
  const r = C.addFor(d.circuit, { id: 'x', kind: 'task', name: 'Otra', p: { prio: 1 } }, 'xiao_nrf54l15', d.nodes);
  assert.equal(r.bind.pin, 'P2.01');
  assert.equal(r.circuit.parts.length, d.circuit.parts.length + 2);
});

test('Zephyr en el Connect Kit: board target, BSP de MakerDiary, app.overlay con i2c20 activado y su pinctrl', () => {
  const f = files(on('nrf54l15_connectkit').d);
  assert.deepEqual(Object.keys(f), ['src/main.c', 'prj.conf', 'CMakeLists.txt', 'app.overlay']);
  assert.match(f['src/main.c'], /Placa: MakerDiary nRF54L15 Connect Kit · west build -b nrf54l15_connectkit\/nrf54l15\/cpuapp/);
  assert.match(f['src/main.c'], /GPIO_DT_SPEC_GET\(DT_ALIAS\(sw0\), gpios\);   \/\* USR · P0\.03 \(de la placa\)/);
  assert.match(f['src/main.c'], /GPIO_DT_SPEC_GET\(DT_ALIAS\(led0\), gpios\);   \/\* LED0 · P0\.02 \(de la placa, activo en alto\)/);
  assert.match(f['CMakeLists.txt'], /west build -b nrf54l15_connectkit\/nrf54l15\/cpuapp/);
  assert.match(f['CMakeLists.txt'], /BSP de MakerDiary/);
  for (const k of ['CONFIG_GPIO=y', 'CONFIG_I2C=y', 'CONFIG_EEPROM=y']) assert.ok(f['prj.conf'].includes(k), k);
  const ov = f['app.overlay'];
  assert.match(ov, /boards\/makerdiary\/nrf54l15_connectkit/);
  assert.match(ov, /psels = <NRF_PSEL\(TWIM_SDA, 1, 12\)>,\n\t\t\t\t<NRF_PSEL\(TWIM_SCL, 1, 11\)>;   \/\* en la placa: i2c20 sin pines asignados \*\//);
  assert.match(ov, /&i2c20 \{\n\tstatus = "okay";[^\n]*\n\tpinctrl-0 = <&i2c20_default_rtoslab>;/);
  assert.match(ov, /eeprom1: eeprom@50 \{\n\t\tcompatible = "atmel,at24";/);
  assert.match(ov, /gpios = <&gpio2 0 GPIO_ACTIVE_HIGH>;/);
  assert.doesNotMatch(ov, /i2c0|spi1/);
});

test('Zephyr en la XIAO: xiao_i2c sin pinctrl; un segundo bus en P1 usa i2c21 y apaga uart21; I2C en P2 es un error', () => {
  const { d } = on('xiao_nrf54l15');
  let ov = files(d)['app.overlay'];
  assert.match(ov, /&i2c22 \{\n\teeprom1: eeprom@50 \{/);
  assert.doesNotMatch(ov, /pinctrl/);
  d.circuit.parts.push({ type: 'chip-bme280', id: 'bme2', top: 0, left: 0, attrs: { i2cAddress: '0x77' } });
  wire(d, 'xiao', ['bme2:SDA', 'B:P1.05'], ['bme2:SCL', 'B:P1.04'], ['bme2:VCC', 'B:3V3'], ['bme2:GND', 'B:GND']);
  const pm = C.pinMap(d.circuit);
  assert.deepEqual(pm.warnings.filter(w => w.severity !== 'info'), []);
  ov = files(d)['app.overlay'];
  assert.match(ov, /psels = <NRF_PSEL\(TWIM_SDA, 1, 5\)>,\n\t\t\t\t<NRF_PSEL\(TWIM_SCL, 1, 4\)>;/);
  assert.match(ov, /&i2c21 \{\n\tstatus = "okay";/);
  assert.match(ov, /bme2: bme280@77 \{/);
  assert.match(ov, /&uart21 \{\n\tstatus = "disabled";/);
  // I2C en P2 (D8/D10): el nRF54L15 no tiene TWIM en P2 → error del mapa de pines, que Problemas muestra
  const e = on('xiao_nrf54l15').d;
  e.circuit.parts.push({ type: 'chip-bme280', id: 'bme3', top: 0, left: 0, attrs: {} });
  wire(e, 'xiao', ['bme3:SDA', 'B:P2.02'], ['bme3:SCL', 'B:P2.01'], ['bme3:VCC', 'B:3V3'], ['bme3:GND', 'B:GND']);
  const iss = C.issues(e, C.pinMap(e.circuit)).filter(i => i.kind === 'pinctrl-invalid');
  assert.ok(iss.length >= 1);
  assert.equal(iss[0].st, 'fail');
  assert.match(iss[0].title, /^Periférico en un pin que no lo admite/);
});

test('una ISR de GPIO en un pin de P2 del nRF54L15 es un error (P2 no tiene GPIOTE)', () => {
  const { d } = on('nrf54l15_connectkit');
  d.circuit.parts.push({ type: 'wokwi-pushbutton', id: 'btn9', top: 0, left: 0, attrs: {} });
  wire(d, 'ck', ['btn9:1.l', 'B:P2.05'], ['btn9:2.l', 'B:GND.1']);
  const isr = byName(d, 'GPIO2'); isr.p.pin = 'P2.05'; isr.p.part = 'btn9';
  const it = C.issues(d, C.pinMap(d.circuit)).find(i => i.kind === 'gpio-p2-irq');
  assert.equal(it.st, 'fail');
  assert.match(it.text, /P2 no tienen GPIOTE/);
});

test('FreeRTOS en las placas del nRF54L15: aviso del port (Cortex-M33) y una nota que sugiere Zephyr; sin corrida real', () => {
  for (const [id, title] of [['nrf54l15_connectkit', 'El nRF54L15 Connect Kit va mejor con Zephyr'], ['xiao_nrf54l15', 'La XIAO nRF54L15 va mejor con Zephyr']]) {
    const { d } = on(id, 'freertos'), f = files(d);
    assert.deepEqual(Object.keys(f), ['main.c', 'FreeRTOSConfig.h']);
    assert.match(f['main.c'], /el port de la placa \(nrfx: reloj, GPIO,\n \* interrupciones, FreeRTOSConfig del Cortex-M33\)/);
    assert.equal(C.issues(d, C.pinMap(d.circuit)).find(i => i.kind === 'board-rtos').title, title);
    const core = R.createCore(R.designState(d)); core.analyze();
    const g = core.genEmulador({ name: 'x' });
    assert.equal(g.ok, false);
    assert.equal(g.issues[0].title, 'La emulación del nRF54L15 todavía no está disponible');
  }
});
