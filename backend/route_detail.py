from pathlib import Path

from flask import current_app

from .build_database import match_school_rows, read_excel_routes
from .domain import STUDENT_LEVELS
from .errors import ApiError
from .osrm import OSRMUnavailable
from .road_network import road_geometry
from .route_schedule import route_arrivals
from .route_summaries import route_summary


def level_counts(row):
    """Per-level counts of a row, or None when any level is unknown."""
    if any(row[f"alumnos_{level}"] is None for level in STUDENT_LEVELS):
        return None
    return {level: row[f"alumnos_{level}"] for level in STUDENT_LEVELS}


def stop_school_assignments(connection, route_stop_id, students_by_stop):
    assigned = connection.execute(
        "SELECT c.id, p.nombre, a.cantidad_alumnos, a.alumnos_basica, "
        "a.alumnos_media, a.alumnos_parvulos, a.alumnos_laboral "
        "FROM alumnos_parada_colegio a JOIN colegio c ON c.id = a.colegio_id "
        "JOIN parada p ON p.id = c.parada_id WHERE a.recorrido_parada_id = ? "
        "ORDER BY c.id",
        (route_stop_id,),
    ).fetchall()
    return [
        {
            "id": item["id"],
            "nombre": item["nombre"],
            "cantidad_alumnos": item["cantidad_alumnos"] if students_by_stop else None,
            "estudiantes_por_nivel": level_counts(item) if students_by_stop else None,
        }
        for item in assigned
    ]


def ordered_route_stops(connection, route_stop_ids, students_by_stop):
    if not route_stop_ids:
        return []
    placeholders = ",".join("?" for _ in route_stop_ids)
    stop_rows = connection.execute(
        "SELECT rp.id, rp.parada_id, rp.posicion, p.nombre, p.latitud, p.longitud "
        "FROM recorrido_parada rp JOIN parada p ON p.id = rp.parada_id "
        f"WHERE rp.id IN ({placeholders})",
        route_stop_ids,
    ).fetchall()
    by_id = {stop["id"]: stop for stop in stop_rows}
    return [
        {
            "id": by_id[stop_id]["id"],
            "parada_id": by_id[stop_id]["parada_id"],
            "posicion": position,
            "nombre": by_id[stop_id]["nombre"],
            "latitud": by_id[stop_id]["latitud"],
            "longitud": by_id[stop_id]["longitud"],
            "colegios": stop_school_assignments(connection, stop_id, students_by_stop),
        }
        for position, stop_id in enumerate(route_stop_ids, start=1)
    ]


def geometry_for(stops):
    if len(stops) < 2:
        return []
    try:
        return road_geometry([(stop["latitud"], stop["longitud"]) for stop in stops])
    except OSRMUnavailable:
        return None


def tender_school_matches(code, school_rows):
    workbook_file = Path(current_app.config["SOURCE_DATA_DIR"]) / "rutas.xlsx"
    source_route = read_excel_routes(workbook_file, {code})[code]
    try:
        return match_school_rows(
            code,
            source_route["schools"],
            [{"id": school["id"], "name": school["nombre"]} for school in school_rows],
        )
    except ValueError:
        return []


def school_student_counts(connection, route, school_rows, route_total):
    """Students per school (total and by level) from the most specific source available."""
    totals = {school["id"]: None for school in school_rows}
    levels = {school["id"]: None for school in school_rows}
    saved_counts = connection.execute(
        "SELECT * FROM alumnos_colegio_recorrido WHERE recorrido_id = ?",
        (route["id"],),
    ).fetchall()
    if saved_counts:
        for count in saved_counts:
            totals[count["colegio_id"]] = count["cantidad_alumnos"]
            if (count_levels := level_counts(count)) is not None:
                levels[count["colegio_id"]] = count_levels
    elif route["origen"] == "licitacion":
        for excel_school, database_school in tender_school_matches(route["codigo"], school_rows):
            levels[database_school["id"]] = excel_school["student_categories"]
            totals[database_school["id"]] = excel_school["total_students"]
    elif route["alumnos_por_parada"]:
        for assignment in connection.execute(
            "SELECT colegio_id, COUNT(*) AS assignment_count, "
            "COUNT(cantidad_alumnos) AS known_count, SUM(cantidad_alumnos) AS total "
            "FROM alumnos_parada_colegio WHERE recorrido_id = ? GROUP BY colegio_id",
            (route["id"],),
        ):
            if assignment["assignment_count"] == assignment["known_count"]:
                totals[assignment["colegio_id"]] = assignment["total"]
    elif len(school_rows) == 1:
        totals[school_rows[0]["id"]] = route_total
    return totals, levels


def has_unknown_pickup(connection, route_id):
    return (
        connection.execute(
            "SELECT 1 FROM recorrido_parada rp "
            "WHERE rp.recorrido_id = ? "
            "AND NOT EXISTS (SELECT 1 FROM colegio c WHERE c.parada_id = rp.parada_id) "
            "AND (NOT EXISTS (SELECT 1 FROM alumnos_parada_colegio a "
            "WHERE a.recorrido_parada_id = rp.id) "
            "OR EXISTS (SELECT 1 FROM alumnos_parada_colegio a "
            "WHERE a.recorrido_parada_id = rp.id AND a.cantidad_alumnos IS NULL)) "
            "LIMIT 1",
            (route_id,),
        ).fetchone()
        is not None
    )


def route_student_total(connection, route_id, route_total, school_totals):
    """The stored route total, or the school sum when every pickup's count is known."""
    if (
        route_total is None
        and school_totals
        and all(count is not None for count in school_totals.values())
        and not has_unknown_pickup(connection, route_id)
    ):
        return sum(school_totals.values())
    return route_total


def route_detail(connection, code):
    row = connection.execute("SELECT * FROM recorrido WHERE codigo = ?", (code,)).fetchone()
    if row is None:
        raise ApiError(f"No existe el recorrido {code!r}.", 404)
    summary = route_summary(connection, row)
    school_rows = connection.execute(
        "SELECT c.id, p.nombre, h.entrada_lunes_jueves_min FROM recorrido_colegio rc "
        "JOIN colegio c ON c.id = rc.colegio_id JOIN parada p ON p.id = c.parada_id "
        "LEFT JOIN horario_colegio h ON h.id = rc.horario_id "
        "WHERE rc.recorrido_id = ? ORDER BY c.id",
        (row["id"],),
    ).fetchall()

    students_by_stop = bool(row["alumnos_por_parada"])
    original = ordered_route_stops(connection, summary["stops"], students_by_stop)
    optimized = (
        ordered_route_stops(connection, summary["optimized_order"], students_by_stop)
        if summary["optimized_order"]
        else None
    )
    school_totals, school_levels = school_student_counts(
        connection, row, school_rows, summary["total_students"]
    )
    student_total = route_student_total(
        connection, row["id"], summary["total_students"], school_totals
    )
    approach = connection.execute(
        "SELECT enfoque FROM comparacion_actual WHERE recorrido_id = ?", (row["id"],)
    ).fetchone()
    return {
        "route": {
            "id": row["id"],
            "origen": summary["origin"],
            "codigo": row["codigo"],
            "comuna": summary["comuna"],
            "permite_dos_vueltas": bool(row["permite_dos_vueltas"]),
            "requiere_auxiliar": bool(row["requiere_auxiliar"]),
            "total_estudiantes": student_total,
            "alumnos_por_parada": summary["students_by_stop"],
            "alumnos_basica": summary["alumnos_basica"],
            "alumnos_media": summary["alumnos_media"],
            "alumnos_parvulos": summary["alumnos_parvulos"],
            "alumnos_laboral": summary["alumnos_laboral"],
            "colegios": [
                {
                    "id": school["id"],
                    "nombre": school["nombre"],
                    "total_estudiantes": school_totals[school["id"]],
                    "estudiantes_por_nivel": school_levels[school["id"]],
                    "entrada_min": school["entrada_lunes_jueves_min"],
                }
                for school in school_rows
            ],
        },
        "original": original,
        "optimized": optimized,
        "distance_original_km": summary["distancia_original_km"],
        "distance_optimized_km": summary["distancia_optimizada_km"],
        "original_geometry": geometry_for(original),
        "optimized_geometry": geometry_for(optimized) if optimized else None,
        # Strategy behind a two-school route's optimized order; None when unknown or one school.
        "enfoque": approach["enfoque"] if approach else None,
        # Estimated minute of the day at each stop of each order (see route_schedule).
        "arrivals_original": route_arrivals(connection, row["id"], summary["stops"]),
        "arrivals_optimized": route_arrivals(connection, row["id"], summary["optimized_order"]),
    }
