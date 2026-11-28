# RTOS Lab

**RTOS Lab** es un editor web para diseñar firmware con **FreeRTOS** o **Zephyr** a partir de bloques: interrupciones, tareas, colas, semáforos, mutex, grupos de eventos, stream buffers, temporizadores y periféricos. La app trabaja sobre el mismo diseño para:

- **Analizar** el peor tiempo de respuesta de cada tarea (bloqueo, herencia de prioridad, ráfagas, jitter del tick) y la latencia de extremo a extremo de las cadenas ISR → tarea.
- **Simular** la ejecución y mostrar la traza en una línea de tiempo.
- **Generar** el código C para FreeRTOS o Zephyr, e importar código existente al diagrama.
- **Practicar** con la **Ruta**: 33 pasos en 7 niveles, desde las ISR de hardware hasta portar a Zephyr, con 15 retos jugables que se califican con pruebas de análisis y de simulación.

Todo corre en el navegador: no hay servidor.

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `src/core.js` | Núcleo sin interfaz: modelo, reglas de conexión, análisis, simulador, generadores de código, parser e importador, ordenamiento del diagrama |
| `src/ruta.js` | Niveles, pasos y retos de la Ruta, con sus pruebas y soluciones de referencia |
| `src/head.part.html`, `src/app.part.html` | La interfaz (se concatenan en `dist/index.html`) |
| `tests/` | Pruebas con `node:test` y los diseños de referencia |
| `examples/` | Diseños listos para abrir en la app (botón **Abrir…**) |
| `scripts/build.js` | Arma `dist/` con la app y el subconjunto de Monaco que usa el editor de código |
| `scripts/fw-check.js` | Genera el firmware FreeRTOS de un diseño, lo compila con el puerto POSIX y lo corre |

## Trabajar en local

Requiere Node 20 o superior.

```bash
npm ci            # instala monaco-editor (solo para el build)
npm test          # pruebas del núcleo y de la Ruta
npm run build     # deja la app en dist/
npm run serve     # build + servidor local en http://localhost:8080
```

Para comprobar que el código generado compila y corre en Linux:

```bash
git clone --depth 1 --branch V11.1.0 https://github.com/FreeRTOS/FreeRTOS-Kernel
node scripts/fw-check.js examples/nodo_iot_freertos_mqtt.json --kernel FreeRTOS-Kernel
```

`fw-check` sustituye el hardware por un arnés que dispara cada ISR con su periodo y cuenta los trabajos de cada tarea. Falla si el código no compila sin avisos (`-Wall -Wextra -Werror`), si salta un `configASSERT` o si el programa no termina.

## Workflows

| Workflow | Cuándo corre | Qué hace |
| --- | --- | --- |
| `ci.yml` | En cada push a `main` y en cada pull request | Pruebas, build y `fw-check` de los diseños de prueba y de `examples/` contra FreeRTOS-Kernel V11.1.0 |
| `pages.yml` | En cada push a `main` (o a mano) | Pruebas, build y publicación de `dist/` en GitHub Pages |

Para activar la publicación: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Pendiente

- Compilar también el código Zephyr en CI (hoy se verifica a mano con `native_sim`).
- Conectar el motor de emulación (ESP32-C3 en QEMU) por API para correr los retos sobre el firmware real.
