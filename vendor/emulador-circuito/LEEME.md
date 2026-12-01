# El circuito del emulador (archivos de terceros)

Estos archivos salen del repositorio del emulador (`embedded_sim`) y **no se editan a mano**:

| Archivo | Qué es | Cuándo se carga |
|---|---|---|
| `emulador-circuito.js` | El editor de circuitos del emulador como paquete embebible (global `EmuladorCircuito`) | Solo al abrir la vista **Circuito** por primera vez |
| `emulador-circuito-logica.js` | La lógica pura sin DOM (UMD, global `EmuladorCircuitoLogica`): catálogo, redes y `derivePinMap` | Al arrancar (≈ 81 KB): el mapa de pines alimenta los problemas aunque la vista no esté abierta; también lo usan las pruebas en Node |
| `version.json` | Versión, commit, fecha y `sha256` de los dos archivos | — |

Versión incluida: **0.1.0+79bae92** (ver `version.json`), de la rama `nordic-visual` del emulador, que sale de
`circuito-embebible` (PR #2) con los cambios del Nordic nRF52840 DK todavía sin confirmar: por eso termina en `.dirty`.
Al confirmarlos allá, reconstruir y volver a copiar (sección «Actualizar») para que la versión nombre su commit.

Incluye las opciones de presentación `toolbar`, `zoomControls`, `hints`, `wireColors`, `fitInsets` y `setOptions`, y en la
lógica `partGeometry`, `pinPoint`, `partBox`, `routeFromPoints` y `wireRoles`. Desde esta versión:

- la placa **Nordic nRF52840 DK** (`nrf52840dk`, pieza `board-nrf52840dk`, id `nrf`), **solo visual** (`emulated: false`,
  `visualOnly: "emulación con Renode pendiente"`): su dibujo, sus 48 GPIO con el nombre de Nordic (`P0.13`, `P1.07`), LED1–LED4
  y BUTTON1–BUTTON4 como parte del mapa de pines, y el pinctrl del devicetree de Zephyr (`pinMap.pinctrl`, hechos
  `pinctrl-overlay` y `pinctrl-enable`) que RTOS Lab usa para generar `app.overlay`;
- la pieza `chip-bme280` (sensor I2C, solo visual) y `zephyr: { compatible, node }` en las piezas I2C del catálogo;
- `setDiagram(d, { board })` y `emptyDiagram("nrf52840dk")`.

El emulador sigue corriendo solo la Raspberry Pi Pico: con el DK, RTOS Lab desactiva el motor «Emulador».

## Actualizar

```bash
cd ../embedded_sim/frontend && npm install && npm run build:embed   # en un árbol limpio: la versión no debe terminar en .dirty
cp ../embed/dist/emulador-circuito.js ../embed/dist/emulador-circuito-logica.js ../embed/dist/version.json \
   ../../rtos-lab/vendor/emulador-circuito/
cd ../../rtos-lab && npm test && npm run build                       # y node /ruta/a/audit/k1.js
```

Lee los cambios de `docs/circuito-embebible.md` antes de actualizar: mientras la versión sea `0.x`, un cambio
incompatible sube el segundo número. `scripts/build.js` copia los dos archivos a `dist/`.
