import hashlib
import json
from collections import Counter
from dataclasses import dataclass
from functools import partial
from itertools import pairwise

import pandas as pd

from .domain import get_commune
from .errors import ApiError
from .road_network import load_coordinates, matrix_for_coordinates
from .route_calculations import route_calculations
from .solvers import solver_dos_colegios, solver_un_colegio

STALE_PREVIEW_MESSAGE = "La vista previa quedó obsoleta; genere una nueva vista previa."
APPROACH_STRATEGIES = (
    ("schools-last", "Colegios al final", ("CF",)),
    ("flexible", "Orden flexible", ("F",)),
    ("sequential", "Un colegio y luego el otro", ("Seq2",)),
)


def ensure_stops_exist(connection, stop_ids):
    if not stop_ids:
        return
    placeholders = ",".join("?" for _ in stop_ids)
    existing = {
        row[0]
        for row in connection.execute(
            f"SELECT id FROM parada WHERE id IN ({placeholders})", stop_ids
        )
    }
    missing = [stop_id for stop_id in stop_ids if stop_id not in existing]
    if missing:
        raise ApiError(f"No existen las paradas: {missing}.", 404)


def edited_route_id(connection, data, commune):
    """Id of the route being edited, or None for a new route."""
    if not data.get("route_code"):
        return None
    route = connection.execute(
        "SELECT id, comuna FROM recorrido WHERE codigo = ?", (data["route_code"],)
    ).fetchone()
    if route is None:
        raise ApiError(f"No existe el recorrido {data['route_code']!r}.", 404)
    if route["comuna"] != commune:
        raise ApiError("La ruta editada debe mantener su comuna.", 400)
    return route["id"]


def commune_pickup_catalog(connection, data, commune):
    local_stops = {
        row[0]
        for row in connection.execute(
            "SELECT DISTINCT rp.parada_id FROM recorrido_parada rp "
            "JOIN recorrido r ON r.id = rp.recorrido_id "
            "WHERE r.comuna = ? "
            "UNION SELECT id FROM parada WHERE comuna = ?",
            (commune, commune),
        )
    }
    school_stops = {
        row[0]
        for row in connection.execute(
            "SELECT DISTINCT c.parada_id FROM colegio c "
            "JOIN recorrido_colegio rc ON rc.colegio_id = c.id "
            "JOIN recorrido r ON r.id = rc.recorrido_id "
            "WHERE r.comuna = ?",
            (commune,),
        )
    }
    catalog = local_stops - school_stops
    if data["allow_school_pickups"] or data.get("school_schedules") is not None:
        catalog.update(
            row[0]
            for row in connection.execute("SELECT id FROM parada WHERE comuna = ?", (commune,))
        )
    return catalog


def existing_route_stops(connection, route_id):
    """Pickup stop ids and school stop ids currently on a route."""
    pickup_stops = {
        row[0]
        for row in connection.execute(
            "SELECT parada_id FROM recorrido_parada WHERE recorrido_id = ?", (route_id,)
        )
    }
    school_stops = {
        row[0]
        for row in connection.execute(
            "SELECT c.parada_id FROM recorrido_colegio rc "
            "JOIN colegio c ON c.id = rc.colegio_id WHERE rc.recorrido_id = ?",
            (route_id,),
        )
    }
    return pickup_stops, school_stops


def school_stops_by_college(connection, college_ids, commune, route_id):
    """Map each requested school to its stop; schools must be in the commune or the route."""
    placeholders = ",".join("?" for _ in college_ids)
    rows = connection.execute(
        "SELECT c.id, c.parada_id FROM colegio c JOIN parada p ON p.id = c.parada_id "
        "LEFT JOIN recorrido_colegio rc ON rc.colegio_id = c.id AND rc.recorrido_id = ? "
        f"WHERE c.id IN ({placeholders}) AND (p.comuna = ? OR rc.colegio_id IS NOT NULL) "
        "GROUP BY c.id ORDER BY c.id",
        [route_id, *college_ids, commune],
    ).fetchall()
    schools = {row["id"]: row["parada_id"] for row in rows}
    missing = [college_id for college_id in college_ids if college_id not in schools]
    if missing:
        existing = connection.execute(
            f"SELECT id FROM colegio WHERE id IN ({placeholders})", college_ids
        ).fetchall()
        if len(existing) != len(college_ids):
            raise ApiError(f"No existen los colegios: {missing}.", 404)
        raise ApiError(f"Los colegios no pertenecen a la comuna {commune}.", 400)
    return schools


def preview_matrix(coordinates, route_parada_ids, matrix_cache):
    if matrix_cache is None:
        matrix = matrix_for_coordinates(coordinates)
    elif (
        matrix_cache["route_parada_ids"] != route_parada_ids
        or matrix_cache["coordinates"] != coordinates
    ):
        raise ApiError(STALE_PREVIEW_MESSAGE, 409)
    else:
        matrix = matrix_cache["matrix_km"]
    if any(distance is None for row in matrix for distance in row):
        raise ApiError("OSRM no encontró trayecto entre todas las paradas.", 400)
    return matrix


def solution_distance(matrix, route_parada_ids, solution):
    return round(
        sum(
            matrix[route_parada_ids.index(origin)][route_parada_ids.index(destination)]
            for origin, destination in pairwise(solution)
        ),
        3,
    )


def preview_fingerprint(problem, enfoque, result):
    """SHA-256 of everything a saved route depends on, so stale previews can be rejected."""
    candidate_data = {key: item for key, item in problem.data.items() if key != "calculation_id"}
    candidate_data["enfoque"] = enfoque
    payload = {
        "input": {
            key: item
            for key, item in candidate_data.items()
            if key not in {"fingerprint", "probar_enfoques"}
        },
        "coordinates": [list(point) for point in problem.coordinates],
        "matrix_km": problem.matrix,
        "route_parada_ids": problem.route_parada_ids,
        "solution_parada_ids": result["solution_parada_ids"],
        "distance_km": result["distance_km"],
        "status": result["status"],
    }
    serialized = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class PreviewProblem:
    data: dict
    calculation_id: str | None
    distance_frame: pd.DataFrame
    school_nodes: list
    assignments: dict
    route_parada_ids: list
    coordinates: list
    matrix: list

    def solver_ready(self):
        if not self.calculation_id:
            return None
        return partial(route_calculations().register_solver, self.calculation_id)


def solve_candidate(problem, enfoque):
    school_nodes, assignments = problem.school_nodes, problem.assignments
    try:
        if len(school_nodes) == 1:
            result = solver_un_colegio(
                problem.distance_frame, school_nodes, solver_ready=problem.solver_ready()
            )
            enfoque = "UN_COLEGIO"
        else:
            result = solver_dos_colegios(
                problem.distance_frame,
                school_nodes,
                assignments,
                enfoque=enfoque,
                solver_ready=problem.solver_ready(),
            )
    except ValueError as error:
        return {"enfoque": enfoque, "status": "UNAVAILABLE", "error": str(error)}
    route_calculations().raise_if_cancelled(problem.calculation_id)
    solution = result["ruta"]

    expected_visits = Counter(problem.route_parada_ids)
    if enfoque in ("Seq1", "Seq2"):
        expected_visits.update(
            set(assignments[school_nodes[0]]) & set(assignments[school_nodes[1]])
        )
    if solution is not None and Counter(solution) != expected_visits:
        raise ApiError("El solver devolvió una secuencia de visitas inválida.", 500)
    candidate = {
        "enfoque": enfoque,
        "solution_parada_ids": solution,
        "distance_km": (
            solution_distance(problem.matrix, problem.route_parada_ids, solution)
            if solution is not None
            else None
        ),
        "status": result["estado"],
    }
    fingerprint = preview_fingerprint(problem, enfoque, candidate)
    return {"enfoque": enfoque, "fingerprint": fingerprint, **candidate}


def compare_approaches(problem):
    """Best candidate per strategy, plus the overall shortest one."""
    approaches = []
    for strategy_id, label, variants in APPROACH_STRATEGIES:
        candidates = [solve_candidate(problem, variant) for variant in variants]
        available = [
            candidate
            for candidate in candidates
            if candidate.get("solution_parada_ids") is not None
            and candidate.get("distance_km") is not None
        ]
        selected = (
            min(available, key=lambda candidate: candidate["distance_km"])
            if available
            else candidates[0]
        )
        approaches.append(
            {**selected, "id": strategy_id, "label": label, "error": selected.get("error")}
        )
    best = min(
        (candidate for candidate in approaches if candidate.get("solution_parada_ids") is not None),
        key=lambda candidate: candidate["distance_km"],
        default=approaches[0],
    )
    return best, approaches


def build_preview(connection, data, calculation_id=None, matrix_cache=None):
    commune = data["comuna"]
    if get_commune(connection, commune) != commune:
        raise ApiError("Código de comuna inválido.", 400)
    ensure_stops_exist(connection, data["pickup_ids"])
    pickup_catalog = commune_pickup_catalog(connection, data, commune)
    route_id = edited_route_id(connection, data, commune)
    route_pickup_stops, route_school_stops = (
        existing_route_stops(connection, route_id) if route_id is not None else (set(), set())
    )
    pickup_catalog.update(route_pickup_stops - route_school_stops)
    foreign_pickups = [stop_id for stop_id in data["pickup_ids"] if stop_id not in pickup_catalog]
    if foreign_pickups:
        raise ApiError(
            f"Las paradas no pertenecen a la comuna o son colegios: {foreign_pickups}.", 400
        )

    schools = school_stops_by_college(connection, data["colegio_ids"], commune, route_id)
    school_nodes = [schools[college_id] for college_id in data["colegio_ids"]]
    route_parada_ids = [*data["pickup_ids"], *school_nodes]
    if len(route_parada_ids) != len(set(route_parada_ids)):
        raise ApiError("Una parada de colegio no puede repetirse en pickup_ids.", 400)
    locations = load_coordinates(connection, route_parada_ids)
    coordinates = [locations[stop_id] for stop_id in route_parada_ids]
    matrix = preview_matrix(coordinates, route_parada_ids, matrix_cache)
    assignments = {school_id: [] for school_id in school_nodes}
    for item in data["assignments"]:
        assignments[schools[item["colegio_id"]]].append(item["parada_id"])

    route_calculations().raise_if_cancelled(calculation_id)
    problem = PreviewProblem(
        data=data,
        calculation_id=calculation_id,
        distance_frame=pd.DataFrame(matrix, index=route_parada_ids, columns=route_parada_ids),
        school_nodes=school_nodes,
        assignments=assignments,
        route_parada_ids=route_parada_ids,
        coordinates=coordinates,
        matrix=matrix,
    )
    if data["probar_enfoques"]:
        selected, approaches = compare_approaches(problem)
        selected_enfoque = selected["enfoque"]
    else:
        selected = solve_candidate(problem, data["enfoque"])
        if selected["status"] == "UNAVAILABLE":
            raise ApiError(selected["error"], 400)
        approaches = []
        selected_enfoque = data["enfoque"]

    return {
        "fingerprint": selected.get("fingerprint"),
        "route_parada_ids": route_parada_ids,
        "solution_parada_ids": selected.get("solution_parada_ids"),
        "distance_km": selected.get("distance_km"),
        "status": selected["status"],
        "enfoque": selected_enfoque,
        "selected_approach": selected.get("id"),
        "approaches": approaches,
        "matrix_km": matrix,
        "matrix_cache": {
            "route_parada_ids": route_parada_ids,
            "coordinates": coordinates,
            "matrix_km": matrix,
        },
        "assignments": data["assignments"],
    }
