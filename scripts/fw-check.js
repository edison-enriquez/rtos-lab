#!/usr/bin/env node
/*
 * Compila y ejecuta en Linux el firmware FreeRTOS que genera la app a partir de un diseño.
 *
 *   node scripts/fw-check.js <diseño.json> [--kernel ruta/FreeRTOS-Kernel] [--ticks 3000] [--out build/fw]
 *
 * 1. Genera main.c con el mismo generador que usa el editor (genFreeRTOS).
 * 2. Lo instrumenta: cada "TODO: trabajo, ≤ X ms" consume CPU de verdad.
 * 3. Escribe un arnés que dispara cada ISR con su periodo (sustituye al hardware).
 * 4. Compila con el puerto POSIX de FreeRTOS (gcc -Wall -Wextra) y el FreeRTOSConfig.h que genera la app, y corre N ticks.
 * Falla si no compila, si salta un configASSERT o si el programa no termina a tiempo.
 */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const R = require('../src/core.js');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const file = args.find(a => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--'));
if (!file) { console.error('uso: node scripts/fw-check.js <diseño.json> [--kernel dir] [--ticks n] [--out dir]'); process.exit(64); }
const KERNEL = path.resolve(opt('--kernel', 'FreeRTOS-Kernel'));
const TICKS = +opt('--ticks', 3000);
const OUT = path.resolve(opt('--out', path.join('build', 'fw', path.basename(file, '.json'))));
if (!fs.existsSync(path.join(KERNEL, 'tasks.c'))) { console.error('No encuentro el kernel en ' + KERNEL + ' (usa --kernel)'); process.exit(66); }

const d = JSON.parse(fs.readFileSync(file, 'utf8'));
const S = { nodes: d.nodes, edges: d.edges, cfg: Object.assign(R.clone(R.CFG0), d.cfg || {}, { rtos: 'freertos' }) };
const C = R.createCore(S);
fs.mkdirSync(OUT, { recursive: true });

/* 1-2. código generado + instrumentación */
let code = C.genFreeRTOS();
const lines = code.split('\n');
let lastInc = -1; lines.forEach((l, i) => { if (/^#include\s/.test(l)) lastInc = i; });
lines.splice(lastInc + 1, 0, '#include "hw.h"   /* arnés de prueba (fw-check) */');
code = lines.join('\n').replace(/\/\*\s*TODO: trabajo, ≤ ([\d.]+) ms\s*\*\//g, 'hw_work(__func__, $1);');
fs.writeFileSync(path.join(OUT, 'main.c'), code);

/* 2b. FreeRTOSConfig.h generado por la app, con lo mínimo que exige correr sobre Linux */
fs.writeFileSync(path.join(OUT, 'FreeRTOSConfig.gen.h'), C.genFreeRTOSConfig());
fs.writeFileSync(path.join(OUT, 'FreeRTOSConfig.h'), `/* Envoltura de fw-check: usa el FreeRTOSConfig.h generado y ajusta solo lo que pide el puerto POSIX y el arnés */
#include "FreeRTOSConfig.gen.h"
#undef configASSERT
#define configASSERT(x) do{ if(!(x)){ extern void vAssertCalled(const char*,int); vAssertCalled(__FILE__,__LINE__);} }while(0)
#undef configMINIMAL_STACK_SIZE
#define configMINIMAL_STACK_SIZE 4096           /* los hilos de Linux necesitan pilas grandes */
#undef configTIMER_TASK_STACK_DEPTH
#define configTIMER_TASK_STACK_DEPTH 4096
#undef configUSE_TIMERS
#define configUSE_TIMERS 1                      /* el arnés arranca desde el hook de la daemon */
#ifndef configTIMER_TASK_PRIORITY
#define configTIMER_TASK_PRIORITY 1
#define configTIMER_QUEUE_LENGTH 10
#endif
#define configUSE_DAEMON_TASK_STARTUP_HOOK 1
#undef configUSE_MALLOC_FAILED_HOOK
#define configUSE_MALLOC_FAILED_HOOK 1
#undef configMAX_PRIORITIES
#define configMAX_PRIORITIES ${'${MAXP}'}                 /* una más: la tarea del arnés va por encima de todas */
#undef configTOTAL_HEAP_SIZE
#define configTOTAL_HEAP_SIZE (4*1024*1024)
`.replace('${MAXP}', Math.max(2, ...S.nodes.filter(n => n.kind === 'task').map(n => +n.p.prio || 1)) + 2));

/* 3. arnés: dispara las ISR (salvo el tick, que ya lo da el puerto) */
const tickMs = S.cfg.tick || 1;
const isrs = S.nodes.filter(n => n.kind === 'isr' && !C.isTick(n)).map((n, i) => ({
  fn: n.name.replace(/\W/g, '_') + '_IRQHandler',
  every: Math.max(1, Math.round((n.p.T || 10) / tickMs)),
  phase: (i * 7) % Math.max(1, Math.round((n.p.T || 10) / tickMs)),
}));
const missing = isrs.filter(x => !code.includes('void ' + x.fn + '('));
if (missing.length) { console.error('El código generado no define: ' + missing.map(x => x.fn).join(', ')); process.exit(1); }
const maxPrio = Math.max(2, ...S.nodes.filter(n => n.kind === 'task').map(n => +n.p.prio || 1));

fs.writeFileSync(path.join(OUT, 'hw.h'), `/* Arnés de prueba en Linux: sustituye lo que en el micro hace el hardware */
#include <stdint.h>
#define NVIC_SetPriority(irq, prio) ((void)(prio))
/* el puerto POSIX usa hilos: necesitan pilas más grandes que en el micro */
#define xTaskCreate(f,n,s,p,pr,h) xTaskCreate((f),(n),((s)<4096?4096:(s)),(p),(pr),(h))
void hw_work(const char *quien, double ms);
#define main app_main
`);
fs.writeFileSync(path.join(OUT, 'hw.c'), `/* Generado por fw-check.js: dispara las ISR con su periodo y cuenta trabajos */
#include "FreeRTOS.h"
#include "task.h"
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <time.h>
${isrs.map(x => 'extern void ' + x.fn + '(void);').join('\n')}
extern int app_main(void);
typedef struct { const char *n; unsigned long cnt; } stat_t;
static stat_t st[64]; static int nst;
static double now_us(void){ struct timespec t; clock_gettime(CLOCK_MONOTONIC,&t); return t.tv_sec*1e6+t.tv_nsec/1e3; }
static int idx(const char*q){ int i; for(i=0;i<nst&&strcmp(st[i].n,q);i++); if(i==nst&&nst<64){ st[nst].n=q; nst++; } return i; }
void hw_work(const char *quien, double ms){ st[idx(quien)].cnt++; double t0=now_us(); while(now_us()-t0<ms*1000*0.3){} }
static unsigned long isr_cnt[${Math.max(1, isrs.length)}];
static void hw_task(void *a){ (void)a; TickType_t last=xTaskGetTickCount(); unsigned long k=0;
  for(;;){ vTaskDelayUntil(&last,1); k++;
${isrs.map((x, i) => `    if(k%${x.every}==${x.phase}){ ${x.fn}(); isr_cnt[${i}]++; }`).join('\n')}
    if(k==${TICKS}){
${isrs.map((x, i) => `      printf("ISR %-22s %6lu\\n","${x.fn}",isr_cnt[${i}]);`).join('\n')}
      for(int i=0;i<nst;i++) printf("tarea %-20s %6lu trabajos\\n",st[i].n,st[i].cnt);
      fflush(stdout); exit(0); } } }
void vApplicationDaemonTaskStartupHook(void){ xTaskCreate(hw_task,"HW",8192,NULL,configMAX_PRIORITIES-1,NULL); }
void vApplicationMallocFailedHook(void){ printf("malloc falló\\n"); exit(2); }
void vAssertCalled(const char*f,int l){ printf("ASSERT %s:%d\\n",f,l); exit(3); }
int main(void){ setvbuf(stdout,NULL,_IONBF,0); return app_main(); }
`);

/* 4. compilar y correr */
const P = path.join(KERNEL, 'portable', 'ThirdParty', 'GCC', 'Posix');
const inc = ['-I', OUT, '-I', path.join(KERNEL, 'include'), '-I', P, '-I', path.join(P, 'utils')];
const defs = [];
const kernel = ['tasks.c', 'queue.c', 'list.c', 'timers.c', 'event_groups.c', 'stream_buffer.c'].map(f => path.join(KERNEL, f))
  .concat([path.join(KERNEL, 'portable', 'MemMang', 'heap_3.c'), path.join(P, 'port.c'), path.join(P, 'utils', 'wait_for_event.c')]);
const bin = path.join(OUT, 'fw');
const gcc = (a) => execFileSync('gcc', a, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
try {
  // el código generado debe compilar sin avisos; el kernel y el arnés, solo compilar
  gcc(['-c', '-Wall', '-Wextra', '-Werror', '-Wno-unused-parameter', ...inc, ...defs, path.join(OUT, 'main.c'), '-o', path.join(OUT, 'main.o')]);
  gcc(['-O1', '-w', ...inc, ...defs, path.join(OUT, 'main.o'), path.join(OUT, 'hw.c'), ...kernel, '-o', bin, '-lpthread']);
} catch (e) { console.error('✗ no compila\n' + (e.stderr || e.message).toString()); process.exit(1); }

let out;
try { out = execFileSync(bin, { timeout: Math.max(20000, TICKS * 10), stdio: ['ignore', 'pipe', 'pipe'] }).toString(); }
catch (e) { console.error('✗ falló al correr (código ' + e.status + ')\n' + (e.stdout || '') + (e.stderr || '')); process.exit(1); }
console.log('✓ ' + path.basename(file) + ': compila y corre ' + TICKS + ' ticks');
console.log(out.trim().split('\n').map(l => '  ' + l).join('\n'));
