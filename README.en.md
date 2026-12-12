<p align="center">
  <img src="docs/banner.jpg" alt="UOH Rutas, route-optimizer" width="100%">
</p>

# UOH Rutas

[Español](README.md) | **English**

Plan a commune's school bus routes and see how many kilometres you can save. UOH Rutas takes the stops in the order they are driven today, finds the shortest order along real roads and shows both side by side, never overwriting the original. It is a desktop app for macOS and Windows, made by Universidad de O'Higgins. The app itself is in Spanish.

<table>
  <tr>
    <th width="33%">Compare</th>
    <th width="33%">Follow</th>
    <th width="33%">Decide</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/detalle-ruta.jpg" alt="Route detail with its map, itinerary and estimated times"></td>
    <td><img src="docs/screenshots/parada-por-parada.jpg" alt="Stop-by-stop view with the leg on the map and the stop's details"></td>
    <td><img src="docs/screenshots/estrategias.png" alt="Kilometres of the three two-school strategies"></td>
  </tr>
  <tr>
    <td>Entered order and optimized order, with the kilometres saved and the estimated time at every stop.</td>
    <td>Each leg on the map, with who boards, who gets off and how many are on board.</td>
    <td>With two schools, compare three strategies and pick the shortest.</td>
  </tr>
</table>

## Features

- **Route optimization** for one or two schools, along real roads (OSRM and Google OR-Tools).
- **Three two-school strategies:** schools last, flexible order, or one school after the other.
- **Times at every stop,** worked out so the bus reaches each school by its entry time.
- **Stop by stop:** the route leg by leg, with students on board and an occupancy chart.
- **Excel both ways:** a report to share and a spreadsheet to edit or create routes, reviewed before saving and with an undo button.
- **Stop and school catalog** with a map, warnings for points less than 50 m apart and stop replacement.
- **Safe data:** earlier versions of every route, backups from the app and maps that work offline.

## Download

The installers are built by GitHub Actions: open the latest successful **Build desktop installers** run and download `uoh-rutas-mac` or `uoh-rutas-win`.

| System | File | First launch |
|---|---|---|
| macOS (Apple silicon) | `UOH Rutas-1.0.0-arm64.dmg` | Right-click the app, **Open** |
| Windows (64-bit) | `UOH Rutas Setup 1.0.0.exe` | **More info**, then **Run anyway** |

The warnings appear because the app is not signed yet. It ships with fictitious sample data, routes R-001 to R-010.

## Documentation

- [User manual](docs/MANUAL.md) (Spanish): every screen step by step, where data is stored and how backups work.

## Development

You need Python 3.10+ and Node.js 20.19+.

```sh
# Backend: API at http://127.0.0.1:8000
python3 -m venv .venv && source .venv/bin/activate
python -m pip install -r backend/requirements.txt
python -m backend.app

# Frontend, in another terminal: http://127.0.0.1:5173
cd frontend && npm ci && npm run dev
```

<details>
<summary>Tests, installers and environment variables</summary>

**Tests**

```sh
python -m pip install pytest && python -m pytest backend/tests -q
cd frontend && npm run test:unit && npx tsc --noEmit -p . && npm run format:check && npm run build
```

**Installers**

- GitHub Actions builds the `.dmg` and `.exe` when the code changes, or on demand from **Actions → Build desktop installers → Run workflow**.
- On a Mac: `python -m pip install -r packaging/requirements.txt`, `brew install expat`, `npm ci` and `npm run dist:mac`.
- On Windows: `npm run dist:win`.

**Environment variables**

| Variable | Purpose |
|---|---|
| `UOH_DB_PATH` | SQLite database to use (default `backend/data/rutas.db`) |
| `UOH_SOURCE_DATA_DIR` | Folder with the source `informacion.json` and `rutas.xlsx` |
| `UOH_OSRM_URL` | OSRM server (default `https://router.project-osrm.org`) |
| `UOH_FRONTEND_DIST` | Built frontend served by Flask in the desktop app |
| `UOH_PORT` | Port of the packaged backend |

</details>

## Credits

Made by **Universidad de O'Higgins**.

- Maps: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), data under the ODbL.
- Road distances: [OSRM](https://project-osrm.org/). Optimization: [Google OR-Tools](https://developers.google.com/optimization).
- Built with Flask, React, Leaflet, ECharts, Electron and the [Figtree](https://github.com/erikdkennedy/figtree) typeface.

Every component and its licence is listed in [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md), with the full texts in [`licencias/`](licencias/).

## License

Copyright © 2026 Universidad de O'Higgins. All rights reserved. Using, copying or distributing this software requires written permission from the University: see [`LICENSE`](LICENSE).
