import sqlite3
from contextlib import contextmanager

from flask import Blueprint, jsonify, request

from ..coordinates import coordinate_key, is_valid_coordinate
from ..database import db, transaction
from ..domain import commune_names, create_commune, get_commune
from ..errors import ApiError
from ..route_versions import save_version
from ..validation import body

blueprint = Blueprint("catalog", __name__)

CATALOG_FIELDS = {"nombre", "comuna", "latitud", "longitud"}


def catalog_values():
    data = body(CATALOG_FIELDS, required=CATALOG_FIELDS)
    name = data["nombre"]
    if not isinstance(name, str) or not name.strip():
        raise ApiError("El nombre no puede estar vacío.", 400)
    with db() as connection:
        commune = get_commune(connection, data["comuna"])
    latitude, longitude = data["latitud"], data["longitud"]
    if not is_valid_coordinate(latitude, longitude):
        raise ApiError("Latitud o longitud fuera de límites válidos.", 400)
    return name.strip(), commune, latitude, longitude


@contextmanager
def catalog_transaction():
    try:
        with transaction() as connection:
            yield connection
    except sqlite3.IntegrityError as error:
        raise ApiError("Ya existe una parada con esas coordenadas.", 409) from error


def reject_duplicate_location(connection, latitude, longitude):
    key = coordinate_key(latitude, longitude)
    existing = connection.execute(
        "SELECT p.nombre, p.latitud, p.longitud, c.id AS establecimiento_id "
        "FROM parada p LEFT JOIN colegio c ON c.parada_id = p.id ORDER BY p.id"
    ).fetchall()
    for row in existing:
        if coordinate_key(row["latitud"], row["longitud"]) != key:
            continue
        if row["establecimiento_id"] is not None:
            raise ApiError(
                f"Ya existe un establecimiento en esas coordenadas: «{row['nombre']}».", 409
            )
        raise ApiError(f"Ya existe una parada en esas coordenadas: «{row['nombre']}».", 409)


def invalidate_routes_for_coordinate_change(connection, stop_id):
    """Drop saved optimizations and distances of routes that use the stop; return their codes."""
    routes = connection.execute(
        "SELECT r.id, r.codigo FROM recorrido r WHERE "
        "EXISTS (SELECT 1 FROM recorrido_parada rp "
        "WHERE rp.recorrido_id = r.id AND rp.parada_id = ?) OR "
        "EXISTS (SELECT 1 FROM recorrido_colegio rc JOIN colegio c ON c.id = rc.colegio_id "
        "WHERE rc.recorrido_id = r.id AND c.parada_id = ?) ORDER BY r.codigo",
        (stop_id, stop_id),
    ).fetchall()
    for route in routes:
        connection.execute("DELETE FROM comparacion_actual WHERE recorrido_id = ?", (route["id"],))
        connection.execute("DELETE FROM distancia_parada WHERE recorrido_id = ?", (route["id"],))
    return [route["codigo"] for route in routes]


def associated_communes(connection, stop_id):
    return {
        row[0]
        for row in connection.execute(
            "SELECT r.comuna FROM recorrido r JOIN recorrido_parada rp ON rp.recorrido_id = r.id "
            "WHERE rp.parada_id = ? UNION "
            "SELECT r.comuna FROM recorrido r JOIN recorrido_colegio rc ON rc.recorrido_id = r.id "
            "JOIN colegio c ON c.id = rc.colegio_id WHERE c.parada_id = ?",
            (stop_id, stop_id),
        )
    }


def update_catalog_point(connection, stop_id, current_coordinates, values):
    """Store new point values; return routes invalidated by a coordinate change."""
    name, commune, latitude, longitude = values
    connection.execute(
        "UPDATE parada SET nombre = ?, comuna = ?, latitud = ?, longitud = ? WHERE id = ?",
        (name, commune, latitude, longitude, stop_id),
    )
    if current_coordinates == (latitude, longitude):
        return []
    return invalidate_routes_for_coordinate_change(connection, stop_id)


def route_codes_for_stop(connection, stop_id):
    return [
        row[0]
        for row in connection.execute(
            "SELECT DISTINCT r.codigo FROM recorrido r "
            "JOIN recorrido_parada rp ON rp.recorrido_id = r.id "
            "WHERE rp.parada_id = ? ORDER BY r.codigo",
            (stop_id,),
        )
    ]


def catalog_response(connection, stop_id, school=False):
    row = connection.execute(
        "SELECT p.id, p.nombre, p.latitud, p.longitud, p.comuna, c.id AS colegio_id "
        "FROM parada p LEFT JOIN colegio c ON c.parada_id = p.id WHERE p.id = ?",
        (stop_id,),
    ).fetchone()
    result = {
        "id": row["colegio_id"] if school else row["id"],
        "nombre": row["nombre"],
        "comuna": row["comuna"],
        "latitud": row["latitud"],
        "longitud": row["longitud"],
        "route_codes": route_codes_for_stop(connection, stop_id),
    }
    if school:
        result["parada_id"] = stop_id
    return result


def insert_point(connection, values):
    name, commune, latitude, longitude = values
    reject_duplicate_location(connection, latitude, longitude)
    return connection.execute(
        "INSERT INTO parada (nombre, comuna, latitud, longitud) VALUES (?, ?, ?, ?)",
        (name, commune, latitude, longitude),
    ).lastrowid


@blueprint.get("/api/establishments")
def establishments():
    with db() as connection:
        rows = connection.execute(
            "SELECT c.id, c.parada_id FROM colegio c ORDER BY c.id"
        ).fetchall()
        return jsonify(
            establishments=[catalog_response(connection, row["parada_id"], True) for row in rows]
        )


@blueprint.post("/api/establishments")
def create_establishment():
    values = catalog_values()
    with catalog_transaction() as connection:
        stop_id = insert_point(connection, values)
        connection.execute("INSERT INTO colegio (parada_id) VALUES (?)", (stop_id,))
    with db() as connection:
        return jsonify(establishment=catalog_response(connection, stop_id, True)), 201


@blueprint.put("/api/establishments/<int:college_id>")
def update_establishment(college_id):
    values = catalog_values()
    commune = values[1]
    with catalog_transaction() as connection:
        row = connection.execute(
            "SELECT p.id, p.latitud, p.longitud, p.comuna FROM colegio c "
            "JOIN parada p ON p.id = c.parada_id WHERE c.id = ?",
            (college_id,),
        ).fetchone()
        if row is None:
            raise ApiError(f"No existe el establecimiento {college_id}.", 404)
        if commune != row["comuna"] and associated_communes(connection, row["id"]) - {commune}:
            raise ApiError("No se puede cambiar la comuna mientras existan rutas asociadas.", 409)
        affected_routes = update_catalog_point(
            connection, row["id"], (row["latitud"], row["longitud"]), values
        )
    with db() as connection:
        return jsonify(
            establishment=catalog_response(connection, row["id"], True),
            affected_routes=affected_routes,
        )


@blueprint.delete("/api/establishments/<int:college_id>")
def delete_establishment(college_id):
    with transaction() as connection:
        row = connection.execute(
            "SELECT parada_id FROM colegio WHERE id = ?", (college_id,)
        ).fetchone()
        if row is None:
            raise ApiError(f"No existe el establecimiento {college_id}.", 404)
        stop_id = row["parada_id"]
        linked = connection.execute(
            "SELECT 1 FROM recorrido_colegio WHERE colegio_id = ? UNION "
            "SELECT 1 FROM recorrido_parada WHERE parada_id = ? LIMIT 1",
            (college_id, stop_id),
        ).fetchone()
        if linked:
            raise ApiError("No se puede eliminar un establecimiento asociado a rutas.", 409)
        connection.execute("DELETE FROM horario_colegio WHERE colegio_id = ?", (college_id,))
        connection.execute("DELETE FROM colegio WHERE id = ?", (college_id,))
        connection.execute("DELETE FROM parada WHERE id = ?", (stop_id,))
    return jsonify(deleted=True)


@blueprint.get("/api/stops")
def stops():
    with db() as connection:
        selected = request.args.get("comuna")
        code = get_commune(connection, selected) if selected else None
        rows = connection.execute(
            "SELECT p.id FROM parada p WHERE NOT EXISTS "
            "(SELECT 1 FROM colegio c WHERE c.parada_id = p.id) "
            "AND (? IS NULL OR p.comuna = ?) ORDER BY p.nombre, p.id",
            (code, code),
        ).fetchall()
        return jsonify(stops=[catalog_response(connection, row["id"]) for row in rows])


@blueprint.post("/api/stops")
def create_stop():
    values = catalog_values()
    with catalog_transaction() as connection:
        stop_id = insert_point(connection, values)
    with db() as connection:
        return jsonify(stop=catalog_response(connection, stop_id)), 201


@blueprint.put("/api/stops/<int:stop_id>")
def update_stop(stop_id):
    values = catalog_values()
    with catalog_transaction() as connection:
        row = connection.execute(
            "SELECT p.latitud, p.longitud FROM parada p WHERE p.id = ? AND NOT EXISTS "
            "(SELECT 1 FROM colegio c WHERE c.parada_id = p.id)",
            (stop_id,),
        ).fetchone()
        if row is None:
            raise ApiError(f"No existe la parada {stop_id}.", 404)
        if associated_communes(connection, stop_id) - {values[1]}:
            raise ApiError("No se puede cambiar la comuna mientras existan rutas asociadas.", 409)
        affected_routes = update_catalog_point(
            connection, stop_id, (row["latitud"], row["longitud"]), values
        )
    with db() as connection:
        return jsonify(stop=catalog_response(connection, stop_id), affected_routes=affected_routes)


@blueprint.delete("/api/stops/<int:stop_id>")
def delete_stop(stop_id):
    with transaction() as connection:
        if connection.execute("SELECT 1 FROM parada WHERE id = ?", (stop_id,)).fetchone() is None:
            raise ApiError(f"No existe la parada {stop_id}.", 404)
        linked = connection.execute(
            "SELECT 1 FROM colegio WHERE parada_id = ? UNION "
            "SELECT 1 FROM recorrido_parada WHERE parada_id = ? LIMIT 1",
            (stop_id, stop_id),
        ).fetchone()
        if linked:
            raise ApiError(
                "No se puede eliminar una parada asociada a rutas o establecimientos.", 409
            )
        connection.execute("DELETE FROM parada WHERE id = ?", (stop_id,))
    return jsonify(deleted=True)


def plain_stop(connection, stop_id):
    """A catalog stop that is not a school, or None."""
    return connection.execute(
        "SELECT p.id, p.nombre, p.comuna FROM parada p WHERE p.id = ? AND NOT EXISTS "
        "(SELECT 1 FROM colegio c WHERE c.parada_id = p.id)",
        (stop_id,),
    ).fetchone()


@blueprint.post("/api/stops/<int:stop_id>/replace")
def replace_stop(stop_id):
    """Put another stop in this stop's place on every route, optionally deleting this one."""
    data = body({"reemplazo_id", "eliminar_original"}, required={"reemplazo_id"})
    replacement_id = data["reemplazo_id"]
    delete_original = data.get("eliminar_original", False)
    if not isinstance(replacement_id, int) or isinstance(replacement_id, bool):
        raise ApiError("reemplazo_id debe ser un número entero.", 400)
    if not isinstance(delete_original, bool):
        raise ApiError("eliminar_original debe ser verdadero o falso.", 400)
    if replacement_id == stop_id:
        raise ApiError("Elige una parada distinta para reemplazarla.", 400)
    with transaction() as connection:
        original = plain_stop(connection, stop_id)
        if original is None:
            raise ApiError(f"No existe la parada {stop_id}.", 404)
        replacement = plain_stop(connection, replacement_id)
        if replacement is None:
            raise ApiError(f"No existe la parada {replacement_id}.", 404)
        if associated_communes(connection, stop_id) - {replacement["comuna"]}:
            raise ApiError("La parada de reemplazo debe estar en la comuna de sus recorridos.", 409)
        # A route that already visits the replacement would end up visiting it twice.
        clashes = [
            row[0]
            for row in connection.execute(
                "SELECT DISTINCT r.codigo FROM recorrido r "
                "JOIN recorrido_parada a ON a.recorrido_id = r.id AND a.parada_id = ? "
                "JOIN recorrido_parada b ON b.recorrido_id = r.id AND b.parada_id = ? "
                "ORDER BY r.codigo",
                (stop_id, replacement_id),
            )
        ]
        if clashes:
            raise ApiError(
                f"«{replacement['nombre']}» ya está en {', '.join(clashes)}; "
                "quita una de las dos paradas de ese recorrido primero.",
                409,
            )
        for (route_id,) in connection.execute(
            "SELECT DISTINCT recorrido_id FROM recorrido_parada WHERE parada_id = ?", (stop_id,)
        ).fetchall():
            save_version(connection, route_id, "Parada reemplazada")
        affected_routes = invalidate_routes_for_coordinate_change(connection, stop_id)
        connection.execute(
            "UPDATE recorrido_parada SET parada_id = ? WHERE parada_id = ?",
            (replacement_id, stop_id),
        )
        if delete_original:
            connection.execute("DELETE FROM parada WHERE id = ?", (stop_id,))
    return jsonify(affected_routes=affected_routes, deleted=delete_original)


def commune_list(connection):
    return [{"code": code, "name": name} for code, name in commune_names(connection).items()]


@blueprint.get("/api/communes")
def communes():
    with db() as connection:
        return jsonify(communes=commune_list(connection))


@blueprint.post("/api/communes")
def add_commune():
    data = body({"nombre"}, required={"nombre"})
    with transaction() as connection:
        code = create_commune(connection, data["nombre"])
        name = commune_names(connection)[code]
    return jsonify(commune={"code": code, "name": name}), 201
