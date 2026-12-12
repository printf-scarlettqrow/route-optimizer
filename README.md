<p align="center">
  <img src="docs/banner.jpg" alt="UOH Rutas, route-optimizer" width="100%">
</p>

# UOH Rutas

**Español** | [English](README.en.md)

Planifica las rutas de transporte escolar de una comuna y descubre cuántos kilómetros puedes ahorrar. UOH Rutas toma las paradas en el orden en que hoy se recorren, calcula el orden más corto por calles reales y muestra los dos lado a lado, sin borrar nunca el original. Es una app de escritorio para macOS y Windows, hecha por la Universidad de O'Higgins.

<table>
  <tr>
    <th width="33%">Comparar</th>
    <th width="33%">Recorrer</th>
    <th width="33%">Decidir</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/detalle-ruta.jpg" alt="Detalle de una ruta con su mapa, el itinerario y las horas estimadas"></td>
    <td><img src="docs/screenshots/parada-por-parada.jpg" alt="Vista parada por parada con el tramo en el mapa y los datos de la parada"></td>
    <td><img src="docs/screenshots/estrategias.png" alt="Kilómetros de las tres estrategias para dos colegios"></td>
  </tr>
  <tr>
    <td>Orden ingresado y orden optimizado, con el ahorro en km y la hora estimada en cada parada.</td>
    <td>Cada tramo en el mapa, con quién sube, quién baja y cuántos van a bordo.</td>
    <td>Con dos colegios, compara tres estrategias y elige la más corta.</td>
  </tr>
</table>

## Qué hace

- **Optimiza rutas** con uno o dos colegios, por calles reales (OSRM y Google OR-Tools).
- **Tres estrategias para dos colegios:** colegios al final, orden flexible o un colegio y luego el otro.
- **Horarios por parada,** calculados para llegar a cada colegio a su hora de entrada.
- **Parada por parada:** el recorrido tramo a tramo, con estudiantes a bordo y gráfico de ocupación.
- **Excel de ida y vuelta:** reporte para compartir y planilla para editar o crear rutas, con revisión antes de guardar y botón para deshacer.
- **Catálogo de paradas y colegios** con mapa, avisos de puntos repetidos a menos de 50 m y reemplazo de paradas.
- **Tus datos seguros:** versiones anteriores de cada ruta, respaldos desde la app y mapas que funcionan sin internet.

## Descarga

Los instaladores se arman en GitHub Actions: abre la última ejecución exitosa de **Build desktop installers** y descarga `uoh-rutas-mac` o `uoh-rutas-win`.

| Sistema | Archivo | Primera vez |
|---|---|---|
| macOS (chip Apple) | `UOH Rutas-1.0.0-arm64.dmg` | Clic derecho sobre la app, **Abrir** |
| Windows (64 bits) | `UOH Rutas Setup 1.0.0.exe` | **Más información**, luego **Ejecutar de todas formas** |

Las advertencias aparecen porque la app aún no está firmada. Trae datos de ejemplo ficticios, las rutas R-001 a R-010.

## Documentación

- [Manual de uso](docs/MANUAL.md): cada pantalla paso a paso, dónde quedan los datos y cómo funcionan los respaldos.

## Para desarrollar

Necesitas Python 3.10 o superior y Node.js 20.19 o superior.

```sh
# Backend: API en http://127.0.0.1:8000
python3 -m venv .venv && source .venv/bin/activate
python -m pip install -r backend/requirements.txt
python -m backend.app

# Frontend, en otra terminal: http://127.0.0.1:5173
cd frontend && npm ci && npm run dev
```

<details>
<summary>Pruebas, instaladores y variables de entorno</summary>

**Pruebas**

```sh
python -m pip install pytest && python -m pytest backend/tests -q
cd frontend && npm run test:unit && npx tsc --noEmit -p . && npm run format:check && npm run build
```

**Instaladores**

- GitHub Actions arma el `.dmg` y el `.exe` cuando cambia el código, o a mano desde **Actions → Build desktop installers → Run workflow**.
- En un Mac: `python -m pip install -r packaging/requirements.txt`, `brew install expat`, `npm ci` y `npm run dist:mac`.
- En Windows: `npm run dist:win`.

**Variables de entorno**

| Variable | Uso |
|---|---|
| `UOH_DB_PATH` | Base SQLite a usar (por defecto `backend/data/rutas.db`) |
| `UOH_SOURCE_DATA_DIR` | Carpeta con `informacion.json` y `rutas.xlsx` de origen |
| `UOH_OSRM_URL` | Servidor OSRM (por defecto `https://router.project-osrm.org`) |
| `UOH_FRONTEND_DIST` | Frontend construido que sirve Flask en la app de escritorio |
| `UOH_PORT` | Puerto del backend empaquetado |

</details>

## Créditos

Hecho por la **Universidad de O'Higgins**.

- Mapas: © [colaboradores de OpenStreetMap](https://www.openstreetmap.org/copyright), datos bajo ODbL.
- Distancias por calle: [OSRM](https://project-osrm.org/). Optimización: [Google OR-Tools](https://developers.google.com/optimization).
- Construido con Flask, React, Leaflet, ECharts, Electron y la tipografía [Figtree](https://github.com/erikdkennedy/figtree).

El detalle de cada componente y su licencia está en [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md), con los textos completos en [`licencias/`](licencias/).

## Licencia

Copyright © 2026 Universidad de O'Higgins. Todos los derechos reservados. Usar, copiar o distribuir este software requiere autorización escrita de la Universidad: ver [`LICENSE`](LICENSE).
