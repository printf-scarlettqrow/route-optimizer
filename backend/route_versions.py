"""Earlier versions of each route, saved right before the app changes it, so a change can be undone.

A version holds the route's own rows (stops in order, schools, student counts, distances and the
saved comparison), not the shared catalog: stops and schools are referenced by id. Only the last
KEEP versions of a route are kept. Deleting a route deletes its versions.
"""

import json
import sqlite3
from itertools import pairwise

from .errors import ApiError
from .migrations import table_columns
from .route_persistence import delete_route_contents

KEEP = 10
# Rows of a route keyed by recorrido_id; recorrido_parada ids are remapped on restore.
TABLES = (
    "recorrido_parada",
    "recorrido_colegio",
    "alumnos_colegio_recorrido",
    "alumnos_parada_colegio",
    "distancia_parada",
    "comparacion_actual",
    "comparacion_parada",
)
# Columns that point at recorrido_parada.id, per table.
STOP_REFERENCES = {
    "alumnos_parada_colegio": ("recorrido_parada_id",),
    "distancia_parada": ("origen_parada_id", "destino_parada_id"),
    "comparacion_parada": ("recorrido_parada_id",),
}
# Route attributes a version brings back; the code, commune and origin never change.
ROUTE_FIELDS = (
    "permite_dos_vueltas",
    "requiere_auxiliar",
    "total_estudiantes",
    "alumnos_por_parada",
    "alumnos_basica",
    "alumnos_media",
    "alumnos_parvulos",
    "alumnos_laboral",
)


def rows(connection, table, route_id):
    cursor = connection.execute(f"SELECT * FROM {table} WHERE recorrido_id = ?", (route_id,))
    names = [column[0] for column in cursor.description]
    return [dict(zip(names, row, strict=True)) for row in cursor]


def save_version(connection, route_id, reason):
    """Store the route as it is now; call inside the transaction, before changing it."""
    record = connection.execute(
        f"SELECT {', '.join(ROUTE_FIELDS)} FROM recorrido WHERE id = ?", (route_id,)
    ).fetchone()
    if record is None:
        return
    data = {
        "recorrido": dict(zip(ROUTE_FIELDS, record, strict=True)),
        **{table: rows(connection, table, route_id) for table in TABLES},
    }
    connection.execute(
        "INSERT INTO version_recorrido (recorrido_id, motivo, datos) VALUES (?, ?, ?)",
        (route_id, reason, json.dumps(data)),
    )
    connection.execute(
        "DELETE FROM version_recorrido WHERE recorrido_id = ? AND id NOT IN ("
        "SELECT id FROM version_recorrido WHERE recorrido_id = ? ORDER BY id DESC LIMIT ?)",
        (route_id, route_id, KEEP),
    )


def entered_km(data):
    """Distance of the version's stops in entry order; None when its matrix is incomplete."""
    order = [row["id"] for row in sorted(data["recorrido_parada"], key=lambda row: row["posicion"])]
    distances = {
        (row["origen_parada_id"], row["destino_parada_id"]): row["distancia_km"]
        for row in data["distancia_parada"]
    }
    legs = [distances.get(pair) for pair in pairwise(order)]
    return None if any(leg is None for leg in legs) else round(sum(legs), 3)


def list_versions(connection, route_id):
    versions = []
    for row in connection.execute(
        "SELECT id, creada_en, motivo, datos FROM version_recorrido WHERE recorrido_id = ? "
        "ORDER BY id DESC",
        (route_id,),
    ):
        data = json.loads(row[3])
        schools = {item["colegio_id"] for item in data["recorrido_colegio"]}
        versions.append(
            {
                "id": row[0],
                "created_at": row[1],
                "reason": row[2],
                "stops": len(data["recorrido_parada"]) - len(schools),
                "schools": len(schools),
                "entered_km": entered_km(data),
            }
        )
    return versions


def restore_version(connection, route_id, version_id):
    """Put the route back as the version saved it; the current state becomes a version too."""
    row = connection.execute(
        "SELECT datos FROM version_recorrido WHERE id = ? AND recorrido_id = ?",
        (version_id, route_id),
    ).fetchone()
    if row is None:
        raise ApiError("No existe esa versión de la ruta.", 404)
    data = json.loads(row[0])
    save_version(connection, route_id, "Antes de volver a una versión anterior")
    delete_route_contents(connection, route_id)
    route = data["recorrido"]
    connection.execute(
        f"UPDATE recorrido SET {', '.join(f'{field} = ?' for field in route)} WHERE id = ?",
        (*route.values(), route_id),
    )
    stop_ids = {}
    try:
        for stop in sorted(data["recorrido_parada"], key=lambda item: item["posicion"]):
            stop_ids[stop["id"]] = connection.execute(
                "INSERT INTO recorrido_parada (recorrido_id, posicion, parada_id) VALUES (?, ?, ?)",
                (route_id, stop["posicion"], stop["parada_id"]),
            ).lastrowid
        for table in TABLES[1:]:
            columns = table_columns(connection, table)
            for item in data[table]:
                values = {key: value for key, value in item.items() if key in columns}
                for column in STOP_REFERENCES.get(table, ()):
                    values[column] = stop_ids[values[column]]
                connection.execute(
                    f"INSERT INTO {table} ({', '.join(values)}) "
                    f"VALUES ({', '.join('?' for _ in values)})",
                    tuple(values.values()),
                )
    except sqlite3.IntegrityError as error:
        raise ApiError(
            "Esta versión usa una parada, un colegio o un horario que ya no existe; no se puede "
            "volver a ella.",
            409,
        ) from error
