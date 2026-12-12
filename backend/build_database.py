import itertools
import json
import os
import posixpath
import re
import sqlite3
import unicodedata
import zipfile
from difflib import SequenceMatcher
from pathlib import Path
from xml.etree import ElementTree

# Run with `python -m backend.build_database`.
from .domain import commune_key, create_commune

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
JSON_PATH = DATA_DIR / "informacion.json"
XLSX_PATH = DATA_DIR / "rutas.xlsx"
SCHEMA_PATH = ROOT / "schema.sql"
DATABASE_PATH = DATA_DIR / "rutas.db"
NS = {
    "main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "rel": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "package_rel": "http://schemas.openxmlformats.org/package/2006/relationships",
}


def column_name(cell_reference):
    return re.match(r"[A-Z]+", cell_reference).group(0)


def read_workbook_sheet(path, wanted_sheet):
    with zipfile.ZipFile(path) as workbook:
        workbook_xml = ElementTree.fromstring(workbook.read("xl/workbook.xml"))
        relationships_xml = ElementTree.fromstring(workbook.read("xl/_rels/workbook.xml.rels"))
        relationships = {
            item.attrib["Id"]: item.attrib["Target"]
            for item in relationships_xml.findall("package_rel:Relationship", NS)
        }
        sheet_path = None
        for sheet in workbook_xml.findall("main:sheets/main:sheet", NS):
            if sheet.attrib["name"] == wanted_sheet:
                target = relationships[sheet.attrib[f"{{{NS['rel']}}}id"]]
                # Targets are relative to xl/, or absolute from the package root (newer writers).
                sheet_path = (
                    target.lstrip("/")
                    if target.startswith("/")
                    else posixpath.normpath(posixpath.join("xl", target))
                )
                break
        if sheet_path is None:
            raise ValueError(f"No existe la hoja {wanted_sheet!r} en {path.name}")

        shared_strings = []
        if "xl/sharedStrings.xml" in workbook.namelist():
            strings_xml = ElementTree.fromstring(workbook.read("xl/sharedStrings.xml"))
            shared_strings = [
                "".join(text.text or "" for text in item.findall(".//main:t", NS))
                for item in strings_xml.findall("main:si", NS)
            ]

        sheet_xml = ElementTree.fromstring(workbook.read(sheet_path))
        rows = []
        for row in sheet_xml.findall(".//main:sheetData/main:row", NS):
            values = {}
            for cell in row.findall("main:c", NS):
                value = cell.find("main:v", NS)
                text = value.text if value is not None else None
                if cell.attrib.get("t") == "s" and text is not None:
                    text = shared_strings[int(text)]
                elif cell.attrib.get("t") == "inlineStr":
                    text = "".join(part.text or "" for part in cell.findall(".//main:t", NS))
                values[column_name(cell.attrib["r"])] = text
            rows.append((int(row.attrib["r"]), values))
        return rows


def read_excel_routes(path, route_codes):
    rows = read_workbook_sheet(path, "Recorridos_2025")
    routes = {}
    current_route = None
    for _, row in rows:
        code = row.get("B")
        if code == "Total":
            current_route = None
            continue
        if code:
            if code in route_codes:
                current_route = code
                routes[current_route] = {
                    "allow_two_trips": row.get("P") == "Sí",
                    "assistant_required": row.get("Q") == "Sí",
                    "schools": [],
                    "student_categories": {"basica": 0, "media": 0, "parvulos": 0, "laboral": 0},
                }
            else:
                current_route = None
        school_name = row.get("D")
        if current_route and school_name:
            student_categories = {
                category: int(float(row.get(column) or 0))
                for category, column in (
                    ("basica", "I"),
                    ("laboral", "J"),
                    ("media", "K"),
                    ("parvulos", "L"),
                )
            }
            for category, count in student_categories.items():
                routes[current_route]["student_categories"][category] += count
            routes[current_route]["schools"].append(
                {
                    "name": school_name,
                    "times": [row.get(column) for column in "EFGH"],
                    "total_students": int(float(row.get("M") or sum(student_categories.values()))),
                    "student_categories": student_categories,
                }
            )
    if set(routes) != route_codes:
        missing = sorted(route_codes - set(routes))
        extra = sorted(set(routes) - route_codes)
        raise ValueError(f"Rutas Excel/JSON no coinciden; faltan={missing}, sobran={extra}")
    return routes


def normalize_name(value):
    value = unicodedata.normalize("NFKD", value.casefold())
    value = "".join(char for char in value if not unicodedata.combining(char))
    return "".join(char for char in value if char.isalnum())


def excel_school_name(value):
    return value.split(" - ", 1)[1] if " - " in value else value


def match_school_rows(route_code, excel_schools, route_schools):
    if len(excel_schools) != len(route_schools):
        raise ValueError(
            f"{route_code}: Excel tiene {len(excel_schools)} colegios; "
            f"informacion.json indica {len(route_schools)}"
        )
    if len(route_schools) == 1:
        return [(excel_schools[0], route_schools[0])]

    scores = [
        [
            SequenceMatcher(
                None,
                normalize_name(excel_school_name(school["name"])),
                normalize_name(waypoint["name"]),
            ).ratio()
            for waypoint in route_schools
        ]
        for school in excel_schools
    ]
    matches = []
    for permutation in itertools.permutations(range(len(route_schools))):
        score = sum(scores[row][column] for row, column in enumerate(permutation))
        matches.append((score, permutation))
    matches.sort(reverse=True)
    if len(matches) > 1 and matches[0][0] - matches[1][0] < 0.1:
        raise ValueError(
            f"{route_code}: no se pueden emparejar con seguridad los colegios Excel/JSON"
        )
    school_matches = matches[0][1]
    return [
        (school, route_schools[school_matches[index]]) for index, school in enumerate(excel_schools)
    ]


def excel_time_to_minutes(value):
    if value is None or value == "":
        return None
    if ":" in value:
        hour, minute = map(int, value.split(":", 1))
        return hour * 60 + minute
    fraction = float(value)
    minutes = round(fraction * 24 * 60)
    if not 0 <= minutes < 24 * 60:
        raise ValueError(f"Hora Excel fuera del día: {value}")
    return minutes


def get_longitude(waypoint):
    longitude = waypoint.get("lng", waypoint.get("lon"))
    if longitude is None:
        raise ValueError(f"Waypoint sin longitud: {waypoint}")
    return float(longitude)


def waypoint_key(waypoint):
    return float(waypoint["lat"]), get_longitude(waypoint)


def insert_routes(connection, information, excel_routes):
    """Insert the routes and their communes (created from each route's `comuna` name)."""
    route_ids = {}
    for code, route in information.items():
        excel_route = excel_routes[code]
        categories = excel_route["student_categories"]
        route_ids[code] = connection.execute(
            "INSERT INTO recorrido "
            "(codigo, comuna, origen, permite_dos_vueltas, requiere_auxiliar, total_estudiantes, "
            "alumnos_por_parada, "
            "alumnos_basica, alumnos_media, alumnos_parvulos, alumnos_laboral) "
            "VALUES (?, ?, 'licitacion', ?, ?, NULL, 0, ?, ?, ?, ?)",
            (
                code,
                create_commune(connection, route["comuna"]),
                int(excel_route["allow_two_trips"]),
                int(excel_route["assistant_required"]),
                categories["basica"],
                categories["media"],
                categories["parvulos"],
                categories["laboral"],
            ),
        ).lastrowid
    return route_ids


def insert_locations(connection, information):
    """One parada per distinct coordinate, named after its first waypoint."""
    location_ids = {}
    for route in information.values():
        commune = commune_key(route["comuna"])
        for waypoint in route["waypoints"]:
            key = waypoint_key(waypoint)
            if key not in location_ids:
                location_ids[key] = connection.execute(
                    "INSERT INTO parada (nombre, latitud, longitud, comuna) VALUES (?, ?, ?, ?)",
                    (waypoint["name"], *key, commune),
                ).lastrowid
    return location_ids


def insert_route_stops(connection, information, route_ids, location_ids):
    route_stop_ids = {}
    for code, route in information.items():
        for index, waypoint in enumerate(route["waypoints"], start=1):
            if waypoint.get("parada") != index:
                raise ValueError(f"{code}: numeración de paradas no consecutiva en {index}")
            route_stop_ids[(code, index)] = connection.execute(
                "INSERT INTO recorrido_parada (recorrido_id, posicion, parada_id) VALUES (?, ?, ?)",
                (route_ids[code], index, location_ids[waypoint_key(waypoint)]),
            ).lastrowid
    return route_stop_ids


def school_schedule_id(connection, college_id, times):
    """Reuse or create the school's schedule with these times; None when all are empty."""
    if all(value is None for value in times):
        return None
    schedule = connection.execute(
        "SELECT id FROM horario_colegio WHERE colegio_id = ? "
        "AND entrada_lunes_jueves_min IS ? AND salida_lunes_jueves_min IS ? "
        "AND entrada_viernes_min IS ? AND salida_viernes_min IS ?",
        (college_id, *times),
    ).fetchone()
    if schedule is not None:
        return schedule[0]
    return connection.execute(
        "INSERT INTO horario_colegio "
        "(colegio_id, entrada_lunes_jueves_min, salida_lunes_jueves_min, "
        "entrada_viernes_min, salida_viernes_min) VALUES (?, ?, ?, ?, ?)",
        (college_id, *times),
    ).lastrowid


def insert_schools(connection, information, excel_routes, route_ids, location_ids):
    """The last numeroColegios waypoints of each route are its schools."""
    college_ids = {}
    for code, route in information.items():
        count = route["numeroColegios"]
        if not isinstance(count, int) or not 1 <= count <= len(route["waypoints"]):
            raise ValueError(f"{code}: numeroColegios inválido: {count!r}")
        matches = match_school_rows(
            code, excel_routes[code]["schools"], route["waypoints"][-count:]
        )
        for excel_school, waypoint in matches:
            stop_id = location_ids[waypoint_key(waypoint)]
            if stop_id not in college_ids:
                college_ids[stop_id] = connection.execute(
                    "INSERT INTO colegio (parada_id) VALUES (?)", (stop_id,)
                ).lastrowid
            college_id = college_ids[stop_id]
            times = tuple(excel_time_to_minutes(value) for value in excel_school["times"])
            connection.execute(
                "INSERT INTO recorrido_colegio (recorrido_id, colegio_id, horario_id) "
                "VALUES (?, ?, ?)",
                (route_ids[code], college_id, school_schedule_id(connection, college_id, times)),
            )


def insert_distance_matrices(connection, information, route_ids, route_stop_ids):
    """Store each route's distance matrix; return the number of cells stored."""
    matrix_cells = 0
    for code, route in information.items():
        matrix = route.get("matriz_distancias")
        if matrix is None:
            continue
        if len(matrix) > len(route["waypoints"]):
            raise ValueError(f"{code}: matriz excede número de paradas")
        for origin_index, row in enumerate(matrix, start=1):
            if len(row) > len(route["waypoints"]):
                raise ValueError(f"{code}: fila de matriz excede número de paradas")
            for destination_index, distance in enumerate(row, start=1):
                connection.execute(
                    "INSERT INTO distancia_parada "
                    "(recorrido_id, origen_parada_id, destino_parada_id, distancia_km) "
                    "VALUES (?, ?, ?, ?)",
                    (
                        route_ids[code],
                        route_stop_ids[(code, origin_index)],
                        route_stop_ids[(code, destination_index)],
                        distance,
                    ),
                )
                matrix_cells += 1
    return matrix_cells


def verify_database(connection, information, matrix_cells):
    """Check the built database against the JSON source; return row counts per table."""
    connection.execute("PRAGMA foreign_keys = ON")
    violations = connection.execute("PRAGMA foreign_key_check").fetchall()
    if violations:
        raise ValueError(f"Errores de claves foráneas: {violations[:5]}")
    counts = {
        table: connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        for table in (
            "recorrido",
            "parada",
            "recorrido_parada",
            "colegio",
            "horario_colegio",
            "recorrido_colegio",
            "distancia_parada",
        )
    }
    expected_schools = sum(route["numeroColegios"] for route in information.values())
    expected_matrix_cells = sum(
        len(row) for route in information.values() for row in (route.get("matriz_distancias") or [])
    )
    if counts["recorrido"] != len(information):
        raise ValueError("La base no contiene todos los recorridos del JSON")
    if counts["recorrido_parada"] != sum(len(route["waypoints"]) for route in information.values()):
        raise ValueError("La base no contiene todas las paradas del JSON")
    if counts["recorrido_colegio"] != expected_schools:
        raise ValueError("Las asociaciones recorrido-colegio no coinciden con numeroColegios")
    if matrix_cells != expected_matrix_cells:
        raise ValueError("La matriz guardada no coincide con las celdas disponibles en JSON")
    if connection.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
        raise ValueError("La base SQLite no pasó integrity_check")
    return counts


def build_database():
    if DATABASE_PATH.exists():
        raise FileExistsError(f"{DATABASE_PATH.name} ya existe; no se sobrescribirá")

    information = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    excel_routes = read_excel_routes(XLSX_PATH, set(information))
    temporary_path = DATABASE_PATH.with_suffix(".tmp.db")
    if temporary_path.exists():
        temporary_path.unlink()

    try:
        connection = sqlite3.connect(temporary_path)
        connection.execute("PRAGMA foreign_keys = ON")
        connection.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        connection.execute("BEGIN")
        route_ids = insert_routes(connection, information, excel_routes)
        location_ids = insert_locations(connection, information)
        route_stop_ids = insert_route_stops(connection, information, route_ids, location_ids)
        insert_schools(connection, information, excel_routes, route_ids, location_ids)
        matrix_cells = insert_distance_matrices(connection, information, route_ids, route_stop_ids)
        connection.commit()
        counts = verify_database(connection, information, matrix_cells)
        connection.close()
        os.replace(temporary_path, DATABASE_PATH)
        print(f"Base creada: {DATABASE_PATH.name}")
        print(f"Filas: {counts}; celdas de matriz: {matrix_cells}")
    except Exception:
        if temporary_path.exists():
            temporary_path.unlink()
        raise


if __name__ == "__main__":
    build_database()
