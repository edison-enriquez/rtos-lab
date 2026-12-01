# El circuito del emulador (archivos de terceros)

Estos archivos salen del repositorio del emulador (`embedded_sim`) y **no se editan a mano**:

| Archivo | Qué es | Cuándo se carga |
|---|---|---|
| `emulador-circuito.js` | El editor de circuitos del emulador como paquete embebible (global `EmuladorCircuito`) | Solo al abrir la vista **Circuito** por primera vez |
| `emulador-circuito-logica.js` | La lógica pura sin DOM (UMD, global `EmuladorCircuitoLogica`): catálogo, redes y `derivePinMap` | Al arrancar (≈ 59 KB): el mapa de pines alimenta los problemas aunque la vista no esté abierta; también lo usan las pruebas en Node |
| `version.json` | Versión, commit, fecha y `sha256` de los dos archivos | — |

Versión incluida: **0.1.0+f6c6251** (ver `version.json`), de la rama `circuito-embebible` del emulador (PR #2). Incluye las opciones de presentación `toolbar`, `zoomControls`, `hints`, `wireColors`, `fitInsets` y `setOptions`, y en la lógica `partGeometry`, `pinPoint`, `partBox`, `routeFromPoints` y `wireRoles`.

## Actualizar

```bash
cd ../embedded_sim/frontend && npm install && npm run build:embed   # en un árbol limpio: la versión no debe terminar en .dirty
cp ../embed/dist/emulador-circuito.js ../embed/dist/emulador-circuito-logica.js ../embed/dist/version.json \
   ../../rtos-lab/vendor/emulador-circuito/
cd ../../rtos-lab && npm test && npm run build                       # y node /ruta/a/audit/k1.js
```

Lee los cambios de `docs/circuito-embebible.md` antes de actualizar: mientras la versión sea `0.x`, un cambio
incompatible sube el segundo número. `scripts/build.js` copia los dos archivos a `dist/`.
