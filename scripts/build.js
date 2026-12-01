#!/usr/bin/env node
/* Arma dist/: index.html (cabecera + app), core.js, visor.js, circuito.js, emulador.js, ruta.js, store.js, el circuito y la traza del emulador (vendor/) y el subconjunto de Monaco que usa el editor. */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'src'), DIST = path.join(ROOT, 'dist');
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

const html = fs.readFileSync(path.join(SRC, 'head.part.html'), 'utf8') + fs.readFileSync(path.join(SRC, 'app.part.html'), 'utf8');
fs.writeFileSync(path.join(DIST, 'index.html'), html);
for (const f of ['core.js', 'visor.js', 'circuito.js', 'emulador.js', 'ruta.js', 'store.js']) fs.copyFileSync(path.join(SRC, f), path.join(DIST, f));
// el circuito del emulador (archivos de terceros con versión fija, ver vendor/emulador-circuito/LEEME.md):
// la lógica y la traza (SystemView) se cargan al arrancar; el editor, solo al abrir la vista Circuito
const VENDOR = path.join(ROOT, 'vendor', 'emulador-circuito');
for (const f of ['emulador-circuito.js', 'emulador-circuito-logica.js', 'emulador-traza.js']) fs.copyFileSync(path.join(VENDOR, f), path.join(DIST, f));
const circVer = JSON.parse(fs.readFileSync(path.join(VENDOR, 'version.json'), 'utf8')).version;

const VS = path.join(ROOT, 'node_modules', 'monaco-editor', 'min', 'vs');
if (!fs.existsSync(VS)) { console.error('Falta monaco-editor: corre "npm ci" primero.'); process.exit(1); }
const files = [
  'loader.js', 'nls.messages.es.js',
  'editor/editor.main.js', 'editor/editor.main.css',
  'base/worker/workerMain.js',
  'basic-languages/cpp/cpp.js',
  'base/browser/ui/codicons/codicon/codicon.ttf',
];
for (const f of files) {
  const to = path.join(DIST, 'vs', f);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(VS, f), to);
}
// tipografías locales (OFL): Inter para la interfaz, JetBrains Mono para el código
const FONTS = [
  ['@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'inter.woff2'],
  ['@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2', 'jetbrains-mono.woff2'],
];
fs.mkdirSync(path.join(DIST, 'fonts'), { recursive: true });
for (const [from, to] of FONTS) fs.copyFileSync(path.join(ROOT, 'node_modules', from), path.join(DIST, 'fonts', to));
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
console.log('dist/ listo: index.html (' + Math.round(html.length / 1024) + ' KB) + core.js + visor.js + circuito.js + emulador.js + ruta.js + store.js + emulador-circuito ' + circVer + ' (3) + fonts/ (2) + vs/ (' + files.length + ' archivos)');
