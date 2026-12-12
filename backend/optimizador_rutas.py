import sqlite3
from collections import Counter
from itertools import pairwise
from pathlib import Path

import pandas as pd

if __package__:
    from .solvers import solver_dos_colegios, solver_un_colegio
else:
    from solvers import solver_dos_colegios, solver_un_colegio


# Two-school strategies: schools last, flexible, one school after the other. With none requested,
# all are tried and the shortest valid route is saved, as the route wizard does.
ENFOQUES_DOS_COLEGIOS = ("CF", "F", "Seq2")


def _conectar(database_path):
    database_path = Path(database_path)
    if not database_path.is_file():
        raise FileNotFoundError(f"No existe la base de datos: {database_path}")
    connection = sqlite3.connect(database_path)
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def optimizar_recorrido(database_path, codigo, enfoque=None):
    """Optimize one route and replace its latest saved comparison atomically."""
    connection = _conectar(database_path)
    try:
        result = _optimizar_conexion(connection, codigo, enfoque)
    finally:
        connection.close()
    return result


def comparar_enfoques(database_path, codigo):
    """Each two-school strategy's distance on the stored matrix, unsaved; [] for one school."""
    connection = _conectar(database_path)
    try:
        problem = _problema(connection, codigo)
    finally:
        connection.close()
    if len(problem["college_ids"]) != 2:
        return []
    return [
        {key: candidate.get(key) for key in ("enfoque", "distancia_km", "error")}
        for candidate in (
            _resolver_dos_colegios(problem, enfoque, codigo, strict=False)
            for enfoque in ENFOQUES_DOS_COLEGIOS
        )
    ]


def _problema(connection, codigo):
    route_row = connection.execute(
        "SELECT id FROM recorrido WHERE codigo = ?", (codigo,)
    ).fetchone()
    if route_row is None:
        raise ValueError(f"No existe el recorrido {codigo!r}.")
    route_id = route_row[0]
    stop_ids = _paradas_del_recorrido(connection, route_id, codigo)
    college_ids = _colegios_del_recorrido(connection, route_id, codigo)
    school_nodes = _nodos_de_colegio(connection, route_id, codigo, college_ids)
    return {
        "route_id": route_id,
        "stop_ids": stop_ids,
        "college_ids": college_ids,
        "school_nodes": school_nodes,
        "matrix": _matriz_de_distancias(connection, route_id, codigo, stop_ids),
        "assignments": (
            _asignaciones(connection, route_id, codigo, stop_ids, school_nodes)
            if len(college_ids) == 2
            else None
        ),
    }


def _resolver_dos_colegios(problem, enfoque, codigo, strict=True):
    """Solve one strategy; with strict=False a strategy that cannot apply returns no route."""
    stop_ids, school_nodes, assignments = (
        problem["stop_ids"],
        problem["school_nodes"],
        problem["assignments"],
    )
    try:
        if enfoque == "F":
            _validar_paradas_asignadas(stop_ids, school_nodes, assignments)
        result = solver_dos_colegios(
            problem["matrix"],
            [school_nodes[college_id] for college_id in problem["college_ids"]],
            assignments,
            enfoque=enfoque,
        )
    except ValueError as error:
        if strict:
            raise
        return {"enfoque": enfoque, "ruta": None, "estado": "UNAVAILABLE", "error": str(error)}
    route = result["ruta"]
    if route is not None:
        expected_visits = Counter(stop_ids)
        if enfoque in ("Seq1", "Seq2"):
            # Sequential approaches visit stops shared by both schools twice.
            first, second = (
                assignments[school_nodes[college_id]] for college_id in problem["college_ids"]
            )
            expected_visits.update(set(first) & set(second))
        if Counter(route) != expected_visits:
            raise RuntimeError(
                f"El solver devolvió una secuencia de visitas inválida para {codigo!r}."
            )
    result["distancia_km"] = _distancia(problem["matrix"], route)
    result["error"] = None
    return result


def _distancia(matrix, route):
    if route is None:
        return None
    return float(sum(matrix.at[origin, destination] for origin, destination in pairwise(route)))


def _optimizar_conexion(connection, codigo, enfoque):
    problem = _problema(connection, codigo)
    stop_ids = problem["stop_ids"]

    if len(problem["college_ids"]) == 1:
        if enfoque not in (None, "CF"):
            raise ValueError("Los enfoques CF, F, Seq1 y Seq2 requieren dos colegios.")
        result = solver_un_colegio(
            problem["matrix"], [problem["school_nodes"][problem["college_ids"][0]]]
        )
        result["enfoque"] = "UN_COLEGIO"
        if result["ruta"] is not None and Counter(result["ruta"]) != Counter(stop_ids):
            raise RuntimeError(
                f"El solver devolvió una secuencia de visitas inválida para {codigo!r}."
            )
    elif enfoque is None:
        candidates = [
            _resolver_dos_colegios(problem, candidate, codigo, strict=False)
            for candidate in ENFOQUES_DOS_COLEGIOS
        ]
        solved = [candidate for candidate in candidates if candidate["ruta"] is not None]
        result = (
            min(solved, key=lambda candidate: candidate["distancia_km"])
            if solved
            else candidates[0]
        )
    else:
        result = _resolver_dos_colegios(problem, enfoque, codigo)

    optimized_route = result["ruta"]
    if optimized_route is None:
        result.update({"codigo": codigo, "entrada": stop_ids, "guardada": False})
        return result
    saved_approach = None if result["enfoque"] == "UN_COLEGIO" else result["enfoque"]
    _guardar_comparacion(connection, problem["route_id"], stop_ids, optimized_route, saved_approach)
    result.update({"codigo": codigo, "entrada": stop_ids, "guardada": True})
    return result


def _paradas_del_recorrido(connection, route_id, codigo):
    stop_ids = [
        row[0]
        for row in connection.execute(
            "SELECT id, posicion FROM recorrido_parada WHERE recorrido_id = ? ORDER BY posicion",
            (route_id,),
        )
    ]
    if not stop_ids:
        raise ValueError(f"El recorrido {codigo!r} no tiene paradas.")
    return stop_ids


def _colegios_del_recorrido(connection, route_id, codigo):
    college_ids = [
        row[0]
        for row in connection.execute(
            "SELECT colegio_id FROM recorrido_colegio WHERE recorrido_id = ? ORDER BY colegio_id",
            (route_id,),
        )
    ]
    if len(college_ids) not in (1, 2):
        raise ValueError(
            f"El recorrido {codigo!r} debe tener uno o dos colegios; tiene {len(college_ids)}."
        )
    return college_ids


def _nodos_de_colegio(connection, route_id, codigo, college_ids):
    """Map each school to the route stop row where the route reaches it."""
    school_rows = connection.execute(
        "SELECT rc.colegio_id, rp.id "
        "FROM recorrido_colegio rc "
        "JOIN colegio c ON c.id = rc.colegio_id "
        "JOIN recorrido_parada rp "
        "ON rp.recorrido_id = rc.recorrido_id AND rp.parada_id = c.parada_id "
        "WHERE rc.recorrido_id = ? ORDER BY rc.colegio_id",
        (route_id,),
    ).fetchall()
    if len(school_rows) != len(college_ids) or len({row[0] for row in school_rows}) != len(
        college_ids
    ):
        raise ValueError(f"Cada colegio de {codigo!r} debe aparecer una vez en su recorrido.")
    return dict(school_rows)


def _matriz_de_distancias(connection, route_id, codigo, stop_ids):
    distances = {
        (origin, destination): value
        for origin, destination, value in connection.execute(
            "SELECT origen_parada_id, destino_parada_id, distancia_km "
            "FROM distancia_parada WHERE recorrido_id = ?",
            (route_id,),
        )
    }
    expected_pairs = {(origin, destination) for origin in stop_ids for destination in stop_ids}
    missing_pairs = expected_pairs - distances.keys()
    if missing_pairs or any(distances[pair] is None for pair in expected_pairs):
        raise ValueError(
            f"Matriz de {codigo!r} incompleta: faltan {len(missing_pairs)} pares "
            "o hay distancias NULL."
        )
    return pd.DataFrame(
        [[distances[(origin, destination)] for destination in stop_ids] for origin in stop_ids],
        index=stop_ids,
        columns=stop_ids,
    )


def _asignaciones(connection, route_id, codigo, stop_ids, school_nodes):
    """Stops assigned to each school, keyed by the school's route stop."""
    route_stops = set(stop_ids)
    assignments = {school_node: [] for school_node in school_nodes.values()}
    for stop_id, college_id in connection.execute(
        "SELECT recorrido_parada_id, colegio_id "
        "FROM alumnos_parada_colegio WHERE recorrido_id = ? "
        "ORDER BY recorrido_parada_id, colegio_id",
        (route_id,),
    ):
        if stop_id not in route_stops:
            raise ValueError(f"Asignación apunta a parada ajena a {codigo!r}: {stop_id}.")
        assignments[school_nodes[college_id]].append(stop_id)
    return assignments


def _validar_paradas_asignadas(stop_ids, school_nodes, assignments):
    assigned_stops = {stop_id for stops in assignments.values() for stop_id in stops}
    unassigned_stops = [
        stop_id
        for stop_id in stop_ids
        if stop_id not in school_nodes.values() and stop_id not in assigned_stops
    ]
    if unassigned_stops:
        raise ValueError(
            f"El enfoque F requiere asignar todas las paradas; faltan {unassigned_stops}."
        )


def _guardar_comparacion(connection, route_id, original_route, optimized_route, enfoque=None):
    """Replace the route's saved comparison atomically."""
    with connection:
        connection.execute(
            "INSERT OR IGNORE INTO comparacion_actual (recorrido_id) VALUES (?)",
            (route_id,),
        )
        connection.execute(
            "UPDATE comparacion_actual SET creada_en = CURRENT_TIMESTAMP, enfoque = ? "
            "WHERE recorrido_id = ?",
            (enfoque, route_id),
        )
        connection.execute("DELETE FROM comparacion_parada WHERE recorrido_id = ?", (route_id,))
        connection.executemany(
            "INSERT INTO comparacion_parada "
            "(recorrido_id, configuracion, posicion, recorrido_parada_id) "
            "VALUES (?, ?, ?, ?)",
            [
                (route_id, configuration, position, stop_id)
                for configuration, route in (
                    ("entrada", original_route),
                    ("optimizada", optimized_route),
                )
                for position, stop_id in enumerate(route, start=1)
            ],
        )
