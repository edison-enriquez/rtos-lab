# RTOS Lab

**RTOS Lab** es un editor web para diseñar firmware con **FreeRTOS** o **Zephyr** a partir de bloques: interrupciones, tareas, colas, semáforos, mutex, grupos de eventos, stream buffers, temporizadores y periféricos. La app trabaja sobre el mismo diseño para:

- **Analizar** el peor tiempo de respuesta de cada tarea (bloqueo, herencia de prioridad, ráfagas, jitter del tick) y la latencia de extremo a extremo de las cadenas ISR → tarea.
- **Simular** la ejecución y mostrar la traza en una línea de tiempo.
- **Generar** el proyecto completo: `main.c` y `FreeRTOSConfig.h` para FreeRTOS, o `src/main.c`, `prj.conf` y `CMakeLists.txt` para Zephyr. También importa código existente al diagrama.
- **Revisar** el código con un linter de RTOS: API bloqueante dentro de una ISR, `FromISR` dentro de una tarea, mutex sin soltar, tareas que retornan, bloqueos en secciones críticas.
- **Exportar** el proyecto en `.zip` y el diagrama en SVG o PNG.
- **Practicar** con la **Ruta**, en un proyecto de aprendizaje guiado: 33 pasos en 7 niveles, desde las ISR de hardware hasta portar a Zephyr, con 15 retos jugables que se califican con pruebas de análisis y de simulación.

Todo corre en el navegador: no hay servidor. La única parte que usa uno es opcional: la [simulación real con el emulador](#simulación-real-con-el-emulador), que compila el firmware y lo ejecuta en un Raspberry Pi Pico emulado.

## Proyectos y versiones

Todo el trabajo vive en **proyectos** guardados en el navegador (IndexedDB). Cada proyecto tiene un **modo**, que se elige al crearlo en **Archivo → Nuevo proyecto…** y que decide qué herramientas quedan a la vista:

| | **Diseño libre** | **Aprendizaje guiado** |
| --- | --- | --- |
| Para qué | Tu propio firmware | Aprender RTOS con la Ruta y sus retos |
| Punto de partida | Vacío, una plantilla o código C (abre **Importar desde código C**) | El primer reto sin aprobar |
| Riel lateral | Bloques y patrones, Esquema, Configuración; al final, **Aprender** | **Ruta** (abierta), Bloques, Esquema, Configuración |
| Cabecera | Nombre, etiqueta **Libre**, plantillas y RTOS | Nombre, etiqueta **Guiado** y RTOS (lo fija cada reto) |
| Panel inferior | Problemas, Análisis, Simulación, Versiones | Problemas, Análisis, Simulación |
| Archivo | Proyecto, Diseño (abrir, importar desde C) y Exportar | Proyecto (con **Continuar como proyecto libre**) y Exportar |
| Qué se guarda | El diseño y sus versiones | El progreso de la Ruta: retos aprobados, puntos, pistas y predicciones |

- Un proyecto de **diseño libre** es el de siempre; los proyectos que ya existían son de este modo. La entrada **Aprender** del riel no abre retos sobre tu diseño: explica que la Ruta vive en un proyecto guiado y ofrece crear uno o abrir los que ya tengas.
- Un proyecto de **aprendizaje guiado** no tiene diseño propio: el lienzo se llena con el diseño de cada reto y, sin reto abierto, muestra por dónde seguir (**Continuar con el reto X.Y** o **Elegir un reto**). Cada proyecto guiado lleva **su propio progreso**, así que varias personas pueden compartir un equipo con un proyecto cada una. El progreso que había antes de los modos pasa, una sola vez, al primer proyecto guiado que se crea.
- Para seguir por tu cuenta con el diseño de un reto, **Continuar este diseño como proyecto libre** (en el panel del reto o en Archivo) crea un proyecto de diseño libre con ese diseño; el reto y el progreso siguen en el proyecto guiado.

En **Archivo → Mis proyectos** (o con un clic en el nombre del proyecto, en la cabecera) se buscan, filtran por modo, abren, renombran, duplican, marcan como favoritos, exportan, importan y borran. Cada proyecto muestra su modo y, si es guiado, su progreso (`3/15 retos · 250 pts`) en lugar del número de bloques. El nombre del proyecto es el mismo que se edita en el inspector.

En un proyecto de diseño libre, la pestaña **Versiones** del panel inferior guarda fotos del diseño (bloques, conexiones y configuración):

- **Manuales**: con **Guardar versión** o `Ctrl+S`, con nombre opcional. Quedan fijadas.
- **Automáticas** (se pueden desactivar): al simular, al exportar el diseño, el proyecto o el código, y antes de importar un diseño, cargar una plantilla o restaurar otra versión. No se repiten si el diseño es igual a una de las últimas 10 versiones; mover bloques no cuenta como cambio. De cada proyecto se conservan las 50 más recientes sin fijar.

De cada versión se ve el motivo, la fecha y un resumen (errores, avisos, utilización y bloques), y se puede renombrar, fijar, exportar como diseño `.json`, borrar, **restaurar** (se deshace con `Ctrl+Z`) y **comparar** con el diseño actual o con otra versión: bloques y conexiones agregados, quitados y cambiados con sus propiedades `antes → después`, cambios de configuración, diferencia de métricas, una miniatura del diagrama y el diff del `main.c` generado.

Los proyectos guiados no llevan versiones: el diseño de un reto no se guarda y el progreso se guarda solo. Si el navegador no permite IndexedDB, la app sigue funcionando con los proyectos en memoria y lo avisa. El proyecto exportado es un JSON con formato `rtos-lab-project` (el proyecto con su modo, sus versiones y, si es guiado, su progreso de la Ruta); al importarlo conserva el modo y el progreso. Un diseño suelto exportado con **Exportar diseño** se sigue abriendo igual que antes, como proyecto de diseño libre.

## Simulación real con el emulador

El **emulador** es un simulador aparte (un servidor con un API) que compila firmware real con pico-sdk y FreeRTOS y lo ejecuta en un **Raspberry Pi Pico emulado**, sin navegador, devolviendo la traza del RTOS. RTOS Lab lo usa para responder una pregunta: ¿el firmware real se comporta como dice el análisis?

En la pestaña **Simulación** de un proyecto de diseño libre hay dos motores:

- **Modelo**: el simulador de siempre. Corre en el navegador, sin conexión, y es el motor por omisión.
- **Emulador**: genera el firmware del diseño, lo compila y lo ejecuta en el servidor. Muestra el avance (generar, compilar con su registro, ejecutar), se puede cancelar, y al terminar trae la traza real a la misma línea de tiempo, la salida serie y la tabla **Medido contra calculado**.

El botón de cada motor también elige qué traza se ve, y la línea de tiempo dice cuál es (**Modelo** o **Emulador**). En los proyectos de aprendizaje guiado el emulador no aparece: los retos se califican con el modelo.

### Qué hace

1. **Genera el proyecto del Pico** a partir del diseño: `src/main.c`, `platformio.ini` y un `diagram.json` mínimo, más la petición de corrida (duración y estímulos). El firmware reproduce el modelo temporal del diseño:

   | En el diseño | En el firmware |
   | --- | --- |
   | Tarea periódica | `vTaskDelayUntil` con su periodo y su prioridad; el tiempo de cómputo C se gasta con `em_spin_us`. Todas se liberan a la vez en un origen común (instante crítico) |
   | Tarea por eventos | Espera lo que dice el diagrama: notificación (binaria o contador), cola, semáforo, grupo de eventos o stream/message buffer (junta el nivel de disparo) |
   | Pasos de la tarea | En su orden: cómputo, tomar y soltar cada candado con su tiempo dentro, mensajes (`puts`) y salidas |
   | Mutex o semáforo binario como candado | `xSemaphoreCreateMutex` (con herencia) o semáforo binario que empieza libre |
   | Cola, semáforo, grupo de eventos, stream buffer | El objeto de FreeRTOS con sus parámetros y su nombre, que es el que sale en la traza |
   | ISR | Interrupción de un pin GPIO libre (GP2–GP7, GP10–GP22), con un estímulo por disparo a su interarribo mínimo. Si sus disparos no caben en los 256 estímulos de una corrida, una alarma de hardware del Pico. Difiere como en el diseño (`…FromISR`), con o sin `portYIELD_FROM_ISR` |
   | Timer de software | `xTimerCreate`; su callback corre en la daemon, que toma la prioridad del diseño |
   | Tick del RTOS, periféricos | El tick lo pone el kernel (1 ms). Los periféricos no se emulan: cuenta el tiempo de sus secciones críticas |

2. **Compila y ejecuta** por el API del emulador y **convierte la traza** (`classbots-trace` v1) a la línea de tiempo: el instante 0 es el origen común, y cada tarea, ISR y objeto recupera el nombre del diseño.
3. **Compara lo medido con lo calculado**, por tarea: C declarado contra CPU medida por activación, R calculado contra el mayor R medido, el plazo y una lectura en palabras: *coincide*, *dentro del peor caso*, *supera la cota*, *plazo incumplido* o *pocas activaciones*. La comparación descuenta lo que cuesta medir en el Pico emulado (≈ 1.035 × C + 10 µs por activación, ~35 µs por candado, ~45 µs por señal, ~85 µs por interrupción) y dice la tolerancia que aplicó. Debajo lista lo que la corrida reveló y el análisis no decía: bloqueos más largos que los calculados, herencia de prioridad, señales que se juntaron, plazos incumplidos.

Lo que el Pico no puede expresar no se ejecuta a medias: se explica por qué. Es el caso de los diseños de Zephyr, una tarea que espera a la vez varias fuentes de activación de tipos distintos, periodos que no son múltiplos de 1 ms, más de seis niveles de prioridad, más ISR de las que caben en pines y alarmas, una ISR tan frecuente que la instrumentación saturaría la CPU, o un diseño que no cabe en el heap de 64 KB.

**Archivo → Descargar proyecto para el emulador** guarda en un `.zip` los mismos archivos y la petición de corrida (`corrida.json`).

### Cómo apuntar RTOS Lab a un servidor del emulador

1. Pon en marcha el emulador con compilación real, la corrida del Pico habilitada y el origen de RTOS Lab permitido:

   ```bash
   EMULADOR_RUNNER=docker EMULADOR_CORS_ORIGINS=https://usuario.github.io ./bin/emulador-api
   ```

2. En RTOS Lab, abre **Archivo → Emulador…** (o el indicador **Emulador** junto a **Simular**), escribe la dirección del servidor, por ejemplo `http://127.0.0.1:8080`, y pulsa **Probar conexión**: muestra el ejecutor que usa el servidor y si ofrece la corrida del Pico. La dirección y el **actor** (un identificador aleatorio por navegador, que es el dueño de tus proyectos en el servidor) se guardan en este navegador.
3. En **Simulación**, elige **Emulador** y pulsa **Simular en el emulador**.

El indicador de la cabecera dice **sin configurar**, **conectado** o **sin conexión**. Sin servidor configurado RTOS Lab no hace ninguna llamada a la red.

### HTTPS y CORS

- **Contenido mixto.** Una página servida por HTTPS (GitHub Pages) solo puede llamar a un servidor HTTPS, o a uno local en `http://127.0.0.1` o `http://localhost`. RTOS Lab avisa antes de intentarlo.
- **CORS.** El servidor debe incluir el origen exacto de RTOS Lab (`esquema://anfitrión[:puerto]`, sin ruta) en `EMULADOR_CORS_ORIGINS`. Si el servidor responde pero rechaza el origen, RTOS Lab lo distingue de «sin conexión» y dice qué origen falta.
- **Sin credenciales.** La identidad viaja en la cabecera `X-Actor`. Por eso no se usa SSE (`EventSource` no puede enviarla a otro origen): el registro de la compilación y el avance de la corrida se leen sondeando el API.
- El emulador todavía no tiene autenticación: no lo expongas a Internet sin un proxy de autenticación delante.
- Dentro de un visor incrustado sin salida a la red, el indicador queda en **sin conexión** y el motor **Modelo** sigue funcionando.

### Límites

| Límite | Valor |
| --- | --- |
| Placa y RTOS | Raspberry Pi Pico emulado (un núcleo), FreeRTOS V11.1.0 con la configuración fija del emulador: tick de 1 ms, prioridades 1 a 6, heap de 64 KB |
| Duración de una corrida | La elige RTOS Lab según el diseño (hiperperiodos completos y al menos cinco activaciones de la tarea más lenta, hasta 2 s) o el campo **Duración**; el servidor admite hasta 10 000 ms emulados (`picoMaxMs`) |
| Estímulos | 256 por corrida; las ISR que necesitan más se disparan con una alarma |
| ISR | 19 pines libres y 16 alarmas; cada interrupción trazada cuesta unos 85 µs además de su WCET, así que una ISR más frecuente que unos 5 kHz no se puede reproducir |
| Traza | 200 000 eventos; RTOS Lab acorta la corrida si el diseño produciría más |
| Exactitud | Los tiempos medidos incluyen la instrumentación (≈ +3.5 % y decenas de microsegundos por operación): por eso la comparación aplica una tolerancia |

`scripts/emulador-check.js` recorre las plantillas y los diseños de ejemplo contra un servidor en marcha (no corre en CI, porque necesita la cadena de compilación real).

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `src/core.js` | Núcleo sin interfaz: modelo, reglas de conexión, análisis, simulador, generadores de código y de archivos de configuración, linter de C, parser e importador, ordenamiento del diagrama; para el emulador, el generador del proyecto del Pico, la conversión de la traza real y la comparación de lo medido con lo calculado |
| `src/emulador.js` | Cliente del API del emulador: configuración, estado del servidor, proyecto libre, compilación, corrida y cancelación, con mensajes de error en claro |
| `src/ruta.js` | Niveles, pasos y retos de la Ruta, con sus pruebas y soluciones de referencia |
| `src/store.js` | Proyectos (con su modo y, en los guiados, su progreso de la Ruta) y versiones: almacén sobre IndexedDB con respaldo en memoria |
| `src/head.part.html`, `src/app.part.html` | La interfaz (se concatenan en `dist/index.html`) |
| `tests/` | Pruebas con `node:test` y los diseños de referencia |
| `examples/` | Diseños listos para abrir en la app (botón **Abrir…**) |
| `scripts/build.js` | Arma `dist/` con la app, las tipografías (Inter y JetBrains Mono, licencia OFL) y el subconjunto de Monaco que usa el editor de código |
| `scripts/emulador-check.js` | Contra un servidor del emulador: genera, compila y ejecuta cada plantilla y diseño de ejemplo, y compara lo medido con lo calculado |
| `scripts/fw-check.js` | Genera el firmware FreeRTOS de un diseño (`main.c` y `FreeRTOSConfig.h`), lo compila con el puerto POSIX y lo corre |

## Trabajar en local

Requiere Node 20 o superior.

```bash
npm ci            # instala el editor de código y las tipografías (solo para el build)
npm test          # pruebas del núcleo y de la Ruta
npm run build     # deja la app en dist/
npm run serve     # build + servidor local en http://localhost:8080
```

Para comprobar que el código generado compila y corre en Linux:

```bash
git clone --depth 1 --branch V11.1.0 https://github.com/FreeRTOS/FreeRTOS-Kernel
node scripts/fw-check.js examples/nodo_iot_freertos_mqtt.json --kernel FreeRTOS-Kernel
```

`fw-check` sustituye el hardware por un arnés que dispara cada ISR con su periodo y cuenta los trabajos de cada tarea. Usa el `FreeRTOSConfig.h` que genera la app y solo ajusta lo que exige correr sobre Linux (tamaño de pilas, aserciones y la tarea del arnés). Falla si el código no compila sin avisos (`-Wall -Wextra -Werror`), si salta un `configASSERT` o si el programa no termina.

Para comprobar el camino completo del emulador contra un servidor en marcha:

```bash
node scripts/emulador-check.js --url http://127.0.0.1:8080
```

Por cada diseño admitido muestra, por tarea, C declarado, CPU medida, R calculado, R medido y la lectura. Falla si una compilación falla o da avisos, si el firmware se detiene, si una tarea periódica no corre con su periodo o si una tarea que el análisis da por planificable incumple su plazo en la corrida sin que la comparación lo marque.

## Workflows

| Workflow | Cuándo corre | Qué hace |
| --- | --- | --- |
| `ci.yml` | En cada push a `main` y en cada pull request | Pruebas, build y `fw-check` de los diseños de prueba y de `examples/` contra FreeRTOS-Kernel V11.1.0 |
| `pages.yml` | En cada push a `main` (o a mano) | Pruebas, build y publicación de `dist/` en GitHub Pages |

Para activar la publicación: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Pendiente

- Compilar también el proyecto Zephyr en CI (hoy se verifica a mano con `native_sim` en Zephyr 4.2).
- Conectar el motor de emulación (ESP32-C3 en QEMU) por API para correr los retos sobre el firmware real.
