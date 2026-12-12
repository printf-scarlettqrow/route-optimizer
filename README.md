# UOH Rutas

Aplicación de escritorio de la Universidad de O'Higgins (UOH) para planificar rutas de transporte escolar. Compara el orden en que se ingresaron las paradas de cada ruta con el orden más corto que calcula la app, y muestra cuántos kilómetros se ahorran. El orden ingresado nunca se borra: la ruta optimizada queda guardada al lado, para comparar.

- [Instalación](#instalación)
- [Manual de uso](#manual-de-uso)
- [Datos y respaldos](#datos-y-respaldos)
- [Para desarrollar](#para-desarrollar)
- [Licencias](#licencias)

## Instalación

Descarga el instalador desde la pestaña **Actions** del repositorio: entra a la última ejecución exitosa de «Build desktop installers» y, en **Artifacts**, descarga `uoh-rutas-mac` o `uoh-rutas-win`.

### macOS (chip Apple: M1, M2, M3…)

1. Abre `UOH Rutas-1.0.0-arm64.dmg` y arrastra **UOH Rutas** a **Aplicaciones**.
2. La primera vez, haz clic derecho sobre la app, elige **Abrir** y confirma con **Abrir**. Es necesario porque la app aún no está firmada con un certificado de Apple.

### Windows (64 bits)

1. Ejecuta `UOH Rutas Setup 1.0.0.exe` y sigue los pasos. Puedes elegir la carpeta de instalación.
2. Si aparece «Windows protegió su PC», pulsa **Más información** y luego **Ejecutar de todas formas**.

La app trae datos de ejemplo ficticios (rutas R-001 a R-010). Para calcular rutas necesita internet. Los mapas de los lugares que ya se vieron quedan guardados y se ven sin conexión; las rutas guardadas también.

## Manual de uso

El menú de la izquierda tiene **Inicio**, **Rutas**, **Establecimientos**, **Paradas**, **Exportar**, **Importaciones** y **Respaldos**. Abajo está el **Centro de ayuda**, con respuestas a las dudas más comunes. El ícono **?** junto a cada título abre una guía paso a paso de esa pantalla. Pulsar una sección del menú estando dentro de ella vuelve a su inicio, por ejemplo de una ruta a la lista de rutas.

### Inicio

Resume todas las rutas: la distancia ahorrada, los km según el orden ingresado y los km optimizados, cuántas rutas, establecimientos, paradas y estudiantes hay, y la distribución por comuna. Al elegir una comuna aparece su detalle.

### Rutas

La lista muestra una tarjeta por ruta, con pestañas por comuna y un buscador por código, comuna o parada.

**Crear una ruta.** Pulsa **Crear ruta**. Arriba eliges la comuna; si no está, usa «Agregar comuna…». El código (R-011, R-012…) se asigna solo. Luego completas cuatro pasos:

1. **Colegios:** uno o dos colegios de destino. Puedes marcar si la ruta permite dos vueltas o requiere auxiliar; son datos informativos y no cambian el cálculo.
2. **Estudiantes:** «Totales por nivel» (cuántos lleva la ruta) o «Por parada» (cuántos suben en cada parada).
3. **Paradas:** búscalas en el catálogo, haz clic en el mapa para crear una nueva o impórtalas desde un Excel con «Importar paradas desde Excel». En rutas con dos colegios, indicas a cuál va cada parada.
4. **Ruta:** la app calcula el orden más corto y lo muestra en el mapa con los km. Con dos colegios compara tres estrategias y propone la más corta:
   - **Colegios al final:** recoge a todos y deja los dos colegios al final.
   - **Orden flexible:** puede pasar por un colegio a mitad de camino si eso acorta el recorrido.
   - **Un colegio y luego el otro:** lleva primero a los estudiantes de un colegio y después a los del otro, partiendo por el que más convenga.

   Puedes elegir otra estrategia haciendo clic en su barra. Revisa el resultado y guarda.

Si cierras a mitad de camino, el borrador queda guardado: en Rutas aparece «Continuar borrador».

**Ver una ruta.** Haz clic en su tarjeta. Arriba están la distancia optimizada, la del orden ingresado, el ahorro y los estudiantes; en rutas de dos colegios también la estrategia usada. Debajo hay tres pestañas:

- **Mapa e itinerario:** el recorrido en el mapa y la lista de paradas, con la hora estimada de paso por cada una. El selector cambia entre el orden optimizado y el ingresado. «Google Maps» abre el recorrido en Google Maps.
- **Estudiantes:** por nivel y por colegio. En rutas «Por parada», el gráfico **Estudiantes a bordo** muestra cuántos van en el bus en cada parada y cuántos bajan en cada colegio, en el orden elegido en el mapa.
- **Comparación:** en rutas de dos colegios, los km de las tres estrategias junto al orden ingresado, con la estrategia en uso destacada. Debajo, la ruta frente a las demás de su comuna. R-004 es un buen ejemplo: 28,9 km con colegios al final, 27,7 km con un colegio y luego el otro, y 23 km con orden flexible.

**Horarios.** Las horas se calculan para llegar a cada colegio a su hora de entrada de lunes a jueves, suponiendo 30 km/h de promedio y 1 minuto detenido en cada parada. Si un colegio queda con tiempo de sobra, su fila dice cuántos minutos antes llega. Son estimaciones para planificar, no horas exactas.

**Ver parada por parada.** En «Mapa e itinerario», pulsa **Ver parada por parada**. El mapa se acerca a cada tramo y un panel muestra la parada, la hora estimada, a qué colegio van sus estudiantes, los km del tramo y los acumulados. En rutas «Por parada» también muestra los estudiantes que suben o bajan y los que van a bordo. Avanza con **Siguiente** y **Anterior**, con las flechas del teclado o haciendo clic en una parada del mapa. **Esc** o la **X** vuelve a la lista.

**Editar, exportar o eliminar.** **Editar recorrido** abre el asistente con la ruta cargada; al terminar se calcula de nuevo. **Excel** descarga el reporte de esa ruta. El ícono de papelera la elimina.

**Versiones anteriores.** El ícono del reloj muestra cómo estaba la ruta antes de cada cambio: al editarla, al importarla desde Excel o al reemplazar una de sus paradas. **Volver a esta** la deja como estaba; lo que había antes de volver también queda guardado. Se conservan las 10 últimas versiones de cada ruta. Una ruta eliminada no se puede recuperar desde aquí; para eso están los respaldos.

### Establecimientos y Paradas

Son el catálogo de colegios y de puntos de recogida, con un mapa y un buscador. Desde aquí puedes crear, editar y ubicar cada punto. Para ubicar uno, puedes pegar un enlace de Google Maps o unas coordenadas como `-34.17, -70.74`.

- **Reemplazar…** une dos paradas repetidas: las rutas de la que sobra pasan a usar la otra y quedan por calcular de nuevo.
- **Paradas muy cercanas.** Si otra parada u otro establecimiento está a menos de 50 m, la ficha lo avisa con un enlace a ese punto. El filtro **Muy cercanas** muestra todos los casos. Al crear o editar un punto, la app avisa si ya existe otro en el mismo lugar.
- Si corriges la ubicación de una parada, los km de sus rutas dejan de valer y hay que calcularlas de nuevo.

### Exportar: el reporte

Elige una comuna, o todas, y pulsa **Descargar reporte**. La página muestra antes una vista previa de lo que trae. El Excel tiene tres hojas:

- **Resumen:** una fila por ruta con colegios, paradas, estudiantes por nivel, km ingresados, km optimizados, ahorro y condiciones, más una fila total.
- **Recorridos:** cada ruta con sus paradas en el orden optimizado, los km de cada tramo, los km acumulados, el orden ingresado y un enlace a Google Maps por parada.
- **Horarios:** entrada y salida de cada colegio.

El reporte es para leer, imprimir o compartir; no se vuelve a subir.

### Importaciones: cambiar o crear rutas desde Excel

**1. Descarga la planilla.** Elige una comuna, o todas, y pulsa **Descargar planilla**. Trae:

- **Rutas, Paradas y Horarios:** tus rutas actuales. Cambia solo las columnas de encabezado **azul**; las grises las calcula la app. Al hacer clic en un encabezado aparece una explicación. «—» indica que el dato no aplica.
- **Ruta nueva:** una ficha vacía para crear una ruta. Arriba van los datos (código nuevo, comuna, modo de estudiantes, condiciones), luego las paradas en orden y al final el colegio, y después el horario. Para crear varias rutas, duplica la hoja (clic derecho en la pestaña, «Mover o copiar»). Las fichas vacías se ignoran.
- **Instrucciones:** el resumen de todo lo anterior.

Las rutas nuevas se crean solo en hojas «Ruta nueva». Un código nuevo en la hoja Rutas se marca como error.

**2. Sube el archivo.** Arrástralo a la página o pulsa **Elegir archivo**. La app lo revisa sin guardar nada y muestra:

- qué cambia en cada ruta y cuáles son nuevas;
- las paradas y colegios nuevos que se agregarían al catálogo, con enlace al mapa, para detectar coordenadas mal escritas;
- los errores, con la hoja y la fila. Si los errores son de ciertas rutas, puedes importar el resto con «Importar sin…»;
- las rutas que cambiaron en la app después de descargar la planilla. No se tocan, para no perder esos cambios. Con **Usar mi versión**, gana lo que dice el archivo.

**3. Guarda.** Pulsa **Guardar cambios**. Si el archivo crea rutas nuevas, la app pide confirmar con sus códigos. Al guardar, las rutas nuevas y las que cambiaron de orden se calculan solas.

**4. Si te equivocaste,** pulsa **Deshacer importación**. Funciona mientras nadie cambie datos en la app después; calcular las rutas importadas no lo impide.

### Respaldos

Muestra las copias de seguridad de este computador: las que se crean solas antes de cada importación y las que crees tú con **Crear respaldo**.

- **Restaurar** reemplaza todos los datos por los del respaldo. Antes guarda una copia «Antes de restaurar», por si necesitas volver.
- **Eliminar** borra el respaldo.
- La página indica la carpeta donde están los archivos.

## Datos y respaldos

Cada computador guarda su propia base de datos. La primera vez se copia la base de ejemplo.

| Sistema | Ubicación de la base |
|---|---|
| macOS | `~/Library/Application Support/UOH Rutas/rutas.db` |
| Windows | `%APPDATA%\UOH Rutas\rutas.db` |

- Los respaldos están en la carpeta `respaldos`, junto a la base. De los automáticos se conservan los cinco más recientes; los que creas tú no se borran solos.
- Los mapas que ya se vieron se guardan en la carpeta `mapas`, junto a la base, hasta unos 200 MB. Siempre se piden primero a internet y la copia se usa solo sin conexión.
- Las distancias por calle vienen del servidor público de OSRM y los mapas, de OpenStreetMap. Calcular una ruta y ver lugares nuevos del mapa necesitan internet.

## Para desarrollar

Requisitos: Python 3.10 o superior, y Node.js 20.19 o superior con npm.

### Backend

Desde la raíz del proyecto, en macOS:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
python -m backend.app
```

En Windows (PowerShell):

```sh
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
python -m backend.app
```

La API queda en `http://127.0.0.1:8000`. Usa `backend/data/rutas.db`, salvo que indiques otra base con `UOH_DB_PATH`.

### Frontend

En otra terminal:

```sh
cd frontend
npm ci
npm run dev
```

Abre `http://127.0.0.1:5173`. Vite redirige `/api` al backend, así que este debe estar corriendo.

### Pruebas y revisiones

```sh
python -m pip install pytest
python -m pytest backend/tests -q
cd frontend && npm run test:unit && npx tsc --noEmit -p . && npm run format:check && npm run build
```

### Instaladores

- **GitHub Actions:** el workflow «Build desktop installers» arma el `.dmg` y el `.exe` cuando cambia el código. También se puede ejecutar a mano desde **Actions → Build desktop installers → Run workflow**.
- **En un Mac:** `python -m pip install -r packaging/requirements.txt`, `brew install expat` y `npm ci`. Luego `npm run dist:mac`. El resultado queda en `desktop-release/`.
- **En Windows:** `npm run dist:win`. Un `.exe` solo se puede armar en Windows.

### Variables de entorno

| Variable | Uso |
|---|---|
| `UOH_DB_PATH` | Base SQLite a usar |
| `UOH_SOURCE_DATA_DIR` | Carpeta con `informacion.json` y `rutas.xlsx` de origen |
| `UOH_OSRM_URL` | Servidor OSRM (por defecto `https://router.project-osrm.org`) |
| `UOH_FRONTEND_DIST` | Frontend construido que sirve Flask en la app de escritorio |
| `UOH_PORT` | Puerto del backend empaquetado |

Los cambios de cada versión están en [`CHANGELOG.md`](CHANGELOG.md).

## Licencias

UOH Rutas es propiedad de la Universidad de O'Higgins, con todos los derechos reservados: ver [`LICENSE`](LICENSE). Usarlo, copiarlo o distribuirlo requiere su autorización escrita.

El software, los datos y los servicios de terceros que usa la app, con sus licencias, están en [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md). Los textos completos están en [`licencias/`](licencias/).
