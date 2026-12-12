import math
import sqlite3
from pathlib import Path

from flask import Blueprint, current_app, jsonify, request

from ..coordinates import is_valid_coordinate
from ..database import db
from ..domain import commune_names, get_commune
from ..errors import ApiError
from ..osrm import OSRMUnavailable
from ..road_network import matrix_for, road_geometry
from ..route_summaries import metrics_for, route_summary
from ..validation import body, validate_ids

blueprint = Blueprint("system", __name__)

DISTANCE_RANGES = (
    (0, 10, "<10 km"),
    (10, 20, "10–<20 km"),
    (20, 30, "20–<30 km"),
    (30, 40, "30–<40 km"),
    (40, math.inf, "≥40 km"),
)


def database_is_readable():
    if not Path(current_app.config["DATABASE_PATH"]).is_file():
        return False
    try:
        with db() as connection:
            connection.execute("SELECT 1 FROM recorrido LIMIT 1").fetchone()
    except sqlite3.Error:
        return False
    return True


@blueprint.get("/api/health")
def health():
    database_ok = database_is_readable()
    source_data_dir = Path(current_app.config["SOURCE_DATA_DIR"])
    return jsonify(
        {
            "status": "ok" if database_ok else "error",
            "database_path": current_app.config["DATABASE_PATH"],
            "database_ok": database_ok,
            "sources": {
                "informacion_json": (source_data_dir / "informacion.json").is_file(),
                "rutas_xlsx": (source_data_dir / "rutas.xlsx").is_file(),
            },
            "osrm_url": current_app.config["OSRM_URL"],
        }
    )


def commune_summaries(connection, summaries):
    """Per-commune metrics, the communes with most routes first."""
    names = commune_names(connection)
    codes = {item["comuna"] for item in summaries}
    output = []
    for code in sorted(
        codes,
        key=lambda code: (
            -sum(item["comuna"] == code for item in summaries),
            names.get(code, code or ""),
        ),
    ):
        metrics = metrics_for(connection, [item for item in summaries if item["comuna"] == code])
        output.append(
            {
                "code": code,
                "name": names.get(code, code),
                "routes": metrics["routes"],
                "optimized": metrics["optimized"],
                "distance_original_km": metrics["distance_original_km"],
                "distance_optimized_km": metrics["distance_optimized_km"],
                "distance_saved_km": metrics["distance_saved_km"],
                "schools": metrics["schools"],
                "stops": metrics["stops"],
            }
        )
    return output


def distance_distribution(summaries):
    return [
        {
            "range": label,
            "count": sum(
                item["distancia_original_km"] is not None
                and lower <= item["distancia_original_km"] < upper
                for item in summaries
            ),
        }
        for lower, upper, label in DISTANCE_RANGES
    ]


@blueprint.get("/api/dashboard")
def dashboard():
    with db() as connection:
        rows = connection.execute("SELECT * FROM recorrido ORDER BY codigo").fetchall()
        all_summaries = [route_summary(connection, row) for row in rows]
        communes = commune_summaries(connection, all_summaries)
        filtered = all_summaries
        selected = request.args.get("comuna")
        if selected:
            code = get_commune(connection, selected)
            filtered = [item for item in all_summaries if item["comuna"] == code]
        return jsonify(
            {
                "metrics": metrics_for(connection, filtered),
                "communes": communes,
                "distance_distribution": distance_distribution(filtered),
            }
        )


@blueprint.post("/api/matrix")
def matrix():
    data = body({"parada_ids"}, required={"parada_ids"})
    stop_ids = validate_ids(data["parada_ids"], "parada_ids")
    with db() as connection:
        result, _ = matrix_for(connection, stop_ids)
    return jsonify(parada_ids=stop_ids, matrix_km=result)


def parse_geometry_coordinates(raw_coordinates):
    if not isinstance(raw_coordinates, list) or not 2 <= len(raw_coordinates) <= 100:
        raise ApiError("coordinates debe contener entre 2 y 100 puntos.", 400)
    coordinates = []
    for point in raw_coordinates:
        if not isinstance(point, dict) or set(point) != {"latitude", "longitude"}:
            raise ApiError("Cada punto debe incluir latitud y longitud.", 400)
        if not is_valid_coordinate(point["latitude"], point["longitude"]):
            raise ApiError("Las coordenadas deben estar dentro de límites válidos.", 400)
        coordinates.append((point["latitude"], point["longitude"]))
    return coordinates


@blueprint.post("/api/routes/geometry")
def route_geometry():
    data = body({"coordinates"}, required={"coordinates"})
    coordinates = parse_geometry_coordinates(data["coordinates"])
    try:
        geometry = road_geometry(coordinates)
    except OSRMUnavailable as error:
        raise ApiError(str(error), 503) from error
    return jsonify(geometry=geometry)
