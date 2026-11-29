# RTOS Lab

**RTOS Lab** es un editor web para diseñar firmware con **FreeRTOS** o **Zephyr** a partir de bloques: interrupciones, tareas, colas, semáforos, mutex, grupos de eventos, stream buffers, temporizadores y periféricos. La app trabaja sobre el mismo diseño para:

- **Analizar** el peor tiempo de respuesta de cada tarea (bloqueo, herencia de prioridad, ráfagas, jitter del tick) y la latencia de extremo a extremo de las cadenas ISR → tarea.
- **Simular** la ejecución y mostrar la traza en una línea de tiempo.
- **Generar** el proyecto completo: `main.c` y `FreeRTOSConfig.h` para FreeRTOS, o `src/main.c`, `prj.conf` y `CMakeLists.txt` para Zephyr. También importa código existente al diagrama.
- **Revisar** el código con un linter de RTOS: API bloqueante dentro de una ISR, `FromISR` dentro de una tarea, mutex sin soltar, tareas que retornan, bloqueos en secciones críticas.
- **Exportar** el proyecto en `.zip` y el diagrama en SVG o PNG.
- **Practicar** con la **Ruta**, en un proyecto de aprendizaje guiado: 33 pasos en 7 niveles, desde las ISR de hardware hasta portar a Zephyr, con 15 retos jugables que se califican con pruebas de análisis y de simulación.

Todo corre en el navegador: no hay servidor.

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

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `src/core.js` | Núcleo sin interfaz: modelo, reglas de conexión, análisis, simulador, generadores de código y de archivos de configuración, linter de C, parser e importador, ordenamiento del diagrama |
| `src/ruta.js` | Niveles, pasos y retos de la Ruta, con sus pruebas y soluciones de referencia |
| `src/store.js` | Proyectos (con su modo y, en los guiados, su progreso de la Ruta) y versiones: almacén sobre IndexedDB con respaldo en memoria |
| `src/head.part.html`, `src/app.part.html` | La interfaz (se concatenan en `dist/index.html`) |
| `tests/` | Pruebas con `node:test` y los diseños de referencia |
| `examples/` | Diseños listos para abrir en la app (botón **Abrir…**) |
| `scripts/build.js` | Arma `dist/` con la app, las tipografías (Inter y JetBrains Mono, licencia OFL) y el subconjunto de Monaco que usa el editor de código |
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

## Workflows

| Workflow | Cuándo corre | Qué hace |
| --- | --- | --- |
| `ci.yml` | En cada push a `main` y en cada pull request | Pruebas, build y `fw-check` de los diseños de prueba y de `examples/` contra FreeRTOS-Kernel V11.1.0 |
| `pages.yml` | En cada push a `main` (o a mano) | Pruebas, build y publicación de `dist/` en GitHub Pages |

Para activar la publicación: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Pendiente

- Compilar también el proyecto Zephyr en CI (hoy se verifica a mano con `native_sim` en Zephyr 4.2).
- Conectar el motor de emulación (ESP32-C3 en QEMU) por API para correr los retos sobre el firmware real.
