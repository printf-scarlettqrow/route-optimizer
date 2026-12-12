# Licencias de terceros

UOH Rutas es propiedad de la Universidad de O'Higgins, con todos los derechos reservados (ver [`LICENSE`](LICENSE)). La app usa software, datos y servicios de terceros, que mantienen sus propias licencias. Este archivo resume cada componente y su licencia. Los textos completos están en la carpeta [`licencias/`](licencias/), que también se incluye dentro de los instaladores.

## Aplicación de escritorio

| Componente | Versión | Licencia | Para qué se usa |
|---|---|---|---|
| [Electron](https://www.electronjs.org/) | 44.8.0 | MIT | Ventana de la app de escritorio |
| Chromium (incluido en Electron) | — | Varias (BSD, MIT, LGPL, entre otras) | Motor que muestra la interfaz |
| [electron-builder](https://www.electron.build/) | 26.15.3 | MIT | Arma los instaladores `.dmg` y `.exe` (no viaja dentro de la app) |
| [PyInstaller](https://pyinstaller.org/) | 6.22.3 | GPL-2.0 o posterior, con excepción para distribuir programas | Empaqueta el backend; su cargador va dentro de la app |

Textos: [`licencias/LICENSE.electron.txt`](licencias/LICENSE.electron.txt) y [`licencias/LICENSES.chromium.html`](licencias/LICENSES.chromium.html). La excepción de PyInstaller permite distribuir el programa empaquetado bajo cualquier licencia.

## Backend (Python)

| Componente | Licencia | Para qué se usa |
|---|---|---|
| [Python](https://www.python.org/) | PSF-2.0 | Lenguaje del backend (va dentro del instalador) |
| [Flask](https://flask.palletsprojects.com/) (con Werkzeug, Jinja2, MarkupSafe, click, itsdangerous, blinker) | BSD-3-Clause / MIT | API local |
| [Waitress](https://docs.pylonsproject.org/projects/waitress/) | ZPL-2.1 | Servidor web local de la app instalada |
| [OR-Tools](https://developers.google.com/optimization) (con protobuf, absl-py, immutabledict) | Apache-2.0 / BSD-3-Clause / MIT | Cálculo del orden óptimo de paradas |
| [openpyxl](https://openpyxl.readthedocs.io/) (con et_xmlfile) | MIT | Lee y escribe los archivos Excel |
| [pandas](https://pandas.pydata.org/) y [NumPy](https://numpy.org/) (con python-dateutil, tzdata) | BSD-3-Clause y otras permisivas | Lectura de los datos de origen |
| SQLite (incluido en Python) | Dominio público | Base de datos local |

La lista completa, con versiones y textos, está en [`licencias/python.md`](licencias/python.md) y [`licencias/python-psf.txt`](licencias/python-psf.txt).

## Frontend (interfaz)

| Componente | Versión | Licencia | Para qué se usa |
|---|---|---|---|
| [React](https://react.dev/) y React DOM | 19.3.0 | MIT | Interfaz |
| [React Router](https://reactrouter.com/) | 7.18.4 | MIT | Navegación entre páginas |
| [Leaflet](https://leafletjs.com/) | 1.9.4 | BSD-2-Clause | Mapas |
| [React Leaflet](https://react-leaflet.js.org/) | 5.0.0 | Hippocratic License 2.1 | Mapas en React |
| [Apache ECharts](https://echarts.apache.org/) y echarts-for-react | 6.1.0 / 3.0.6 | Apache-2.0 / MIT | Gráficos |
| [Lucide](https://lucide.dev/) | 1.52.0 | ISC | Íconos |
| [Base UI](https://base-ui.com/) | 1.8.0 | MIT | Diálogos, menús y controles |
| [cmdk](https://cmdk.paco.me/) | 1.1.1 | MIT | Buscador de paradas y colegios |
| [driver.js](https://driverjs.com/) | 1.10.2 | MIT | Guías de ayuda paso a paso |
| [Tailwind CSS](https://tailwindcss.com/) | 3.4.19 | MIT | Estilos base |
| [Vite](https://vite.dev/) | 8.3.2 | MIT | Construcción del frontend (no viaja dentro de la app) |

La lista completa de las dependencias de producción, incluidas las indirectas, está en [`licencias/frontend.txt`](licencias/frontend.txt).

**React Leaflet** usa la Hippocratic License 2.1, que permite usar y distribuir el software con condiciones éticas (por ejemplo, respetar los derechos humanos). No es una licencia OSI. Conviene que la UOH la revise antes de distribuir la app fuera de la universidad.

## Tipografía

| Componente | Licencia | Texto |
|---|---|---|
| [Figtree](https://github.com/erikdkennedy/figtree), vía @fontsource/figtree 5.3.1 | SIL Open Font License 1.1 | [`licencias/OFL-1.1-Figtree.txt`](licencias/OFL-1.1-Figtree.txt) |

## Datos y servicios en línea

| Servicio | Condiciones | Para qué se usa |
|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright) (datos del mapa) | Datos bajo ODbL 1.0; se muestra la atribución «© OpenStreetMap contributors» en cada mapa | Fondo de los mapas |
| [Teselas de openstreetmap.org](https://operations.osmfoundation.org/policies/tiles/) | Política de uso de teselas de la OSM Foundation | Imágenes del mapa |
| [Servidor de demostración de OSRM](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server) (`router.project-osrm.org`) | Uso razonable, sin garantía ni uso intensivo | Distancias por calle y trazado de rutas |

Texto de la ODbL: [`licencias/ODbL-1.0.txt`](licencias/ODbL-1.0.txt). Para un uso intensivo o institucional conviene un servidor OSRM propio, configurable con la variable `UOH_OSRM_URL`, y un proveedor de teselas con acuerdo de uso.

## Datos incluidos

Las rutas, paradas y colegios de ejemplo en `backend/data/` son ficticios: se generaron para demostración y no corresponden a datos reales.
