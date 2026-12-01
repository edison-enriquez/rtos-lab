# El circuito del emulador (archivos de terceros)

Estos archivos salen del repositorio del emulador (`embedded_sim`) y **no se editan a mano**:

| Archivo | Qué es | Cuándo se carga |
|---|---|---|
| `emulador-circuito.js` | El editor de circuitos del emulador como paquete embebible (global `EmuladorCircuito`) | Solo al abrir la vista **Circuito** por primera vez |
| `emulador-circuito-logica.js` | La lógica pura sin DOM (UMD, global `EmuladorCircuitoLogica`): catálogo, redes y `derivePinMap` | Al arrancar (≈ 105 KB): el mapa de pines alimenta los problemas aunque la vista no esté abierta; también lo usan las pruebas en Node |
| `emulador-traza.js` | Grabaciones de SEGGER SystemView (.SVDat) y su análisis, sin DOM (UMD, global `EmuladorTraza`): lo usa el visor de trazas (`src/visor.js`) para las tres fuentes | Al arrancar (≈ 50 KB); también en las pruebas en Node |
| `version.json` | Versión, commit, fecha y `sha256` de los tres archivos | — |

Versión incluida: **0.1.0+b419841** (ver `version.json`), de la rama `svdat-visor` del emulador: el commit 5645942 más la traza de
SystemView (`frontend/src/sysview/`, `emulador-traza.js`) todavía sin confirmar. Los dos archivos del circuito no cambian de contenido, solo
la versión que llevan dentro. Al confirmar allá, reconstruir y volver a copiar (sección «Actualizar»).

Antes: de la rama `nordic-visual` del emulador, que sale de
`circuito-embebible` (PR #2) con los cambios de las placas del nRF54L15 todavía sin confirmar: por eso termina en `.dirty`.
Al confirmarlos allá, reconstruir y volver a copiar (sección «Actualizar») para que la versión nombre su commit.

Incluye las opciones de presentación `toolbar`, `zoomControls`, `hints`, `wireColors`, `fitInsets` y `setOptions`, y en la
lógica `partGeometry`, `pinPoint`, `partBox`, `routeFromPoints` y `wireRoles`. Desde esta versión:

- la placa **Nordic nRF52840 DK** (`nrf52840dk`, pieza `board-nrf52840dk`, id `nrf`), **solo visual** (`emulated: false`,
  `visualOnly: "emulación con Renode pendiente"`): su dibujo, sus 48 GPIO con el nombre de Nordic (`P0.13`, `P1.07`), LED1–LED4
  y BUTTON1–BUTTON4 como parte del mapa de pines, y el pinctrl del devicetree de Zephyr (`pinMap.pinctrl`, hechos
  `pinctrl-overlay` y `pinctrl-enable`) que RTOS Lab usa para generar `app.overlay`;
- la pieza `chip-bme280` (sensor I2C, solo visual) y `zephyr: { compatible, node }` en las piezas I2C del catálogo;
- `setDiagram(d, { board })` y `emptyDiagram("nrf52840dk")`;
- las placas del nRF54L15, también **solo visuales** (`visualOnly: "emulación del nRF54L15 pendiente"`): el **MakerDiary nRF54L15
  Connect Kit** (`nrf54l15_connectkit`, pieza `board-nrf54l15-connectkit`, id `ck`; pines del BSP de MakerDiary) y la **Seeed
  Studio XIAO nRF54L15** (`xiao_nrf54l15`, pieza `board-xiao-nrf54l15`, id `xiao`; pines de Zephyr `boards/seeed/xiao_nrf54l15`),
  con las reglas de pinctrl por dominios del nRF54L15 (avisos `pinctrl-invalid` y `pinctrl-clock-pin`, `ports` y `shares` en
  los controladores) y `gpioOfPin("P2.00")` = 64.

El emulador sigue corriendo solo la Raspberry Pi Pico: con las placas Nordic, RTOS Lab desactiva el motor «Emulador».

## Actualizar

```bash
cd ../embedded_sim/frontend && npm install && npm run build:embed   # en un árbol limpio: la versión no debe terminar en .dirty
cp ../embed/dist/emulador-circuito.js ../embed/dist/emulador-circuito-logica.js ../embed/dist/emulador-traza.js ../embed/dist/version.json \
   ../../rtos-lab/vendor/emulador-circuito/
cd ../../rtos-lab && npm test && npm run build                       # y node /ruta/a/audit/k1.js
```

Lee los cambios de `docs/circuito-embebible.md` antes de actualizar: mientras la versión sea `0.x`, un cambio
incompatible sube el segundo número. `scripts/build.js` copia los tres archivos a `dist/`.
