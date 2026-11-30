#!/usr/bin/env node
/*
 * Comprueba el camino completo contra un servidor del emulador en marcha (no es para CI: necesita la cadena real).
 *
 *   node scripts/emulador-check.js [--url http://127.0.0.1:8080] [--only inv,queue] [--dur ms] [--out dir] [--verbose]
 *                                [--fixture archivo.json [--fixture-of inv]]
 *
 * Por cada plantilla y diseño de ejemplo que el emulador admite: genera el proyecto (genEmulador), lo compila con la cadena real
 * (pico-sdk + FreeRTOS), lo ejecuta en el Pico emulado y muestra por tarea C declarado, CPU medida, R calculado, R medido
 * y la lectura. Los diseños que el emulador no puede expresar se listan con su motivo.
 * Termina con error si una compilación falla o da avisos, si el firmware se detiene, si una tarea periódica no corre con su
 * periodo, o si una tarea que el análisis da por planificable incumple su plazo en la corrida sin que la comparación lo marque.
 * --out guarda los archivos generados de cada diseño; --fixture guarda la traza real de uno (por omisión, «inv») para las pruebas;
 * --verbose muestra las notas de la conversión, los márgenes aplicados y la salida serie. La dirección también se puede dar en EMULADOR_URL.
 */
'use strict';
const fs = require('fs'), path = require('path');
const R = require('../src/core.js'), EM = require('../src/emulador.js');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const URL_ = opt('--url', process.env.EMULADOR_URL || 'http://127.0.0.1:8080');
const ONLY = (opt('--only', '') || '').split(',').filter(Boolean), DUR = +opt('--dur', 0) || 0, OUT = opt('--out', ''), FIX = opt('--fixture', ''), VERBOSE = args.includes('--verbose');
const ROOT = path.join(__dirname, '..');
const load = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

/* diseños incluidos: las plantillas del editor, los firmwares de prueba y los ejemplos */
const TPLN = { inv: 'Alarma con mutex I2C', defer: 'Interrupciones diferidas', queue: 'Productor–consumidor', dead: 'Dos mutex en orden cruzado' };
const designs = Object.keys(TPLN).map(k => ({ key: k, name: TPLN[k], d: R.clone(R.TPL[k]) }));
{ // la plantilla de interrupciones diferidas trae una UART a 115200 Bd (una ISR cada 87 µs) que el Pico emulado no aguanta: se prueba también con una ISR por ráfaga
  const d = R.clone(R.TPL.defer); d.nodes.find(n => n.name === 'UART_RX').p.T = 1; designs.push({ key: 'defer-rafaga', name: 'Interrupciones diferidas (UART_RX cada 1 ms)', d });
}
{ // diseño de cobertura: todas las clases de bloque y de conexión que el generador sabe llevar al Pico, para que la cadena real las compile y las ejecute
  const T = (id, name, p) => ({ id, kind: 'task', name, x: 0, y: 0, p: Object.assign({ prio: 1, T: 100, D: 0, C: 0.3, stack: 256, act: 'auto' }, p) });
  const I = (id, name, p) => ({ id, kind: 'isr', name, x: 0, y: 0, p: Object.assign({ T: 20, C: 0.02, nvic: 6, yield: true, E: 0 }, p) });
  const O = (id, kind, name, p) => ({ id, kind, name, x: 0, y: 0, p });
  const nodes = [
    I('i1', 'IRQ cola', { T: 20, E: 10 }), O('q1', 'queue', 'colaIsr', { len: 4, size: 8 }), T('tq', 'TareaCola', { prio: 4 }),
    I('i2', 'IRQ contador', { T: 50, yield: false, nvic: 7 }), O('s1', 'sem', 'semContador', { type: 'counting', max: 3 }), T('ts', 'TareaSem', { prio: 3, C: 0.5 }),
    I('i3', 'IRQ timer', { T: 40 }), O('t1', 'timer', 'unDisparo', { T: 5, auto: false }), T('tt', 'TareaTimer', { prio: 2, C: 0.2 }),
    I('i4', 'IRQ mensajes', { T: 30 }), O('mb', 'sbuf', 'mensajes', { type: 'message', size: 64, trigger: 2, chunk: 4 }), T('tm', 'TareaMensajes', { prio: 3, C: 0.4 }),
    I('i5', 'IRQ bits', { T: 60 }), O('eg', 'evgroup', 'eventos', { bits: 2 }), T('te', 'TareaBits', { prio: 2, C: 0.4 }),
    O('sb', 'sbuf', 'flujo', { type: 'stream', size: 32, trigger: 4, chunk: 2 }), T('tb', 'TareaFlujo', { prio: 1, C: 0.6 }),
    T('tn', 'TareaNotif', { prio: 2, C: 0.3 }), O('t2', 'timer', 'periodico', { T: 25, auto: true }),
    O('q2', 'queue', 'colaTareas', { len: 8, size: 2 }), O('s2', 'sem', 'semBinario', { type: 'binary', max: 1 }), O('m1', 'mutex', 'candado', { type: 'mutex' }), O('m2', 'mutex', 'candadoBin', { type: 'binary' }), O('pp', 'periph', 'Pantalla SPI', { bus: 'SPI' }),
    T('p1', 'Productor', { prio: 5, T: 10, C: 0.9, act: 'periodic', steps: [{ k: 'wait' }, { k: 'run', C: 0.2 }, { k: 'lock', m: 'm1' }, { k: 'run', C: 0.2 }, { k: 'lock', m: 'm2' }, { k: 'run', C: 0.1 }, { k: 'unlock', m: 'm2' }, { k: 'unlock', m: 'm1' }, { k: 'print', text: 'Productor: "ciclo" 100 %' }, { k: 'out', e: 'e12' }, { k: 'out', e: 'e13' }, { k: 'out', e: 'e14' }, { k: 'out', e: 'e15' }, { k: 'out', e: 'e16' }, { k: 'out', e: 'e17' }, { k: 'run', C: 0.4 }] }),
    T('p2', 'Recolector', { prio: 1, T: 20, C: 1, act: 'periodic' }),
    T('d', 'Tmr Svc', { prio: 6, C: 0.05, D: 10, daemon: true }),
  ];
  const edges = [['e1', 'i1', 'q1'], ['e2', 'q1', 'tq'], ['e3', 'i2', 's1'], ['e4', 's1', 'ts'], ['e5', 'i3', 't1'], ['e6', 't1', 'tt'], ['e7', 'i4', 'mb'], ['e8', 'mb', 'tm'], ['e9', 'i5', 'eg', { bits: '0x02' }], ['e10', 'eg', 'te'], ['e11', 'sb', 'tb'],
    ['e12', 'p1', 'tn', { mode: 'count' }], ['e13', 'p1', 'eg', { bits: '0x01' }], ['e14', 'p1', 'sb'], ['e15', 'p1', 'q2'], ['e16', 'p1', 's2'], ['e17', 'p1', 't1'], ['e18', 't2', 'tn'],
    ['e19', 'q2', 'p2'], ['e20', 's2', 'p2'], ['e21', 'tq', 'p2', { mode: 'binary' }], ['e22', 'eg', 'p2'], ['e23', 'p1', 'm1', { cs: 0.3 }], ['e24', 'p1', 'm2', { cs: 0.1 }], ['e25', 'tb', 'm1', { cs: 0.3 }], ['e26', 'm1', 'pp'], ['e27', 'mb', 'p2']]
    .map(e => Object.assign({ id: e[0], from: e[1], to: e[2] }, e[3] || {}));
  designs.push({ key: 'cobertura', name: 'Cobertura: todas las clases de bloque y conexión', d: { nodes, edges, cfg: {} } });
}
designs.push({ key: 'nodo-mqtt', name: 'Nodo sensor MQTT (FreeRTOS)', d: load('tests/fixture_nodo_mqtt.json') });
designs.push({ key: 'nodo-zephyr', name: 'Nodo sensor (Zephyr)', d: load('tests/fixture_nodo_zephyr.json') });
for (const f of fs.readdirSync(path.join(ROOT, 'examples')).filter(f => f.endsWith('.json')).sort()) designs.push({ key: 'ej-' + path.basename(f, '.json'), name: 'examples/' + f, d: load('examples/' + f) });

const client = EM.createEmulador({ storage: null });
client.setConfig({ url: URL_, actor: 'rtoslab-check' });
const ms = v => v == null || !isFinite(v) ? '—' : (v / 1000).toFixed(v < 10000 ? 3 : 2);
const pad = (s, n, r) => r ? String(s).padStart(n) : String(s).padEnd(n);
const VERD = { match: 'coincide', within: 'dentro del peor caso', exceeds: 'SUPERA LA COTA', miss: 'PLAZO INCUMPLIDO', few: 'pocas activaciones', absent: 'NO APARECE' };

/* lectura independiente de la traza cruda (docs/rtos-lab.md 8.4): el fin de la activación k es su k-ésimo MARK_STOP */
function rawCheck(raw, map) {
  const first = raw.events.find(e => e.type === 'RUN'), tz = (first ? first.t : 0) + 20 + map.origin * 1000, end = raw.meta.duration, out = {};
  const ctxName = Object.fromEntries(raw.contexts.map(c => [c.id, c.name]));
  for (const t of map.tasks) {
    const st = raw.events.filter(e => e.type === 'MARK_START' && e.mark === t.tname && ctxName[e.ctx] === t.tname).map(e => e.t), sp = raw.events.filter(e => e.type === 'MARK_STOP' && e.mark === t.tname && ctxName[e.ctx] === t.tname).map(e => e.t);
    const o = out[t.name] = { starts: st.length, stops: sp.length, worst: 0, unfinished: 0 };
    if (t.periodic) { sp.forEach((x, k) => { o.worst = Math.max(o.worst, x - (tz + k * t.T * 1000)); }); const rel = tz + sp.length * t.T * 1000; if (rel < end) o.unfinished = end - rel; }
    else { sp.forEach((x, k) => { if (st[k] != null) o.worst = Math.max(o.worst, x - st[k]); }); if (st.length > sp.length) o.unfinished = end - st[st.length - 1]; }   // cota inferior: de que empieza a que termina
  }
  return out;
}

(async () => {
  let h;
  try { h = await client.health(); } catch (e) { console.error('No se pudo hablar con el emulador en ' + URL_ + ': ' + e.message); process.exit(2); }
  console.log('Emulador en ' + URL_ + ' · ejecutor ' + h.runner + ' · corrida del Pico: ' + (h.pico ? 'sí (' + h.picoRunner + ', hasta ' + h.picoMaxMs + ' ms)' : 'no'));
  if (!h.ready) { console.error('Este servidor no sirve para la comprobación: ' + h.note); process.exit(2); }
  const fails = [], summary = [];
  for (const it of designs) {
    if (ONLY.length && !ONLY.includes(it.key)) continue;
    const S = R.designState(it.d), C = R.createCore(S), A = C.analyze(), g = C.genEmulador({ name: it.name, durMs: DUR, maxMs: h.picoMaxMs });
    console.log('\n== ' + it.key + ' · ' + it.name);
    const notes = g.issues.filter(i => i.st !== 'info' || VERBOSE);
    if (!g.ok) { console.log('   no se puede ejecutar en el emulador:'); g.issues.filter(i => i.st === 'fail').forEach(i => console.log('   ✕ ' + i.title + ' — ' + i.text)); summary.push([it.key, 'no admitido', g.issues.filter(i => i.st === 'fail').map(i => i.title).join('; ')]); continue; }
    notes.forEach(i => console.log('   ' + (i.st === 'warn' ? '!' : 'i') + ' ' + i.title + (VERBOSE ? ' — ' + i.text : '')));
    if (OUT) { const dir = path.join(OUT, it.key); for (const f of g.files) { fs.mkdirSync(path.dirname(path.join(dir, f.name)), { recursive: true }); fs.writeFileSync(path.join(dir, f.name), f.text); } fs.writeFileSync(path.join(dir, 'corrida.json'), JSON.stringify(g.run)); }
    let sim; const t0 = Date.now(); let tb = 0;
    try { sim = await client.simulate({ key: it.key, name: it.name, files: g.files, run: g.run }, { onStage: s => { if (s === 'run') tb = Date.now(); } }); }
    catch (e) {
      console.log('   ✕ ' + e.message);
      (e.diagnostics || []).forEach(d => { const own = (g.map.lines[d.file] || [])[d.line - 1], n = own && S.nodes.find(x => x.id === own); console.log('     ' + d.file + ':' + d.line + ':' + d.col + ' ' + d.severity + ': ' + d.message + (n ? '   [bloque ' + n.name + ']' : '')); });
      if (e.log && (VERBOSE || !(e.diagnostics || []).length)) console.log(e.log.split('\n').slice(-25).map(l => '     ' + l).join('\n'));
      fails.push(it.key + ': ' + e.message); summary.push([it.key, 'FALLÓ', e.code || '']); continue;
    }
    const res = sim.result, warn = (sim.build.diagnostics || []).filter(d => d.severity === 'warning' || d.severity === 'error');
    warn.forEach(d => console.log('   ! ' + d.file + ':' + d.line + ' ' + d.severity + ': ' + d.message));
    if (warn.length) fails.push(it.key + ': la compilación da ' + warn.length + ' aviso(s)');
    const tr = R.emuladorTrace(res.trace, g.map), cmp = R.emuladorCompare(A, g.map, tr, res), raw = rawCheck(res.trace, g.map);
    console.log('   ' + g.run.durationMs + ' ms emulados (' + g.map.designMs + ' desde el origen) · ' + g.run.stimuli.length + ' estímulos · compila en ' + ((tb - t0) / 1000).toFixed(1) + ' s · corre en ' + ((Date.now() - tb) / 1000).toFixed(1) + ' s · ' + res.trace.events.length + ' eventos' + (res.truncated ? ' · TRAZA CORTADA' : ''));
    if (res.halted) { console.log('   ✕ el firmware se detuvo a los ' + res.halted.atMs + ' ms: ' + res.halted.reason + ' · serie: ' + JSON.stringify((res.serial || '').slice(-200))); fails.push(it.key + ': el firmware se detuvo'); }
    console.log('   ' + pad('tarea', 16) + pad('act', 5, 1) + pad('C decl', 9, 1) + pad('CPU med', 9, 1) + pad('CPU máx', 9, 1) + pad('R calc', 9, 1) + pad('R med', 9, 1) + pad('D', 8, 1) + '  lectura (ms)');
    const verd = {};
    for (const r of cmp.rows) {
      verd[r.verdict] = (verd[r.verdict] || 0) + 1;
      console.log('   ' + pad(r.name.slice(0, 15), 16) + pad(r.jobs, 5, 1) + pad(R.r2(r.C), 9, 1) + pad(ms(r.cpuAvg), 9, 1) + pad(ms(r.cpuMax), 9, 1) + pad(isFinite(r.Rcalc) ? R.r2(r.Rcalc + (r.extra || 0)) : '∞', 9, 1) + pad(ms(r.Rmax), 9, 1) + pad(R.r2(r.D), 8, 1) + '  ' + VERD[r.verdict] + (r.cpuSt && r.cpuSt !== 'ok' ? ' · CPU ' + r.cpuSt : '') + (r.ok ? '' : ' · el análisis ya la daba por no planificable'));
      if (VERBOSE) console.log('      cpu mín ' + ms(r.cpuMin) + ' esperada ' + ms(r.cpuExp) + ' ±' + ms(r.cpuTol) + ' · cota ' + ms(r.Rbound) + ' · R prom ' + ms(r.Ravg));
      const rw = raw[r.name], mt = g.map.tasks.find(t => t.id === r.id), Dus = r.D * 1000;
      if (rw && Math.max(rw.worst, rw.unfinished) > Dus && r.verdict !== 'miss') fails.push(it.key + ': ' + r.name + ' incumple su plazo en la traza cruda (' + ms(Math.max(rw.worst, rw.unfinished)) + ' ms > ' + r.D + ' ms) y la comparación dice «' + VERD[r.verdict] + '»');
      if (r.verdict === 'absent') fails.push(it.key + ': ' + r.name + ' no aparece en la traza');
      if (mt && mt.periodic && r.verdict !== 'miss' && cmp.rows.every(x => x.verdict !== 'miss')) { const exp = g.map.designMs / mt.T; if (Math.abs(r.jobs - exp) > 1.01) fails.push(it.key + ': ' + r.name + ' hizo ' + r.jobs + ' activaciones y con T = ' + mt.T + ' ms se esperaban ' + R.r2(exp)); }
      if (r.cpuSt === 'bajo') fails.push(it.key + ': ' + r.name + ' gasta menos CPU de la declarada (' + ms(r.cpuAvg) + ' ms < ' + r.C + ' ms)');
    }
    cmp.finds.filter(f => f.st !== 'info' || VERBOSE).forEach(f => console.log('   ' + ({ ok: '✓', fail: '✕', warn: '!', info: 'i' })[f.st] + ' ' + f.title + ': ' + f.text));
    if (VERBOSE && res.serial) console.log('   serie: ' + JSON.stringify(res.serial.slice(0, 300)));
    summary.push([it.key, Object.keys(verd).map(k => verd[k] + ' ' + VERD[k]).join(', '), g.run.durationMs + ' ms']);
    if (FIX && it.key === (opt('--fixture-of', 'inv'))) { const m = Object.assign({}, g.map); delete m.lines; fs.writeFileSync(FIX, JSON.stringify({ about: 'Traza real del emulador (classbots-trace v1) de la plantilla «' + it.key + '», capturada con scripts/emulador-check.js', design: it.key, durMs: DUR, map: m, run: { durationMs: g.run.durationMs, stimuli: g.run.stimuli.length }, result: { durationMs: res.durationMs, truncated: !!res.truncated, serial: res.serial, trace: res.trace } })); console.log('   traza guardada en ' + FIX); }
  }
  console.log('\nResumen');
  summary.forEach(s => console.log('  ' + pad(s[0], 28) + pad(s[1], 58) + s[2]));
  if (fails.length) { console.log('\nFALLOS'); fails.forEach(f => console.log('  ✕ ' + f)); process.exit(1); }
  console.log('\nOK: los diseños admitidos compilan sin avisos, corren con sus periodos y ningún plazo incumplido pasa sin marcar.');
})().catch(e => { console.error(e); process.exit(2); });
