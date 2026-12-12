"""Validate and apply workbook changes to routes that already exist."""

from .coordinates import coordinate_key, is_valid_coordinate
from .domain import STUDENT_LEVELS
from .route_imports import MODE_ERROR, STUDENT_MODES, parse_whole_number, record_route_code
from .route_persistence import apply_schedules
from .route_versions import save_version
from .route_workbook import LEVEL_HEADERS, TIME_HEADERS
from .spreadsheets import is_blank, norm, parse_bool, parse_time

EMPTY_LEVELS = (None,) * 4
STOP_ROW_ERROR = (
    "Las coordenadas no calzan con una parada de esta ruta o están repetidas. "
    "Para agregar o quitar paradas de una ruta existente, usa la app."
)
ASSIGNMENT_ROW_ERROR = "La parada y su colegio («Va al colegio») no calzan con esta ruta."
SCHEDULE_ROW_ERROR = "Cada colegio de la ruta debe tener una sola fila en Horarios."


class RowError(ValueError):
    """A route problem found on one specific row of another sheet."""

    def __init__(self, row, message):
        super().__init__(message)
        self.row = row


def parse_level_count(value, message):
    if isinstance(value, bool) or int(value) != float(value) or int(value) < 0:
        raise ValueError(message)
    return int(value)


def parse_route_level_counts(record):
    """Route-wide student counts per level for "Total agregado" mode."""
    message = "Ingrese cantidades enteras no negativas para los cuatro niveles."
    counts = {}
    for level, header in zip(STUDENT_LEVELS, LEVEL_HEADERS, strict=True):
        raw = record.get(header)
        if is_blank(raw):
            raise ValueError(message)
        counts[level] = parse_level_count(raw, message)
    return counts


def matches_count(value, expected):
    return not isinstance(value, bool) and int(value) == float(value) and int(value) == expected


def parse_historical_assignment_count(count_value, old_count):
    """Count of an existing assignment whose levels stay blank; it must not change."""
    if old_count is None:
        if not is_blank(count_value):
            raise ValueError("No cambies el total de una asignación histórica sin nivel informado.")
        return None
    if is_blank(count_value) or not matches_count(count_value, old_count):
        raise ValueError("Conserva el total histórico si sus niveles siguen vacíos.")
    return old_count


def parse_assignment_levels(record, is_historical_without_levels, old_count):
    """(count, levels) of a per-stop Asignaciones row; levels is None if left blank."""
    raw_levels = [record.get(header) for header in LEVEL_HEADERS]
    count_value = record.get("Estudiantes")
    if all(is_blank(value) for value in raw_levels):
        if not is_historical_without_levels:
            raise ValueError(
                "Ingrese los cuatro niveles por asignación; "
                "los valores históricos sin nivel pueden dejarse vacíos."
            )
        return parse_historical_assignment_count(count_value, old_count), None
    if any(is_blank(value) for value in raw_levels):
        raise ValueError("Completa los cuatro niveles de cada asignación.")
    levels = tuple(
        parse_level_count(value, "Los niveles deben ser enteros no negativos.")
        for value in raw_levels
    )
    count = sum(levels)
    if not is_blank(count_value) and not matches_count(count_value, count):
        raise ValueError("Estudiantes debe coincidir con la suma de los niveles.")
    return count, levels


class RouteUpdateValidator:
    """Check workbook rows against existing routes, collecting problems as issues.

    Row keys: stops (code, lat, lon), assignments (code, lat, lon, school id) and
    schedules (code, school id), with coordinates normalized by `coordinate_key`.
    """

    def __init__(self, connection, issues):
        self.connection = connection
        self.issues = issues
        self.routes = {row["codigo"]: row for row in connection.execute("SELECT * FROM recorrido")}
        self.stops_by_coordinates = {}
        for stop in connection.execute("SELECT id,latitud,longitud FROM parada"):
            key = coordinate_key(stop["latitud"], stop["longitud"])
            self.stops_by_coordinates.setdefault(key, []).append(stop["id"])
        self.route_stops = {}
        self.stop_rows = {}
        self.assignment_rows = {}
        self.schedule_rows = {}
        self.source_schools_by_route = {}

    def validate(self, sheets):
        route_rows = self.importable_route_rows(sheets)
        self.collect_rows(sheets, "Paradas", route_rows, self.add_stop_row, STOP_ROW_ERROR)
        self.collect_rows(
            sheets, "Asignaciones", route_rows, self.add_assignment_row, ASSIGNMENT_ROW_ERROR
        )
        self.collect_rows(sheets, "Horarios", route_rows, self.add_schedule_row, SCHEDULE_ROW_ERROR)
        parsed = {}
        for code, record in route_rows.items():
            route_update = self.route_update(code, record)
            if route_update is not None:
                parsed[code] = route_update
        return parsed

    def importable_route_rows(self, sheets):
        route_rows = {}
        for record in sheets.get("Rutas", []):
            code = record_route_code(record)
            if not code or code in route_rows:
                self.issue(record["row"], "El código de ruta está vacío o duplicado.")
            elif code not in self.routes:
                self.issue(record["row"], f"No existe o no se pudo crear la ruta {code!r}.")
            else:
                route_rows[code] = record
        if not route_rows and not self.issues:
            self.issue(0, "No hay rutas válidas para importar.")
        return route_rows

    def issue(self, row, message):
        self.issues.append({"row": row, "message": message})

    def collect_rows(self, sheets, sheet_name, route_rows, add_row, fallback_message):
        for record in sheets.get(sheet_name, []):
            code = record_route_code(record)
            if code not in route_rows:
                self.issue(record["row"], f"La ruta {code!r} no aparece en los datos del archivo.")
                continue
            try:
                add_row(record, code)
            except (ValueError, TypeError, OverflowError) as error:
                self.issue(record["row"], str(error) or fallback_message)

    def route_school(self, code, condition, value):
        return self.connection.execute(
            "SELECT c.id,p.nombre FROM recorrido_colegio rc JOIN colegio c ON c.id=rc.colegio_id "
            f"JOIN parada p ON p.id=c.parada_id WHERE rc.recorrido_id=? AND {condition}=?",
            (self.routes[code]["id"], value),
        ).fetchone()

    def add_stop_row(self, record, code):
        raw_order = record["Orden"]
        latitude_value, longitude_value = record["Latitud"], record["Longitud"]
        if (
            isinstance(raw_order, bool)
            or int(raw_order) != float(raw_order)
            or isinstance(latitude_value, bool)
            or isinstance(longitude_value, bool)
        ):
            raise ValueError("Orden y coordenadas deben ser valores numéricos válidos.")
        order = int(raw_order)
        latitude, longitude = float(latitude_value), float(longitude_value)
        if order < 1 or not is_valid_coordinate(latitude, longitude):
            raise ValueError
        coordinate = coordinate_key(latitude, longitude)
        key = (code, *coordinate)
        if key in self.stop_rows:
            raise ValueError
        candidates = self.stops_by_coordinates.get(coordinate, [])
        if len(candidates) != 1:
            raise ValueError
        stop_id = candidates[0]
        record["ID parada"] = stop_id
        stop = self.connection.execute(
            "SELECT nombre FROM parada WHERE id=?", (stop_id,)
        ).fetchone()
        if norm(record.get("Nombre parada")) != norm(stop["nombre"]):
            raise ValueError(
                "El nombre no coincide con la parada existente; edite el catálogo para renombrarla."
            )
        self.link_stop_school(record, code, self.route_school(code, "c.parada_id", stop_id))
        self.stop_rows[key] = (record, stop_id, order)
        self.route_stops.setdefault(code, []).append(key)

    def link_stop_school(self, record, code, school):
        source_id = record.get("ID establecimiento de parada")
        school_name = record.get("Establecimiento de parada")
        if school is None:
            if not is_blank(source_id) or not is_blank(school_name):
                raise ValueError("Esta fila es un colegio que no pertenece a esta ruta.")
            record["ID establecimiento de parada"] = None
            record["Establecimiento de parada"] = None
            return
        if is_blank(source_id) or norm(school_name) != norm(school["nombre"]):
            raise ValueError("Esta parada es un colegio de la ruta: usa Tipo Colegio.")
        if isinstance(source_id, bool) or int(source_id) != float(source_id):
            raise ValueError("No se pudo identificar el colegio de esta fila.")
        source_id = int(source_id)
        mapped = self.source_schools_by_route.setdefault(code, {})
        if source_id in mapped and mapped[source_id] != school["id"]:
            raise ValueError("Hay dos colegios con el mismo nombre en esta ruta.")
        mapped[source_id] = school["id"]
        record["ID establecimiento de parada"] = school["id"]
        record["Establecimiento de parada"] = school["nombre"]

    def catalog_school_id(self, code, source_school_id):
        return self.source_schools_by_route.get(code, {}).get(source_school_id)

    def add_assignment_row(self, record, code):
        latitude_value, longitude_value = record["Latitud"], record["Longitud"]
        source_school_id = record["ID establecimiento"]
        if (
            isinstance(latitude_value, bool)
            or isinstance(longitude_value, bool)
            or isinstance(source_school_id, bool)
        ):
            raise ValueError
        latitude, longitude = float(latitude_value), float(longitude_value)
        source_school_id = int(source_school_id)
        if source_school_id != float(record["ID establecimiento"]) or not is_valid_coordinate(
            latitude, longitude
        ):
            raise ValueError
        school_id = self.catalog_school_id(code, source_school_id)
        if school_id is None:
            raise ValueError("El establecimiento no pertenece a esta ruta.")
        key = (code, *coordinate_key(latitude, longitude), school_id)
        if key in self.assignment_rows:
            raise ValueError("La asignación está duplicada.")
        if key[:3] not in self.stop_rows:
            raise ValueError("La coordenada no identifica una parada existente de esta ruta.")
        school = self.route_school(code, "c.id", school_id)
        if school is None:
            raise ValueError("El establecimiento no pertenece a esta ruta.")
        if norm(record.get("Establecimiento")) != norm(school["nombre"]):
            raise ValueError("«Va al colegio» no coincide con un colegio de esta ruta.")
        record["ID establecimiento"] = school_id
        self.assignment_rows[key] = record

    def add_schedule_row(self, record, code):
        try:
            source_school_id = parse_whole_number(record["ID establecimiento"])
        except (ValueError, TypeError, OverflowError):
            raise ValueError(SCHEDULE_ROW_ERROR) from None
        school_id = self.catalog_school_id(code, source_school_id)
        if school_id is None or (code, school_id) in self.schedule_rows:
            raise ValueError(SCHEDULE_ROW_ERROR)
        record["ID establecimiento"] = school_id
        self.schedule_rows[(code, school_id)] = record

    def existing_assignments(self, code, route_id):
        """Stored assignments by row key: (route stop id, school name, count, levels)."""
        expected = {}
        for assignment in self.connection.execute(
            "SELECT rp.id,p.latitud,p.longitud,a.colegio_id,s.nombre AS school_name,"
            "a.cantidad_alumnos,a.alumnos_basica,a.alumnos_media,"
            "a.alumnos_parvulos,a.alumnos_laboral "
            "FROM alumnos_parada_colegio a "
            "JOIN recorrido_parada rp ON rp.id=a.recorrido_parada_id "
            "JOIN parada p ON p.id=rp.parada_id JOIN colegio c ON c.id=a.colegio_id "
            "JOIN parada s ON s.id=c.parada_id WHERE a.recorrido_id=?",
            (route_id,),
        ):
            key = (
                code,
                *coordinate_key(assignment["latitud"], assignment["longitud"]),
                assignment["colegio_id"],
            )
            expected[key] = (
                assignment["id"],
                assignment["school_name"],
                assignment["cantidad_alumnos"],
                tuple(assignment[f"alumnos_{level}"] for level in STUDENT_LEVELS),
            )
        return expected

    def route_update(self, code, record):
        """Parsed changes for one route, or None after recording an issue."""
        route = self.routes[code]
        route_id = route["id"]
        existing_stops = self.connection.execute(
            "SELECT rp.id,p.id AS stop_id,rp.posicion FROM recorrido_parada rp "
            "JOIN parada p ON p.id=rp.parada_id WHERE rp.recorrido_id=?",
            (route_id,),
        ).fetchall()
        imported_stops = self.route_stops.get(code, [])
        imported_ids = [self.stop_rows[key][1] for key in imported_stops if key in self.stop_rows]
        if len(imported_ids) != len(existing_stops) or set(imported_ids) != {
            item["stop_id"] for item in existing_stops
        }:
            self.issue(
                record["row"],
                f"La ruta {code} debe conservar todas sus paradas con sus coordenadas. "
                "Para agregar o quitar paradas de una ruta existente, usa la app.",
            )
            return None
        # Each existing stop appears once, so the catalog stop identifies its route stop row.
        route_stop_ids = {item["stop_id"]: item["id"] for item in existing_stops}
        try:
            return self.parse_route_update(code, record, route, route_stop_ids, imported_stops)
        except (ValueError, TypeError, OverflowError) as error:
            self.issue(getattr(error, "row", record["row"]), str(error))
            return None

    def parse_route_update(self, code, record, route, route_stop_ids, imported_stops):
        route_id = route["id"]
        two = parse_bool(record["Permite dos vueltas"])
        student_mode = STUDENT_MODES.get(norm(record.get("Modo estudiantes")))
        if student_mode is None:
            raise ValueError(MODE_ERROR)
        aux = parse_bool(record["Requiere auxiliar"])
        if student_mode == "total":
            route_categories = parse_route_level_counts(record)
            total = sum(route_categories.values())
        else:
            route_categories = {level: route[f"alumnos_{level}"] for level in STUDENT_LEVELS}
            total = None
        stops = []
        for key in imported_stops:
            _, stop_id, order = self.stop_rows[key]
            stops.append((route_stop_ids[stop_id], order))
        if sorted(order for _, order in stops) != list(range(1, len(stops) + 1)):
            raise ValueError("El orden de las paradas debe ser único y consecutivo.")
        school_rows = self.connection.execute(
            "SELECT c.id,c.parada_id,p.nombre FROM recorrido_colegio rc "
            "JOIN colegio c ON c.id=rc.colegio_id JOIN parada p ON p.id=c.parada_id "
            "WHERE rc.recorrido_id=?",
            (route_id,),
        ).fetchall()
        scheduled_school_ids = {
            school_id for route_code, school_id in self.schedule_rows if route_code == code
        }
        if scheduled_school_ids != {row["id"] for row in school_rows}:
            raise ValueError(f"Horarios debe tener una fila por cada colegio de {code}.")
        assignments = self.assignment_updates(
            code, route_id, student_mode, route_stop_ids, school_rows
        )
        if student_mode == "per_stop":
            if assignments and all(item[2] is not None for item in assignments.values()):
                route_categories = {
                    level: sum(item[2][index] for item in assignments.values())
                    for index, level in enumerate(STUDENT_LEVELS)
                }
            known_counts = [item[1] for item in assignments.values()]
            total = (
                sum(known_counts)
                if known_counts and all(count is not None for count in known_counts)
                else None
            )
        return {
            "route_id": route_id,
            "mode": student_mode,
            "two": two,
            "aux": aux,
            "total": total,
            "categories": route_categories,
            "stops": stops,
            "assignments": assignments,
            "schedules": self.schedule_updates(code, school_rows),
        }

    def assignment_updates(self, code, route_id, student_mode, route_stop_ids, school_rows):
        """Row key -> (route stop id, count, levels); only filled for per-stop mode."""
        expected = self.existing_assignments(code, route_id)
        actual = {key for key in self.assignment_rows if key[0] == code}
        if not set(expected).issubset(actual):
            raise ValueError(
                f"En {code}, cada parada debe conservar su colegio en «Va al colegio». "
                "Para cambiar a qué colegio va una parada, usa la app."
            )
        if student_mode == "total" and actual != set(expected):
            raise ValueError(
                "En modo Totales por nivel no se pueden agregar colegios a una parada."
            )
        if student_mode == "per_stop" and not actual:
            raise ValueError(
                "En modo Por parada, cada parada necesita su colegio en «Va al colegio» "
                "y sus estudiantes por nivel."
            )
        school_names = {school["id"]: school["nombre"] for school in school_rows}
        assignments = {}
        for key in actual:
            assignment = self.assignment_rows[key]
            if key in expected:
                route_stop_id, school_name, old_count, old_levels = expected[key]
            else:
                route_stop_id = route_stop_ids[self.stop_rows[key[:3]][1]]
                school_name = school_names[key[3]]
                old_count, old_levels = None, EMPTY_LEVELS
            if norm(assignment.get("Establecimiento")) != norm(school_name):
                raise RowError(
                    assignment["row"], "«Va al colegio» no coincide con un colegio de esta ruta."
                )
            if student_mode == "per_stop":
                is_historical_without_levels = key in expected and old_levels == EMPTY_LEVELS
                try:
                    count, levels = parse_assignment_levels(
                        assignment, is_historical_without_levels, old_count
                    )
                except (ValueError, TypeError, OverflowError) as error:
                    raise RowError(
                        assignment["row"], str(error) or "Revisa los estudiantes por nivel."
                    ) from None
                assignments[key] = (route_stop_id, count, levels)
        return assignments

    def schedule_updates(self, code, school_rows):
        schedules = {}
        for school in school_rows:
            schedule = self.schedule_rows[(code, school["id"])]
            if norm(schedule.get("Establecimiento")) != norm(school["nombre"]):
                raise ValueError("El establecimiento del horario no coincide con el catálogo.")
            try:
                schedules[school["id"]] = [
                    None if is_blank(schedule.get(name)) else parse_time(schedule.get(name))
                    for name in TIME_HEADERS
                ]
            except ValueError as error:
                raise RowError(schedule["row"], str(error)) from None
        return schedules


def validate_records(connection, sheets, issues):
    return RouteUpdateValidator(connection, issues).validate(sheets)


def apply_route_update(connection, route):
    route_id = route["route_id"]
    save_version(connection, route_id, "Actualizada desde Excel")
    current_positions = {
        row["id"]: row["posicion"]
        for row in connection.execute(
            "SELECT id,posicion FROM recorrido_parada WHERE recorrido_id=?", (route_id,)
        )
    }
    if any(current_positions.get(stop_id) != order for stop_id, order in route["stops"]):
        connection.execute("DELETE FROM comparacion_actual WHERE recorrido_id=?", (route_id,))
        # Shift first so the new positions never collide with UNIQUE (recorrido_id, posicion).
        connection.execute(
            "UPDATE recorrido_parada SET posicion=posicion+1000000 WHERE recorrido_id=?",
            (route_id,),
        )
        connection.executemany(
            "UPDATE recorrido_parada SET posicion=? WHERE id=?",
            [(order, stop_id) for stop_id, order in route["stops"]],
        )
    connection.execute(
        "UPDATE recorrido SET permite_dos_vueltas=?,requiere_auxiliar=?,total_estudiantes=?,"
        "alumnos_por_parada=?,alumnos_basica=?,alumnos_media=?,alumnos_parvulos=?,"
        "alumnos_laboral=? WHERE id=?",
        (
            route["two"],
            route["aux"],
            route["total"],
            int(route["mode"] == "per_stop"),
            *(route["categories"][level] for level in STUDENT_LEVELS),
            route_id,
        ),
    )
    if route["mode"] == "total":
        connection.execute(
            "UPDATE alumnos_parada_colegio SET cantidad_alumnos=NULL,alumnos_basica=NULL,"
            "alumnos_media=NULL,alumnos_parvulos=NULL,alumnos_laboral=NULL "
            "WHERE recorrido_id=?",
            (route_id,),
        )
    else:
        for (_code, _lat, _lon, school_id), (route_stop_id, count, levels) in route[
            "assignments"
        ].items():
            connection.execute(
                "INSERT INTO alumnos_parada_colegio "
                "(recorrido_id,recorrido_parada_id,colegio_id,cantidad_alumnos,"
                "alumnos_basica,alumnos_media,alumnos_parvulos,alumnos_laboral) "
                "VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(recorrido_parada_id,colegio_id) "
                "DO UPDATE SET cantidad_alumnos=excluded.cantidad_alumnos,"
                "alumnos_basica=excluded.alumnos_basica,alumnos_media=excluded.alumnos_media,"
                "alumnos_parvulos=excluded.alumnos_parvulos,"
                "alumnos_laboral=excluded.alumnos_laboral",
                (route_id, route_stop_id, school_id, count, *(levels or EMPTY_LEVELS)),
            )
    for school_id, times in route["schedules"].items():
        apply_schedules(connection, route_id, school_id, times)
