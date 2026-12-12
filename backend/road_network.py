from flask import current_app

from .coordinates import is_finite_number, is_valid_coordinate
from .errors import ApiError
from .osrm import OSRMUnavailable


def load_coordinates(connection, stop_ids):
    placeholders = ",".join("?" for _ in stop_ids)
    rows = connection.execute(
        f"SELECT id, latitud, longitud FROM parada WHERE id IN ({placeholders})",
        stop_ids,
    ).fetchall()
    locations = {row["id"]: (row["latitud"], row["longitud"]) for row in rows}
    missing = [stop_id for stop_id in stop_ids if stop_id not in locations]
    if missing:
        raise ApiError(f"No existen las paradas: {missing}.", 404)
    for stop_id, (latitude, longitude) in locations.items():
        if not is_valid_coordinate(latitude, longitude):
            raise ApiError(f"La parada {stop_id} no tiene coordenadas válidas.", 400)
    return locations


def matrix_for_coordinates(coordinates):
    size = len(coordinates)
    try:
        matrix = current_app.config["MATRIX_PROVIDER"](coordinates, current_app.config["OSRM_URL"])
    except OSRMUnavailable as error:
        raise ApiError(str(error), 503) from error
    if (
        not isinstance(matrix, list)
        or len(matrix) != size
        or any(not isinstance(row, list) or len(row) != size for row in matrix)
    ):
        raise ApiError("OSRM devolvió una matriz incompleta.", 503)
    if any(
        distance is not None and (not is_finite_number(distance) or distance < 0)
        for row in matrix
        for distance in row
    ):
        raise ApiError("OSRM devolvió una distancia inválida.", 503)
    return matrix


def matrix_for(connection, stop_ids):
    locations = load_coordinates(connection, stop_ids)
    matrix = matrix_for_coordinates([locations[stop_id] for stop_id in stop_ids])
    return matrix, locations


def road_geometry(coordinates):
    """Road geometry from the configured provider; raises OSRMUnavailable."""
    return current_app.config["ROUTE_PROVIDER"](coordinates, current_app.config["OSRM_URL"])
