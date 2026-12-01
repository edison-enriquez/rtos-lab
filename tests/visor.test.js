// Visor de trazas: grabaciones de SEGGER SystemView (.SVDat) con la lógica del emulador (vendor/emulador-circuito/emulador-traza.js),
// los formatos y filtros del visor (src/visor.js) y el emparejado de nombres con el diseño para «Medido contra calculado».
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const R = require('../src/core.js');
const V = require('../src/visor.js');
const T = require('../vendor/emulador-circuito/emulador-traza.js');
const fx = n => new Uint8Array(fs.readFileSync(path.join(__dirname, n)));

test('la traza del emulador viene en vendor/ con la versión de version.json', () => {
  const v = JSON.parse(fs.readFileSync(path.join(__dirname, '../vendor/emulador-circuito/version.json'), 'utf8'));
  assert.equal(T.version, v.version);
  assert.equal(v.files['emulador-traza.js'].global, 'EmuladorTraza');
  assert.equal(T.formatVersion, 1);
});

test('una grabación de FreeRTOS en ESP32 (inversión con semáforo): tareas, interrupciones y la inversión', () => {
  const rec = T.parseSvdat(fx('fixture_sv_inversion_semaforo.svdat')), an = T.analyzeRecording(rec);
  assert.deepEqual(an.rows.slice(0, 3).map(i => rec.contexts[i].name), ['alta', 'media', 'baja']);
  assert.equal(an.summary.tasks, 3);
  assert.equal(an.summary.isrs, 70);
  assert.equal(rec.target.os, 'FreeRTOS');
  // media corre mientras alta espera el semáforo que tiene baja
  const C = rec.contexts, med = C.findIndex(c => c.name === 'media');
  let a = null, worst = 0;
  for (const e of rec.events) {
    if (e.type !== 'print') continue;
    if (e.detail === 'alta: pide el recurso') a = e.t;
    else if (e.detail === 'alta: obtiene el recurso' && a != null) {
      let t = 0; const sp = an.run[med];
      for (let k = 0; k < sp.length; k += 2) t += Math.max(0, Math.min(e.t, sp[k + 1]) - Math.max(a, sp[k]));
      worst = Math.max(worst, t); a = null;
    }
  }
  assert.ok(worst > 40e6, 'media corre más de 40 ms dentro de la espera de alta: ' + worst / 1e6);
});

test('Zephyr (herencia con k_mutex): API con nombres, prioridades invertidas', () => {
  const rec = T.parseSvdat(fx('fixture_sv_zephyr_mutex.svdat')), an = T.analyzeRecording(rec);
  assert.equal(rec.target.api, 'zephyr');
  assert.equal(rec.target.reversePriority, true);
  assert.deepEqual(an.rows.slice(0, 4).map(i => rec.contexts[i].name), ['main', 'h_alta', 'h_media', 'h_baja']);
  assert.ok(rec.events.some(e => e.name === 'k_mutex_lock' && /^mutex=0x3FF\w+, /.test(e.detail)));
  assert.equal(rec.events.find(e => e.name === 'k_thread_priority_set').detail, 'thread=h_baja, priority=2');
});

test('formatos y filtros del visor', () => {
  assert.equal(V.fmtSec(1234567890), '1.234 567 890');
  assert.equal(V.fmtSec(0), '0.000 000 000');
  assert.equal(V.fmtDur(850), '850 ns');
  assert.equal(V.fmtDur(12345), '12.35 µs');
  assert.equal(V.fmtDur(59852000), '59.85 ms');
  assert.equal(V.fmtDur(3004603000), '3.004603 s');
  assert.equal(V.niceStep(1e9, 900, 90), 1e8);
  assert.equal(V.axisLabel(5e5, 1e5), '500 µs');
  assert.equal(V.axisLabel(2e8, 1e8), '200 ms');
  const rec = T.parseSvdat(fx('fixture_sv_inversion_semaforo.svdat'));
  const prints = V.filterEvents(rec, { group: 'print', q: '', ctx: '' });
  assert.equal(prints.length, 36);
  const alta = rec.contexts.findIndex(c => c.name === 'alta');
  const own = V.filterEvents(rec, { group: 'print', q: 'pide', ctx: String(alta) });
  assert.equal(own.length, 6);
  assert.ok([...own].every(i => rec.events[i].detail === 'alta: pide el recurso'));
  assert.equal(V.filterEvents(rec, { group: 'all', q: 'nada que coincida', ctx: '' }).length, 0);
  const csv = T.eventsCsv(rec, own);
  assert.equal(csv.trim().split('\r\n').length, 7);
});

test('nombres de la grabación frente al diseño: iguales, sin mayúsculas o sin prefijos de costumbre', () => {
  assert.deepEqual(R.svNameMap(['sensor', 'Control', 'reporte'], ['h_sensor', 'control', 'tid_reporte', 'IDLE']), { h_sensor: 'sensor', control: 'Control', tid_reporte: 'reporte' });
  assert.deepEqual(R.svNameMap(['TaskHigh'], ['TaskHigh', 'taskhigh']), { TaskHigh: 'TaskHigh' });
  assert.deepEqual(R.svNameMap(['alta'], ['media']), {});
  // «Medido contra calculado»: la traza toma los nombres del diseño; en una tarea periódica la espera de un semáforo queda dentro del trabajo
  const rec = T.parseSvdat(fx('fixture_sv_inversion_semaforo.svdat')), an = T.analyzeRecording(rec);
  const tr0 = T.traceFromRecording(rec, an, '05'), tr = R.svRename(tr0, ['Alta', 'media'], new Set(['Alta']));
  assert.equal(tr.meta.svMatched, 2);
  assert.ok(tr.contexts.some(c => c.name === 'Alta' && c.sv === 'alta'));
  const m0 = R.measure(tr0), m = R.measure(tr);
  assert.equal(m0.alta.jobs, 12, 'sin el diseño: dos trabajos por periodo (antes y después del semáforo)');
  assert.equal(m.Alta.jobs, 6, 'periódica: un trabajo por periodo');
  assert.ok(Math.max(...m.Alta.resp) > 50e3, 'la respuesta de alta incluye la inversión (> 50 ms)');
});
