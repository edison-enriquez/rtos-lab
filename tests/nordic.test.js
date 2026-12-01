// Nordic nRF52840 DK (solo visual): la placa del proyecto (cfg.board), su circuito inicial con los LEDs y pulsadores de la placa,
// el mapa de pines, los problemas, el proyecto Zephyr con su app.overlay y prj.conf, FreeRTOS con el aviso del port, y la corrida
// real que sigue siendo solo de la Raspberry Pi Pico. También: la placa viaja con las versiones, la comparación y la exportación.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/core.js');
const C = require('../src/circuito.js');
const { createStore, memBackend } = require('../src/store.js');

const clone = o => JSON.parse(JSON.stringify(o));
const byName = (d, name) => d.nodes.find(n => n.name === name);
const files = d => { const st = R.designState(d), core = R.createCore(st); core.analyze(); return Object.fromEntries(core.genProject('Alarma').map(f => [f.name, f.text])); };
/* el diseño de ejemplo (Alarma con mutex I2C) en el DK, con el circuito inicial enlazado */
function onDK(rtos) {
  const d = clone(R.TPL.inv); d.cfg = Object.assign(clone(R.CFG0), d.cfg || {}, { board: 'nrf52840dk', rtos: rtos || 'zephyr' });
  const st = C.starter(d, null);
  st.binds.forEach(b => { const n = d.nodes.find(x => x.id === b.id); n.p.pin = b.pin; if (b.part) n.p.part = b.part; });
  d.circuit = st.circuit; return { d, st };
}
const wire = (d, ...w) => w.forEach(x => d.circuit.connections.push([x[0], x[1], 'green', []]));

test('placas del proyecto: la Pico por omisión (sin el campo) y el nRF52840 DK solo visual', () => {
  assert.equal(R.boardOf({}).id, 'pico');
  assert.equal(R.boardOf({ board: 'otra' }).id, 'pico');
  assert.deepEqual(Object.keys(R.BOARDS), ['pico', 'nrf52840dk', 'nrf54l15_connectkit', 'xiao_nrf54l15']);
  const dk = R.boardOf({ board: 'nrf52840dk' });
  assert.equal(dk.emulated, false);
  assert.equal(dk.why, 'La emulación del nRF52840 todavía no está disponible');
  assert.equal(dk.zephyr, 'nrf52840dk/nrf52840');
  // un diseño del DK sin circuito empieza con el DK solo; uno de la Pico, sin circuito (solo la placa)
  const c = C.circuitOf({ cfg: { board: 'nrf52840dk' } });
  assert.deepEqual(c.parts.map(p => p.type), ['board-nrf52840dk']);
  assert.equal(C.isEmpty(c), true);
  assert.equal(C.boardOf(c), 'nrf52840dk');
  assert.equal(C.circuitOf({ cfg: {} }), null);
  assert.equal(C.circuitOf({ cfg: { board: 'nrf52840dk' } }, { guided: true }), null, 'los retos son de la Pico');
  assert.equal(C.pinMap(null, 'nrf52840dk').board.id, 'nrf52840dk');
  assert.equal(C.gpioOf('P1.07'), 39);
  assert.equal(C.gpioOf('GP15'), 15);
});

test('la placa viaja con el diseño: firma, comparación, métricas y exportación; los diseños de la Pico no cambian', async () => {
  const pico = clone(R.TPL.inv), dk = clone(pico); dk.cfg = Object.assign({}, dk.cfg, { board: 'nrf52840dk' });
  assert.notEqual(R.designSig(pico), R.designSig(dk));
  assert.deepEqual(R.designDiff(pico, dk).cfg, [{ k: 'board', from: undefined, to: 'nrf52840dk' }]);
  assert.equal(R.designMetrics(dk).board, 'nrf52840dk');
  assert.ok(!('board' in R.designMetrics(pico)), 'las métricas de la Pico conservan sus claves');
  // el DK solo (sin piezas) no cuenta como circuito en la firma: la placa ya está en cfg
  dk.circuit = C.empty('nrf52840dk');
  assert.equal(R.circuitCanon(dk.circuit), null);
  const s = createStore(memBackend()), p = await s.createProject({ name: 'DK', design: dk });
  const vid = await s.record(p.id, dk, { mode: 'manual', name: 'con el DK' });
  assert.ok(vid);
  const ex = await s.exportProject(p.id);
  assert.equal(ex.project.design.cfg.board, 'nrf52840dk');
  assert.equal(ex.versions[0].design.cfg.board, 'nrf52840dk');
  assert.equal(ex.versions[0].metrics.board, 'nrf52840dk');
});

test('circuito inicial en el DK: BUTTON1 y LED1–LED3 de la placa (solo enlaces) y el sensor I2C en P0.26/P0.27', () => {
  const { d, st } = onDK();
  assert.deepEqual(st.binds.map(b => [byNameId(d, b.id), b.pin, b.part]), [['GPIO2', 'P0.11', 'BUTTON1'], ['EEPROM I2C', 'I2C0', 'bme1'], ['TaskHigh', 'P0.13', 'LED1'], ['TaskMed', 'P0.14', 'LED2'], ['TaskLow', 'P0.15', 'LED3']]);
  assert.deepEqual(st.circuit.parts.map(p => p.type), ['board-nrf52840dk', 'chip-bme280']);
  assert.deepEqual(st.skipped, []);
  const pm = C.pinMap(d.circuit);
  assert.deepEqual(pm.warnings.map(w => w.kind), ['board-visual-only']);
  assert.equal(pm.pinctrl.overlay, false, 'el sensor va en los pines I2C del devicetree');
  // los enlaces resuelven contra los LEDs y pulsadores de la placa, sin «solo visual» pieza por pieza
  for (const n of ['GPIO2', 'TaskHigh', 'EEPROM I2C']) assert.equal(C.resolve(byName(d, n), pm).st, 'ok', n);
  assert.deepEqual(C.candidates('input', pm).filter(x => x.onboard).map(x => x.label), ['P0.11 · BUTTON1 de la placa', 'P0.12 · BUTTON2 de la placa', 'P0.24 · BUTTON3 de la placa', 'P0.25 · BUTTON4 de la placa']);
  // problemas: el antirrebote de la ISR del pulsador; nada de «entrada que ningún bloque escucha» por BUTTON2–BUTTON4
  const titles = C.issues(d, pm).map(i => i.title);
  assert.ok(titles.includes('ISR de un contacto mecánico sin antirrebote: GPIO2'), titles.join(' | '));
  assert.ok(!titles.some(t => /ningún bloque escucha/.test(t)), titles.join(' | '));
  // los cables del sensor rodean la placa: rutas sin cruzar el dibujo (todos sus puntos fuera de la placa)
  const b = d.circuit.parts[0], g = C.logic().partGeometry('board-nrf52840dk');
  for (const w of d.circuit.connections) {
    const pts = C.logic().routeWire(C.logic().pinPoint(st.circuit.parts.find(p => p.id === w[0].split(':')[0]), w[0].split(':')[1]), C.logic().pinPoint(b, w[1].split(':')[1]), w[3]);
    const inside = pts.slice(1, -1).filter(q => q.x > b.left + 1 && q.x < b.left + g.w - 1 && q.y > b.top + 12 && q.y < b.top + g.h - 12);
    assert.deepEqual(inside, [], w[0] + ' → ' + w[1]);
  }
});
function byNameId(d, id) { return d.nodes.find(n => n.id === id).name; }

test('una pieza más en el DK: primero un LED libre de la placa, sin tocar el circuito', () => {
  const { d } = onDK();
  const r = C.addFor(d.circuit, { id: 'x', kind: 'task', name: 'Otra', p: { prio: 1 } }, 'nrf52840dk', d.nodes);
  assert.deepEqual(r.bind, { pin: 'P0.16', part: 'LED4' });
  assert.equal(r.circuit.parts.length, d.circuit.parts.length);
});

test('Zephyr en el DK: alias del devicetree, GPIO y el BME280 en app.overlay; nombre de la placa en CMake', () => {
  const f = files(onDK().d);
  assert.deepEqual(Object.keys(f), ['src/main.c', 'prj.conf', 'CMakeLists.txt', 'app.overlay']);
  assert.match(f['src/main.c'], /Placa: Nordic nRF52840 DK · west build -b nrf52840dk\/nrf52840/);
  assert.match(f['src/main.c'], /GPIO_DT_SPEC_GET\(DT_ALIAS\(sw0\), gpios\);   \/\* BUTTON1 · P0\.11 \(de la placa\)/);
  assert.match(f['src/main.c'], /GPIO_DT_SPEC_GET\(DT_ALIAS\(led0\), gpios\)/);
  assert.match(f['src/main.c'], /gpio_pin_interrupt_configure_dt\(&GPIO2_pin, GPIO_INT_EDGE_TO_ACTIVE\)/);
  assert.match(f['src/main.c'], /gpio_pin_set_dt\(&TaskHigh_led, 1\)/);
  assert.match(f['src/main.c'], /DEVICE_DT_GET\(DT_NODELABEL\(bme1\)\)/);
  assert.doesNotMatch(f['src/main.c'], /GPIO2_IRQn/, 'la ISR del pulsador es un callback de GPIO, no un IRQ_CONNECT');
  for (const k of ['CONFIG_GPIO=y', 'CONFIG_I2C=y', 'CONFIG_SENSOR=y']) assert.ok(f['prj.conf'].includes(k), k);
  assert.match(f['CMakeLists.txt'], /west build -b nrf52840dk\/nrf52840/);
  assert.match(f['app.overlay'], /&i2c0 \{\n\tbme1: bme280@76 \{\n\t\tcompatible = "bosch,bme280";\n\t\treg = <0x76>;/);
  assert.doesNotMatch(f['app.overlay'], /pinctrl/, 'en los pines por omisión no hace falta pinctrl');
});

test('Zephyr en el DK: solo LEDs y pulsadores de la placa → sin overlay', () => {
  const d = clone(R.TPL.inv); d.nodes = d.nodes.filter(n => n.kind !== 'periph'); d.edges = d.edges.filter(e => d.nodes.some(n => n.id === e.from) && d.nodes.some(n => n.id === e.to));
  d.cfg = Object.assign({}, d.cfg, { board: 'nrf52840dk', rtos: 'zephyr' });
  const st = C.starter(d, null); st.binds.forEach(b => { const n = d.nodes.find(x => x.id === b.id); n.p.pin = b.pin; if (b.part) n.p.part = b.part; }); d.circuit = st.circuit;
  assert.deepEqual(d.circuit.parts.map(p => p.type), ['board-nrf52840dk']);
  const f = files(d);
  assert.deepEqual(Object.keys(f), ['src/main.c', 'prj.conf', 'CMakeLists.txt']);
  assert.ok(f['prj.conf'].includes('CONFIG_GPIO=y'));
  assert.doesNotMatch(f['CMakeLists.txt'], /app\.overlay/);
});

test('overlay: un sensor I2C en otros pines (pinctrl e i2c1) y un pulsador y un LED externos (gpio-keys, gpio-leds)', () => {
  const { d } = onDK();
  d.circuit.parts.push({ type: 'chip-bme280', id: 'bme2', top: 0, left: 0, attrs: { i2cAddress: '0x77' } }, { type: 'wokwi-pushbutton', id: 'btn9', top: 0, left: 0, attrs: {} }, { type: 'wokwi-led', id: 'led9', top: 0, left: 0, attrs: {} }, { type: 'wokwi-resistor', id: 'r9', top: 0, left: 0, attrs: { value: '220' } });
  wire(d, ['bme2:SDA', 'nrf:P1.04'], ['bme2:SCL', 'nrf:P1.05'], ['bme2:VCC', 'nrf:VDD'], ['bme2:GND', 'nrf:GND.3'], ['btn9:1.l', 'nrf:P1.06'], ['btn9:2.l', 'nrf:GND.1'], ['nrf:P1.10', 'r9:1'], ['r9:2', 'led9:A'], ['led9:C', 'nrf:GND.4']);
  const pm = C.pinMap(d.circuit);
  assert.deepEqual(pm.warnings.filter(w => w.severity !== 'info'), []);
  assert.deepEqual(pm.pins.find(p => p.pin === 'P1.04').facts.map(f => f.kind), ['i2c-signal', 'pinctrl-overlay', 'i2c-pullup', 'pinctrl-enable']);
  const ov = files(d)['app.overlay'];
  assert.match(ov, /psels = <NRF_PSEL\(TWIM_SDA, 1, 4\)>,\n\t\t\t\t<NRF_PSEL\(TWIM_SCL, 1, 5\)>;/);
  assert.match(ov, /&i2c1 \{\n\tstatus = "okay";[^\n]*\n\tpinctrl-0 = <&i2c1_default_rtoslab>;/);
  assert.match(ov, /bme2: bme280@77 \{/);
  assert.match(ov, /&spi1 \{\n\tstatus = "disabled";/);
  assert.match(ov, /compatible = "gpio-keys";\n\t\tbtn9: btn9 \{\n\t\t\tgpios = <&gpio1 6 \(GPIO_PULL_UP \| GPIO_ACTIVE_LOW\)>;/);
  assert.match(ov, /compatible = "gpio-leds";\n\t\tled9: led9 \{\n\t\t\tgpios = <&gpio1 10 GPIO_ACTIVE_HIGH>;/);
  assert.match(ov, /aliases \{\n\t\tbtn9 = &btn9;\n\t\tled9 = &led9;/);
  // una ISR enlazada al pulsador externo usa su alias del overlay
  const isr = byName(d, 'GPIO2'); isr.p.pin = 'P1.06'; isr.p.part = 'btn9';
  assert.match(files(d)['src/main.c'], /GPIO_DT_SPEC_GET\(DT_ALIAS\(btn9\), gpios\);   \/\* btn9 · P1\.06 \*\//);
});

test('FreeRTOS en el DK: el mismo código con el aviso del port, y una nota (no un error) que sugiere Zephyr', () => {
  const { d } = onDK('freertos'), f = files(d);
  assert.deepEqual(Object.keys(f), ['main.c', 'FreeRTOSConfig.h']);
  assert.match(f['main.c'], /Placa: Nordic nRF52840 DK\. Este es el código FreeRTOS del diseño; el port de la placa \(nRF5 SDK o nrfx/);
  const note = C.issues(d, C.pinMap(d.circuit)).find(i => i.kind === 'board-rtos');
  assert.equal(note.st, 'info');
  assert.equal(note.title, 'El nRF52840 DK va mejor con Zephyr');
  assert.ok(!C.issues(onDK('zephyr').d, C.pinMap(onDK('zephyr').d.circuit)).some(i => i.kind === 'board-rtos'));
});

test('la corrida real sigue siendo de la Pico: con el DK, genEmulador no genera nada y dice por qué', () => {
  const { d } = onDK('freertos'), core = R.createCore(R.designState(d)); core.analyze();
  const g = core.genEmulador({ name: 'x' });
  assert.equal(g.ok, false);
  assert.equal(g.issues[0].title, 'La emulación del nRF52840 todavía no está disponible');
  assert.deepEqual(g.files, []);
});

test('cambiar de placa conservando el circuito: Problemas avisa y ofrece uno nuevo (se recupera con deshacer)', () => {
  const d = clone(R.TPL.inv), st = C.starter(d, null); d.circuit = st.circuit; d.cfg = Object.assign({}, d.cfg, { board: 'nrf52840dk' });
  const iss = C.issues(d, C.pinMap(d.circuit, 'nrf52840dk')).find(i => i.kind === 'board-mismatch');
  assert.equal(iss.title, 'El circuito es de otra placa');
  assert.deepEqual(iss.fix.op, { type: 'new-circuit', board: 'nrf52840dk' });
  assert.match(iss.text, /el circuito es de Raspberry Pi Pico/);
});
