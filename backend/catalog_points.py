from .coordinates import coordinate_key


def catalog_points_by_coordinate(connection):
    """Catalog points (stops and schools) grouped by their normalized coordinate."""
    points = {}
    for row in connection.execute(
        "SELECT p.id,p.nombre,p.latitud,p.longitud,p.comuna,c.id AS school_id "
        "FROM parada p LEFT JOIN colegio c ON c.parada_id=p.id"
    ):
        points.setdefault(coordinate_key(row["latitud"], row["longitud"]), []).append(
            {
                "id": row["id"],
                "name": row["nombre"],
                "latitude": row["latitud"],
                "longitude": row["longitud"],
                "commune": row["comuna"],
                "school_id": row["school_id"],
            }
        )
    return points


def assign_commune_if_missing(connection, point, commune):
    if point["commune"] is None:
        connection.execute("UPDATE parada SET comuna=? WHERE id=?", (commune, point["id"]))
        point["commune"] = commune


def insert_catalog_point(connection, catalog, key, name, commune):
    latitude, longitude = key
    point_id = connection.execute(
        "INSERT INTO parada (nombre,comuna,latitud,longitud) VALUES (?,?,?,?)",
        (name, commune, latitude, longitude),
    ).lastrowid
    point = {
        "id": point_id,
        "name": name,
        "latitude": latitude,
        "longitude": longitude,
        "commune": commune,
        "school_id": None,
    }
    catalog[key] = [point]
    return point


def ensure_school(connection, point):
    """Make the point a school; return True when a new school was created."""
    if point["school_id"] is not None:
        return False
    point["school_id"] = connection.execute(
        "INSERT INTO colegio (parada_id) VALUES (?)", (point["id"],)
    ).lastrowid
    return True
