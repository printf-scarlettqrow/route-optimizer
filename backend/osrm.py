import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from .coordinates import is_finite_number, is_valid_coordinate

MAX_OSRM_RESPONSE_BYTES = 16 * 1024 * 1024


class OSRMUnavailable(Exception):
    pass


def read_osrm_payload(response):
    content = response.read(MAX_OSRM_RESPONSE_BYTES + 1)
    if len(content) > MAX_OSRM_RESPONSE_BYTES:
        raise OSRMUnavailable("OSRM devolvió una respuesta demasiado grande.")
    try:
        return json.loads(content.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise OSRMUnavailable("OSRM devolvió una respuesta inválida.") from error


def fetch_osrm_payload(url, failure_message):
    try:
        request = Request(url, headers={"User-Agent": "uoh-rutas/1.0"})
        with urlopen(request, timeout=25) as response:
            return read_osrm_payload(response)
    except (HTTPError, URLError, TimeoutError, OSError) as error:
        raise OSRMUnavailable(failure_message) from error


def osrm_points(coordinates):
    return ";".join(f"{longitude},{latitude}" for latitude, longitude in coordinates)


def request_osrm_matrix(coordinates, osrm_url):
    """Return OSRM driving distances in kilometres, preserving input order."""
    url = f"{osrm_url.rstrip('/')}/table/v1/driving/{osrm_points(coordinates)}?annotations=distance"
    payload = fetch_osrm_payload(url, "No se pudo consultar el servicio OSRM.")

    distances = payload.get("distances") if isinstance(payload, dict) else None
    if (
        not isinstance(payload, dict)
        or payload.get("code") != "Ok"
        or not isinstance(distances, list)
    ):
        raise OSRMUnavailable("OSRM no pudo calcular la matriz solicitada.")
    size = len(coordinates)
    if len(distances) != size or any(
        not isinstance(row, list) or len(row) != size for row in distances
    ):
        raise OSRMUnavailable("OSRM devolvió una matriz incompleta.")
    if any(
        distance is not None and (not is_finite_number(distance) or distance < 0)
        for row in distances
        for distance in row
    ):
        raise OSRMUnavailable("OSRM devolvió una distancia inválida.")
    return [
        [None if distance is None else distance / 1000 for distance in row] for row in distances
    ]


def request_osrm_route(coordinates, osrm_url):
    """Return full road geometry as [longitude, latitude] positions."""
    if len(coordinates) < 2:
        return []
    url = (
        f"{osrm_url.rstrip('/')}/route/v1/driving/{osrm_points(coordinates)}"
        "?overview=full&geometries=geojson&steps=false"
    )
    payload = fetch_osrm_payload(url, "No se pudo consultar el trazado OSRM.")

    routes = (
        payload.get("routes") if isinstance(payload, dict) and payload.get("code") == "Ok" else None
    )
    geometry = (
        routes[0].get("geometry")
        if isinstance(routes, list) and routes and isinstance(routes[0], dict)
        else None
    )
    positions = geometry.get("coordinates") if isinstance(geometry, dict) else None
    if not isinstance(positions, list) or len(positions) < 2:
        raise OSRMUnavailable("OSRM no devolvió un trazado completo.")
    if any(
        not isinstance(position, list)
        or len(position) != 2
        or not is_valid_coordinate(position[1], position[0])
        for position in positions
    ):
        raise OSRMUnavailable("OSRM devolvió un trazado inválido.")
    return [[longitude, latitude] for longitude, latitude in positions]
