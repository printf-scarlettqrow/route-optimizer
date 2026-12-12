import json
import sqlite3
from datetime import date
from io import BytesIO

from flask import Blueprint, current_app, jsonify, request, send_file

from ..database import connect, db, transaction
from ..domain import commune_names, get_commune
from ..errors import ApiError
from ..import_backup import backup_before_import, record_import, undo_last_import
from ..route_draft import wizard_stop_records, wizard_stops
from ..route_import_updates import apply_route_update, validate_records
from ..route_imports import create_missing_routes, prepare_import_matrices, uploaded_workbook
from ..route_report import build_route_report
from ..route_workbook import (
    STOPS,
    ImportPlan,
    build_routes_workbook,
    changed_labels,
    public_issues,
    read_routes_workbook,
    route_snapshot,
)
from ..spreadsheets import norm

blueprint = Blueprint("workbooks", __name__)

XLSX_MIMETYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
DRAFT_ERRORS = (ValueError, TypeError, OverflowError)


def workbook_response(data, filename):
    return send_file(
        BytesIO(data), as_attachment=True, download_name=filename, mimetype=XLSX_MIMETYPE
    )


def issues_response(issues, status=400):
    return jsonify(valid=False, issues=public_issues(issues)), status


def selected_routes(connection):
    """Routes picked by ?comuna= or ?codigo=, with the selection's name and a file name stem."""
    selected = request.args.get("comuna")
    route_code = request.args.get("codigo")
    commune = get_commune(connection, selected) if selected else None
    routes = [
        route
        for route in connection.execute("SELECT * FROM recorrido ORDER BY codigo")
        if (not commune or route["comuna"] == commune)
        and (route_code is None or route["codigo"] == route_code)
    ]
    if route_code is not None:
        if not routes:
            raise ApiError(f"No existe la ruta {route_code}.", 404)
        return routes, f"Ruta {route_code}", f"ruta-{route_code}"
    place = commune_names(connection)[commune] if commune else "Todas las comunas"
    return routes, place, f"rutas-{norm(place).replace(' ', '-')}-{date.today().isoformat()}"


@blueprint.get("/api/exports/report.xlsx")
def exports_report():
    """The readable report; the editable planilla is /api/exports/routes.xlsx."""
    with db() as connection:
        routes, place, stem = selected_routes(connection)
        return workbook_response(build_route_report(connection, routes, place), f"{stem}.xlsx")


@blueprint.get("/api/exports/routes.xlsx")
def exports_routes():
    with db() as connection:
        if request.args.get("vacia") == "1":
            routes, scope, filename = (
                [],
                "Planilla vacía para crear rutas nuevas.",
                "planilla-rutas.xlsx",
            )
        else:
            routes, place, stem = selected_routes(connection)
            count = f"{len(routes)} ruta{'' if len(routes) == 1 else 's'}"
            scope = f"{place}: {count}."
            filename = f"planilla-{stem}.xlsx"
        return workbook_response(build_routes_workbook(connection, routes, scope), filename)


def optimized(connection, route_id):
    return (
        connection.execute(
            "SELECT 1 FROM comparacion_actual WHERE recorrido_id=?", (route_id,)
        ).fetchone()
        is not None
    )


def code_list(field):
    return {code.strip().upper() for code in request.form.get(field, "").split(",") if code.strip()}


def invalid_response(issues, plan=None):
    """Issues, plus the routes they belong to when every issue points to one route.

    With that list the user can import the rest of the file and fix those routes later.
    """
    codes = {getattr(item.get("row"), "code", None) for item in issues}
    importable = set(plan.codes) - codes if plan else set()
    omittable = (set(plan.codes) | plan.rejected) if plan else set()
    error_routes = sorted(codes) if codes <= omittable and importable else []
    return jsonify(valid=False, issues=public_issues(issues), error_routes=error_routes), 400


def import_routes(commit):
    """Validate the uploaded workbook and apply it; roll back unless `commit`."""
    content, issues = uploaded_workbook()
    if issues:
        return issues_response(issues)
    records, control, issues = read_routes_workbook(content)
    if issues:
        return issues_response(issues)
    with db() as connection:
        plan = ImportPlan(
            connection, records, control, issues, code_list("forzar"), code_list("omitir")
        )
    if issues:
        return invalid_response(issues, plan)
    result = {
        "valid": True,
        "issues": [],
        "routes": [],
        "skipped": plan.skipped,
        "pending": [],
        "created_points": 0,
        "created_schools": 0,
        "created_stops": [],
        "has_control": plan.has_control,
        "undo_available": False,
    }
    if not plan.codes:
        # Every route in the file was left out (changed in the app, or omitted).
        return jsonify(result)
    matrices = prepare_import_matrices(plan.sheets)
    database_path = current_app.config["DATABASE_PATH"]
    connection = connect()
    try:
        connection.execute("BEGIN IMMEDIATE")
        backup = backup_before_import(database_path) if commit else None
        last_point = connection.execute("SELECT COALESCE(MAX(id), 0) FROM parada").fetchone()[0]
        stats = create_missing_routes(connection, plan.sheets, issues, matrices)
        parsed = validate_records(connection, plan.sheets, issues) if not issues else {}
        if issues:
            connection.rollback()
            return invalid_response(issues, plan)
        for code in plan.codes:
            update = parsed[code]
            before = None if plan.is_new(code) else route_snapshot(connection, update["route_id"])
            apply_route_update(connection, update)
            if before is None:
                result["routes"].append({"code": code, "status": "new", "changes": []})
                continue
            changes = changed_labels(before, route_snapshot(connection, update["route_id"]))
            result["routes"].append(
                {"code": code, "status": "changed" if changes else "unchanged", "changes": changes}
            )
        result["pending"] = [
            code for code in plan.codes if not optimized(connection, parsed[code]["route_id"])
        ]
        result["created_stops"] = [
            {
                "name": row["nombre"],
                "latitude": row["latitud"],
                "longitude": row["longitud"],
                "school": bool(row["school"]),
            }
            for row in connection.execute(
                "SELECT p.nombre,p.latitud,p.longitud,"
                "EXISTS (SELECT 1 FROM colegio c WHERE c.parada_id=p.id) AS school "
                "FROM parada p WHERE p.id > ? ORDER BY p.id",
                (last_point,),
            )
        ]
        if commit:
            connection.commit()
            touched = [
                route["code"] for route in result["routes"] if route["status"] != "unchanged"
            ]
            record_import(connection, database_path, backup, touched)
            result["undo_available"] = True
        else:
            # A preview never writes: everything done to check the file is discarded.
            connection.rollback()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
    result.update(created_points=stats["created_points"], created_schools=stats["created_schools"])
    return jsonify(result)


@blueprint.post("/api/imports/routes/preview")
def imports_preview():
    response = import_routes(commit=False)
    # An invalid file is a normal preview result, not a failed request.
    return (response[0], 200) if isinstance(response, tuple) else response


@blueprint.post("/api/imports/routes/apply")
def imports_apply():
    return import_routes(commit=True)


@blueprint.post("/api/imports/undo")
def imports_undo():
    routes = undo_last_import(current_app.config["DATABASE_PATH"])
    return jsonify(undone=True, routes=routes)


def wizard_schools():
    try:
        schools = json.loads(request.form.get("schools") or "[]")
    except json.JSONDecodeError:
        schools = None
    if (
        not isinstance(schools, list)
        or not 1 <= len(schools) <= 2
        or not all(
            isinstance(school, dict)
            and isinstance(school.get("schoolId"), str)
            and isinstance(school.get("name"), str)
            and school["name"].strip()
            for school in schools
        )
    ):
        raise ApiError("Elige uno o dos colegios antes de importar paradas.", 400)
    return schools


@blueprint.post("/api/routes/import-stops")
def import_route_stops():
    mode = request.form.get("student_mode", "")
    with db() as connection:
        commune = get_commune(connection, request.form.get("comuna", ""))
    if mode not in ("total", "by_stop"):
        raise ApiError("El modo de estudiantes debe ser total o by_stop.", 400)
    schools = wizard_schools()
    content, issues = uploaded_workbook()
    if issues:
        return issues_response(issues)
    records, _control, issues = read_routes_workbook(content)
    # Only the Paradas sheet matters here; problems elsewhere in the file are not the user's.
    issues = [issue for issue in issues if getattr(issue["row"], "sheet", None) in (None, STOPS)]
    if issues:
        return issues_response(issues)
    try:
        stops, names_per_stop = wizard_stop_records(records.get(STOPS, []), schools, mode)
        with transaction() as connection:
            result, changes = wizard_stops(
                connection, commune, mode, schools, stops, names_per_stop
            )
    except (ApiError, *DRAFT_ERRORS) as error:
        return issues_response([{"row": 0, "message": str(error)}])
    except sqlite3.IntegrityError:
        return jsonify(error="No se pudo agregar una ubicación duplicada al catálogo."), 409
    return jsonify(stops=result, catalog_changes=changes)
