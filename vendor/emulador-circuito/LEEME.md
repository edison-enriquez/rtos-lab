# El circuito del emulador (archivos de terceros)

Estos archivos salen del repositorio del emulador (`embedded_sim`) y **no se editan a mano**:

| Archivo | Qué es | Cuándo se carga |
|---|---|---|
| `emulador-circuito.js` | El editor de circuitos del emulador como paquete embebible (global `EmuladorCircuito`) | Solo al abrir la vista **Circuito** por primera vez |
| `emulador-circuito-logica.js` | La lógica pura sin DOM (UMD, global `EmuladorCircuitoLogica`): catálogo, redes y `derivePinMap` | Al arrancar (≈ 54 KB): el mapa de pines alimenta los problemas aunque la vista no esté abierta; también lo usan las pruebas en Node |
| `version.json` | Versión, commit, fecha y `sha256` de los dos archivos | — |

Versión incluida: **0.1.0+1f7d808** (ver `version.json`). Licencia MIT; incluye @wokwi/elements (MIT),
lit (BSD-3-Clause) y React (MIT): la primera línea de cada archivo lo dice y los avisos completos están en
`THIRD_PARTY.md` del repositorio del emulador. La interfaz está documentada en
`docs/circuito-embebible.md` de ese repositorio.

## Actualizar

```bash
cd ../embedded_sim/frontend && npm install && npm run build:embed   # en un árbol limpio: la versión no debe terminar en .dirty
cp ../embed/dist/emulador-circuito.js ../embed/dist/emulador-circuito-logica.js ../embed/dist/version.json \
   ../../rtos-lab/vendor/emulador-circuito/
cd ../../rtos-lab && npm test && npm run build                       # y node /ruta/a/audit/k1.js
```

Lee los cambios de `docs/circuito-embebible.md` antes de actualizar: mientras la versión sea `0.x`, un cambio
incompatible sube el segundo número. `scripts/build.js` copia los dos archivos a `dist/`.
