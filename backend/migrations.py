import json
from pathlib import Path

from .build_database import match_school_rows, read_excel_routes
from .database import transaction
from .domain import STUDENT_LEVELS


def table_columns(connection, table):
    return {row["name"] for row in connection.execute(f"PRAGMA table_info({table})")}


def migration_applied(connection, migration_name):
    connection.execute("CREATE TABLE IF NOT EXISTS app_migrations (name TEXT PRIMARY KEY)")
    return (
        connection.execute(
            "SELECT 1 FROM app_migrations WHERE name = ?", (migration_name,)
        ).fetchone()
        is not None
    )


def record_migration(connection, migration_name):
    connection.execute("INSERT INTO app_migrations (name) VALUES (?)", (migration_name,))


def add_nullable_level_columns(connection, table):
    columns = table_columns(connection, table)
    for level in STUDENT_LEVELS:
        column = f"alumnos_{level}"
        if column not in columns:
            connection.execute(
                f"ALTER TABLE {table} ADD COLUMN {column} "
                f"INTEGER CHECK ({column} IS NULL OR {column} >= 0)"
            )


def migrate_student_count_schema(connection):
    columns = table_columns(connection, "recorrido")
    if "total_estudiantes_excel" in columns and "total_estudiantes" not in columns:
        connection.execute(
            "ALTER TABLE recorrido RENAME COLUMN total_estudiantes_excel TO total_estudiantes"
        )
    elif "total_estudiantes" not in columns:
        connection.execute(
            "ALTER TABLE recorrido ADD COLUMN total_estudiantes "
            "INTEGER CHECK (total_estudiantes IS NULL OR total_estudiantes >= 0)"
        )
    if "alumnos_por_parada" not in columns:
        connection.execute(
            "ALTER TABLE recorrido ADD COLUMN alumnos_por_parada "
            "INTEGER NOT NULL DEFAULT 0 CHECK (alumnos_por_parada IN (0, 1))"
        )


def migrate_student_categories_schema(connection, workbook_file):
    migration_name = "student_categories_from_workbook_v1"
    if migration_applied(connection, migration_name):
        return

    level_columns = [f"alumnos_{level}" for level in STUDENT_LEVELS]
    columns = table_columns(connection, "recorrido")
    for column in level_columns:
        if column not in columns:
            connection.execute(
                f"ALTER TABLE recorrido ADD COLUMN {column} "
                f"INTEGER NOT NULL DEFAULT 0 CHECK ({column} >= 0)"
            )
    route_codes = {
        row[0]
        for row in connection.execute("SELECT codigo FROM recorrido WHERE origen = 'licitacion'")
    }
    if route_codes:
        seed_routes = read_excel_routes(workbook_file, route_codes)
        assignments = ", ".join(f"{column} = ?" for column in level_columns)
        for code, route in seed_routes.items():
            values = route["student_categories"]
            connection.execute(
                f"UPDATE recorrido SET {assignments} WHERE codigo = ? AND origen = 'licitacion'",
                (*(values[level] for level in STUDENT_LEVELS), code),
            )
    record_migration(connection, migration_name)


def migrate_assignment_student_categories_schema(connection):
    add_nullable_level_columns(connection, "alumnos_parada_colegio")


def migrate_route_school_student_counts_schema(connection):
    connection.execute(
        "CREATE TABLE IF NOT EXISTS alumnos_colegio_recorrido ("
        "recorrido_id INTEGER NOT NULL, colegio_id INTEGER NOT NULL, "
        "cantidad_alumnos INTEGER NOT NULL CHECK (cantidad_alumnos >= 0), "
        "PRIMARY KEY (recorrido_id, colegio_id), "
        "FOREIGN KEY (recorrido_id, colegio_id) "
        "REFERENCES recorrido_colegio(recorrido_id, colegio_id) ON DELETE CASCADE)"
    )
    add_nullable_level_columns(connection, "alumnos_colegio_recorrido")


def migrate_two_school_subtotals_from_workbook(connection, workbook_file):
    migration_name = "two_school_subtotals_from_workbook_v1"
    if migration_applied(connection, migration_name):
        return

    routes = connection.execute(
        "SELECT r.id, r.codigo FROM recorrido r "
        "WHERE r.origen = 'licitacion' "
        "AND (SELECT COUNT(*) FROM recorrido_colegio rc WHERE rc.recorrido_id = r.id) = 2 "
        "AND EXISTS (SELECT 1 FROM alumnos_colegio_recorrido a WHERE a.recorrido_id = r.id)"
    ).fetchall()
    if routes:
        excel_routes = read_excel_routes(workbook_file, {route["codigo"] for route in routes})
        for route in routes:
            schools = connection.execute(
                "SELECT c.id, p.nombre FROM recorrido_colegio rc "
                "JOIN colegio c ON c.id = rc.colegio_id "
                "JOIN parada p ON p.id = c.parada_id "
                "WHERE rc.recorrido_id = ? ORDER BY c.id",
                (route["id"],),
            ).fetchall()
            try:
                matches = match_school_rows(
                    route["codigo"],
                    excel_routes[route["codigo"]]["schools"],
                    [{"id": school["id"], "name": school["nombre"]} for school in schools],
                )
            except ValueError:
                continue
            connection.execute(
                "DELETE FROM alumnos_colegio_recorrido WHERE recorrido_id = ?",
                (route["id"],),
            )
            connection.executemany(
                "INSERT INTO alumnos_colegio_recorrido "
                "(recorrido_id, colegio_id, cantidad_alumnos, alumnos_basica, "
                "alumnos_media, alumnos_parvulos, alumnos_laboral) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                [
                    (
                        route["id"],
                        database_school["id"],
                        excel_school["total_students"],
                        *(excel_school["student_categories"][level] for level in STUDENT_LEVELS),
                    )
                    for excel_school, database_school in matches
                ],
            )
    record_migration(connection, migration_name)


def migrate_route_total_categories_consistency(connection):
    migration_name = "route_total_categories_consistency_v1"
    if migration_applied(connection, migration_name):
        return
    connection.execute(
        "UPDATE recorrido SET total_estudiantes = NULL "
        "WHERE alumnos_por_parada = 0 AND total_estudiantes IS NOT NULL "
        "AND total_estudiantes != "
        "alumnos_basica + alumnos_media + alumnos_parvulos + alumnos_laboral"
    )
    record_migration(connection, migration_name)


def migrate_route_origin_schema(connection, seed_routes_file):
    if "origen" in table_columns(connection, "recorrido"):
        return

    try:
        seed_routes = json.loads(Path(seed_routes_file).read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise RuntimeError(
            "No se pudo leer la lista de rutas de licitación para migrar el origen."
        ) from error
    if not isinstance(seed_routes, dict) or not seed_routes:
        raise RuntimeError("La lista de rutas de licitación está vacía o no es válida.")

    connection.execute(
        "ALTER TABLE recorrido ADD COLUMN origen TEXT NOT NULL DEFAULT 'nueva' "
        "CHECK (origen IN ('licitacion', 'nueva'))"
    )
    route_codes = tuple(seed_routes)
    placeholders = ",".join("?" for _ in route_codes)
    connection.execute(
        f"UPDATE recorrido SET origen = 'licitacion' WHERE codigo IN ({placeholders})",
        route_codes,
    )


def migrate_route_communes(connection):
    """Databases from before communes were stored get the table and the route column."""
    connection.execute(
        "CREATE TABLE IF NOT EXISTS comuna (codigo TEXT PRIMARY KEY, nombre TEXT NOT NULL UNIQUE)"
    )
    if "comuna" not in table_columns(connection, "recorrido"):
        connection.execute("ALTER TABLE recorrido ADD COLUMN comuna TEXT REFERENCES comuna(codigo)")


def migrate_stop_communes(connection):
    if "comuna" not in table_columns(connection, "parada"):
        connection.execute("ALTER TABLE parada ADD COLUMN comuna TEXT")
    connection.execute(
        "UPDATE parada SET comuna = ("
        "SELECT r.comuna FROM recorrido r WHERE r.id IN ("
        "SELECT rp.recorrido_id FROM recorrido_parada rp WHERE rp.parada_id = parada.id "
        "UNION SELECT rc.recorrido_id FROM recorrido_colegio rc "
        "JOIN colegio c ON c.id = rc.colegio_id WHERE c.parada_id = parada.id"
        ") ORDER BY r.id LIMIT 1"
        ") WHERE comuna IS NULL"
    )


def migrate_comparison_approach(connection):
    """Databases from before the two-school strategy was saved get the column, empty."""
    if "enfoque" not in table_columns(connection, "comparacion_actual"):
        connection.execute(
            "ALTER TABLE comparacion_actual ADD COLUMN enfoque TEXT "
            "CHECK (enfoque IS NULL OR enfoque IN ('CF', 'F', 'Seq1', 'Seq2'))"
        )


def migrate_route_versions(connection):
    connection.execute(
        "CREATE TABLE IF NOT EXISTS version_recorrido ("
        "id INTEGER PRIMARY KEY, "
        "recorrido_id INTEGER NOT NULL REFERENCES recorrido(id) ON DELETE CASCADE, "
        "creada_en TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, "
        "motivo TEXT NOT NULL, "
        "datos TEXT NOT NULL)"
    )


def migrate_database(source_data_dir):
    """Bring the database opened by the current app up to the current schema."""
    workbook_file = source_data_dir / "rutas.xlsx"
    with transaction() as connection:
        migrate_student_count_schema(connection)
        migrate_route_origin_schema(connection, source_data_dir / "informacion.json")
        migrate_student_categories_schema(connection, workbook_file)
        migrate_assignment_student_categories_schema(connection)
        migrate_route_school_student_counts_schema(connection)
        migrate_two_school_subtotals_from_workbook(connection, workbook_file)
        migrate_route_total_categories_consistency(connection)
    with transaction() as connection:
        migrate_route_communes(connection)
        migrate_stop_communes(connection)
        migrate_comparison_approach(connection)
        migrate_route_versions(connection)
