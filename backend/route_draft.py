"""Stops for the route wizard, read from the Paradas sheet of a routes workbook.

Points missing from the catalog are created in the route's commune, like stops created by hand
in the wizard.
"""

import math

from .catalog_points import (
    assign_commune_if_missing,
    catalog_points_by_coordinate,
    ensure_school,
    insert_catalog_point,
)
from .coordinates import coordinate_key
from .domain import STUDENT_LEVELS
from .route_workbook import KIND_SCHOOL, LEVEL_HEADERS, kind_of, text
from .spreadsheets import is_blank, norm

LEVEL_FIELDS = tuple(zip(LEVEL_HEADERS, STUDENT_LEVELS, strict=True))
MAX_ROUTE_POINTS = 100


def number(value, field, row):
    if isinstance(value, bool) or is_blank(value):
        raise ValueError(f"Fila {row}: {field} es obligatorio y debe ser numérico.")
    try:
        parsed = float(str(value).strip().replace(",", "."))
    except (TypeError, ValueError):
        raise ValueError(f"Fila {row}: {field} debe ser numérico.") from None
    if not math.isfinite(parsed):
        raise ValueError(f"Fila {row}: {field} debe ser numérico.")
    return parsed


def coordinate(record):
    latitude = number(record.get("Latitud"), "Latitud", record["row"])
    longitude = number(record.get("Longitud"), "Longitud", record["row"])
    if not -90 <= latitude <= 90 or not -180 <= longitude <= 180:
        raise ValueError(f"Fila {record['row']}: coordenadas fuera de rango.")
    return coordinate_key(latitude, longitude)


def stop_student_levels(record, row):
    levels = []
    for field, level in LEVEL_FIELDS:
        value = record.get(field)
        count = 0 if is_blank(value) else number(value, field, row)
        if count < 0 or int(count) != count:
            raise ValueError(
                f"Fila {row}: {field} debe ser un entero no negativo; "
                "deja la celda vacía si corresponde a 0."
            )
        if count:
            levels.append({"level": level, "students": int(count)})
    return levels


def order_of(record):
    try:
        return float(record.get("Orden"))
    except (TypeError, ValueError):
        return math.inf


def wizard_stop_records(records, schools, mode):
    """Stop rows (school rows skipped) matched to the wizard's schools, in Orden order.

    Returns the stop records and the name given to each coordinate.
    """
    codes = {text(record.get("Código de ruta")).upper() for record in records} - {""}
    if len(codes) > 1:
        raise ValueError(
            "El archivo tiene varias rutas. Deja solo las filas de una ruta, "
            "o usa Importar para cargarlas en masa."
        )
    aliases = {}
    for index, school in enumerate(schools, start=1):
        aliases[norm(school["name"])] = school
        aliases[str(index)] = school
    names = " o ".join(f"«{school['name']}»" for school in schools)
    stops = []
    for record in sorted(records, key=order_of):
        row = record["row"]
        kind = kind_of(record)
        if kind == KIND_SCHOOL:
            continue
        if kind is None:
            raise ValueError(f"Fila {row}: Tipo debe ser Parada o Colegio.")
        target = text(record.get("Va al colegio"))
        school = schools[0] if not target and len(schools) == 1 else aliases.get(norm(target))
        if school is None:
            raise ValueError(f"Fila {row}: en «Va al colegio» escribe {names}.")
        stop = {
            "row": row,
            "name": text(record.get("Nombre")),
            "key": coordinate(record),
            "assigned_school": school["name"],
        }
        if mode == "by_stop":
            stop["student_levels"] = stop_student_levels(record, row)
            stop["students"] = sum(level["students"] for level in stop["student_levels"])
        stops.append(stop)
    if not stops:
        raise ValueError("La hoja Paradas no tiene filas de paradas.")
    if len({stop["key"] for stop in stops}) > MAX_ROUTE_POINTS - len(schools):
        raise ValueError(f"La ruta supera el máximo de {MAX_ROUTE_POINTS} puntos.")
    seen, names_per_stop = set(), {}
    for stop in stops:
        key = stop["key"]
        if stop["name"]:
            if key in names_per_stop and norm(names_per_stop[key]) != norm(stop["name"]):
                raise ValueError(
                    f"Fila {stop['row']}: repite el mismo nombre al compartir coordenadas."
                )
            names_per_stop[key] = stop["name"]
        if (key, norm(stop["assigned_school"])) in seen:
            raise ValueError(f"Fila {stop['row']}: usa una sola fila por parada y colegio.")
        seen.add((key, norm(stop["assigned_school"])))
    return stops, names_per_stop


class DraftCatalog:
    """Resolve rows to catalog points, creating the missing ones in the commune."""

    def __init__(self, connection, commune, names_per_stop):
        self.connection = connection
        self.commune = commune
        self.names_per_stop = names_per_stop
        self.points = catalog_points_by_coordinate(connection)
        self.created_point_ids = set()
        self.reused_point_ids = set()
        self.created_schools = 0

    def resolve(self, record, is_school):
        matches = self.points.get(record["key"], [])
        if len(matches) > 1:
            raise ValueError(
                f"Fila {record['row']}: las coordenadas coinciden con más de un registro "
                "del catálogo."
            )
        point = self.reuse(record, matches[0]) if matches else self.create(record)
        if is_school and ensure_school(self.connection, point):
            self.created_schools += 1
        return point

    def reuse(self, record, point):
        if point["commune"] not in (None, self.commune):
            raise ValueError(
                f"Fila {record['row']}: las coordenadas existentes pertenecen a otra comuna."
            )
        assign_commune_if_missing(self.connection, point, self.commune)
        if point["id"] not in self.created_point_ids:
            self.reused_point_ids.add(point["id"])
        return point

    def create(self, record):
        key = record["key"]
        name = record["name"] or self.names_per_stop.get(key)
        if not name:
            raise ValueError(
                f"Fila {record['row']}: no hay una parada en el catálogo con las coordenadas "
                f"{key[0]}, {key[1]}. Completa Nombre para crearla "
                "o corrige las coordenadas para reutilizar una existente."
            )
        point = insert_catalog_point(self.connection, self.points, key, name, self.commune)
        # The draft echoes the row's own name, even when the stored name came from another row.
        point["name"] = record["name"]
        self.created_point_ids.add(point["id"])
        return point

    def changes(self):
        return {
            "created_points": len(self.created_point_ids),
            "created_schools": self.created_schools,
            "reused_points": len(self.reused_point_ids),
        }


def point_coordinate(point):
    return {"latitude": point["latitude"], "longitude": point["longitude"]}


def wizard_stops(connection, commune, mode, schools, stops, names_per_stop):
    """Wizard stops for the rows, with `created` marking points new to the catalog."""
    catalog = DraftCatalog(connection, commune, names_per_stop)
    school_ids = {norm(school["name"]): school["schoolId"] for school in schools}
    stops_by_key = {}
    for record in stops:
        point = catalog.resolve(record, False)
        stop = stops_by_key.setdefault(
            record["key"],
            {
                "stopId": str(point["id"]),
                "name": point["name"] or record["name"],
                "coordinate": point_coordinate(point),
                "assignedSchoolIds": [],
                "studentsBySchool": {},
                "studentLevelsBySchool": {},
                "created": point["id"] in catalog.created_point_ids,
            },
        )
        school_id = school_ids[norm(record["assigned_school"])]
        stop["assignedSchoolIds"].append(school_id)
        stop["studentsBySchool"][school_id] = record.get("students") if mode == "by_stop" else None
        stop["studentLevelsBySchool"][school_id] = [
            {"level": level["level"], "count": str(level["students"])}
            for level in record.get("student_levels", [])
        ]
    return list(stops_by_key.values()), catalog.changes()
