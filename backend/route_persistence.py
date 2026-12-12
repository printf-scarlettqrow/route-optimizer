from .domain import STUDENT_LEVELS, next_route_code
from .errors import ApiError

ROUTE_DEPENDENT_TABLES = (
    "comparacion_actual",
    "alumnos_parada_colegio",
    "distancia_parada",
    "recorrido_colegio",
    "recorrido_parada",
)


def delete_route_contents(connection, route_id):
    """Delete everything hanging off a route, keeping the recorrido row itself."""
    for table in ROUTE_DEPENDENT_TABLES:
        connection.execute(f"DELETE FROM {table} WHERE recorrido_id = ?", (route_id,))


def apply_schedules(connection, route_id, school_id, times):
    old_schedule_id = connection.execute(
        "SELECT horario_id FROM recorrido_colegio WHERE recorrido_id=? AND colegio_id=?",
        (route_id, school_id),
    ).fetchone()["horario_id"]
    schedule = connection.execute(
        "SELECT id FROM horario_colegio WHERE colegio_id=? "
        "AND entrada_lunes_jueves_min IS ? AND salida_lunes_jueves_min IS ? "
        "AND entrada_viernes_min IS ? AND salida_viernes_min IS ? LIMIT 1",
        (school_id, *times),
    ).fetchone()
    if schedule is None:
        schedule_id = connection.execute(
            "INSERT INTO horario_colegio (colegio_id,entrada_lunes_jueves_min,"
            "salida_lunes_jueves_min,entrada_viernes_min,salida_viernes_min) "
            "VALUES (?,?,?,?,?)",
            (school_id, *times),
        ).lastrowid
    else:
        schedule_id = schedule["id"]
    connection.execute(
        "UPDATE recorrido_colegio SET horario_id=? WHERE recorrido_id=? AND colegio_id=?",
        (schedule_id, route_id, school_id),
    )
    if old_schedule_id is not None and old_schedule_id != schedule_id:
        connection.execute(
            "DELETE FROM horario_colegio WHERE id=? AND colegio_id=? AND NOT EXISTS "
            "(SELECT 1 FROM recorrido_colegio WHERE horario_id=? AND colegio_id=?)",
            (old_schedule_id, school_id, old_schedule_id, school_id),
        )


def route_attribute_values(data):
    return (
        int(data["permite_dos_vueltas"]),
        int(data["requiere_auxiliar"]),
        data["total_estudiantes"],
        int(data["alumnos_por_parada"]),
        *(data[f"alumnos_{level}"] for level in STUDENT_LEVELS),
    )


def insert_manual_route(connection, data):
    code = next_route_code(connection)
    route_id = connection.execute(
        "INSERT INTO recorrido (codigo, comuna, origen, permite_dos_vueltas, requiere_auxiliar, "
        "total_estudiantes, alumnos_por_parada, "
        "alumnos_basica, alumnos_media, alumnos_parvulos, alumnos_laboral) "
        "VALUES (?, ?, 'nueva', ?, ?, ?, ?, ?, ?, ?, ?)",
        (code, data["comuna"], *route_attribute_values(data)),
    ).lastrowid
    return route_id, code


def reset_manual_route(connection, data, route_id):
    """Clear an edited route's contents and update its attributes; keep school schedules."""
    route = connection.execute(
        "SELECT codigo, comuna FROM recorrido WHERE id = ?", (route_id,)
    ).fetchone()
    if route is None:
        raise ApiError("No existe el recorrido que intentas editar.", 404)
    code = route["codigo"]
    if route["comuna"] != data["comuna"]:
        raise ApiError("No se puede cambiar la comuna de una ruta existente.", 400)
    schedules = {
        row["colegio_id"]: row["horario_id"]
        for row in connection.execute(
            "SELECT colegio_id, horario_id FROM recorrido_colegio WHERE recorrido_id = ?",
            (route_id,),
        )
    }
    delete_route_contents(connection, route_id)
    connection.execute(
        "UPDATE recorrido SET permite_dos_vueltas = ?, requiere_auxiliar = ?, "
        "total_estudiantes = ?, alumnos_por_parada = ?, alumnos_basica = ?, "
        "alumnos_media = ?, alumnos_parvulos = ?, alumnos_laboral = ? WHERE id = ?",
        (*route_attribute_values(data), route_id),
    )
    return code, schedules


def insert_route_stops(connection, route_id, preview):
    """Insert stops in entry order with their distance matrix; return stop id -> row id."""
    route_parada_ids = preview["route_parada_ids"]
    row_ids = {}
    for position, stop_id in enumerate(route_parada_ids, start=1):
        row_ids[stop_id] = connection.execute(
            "INSERT INTO recorrido_parada (recorrido_id, posicion, parada_id) VALUES (?, ?, ?)",
            (route_id, position, stop_id),
        ).lastrowid
    connection.executemany(
        "INSERT INTO distancia_parada "
        "(recorrido_id, origen_parada_id, destino_parada_id, distancia_km) "
        "VALUES (?, ?, ?, ?)",
        [
            (
                route_id,
                row_ids[origin],
                row_ids[destination],
                preview["matrix_km"][origin_index][destination_index],
            )
            for origin_index, origin in enumerate(route_parada_ids)
            for destination_index, destination in enumerate(route_parada_ids)
        ],
    )
    return row_ids


def insert_route_schools(connection, route_id, data, existing_schedules):
    connection.executemany(
        "INSERT INTO recorrido_colegio (recorrido_id, colegio_id, horario_id) VALUES (?, ?, ?)",
        [
            (route_id, college_id, existing_schedules.get(college_id))
            for college_id in data["colegio_ids"]
        ],
    )
    connection.executemany(
        "INSERT INTO alumnos_colegio_recorrido "
        "(recorrido_id, colegio_id, cantidad_alumnos, alumnos_basica, alumnos_media, "
        "alumnos_parvulos, alumnos_laboral) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [
            (
                route_id,
                item["colegio_id"],
                item["cantidad_alumnos"],
                *(item["estudiantes_por_nivel"][level] for level in STUDENT_LEVELS),
            )
            for item in data["school_student_categories"]
        ],
    )
    for schedule in data.get("school_schedules", []):
        apply_schedules(connection, route_id, schedule["school_id"], schedule["times"])


def insert_stop_assignments(connection, route_id, assignments, row_ids):
    connection.executemany(
        "INSERT INTO alumnos_parada_colegio "
        "(recorrido_id, recorrido_parada_id, colegio_id, cantidad_alumnos, "
        "alumnos_basica, alumnos_media, alumnos_parvulos, alumnos_laboral) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [
            (
                route_id,
                row_ids[item["parada_id"]],
                item["colegio_id"],
                item["cantidad_alumnos"],
                *(
                    [item["estudiantes_por_nivel"][level] for level in STUDENT_LEVELS]
                    if item["estudiantes_por_nivel"] is not None
                    else [None] * 4
                ),
            )
            for item in assignments
        ],
    )


def insert_route_comparison(connection, route_id, preview, row_ids, two_schools=False):
    connection.execute(
        "INSERT INTO comparacion_actual (recorrido_id, enfoque) VALUES (?, ?)",
        (route_id, preview["enfoque"] if two_schools else None),
    )
    connection.executemany(
        "INSERT INTO comparacion_parada "
        "(recorrido_id, configuracion, posicion, recorrido_parada_id) VALUES (?, ?, ?, ?)",
        [
            (route_id, configuration, position, row_ids[stop_id])
            for configuration, order in (
                ("entrada", preview["route_parada_ids"]),
                ("optimizada", preview["solution_parada_ids"]),
            )
            for position, stop_id in enumerate(order, start=1)
        ],
    )


def persist_manual_route(connection, data, preview, route_id=None):
    if route_id is None:
        route_id, code = insert_manual_route(connection, data)
        existing_schedules = {}
    else:
        code, existing_schedules = reset_manual_route(connection, data, route_id)
    row_ids = insert_route_stops(connection, route_id, preview)
    insert_route_schools(connection, route_id, data, existing_schedules)
    insert_stop_assignments(connection, route_id, preview["assignments"], row_ids)
    insert_route_comparison(
        connection, route_id, preview, row_ids, two_schools=len(data["colegio_ids"]) == 2
    )
    return code
