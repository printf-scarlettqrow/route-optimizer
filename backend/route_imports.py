"""Workbook upload checks and creation of the new routes a workbook introduces."""

import sqlite3

from flask import request

from .catalog_points import (
    assign_commune_if_missing,
    catalog_points_by_coordinate,
    ensure_school,
    insert_catalog_point,
)
from .coordinates import coordinate_key, is_valid_coordinate
from .database import db
from .domain import create_commune
from .errors import ApiError
from .road_network import matrix_for_coordinates
from .spreadsheets import (
    is_blank,
    norm,
    parse_bool,
    workbook_archive_issue,
)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_NEW_ROUTES_PER_IMPORT = 100
# "Total agregado" is the label of files exported before "Totales por nivel".
STUDENT_MODES = {"totales por nivel": "total", "total agregado": "total", "por parada": "per_stop"}
MODE_ERROR = "Modo estudiantes debe ser Totales por nivel o Por parada."
IMPORT_STATS_KEYS = ("created_routes", "created_points", "created_schools")


def empty_import_stats():
    return dict.fromkeys(IMPORT_STATS_KEYS, 0)


def uploaded_workbook():
    """(content, issues) of the uploaded .xlsx file."""
    uploaded = request.files.get("file")
    if uploaded is None or not uploaded.filename:
        return None, [{"row": 0, "message": "Debe adjuntar un archivo .xlsx."}]
    if not uploaded.filename.lower().endswith(".xlsx"):
        return None, [{"row": 0, "message": "El archivo debe tener extensión .xlsx."}]
    content = uploaded.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        return None, [{"row": 0, "message": "El archivo supera el límite de 10 MiB."}]
    issue = workbook_archive_issue(content)
    if issue:
        return None, [{"row": 0, "message": issue}]
    return content, []


def record_route_code(record):
    return str(record.get("Código de ruta") or "").strip()


def route_records(sheets, sheet_name, code):
    return [record for record in sheets.get(sheet_name, []) if record_route_code(record) == code]


def parse_whole_number(value):
    if isinstance(value, bool) or int(value) != float(value):
        raise ValueError
    return int(value)


def parse_decimal(value):
    return float(str(value).strip().replace(",", "."))


def parse_new_route_point(record):
    """(order, coordinate key) of a Paradas row for a new route; raises when invalid."""
    order = parse_whole_number(record["Orden"])
    latitude = parse_decimal(record["Latitud"])
    longitude = parse_decimal(record["Longitud"])
    if order < 1 or not is_valid_coordinate(latitude, longitude):
        raise ValueError
    return order, coordinate_key(latitude, longitude)


# Matrices for new routes are fetched before the write transaction so OSRM latency never
# holds the database lock.
def new_route_matrix_coordinates(records, catalog):
    """Coordinates in stop order for a new route, or None when its stops are not usable."""
    points = []
    for record in records:
        order, key = parse_new_route_point(record)
        matches = catalog.get(key, [])
        points.append((order, matches[0] if len(matches) == 1 else key))
    points.sort(key=lambda item: item[0])
    if (
        not points
        or len(points) > 100
        or [order for order, _ in points] != list(range(1, len(points) + 1))
    ):
        return None
    return [coordinates for _, coordinates in points]


def prepare_import_matrices(sheets):
    with db() as connection:
        existing_codes = {
            row["codigo"] for row in connection.execute("SELECT codigo FROM recorrido")
        }
        catalog = {}
        for row in connection.execute("SELECT id,latitud,longitud FROM parada"):
            key = coordinate_key(row["latitud"], row["longitud"])
            catalog.setdefault(key, []).append((row["latitud"], row["longitud"]))
    new_codes = list(
        dict.fromkeys(
            code
            for code in map(record_route_code, sheets.get("Rutas", []))
            if code and code not in existing_codes
        )
    )
    if len(new_codes) > MAX_NEW_ROUTES_PER_IMPORT:
        raise ApiError(
            f"El archivo no puede crear más de {MAX_NEW_ROUTES_PER_IMPORT} "
            "rutas nuevas por importación.",
            400,
        )
    matrices = {}
    for code in new_codes:
        try:
            coordinates = new_route_matrix_coordinates(
                route_records(sheets, "Paradas", code), catalog
            )
            if coordinates is not None:
                matrices[code] = matrix_for_coordinates(coordinates)
        except (KeyError, TypeError, ValueError, OverflowError):
            continue
    return matrices


def new_route_records(connection, sheets, issues):
    existing_codes = {row["codigo"] for row in connection.execute("SELECT codigo FROM recorrido")}
    new_records = []
    seen_codes = set()
    for record in sheets.get("Rutas", []):
        code = record_route_code(record)
        if code in seen_codes:
            issues.append(
                {"row": record["row"], "message": f"El código de ruta {code!r} está duplicado."}
            )
            continue
        seen_codes.add(code)
        if code and code not in existing_codes:
            new_records.append(record)
    return new_records


def parse_new_route_record(connection, route_record):
    """(code, commune, mode) of a new route; an unknown commune name is created."""
    row = route_record["row"]
    code = str(route_record["Código de ruta"]).strip()
    if len(code) > 30:
        raise ValueError(f"Fila {row}: el código de ruta admite hasta 30 caracteres.")
    if is_blank(route_record.get("Comuna")):
        raise ValueError(f"Fila {row}: una ruta nueva necesita su comuna.")
    try:
        commune = create_commune(connection, str(route_record["Comuna"]))
    except ApiError as error:
        raise ValueError(f"Fila {row}: {error}") from None
    route_record["Código de ruta"] = code
    route_mode = STUDENT_MODES.get(norm(route_record.get("Modo estudiantes")))
    if route_mode is None:
        raise ValueError(f"Fila {row}: {MODE_ERROR}")
    return code, commune, route_mode


def resolve_new_route_point(connection, record, key, commune, catalog, stats):
    row = record["row"]
    matches = catalog.get(key, [])
    if len(matches) > 1:
        raise ValueError(f"Fila {row}: las coordenadas coinciden con más de un punto del catálogo.")
    if matches:
        point = matches[0]
        if point["commune"] not in (None, commune):
            raise ValueError(f"Fila {row}: la parada existente pertenece a otra comuna.")
        assign_commune_if_missing(connection, point, commune)
        return point
    name = str(record.get("Nombre parada") or "").strip()
    if not name:
        raise ValueError(f"Fila {row}: una parada nueva necesita nombre y coordenadas.")
    point = insert_catalog_point(connection, catalog, key, name, commune)
    stats["created_points"] += 1
    return point


def link_new_route_stop_school(connection, record, point, route_schools, stats):
    """Record the stop's school (if any) in route_schools: workbook id -> (school id, name)."""
    row = record["row"]
    source_id = record.get("ID establecimiento de parada")
    school_name = str(record.get("Establecimiento de parada") or "").strip()
    if is_blank(source_id) and not school_name:
        record["ID establecimiento de parada"] = None
        record["Establecimiento de parada"] = None
        return
    if is_blank(source_id) or not school_name:
        raise ValueError(f"Fila {row}: completa ID y nombre del establecimiento de la parada.")
    try:
        source_id = parse_whole_number(source_id)
    except (TypeError, ValueError, OverflowError):
        raise ValueError(f"Fila {row}: ID de establecimiento inválido.") from None
    if ensure_school(connection, point):
        stats["created_schools"] += 1
    if source_id in route_schools and route_schools[source_id][0] != point["school_id"]:
        raise ValueError(f"Fila {row}: el ID de colegio identifica más de un destino.")
    route_schools[source_id] = (point["school_id"], point["name"])
    record["ID establecimiento de parada"] = point["school_id"]
    record["Establecimiento de parada"] = point["name"]


def new_route_points(connection, sheets, code, commune, catalog, stats):
    """Resolve a new route's Paradas rows, creating missing catalog points and schools.

    Returns coordinate -> {id, order} and workbook school id -> (school id, name).
    """
    route_points, route_schools = {}, {}
    for record in route_records(sheets, "Paradas", code):
        row = record["row"]
        try:
            order, key = parse_new_route_point(record)
        except (KeyError, TypeError, ValueError, OverflowError):
            raise ValueError(f"Fila {row}: orden o coordenadas de parada inválidas.") from None
        if key in route_points:
            raise ValueError(
                f"Fila {row}: una ruta no puede repetir coordenadas en la hoja Paradas."
            )
        point = resolve_new_route_point(connection, record, key, commune, catalog, stats)
        record["ID parada"] = point["id"]
        record["Nombre parada"] = point["name"]
        record["Latitud"], record["Longitud"] = key
        link_new_route_stop_school(connection, record, point, route_schools, stats)
        route_points[key] = {"id": point["id"], "order": order}
    return route_points, route_schools


def ordered_new_route_points(route_points, row):
    ordered = sorted(route_points.items(), key=lambda item: item[1]["order"])
    if not ordered or len(ordered) > 100:
        raise ValueError(f"Fila {row}: la ruta debe tener entre 1 y 100 paradas.")
    if [point["order"] for _, point in ordered] != list(range(1, len(ordered) + 1)):
        raise ValueError(f"Fila {row}: el orden de paradas debe ser consecutivo desde 1.")
    return ordered


def new_route_school_ids(sheets, code, route_schools, row):
    school_ids = []
    for record in route_records(sheets, "Horarios", code):
        try:
            source_id = parse_whole_number(record["ID establecimiento"])
        except (KeyError, TypeError, ValueError, OverflowError):
            raise ValueError(f"Fila {record['row']}: ID de colegio del horario inválido.") from None
        if source_id not in route_schools:
            raise ValueError(
                f"Fila {record['row']}: no se encontró el colegio en las paradas de la ruta."
            )
        school_id, school_name = route_schools[source_id]
        if school_id in school_ids:
            raise ValueError(f"Fila {record['row']}: el horario del colegio está duplicado.")
        record["ID establecimiento"] = school_id
        record["Establecimiento"] = school_name
        school_ids.append(school_id)
    if not 1 <= len(school_ids) <= 2:
        raise ValueError(f"Fila {row}: la ruta debe incluir uno o dos colegios.")
    return school_ids


def new_route_assignments(sheets, code, route_points, route_schools):
    """(coordinate key, school id) pairs from a new route's Asignaciones rows."""
    assignments = []
    for record in route_records(sheets, "Asignaciones", code):
        row = record["row"]
        try:
            latitude = parse_decimal(record["Latitud"])
            longitude = parse_decimal(record["Longitud"])
            source_school_id = parse_whole_number(record["ID establecimiento"])
            key = coordinate_key(latitude, longitude)
            if not is_valid_coordinate(latitude, longitude):
                raise ValueError
        except (KeyError, TypeError, ValueError, OverflowError):
            raise ValueError(
                f"Fila {row}: coordenadas o establecimiento de asignación inválidos."
            ) from None
        if key not in route_points or source_school_id not in route_schools:
            raise ValueError(
                f"Fila {row}: la asignación no coincide con una parada y colegio de esta ruta."
            )
        school_id, school_name = route_schools[source_school_id]
        if (key, school_id) in assignments:
            raise ValueError(f"Fila {row}: la asignación está duplicada.")
        record["ID establecimiento"] = school_id
        record["Establecimiento"] = school_name
        record["Latitud"], record["Longitud"] = key
        assignments.append((key, school_id))
    return assignments


def insert_new_route(connection, route_record, code, commune, route_mode):
    return connection.execute(
        "INSERT INTO recorrido (codigo,comuna,origen,permite_dos_vueltas,requiere_auxiliar,"
        "total_estudiantes,alumnos_por_parada,"
        "alumnos_basica,alumnos_media,alumnos_parvulos,alumnos_laboral) "
        "VALUES (?, ?, 'nueva', ?, ?, NULL, ?, 0, 0, 0, 0)",
        (
            code,
            commune,
            int(parse_bool(route_record["Permite dos vueltas"])),
            int(parse_bool(route_record["Requiere auxiliar"])),
            int(route_mode == "per_stop"),
        ),
    ).lastrowid


def insert_new_route_contents(
    connection, route_id, ordered_points, school_ids, assignments, matrix
):
    route_stop_ids = {}
    for key, point in ordered_points:
        route_stop_ids[key] = connection.execute(
            "INSERT INTO recorrido_parada (recorrido_id,posicion,parada_id) VALUES (?,?,?)",
            (route_id, point["order"], point["id"]),
        ).lastrowid
    connection.executemany(
        "INSERT INTO recorrido_colegio (recorrido_id,colegio_id) VALUES (?,?)",
        [(route_id, school_id) for school_id in school_ids],
    )
    connection.executemany(
        "INSERT INTO alumnos_parada_colegio "
        "(recorrido_id,recorrido_parada_id,colegio_id,cantidad_alumnos,"
        "alumnos_basica,alumnos_media,alumnos_parvulos,alumnos_laboral) "
        "VALUES (?,?,?,NULL,NULL,NULL,NULL,NULL)",
        [(route_id, route_stop_ids[key], school_id) for key, school_id in assignments],
    )
    if matrix is None:
        raise ValueError("No se pudo preparar la matriz de distancias fuera de la transacción.")
    connection.executemany(
        "INSERT INTO distancia_parada "
        "(recorrido_id,origen_parada_id,destino_parada_id,distancia_km) VALUES (?,?,?,?)",
        [
            (
                route_id,
                route_stop_ids[origin_key],
                route_stop_ids[destination_key],
                matrix[origin_index][destination_index],
            )
            for origin_index, (origin_key, _) in enumerate(ordered_points)
            for destination_index, (destination_key, _) in enumerate(ordered_points)
        ],
    )


def create_new_route(connection, route_record, sheets, catalog, matrices, stats):
    row = route_record["row"]
    code, commune, route_mode = parse_new_route_record(connection, route_record)
    route_points, route_schools = new_route_points(
        connection, sheets, code, commune, catalog, stats
    )
    ordered_points = ordered_new_route_points(route_points, row)
    school_ids = new_route_school_ids(sheets, code, route_schools, row)
    assignments = new_route_assignments(sheets, code, route_points, route_schools)
    if route_mode == "per_stop" and not assignments:
        raise ValueError(f"Fila {row}: Por parada requiere asignaciones de estudiantes.")
    route_id = insert_new_route(connection, route_record, code, commune, route_mode)
    insert_new_route_contents(
        connection, route_id, ordered_points, school_ids, assignments, matrices.get(code)
    )
    stats["created_routes"] += 1


def create_missing_routes(connection, sheets, issues, matrices):
    """Create the workbook's new routes (and missing catalog points); report problems as issues."""
    new_records = new_route_records(connection, sheets, issues)
    stats = empty_import_stats()
    if issues or not new_records:
        return stats

    catalog = catalog_points_by_coordinate(connection)
    try:
        for route_record in new_records:
            create_new_route(connection, route_record, sheets, catalog, matrices, stats)
    except (ValueError, TypeError, KeyError, OverflowError, sqlite3.IntegrityError) as error:
        issues.append(
            {
                "row": route_record.get("row", 0),
                "message": str(error) or "No se pudo preparar la ruta nueva.",
            }
        )
    return stats
