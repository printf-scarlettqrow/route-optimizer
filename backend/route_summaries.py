from itertools import pairwise


def route_distance(connection, route_id, stop_ids):
    if len(stop_ids) < 2:
        return 0.0
    rows = connection.execute(
        "SELECT origen_parada_id, destino_parada_id, distancia_km "
        "FROM distancia_parada WHERE recorrido_id = ?",
        (route_id,),
    ).fetchall()
    distances = {(row[0], row[1]): row[2] for row in rows}
    total = 0.0
    for origin, destination in pairwise(stop_ids):
        value = distances.get((origin, destination))
        if value is None:
            return None
        total += value
    return round(total, 3)


def route_summary(connection, row):
    route_id = row["id"]
    original_rows = connection.execute(
        "SELECT rp.id, NOT EXISTS (SELECT 1 FROM colegio c WHERE c.parada_id = rp.parada_id) "
        "FROM recorrido_parada rp WHERE rp.recorrido_id = ? ORDER BY rp.posicion",
        (route_id,),
    ).fetchall()
    original = [item[0] for item in original_rows]
    non_school_stops = sum(item[1] for item in original_rows)
    optimized = [
        item[0]
        for item in connection.execute(
            "SELECT recorrido_parada_id FROM comparacion_parada "
            "WHERE recorrido_id = ? AND configuracion = 'optimizada' ORDER BY posicion",
            (route_id,),
        )
    ]
    saved = (
        connection.execute(
            "SELECT 1 FROM comparacion_actual WHERE recorrido_id = ?", (route_id,)
        ).fetchone()
        is not None
    )
    has_optimized_order = saved and bool(optimized)
    schools = [
        item[0]
        for item in connection.execute(
            "SELECT colegio_id FROM recorrido_colegio WHERE recorrido_id = ? ORDER BY colegio_id",
            (route_id,),
        )
    ]
    return {
        "origin": row["origen"],
        "id": route_id,
        "codigo": row["codigo"],
        "comuna": row["comuna"],
        "stops": original,
        "schools": schools,
        "non_school_stops": non_school_stops,
        "total_students": row["total_estudiantes"],
        "students_by_stop": bool(row["alumnos_por_parada"]),
        "alumnos_basica": row["alumnos_basica"],
        "alumnos_media": row["alumnos_media"],
        "alumnos_parvulos": row["alumnos_parvulos"],
        "alumnos_laboral": row["alumnos_laboral"],
        "requires_auxiliary": bool(row["requiere_auxiliar"]),
        "optimized_order": optimized if has_optimized_order else None,
        "optimizada": saved,
        "distancia_original_km": route_distance(connection, route_id, original),
        "distancia_optimizada_km": (
            route_distance(connection, route_id, optimized) if has_optimized_order else None
        ),
    }


def summary_json(connection, summary):
    return {
        "id": summary["id"],
        "codigo": summary["codigo"],
        "comuna": summary["comuna"],
        "origen": summary["origin"],
        "paradas": len(summary["stops"]),
        "colegios": len(summary["schools"]),
        "paradas_no_escolares": summary["non_school_stops"],
        "total_estudiantes": summary["total_students"],
        "alumnos_por_parada": summary["students_by_stop"],
        "alumnos_basica": summary["alumnos_basica"],
        "alumnos_media": summary["alumnos_media"],
        "alumnos_parvulos": summary["alumnos_parvulos"],
        "alumnos_laboral": summary["alumnos_laboral"],
        "requiere_auxiliar": summary["requires_auxiliary"],
        "optimizada": summary["optimizada"],
        "distancia_original_km": summary["distancia_original_km"],
        "distancia_optimizada_km": summary["distancia_optimizada_km"],
        "parada_nombres": [
            item[0]
            for item in connection.execute(
                "SELECT p.nombre FROM recorrido_parada rp "
                "JOIN parada p ON p.id = rp.parada_id "
                "WHERE rp.recorrido_id = ? ORDER BY rp.posicion",
                (summary["id"],),
            )
        ],
    }


def distinct_route_items(connection, route_ids):
    """Distinct schools and non-school stops served by the given routes."""
    if not route_ids:
        return set(), set()
    placeholders = ",".join("?" for _ in route_ids)
    schools = {
        row[0]
        for row in connection.execute(
            "SELECT DISTINCT colegio_id FROM recorrido_colegio "
            f"WHERE recorrido_id IN ({placeholders})",
            route_ids,
        )
    }
    stops = {
        row[0]
        for row in connection.execute(
            f"SELECT DISTINCT rp.parada_id FROM recorrido_parada rp "
            f"WHERE rp.recorrido_id IN ({placeholders}) "
            "AND NOT EXISTS (SELECT 1 FROM colegio c WHERE c.parada_id = rp.parada_id)",
            route_ids,
        )
    }
    return schools, stops


def metrics_for(connection, summaries):
    schools, stops = distinct_route_items(connection, [item["id"] for item in summaries])
    original = [
        item["distancia_original_km"]
        for item in summaries
        if item["distancia_original_km"] is not None
    ]
    optimized = [
        item["distancia_optimizada_km"]
        for item in summaries
        if item["distancia_optimizada_km"] is not None
    ]
    saved = [
        item["distancia_original_km"] - item["distancia_optimizada_km"]
        for item in summaries
        if item["distancia_original_km"] is not None and item["distancia_optimizada_km"] is not None
    ]
    return {
        "routes": len(summaries),
        "schools": len(schools),
        "stops": len(stops),
        "optimized": sum(item["optimizada"] for item in summaries),
        "distance_original_km": round(sum(original), 3),
        "distance_optimized_km": round(sum(optimized), 3),
        "distance_saved_km": round(sum(saved), 3),
    }
