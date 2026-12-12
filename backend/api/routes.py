import hmac

from flask import Blueprint, current_app, jsonify, request

from ..database import db, transaction
from ..domain import get_commune
from ..errors import ApiError
from ..optimizador_rutas import comparar_enfoques, optimizar_recorrido
from ..route_calculations import RouteCalculationCancelled, route_calculations
from ..route_detail import route_detail
from ..route_input import OPTIONAL_ROUTE_FIELDS, ROUTE_INPUT_FIELDS, manual_input
from ..route_persistence import delete_route_contents, persist_manual_route
from ..route_preview import STALE_PREVIEW_MESSAGE, build_preview
from ..route_summaries import route_summary, summary_json
from ..route_versions import list_versions, restore_version, save_version
from ..solvers import ENFOQUES
from ..validation import body, validate_calculation_id

blueprint = Blueprint("routes", __name__)

PREVIEW_RESPONSE_FIELDS = (
    "fingerprint",
    "route_parada_ids",
    "solution_parada_ids",
    "distance_km",
    "status",
    "enfoque",
    "selected_approach",
    "approaches",
    "matrix_km",
)


def find_route_id(connection, code):
    route = connection.execute("SELECT id FROM recorrido WHERE codigo = ?", (code,)).fetchone()
    if route is None:
        raise ApiError(f"No existe el recorrido {code!r}.", 404)
    return route["id"]


@blueprint.get("/api/routes")
def routes():
    with db() as connection:
        query = request.args.get("q", "").strip().casefold()
        rows = connection.execute("SELECT * FROM recorrido ORDER BY codigo").fetchall()
        selected = request.args.get("comuna")
        selected_code = get_commune(connection, selected) if selected else None
        summaries = [
            summary_json(connection, route_summary(connection, row))
            for row in rows
            if (not selected_code or row["comuna"] == selected_code)
            and (not query or query in row["codigo"].casefold())
        ]
        return jsonify(routes=summaries)


@blueprint.get("/api/routes/<code>")
def route(code):
    with db() as connection:
        return jsonify(route_detail(connection, code))


@blueprint.delete("/api/routes/<code>")
def delete_route(code):
    with transaction() as connection:
        route_id = find_route_id(connection, code)
        delete_route_contents(connection, route_id)
        connection.execute("DELETE FROM recorrido WHERE id = ?", (route_id,))
    return jsonify(deleted=True)


@blueprint.post("/api/routes/<code>/solve")
def solve_route(code):
    data = body({"enfoque"}, optional=True)
    approach = data.get("enfoque")
    if "enfoque" in data and approach not in ENFOQUES:
        raise ApiError(f"enfoque debe ser uno de: {', '.join(ENFOQUES)}.", 400)
    with db() as connection:
        find_route_id(connection, code)
    try:
        result = optimizar_recorrido(current_app.config["DATABASE_PATH"], code, approach)
    except ValueError as error:
        raise ApiError(str(error), 400) from error
    with db() as connection:
        detail = route_detail(connection, code)
    return jsonify(result=result, route=detail)


@blueprint.get("/api/routes/<code>/approaches")
def route_approaches(code):
    """Distance of each two-school strategy for a saved route; nothing is stored."""
    with db() as connection:
        find_route_id(connection, code)
    try:
        approaches = comparar_enfoques(current_app.config["DATABASE_PATH"], code)
    except ValueError as error:
        raise ApiError(str(error), 400) from error
    return jsonify(approaches=approaches)


@blueprint.post("/api/routes/preview")
def preview_route():
    data = manual_input(
        body(
            ROUTE_INPUT_FIELDS
            | OPTIONAL_ROUTE_FIELDS
            | {"route_code", "probar_enfoques", "calculation_id"},
            required=ROUTE_INPUT_FIELDS,
        )
    )
    calculation_id = data.get("calculation_id")
    calculations = route_calculations()
    if calculation_id:
        calculations.start(calculation_id)
    try:
        calculations.raise_if_cancelled(calculation_id)
        with db() as connection:
            preview = build_preview(connection, data, calculation_id)
    except RouteCalculationCancelled:
        return jsonify(error="La optimización fue interrumpida."), 409
    finally:
        if calculation_id:
            calculations.finish(calculation_id)
    return jsonify({key: preview[key] for key in PREVIEW_RESPONSE_FIELDS})


@blueprint.post("/api/routes/preview/cancel")
def cancel_route_preview():
    data = body({"calculation_id"}, required={"calculation_id"})
    route_calculations().cancel(validate_calculation_id(data["calculation_id"]))
    return jsonify(cancelled=True)


def confirmed_preview(connection, data, prepared, stale_message):
    """Recompute the preview inside the write transaction and check it is the one shown."""
    preview = build_preview(connection, data, matrix_cache=prepared["matrix_cache"])
    if not hmac.compare_digest(preview["fingerprint"], data["fingerprint"]):
        raise ApiError(stale_message, 409)
    if preview["solution_parada_ids"] is None:
        raise ApiError("El solver no encontró una ruta válida.", 400)
    return preview


@blueprint.post("/api/routes")
def create_route():
    data = manual_input(
        body(
            ROUTE_INPUT_FIELDS | OPTIONAL_ROUTE_FIELDS | {"fingerprint"},
            required=ROUTE_INPUT_FIELDS | {"fingerprint"},
        )
    )
    # The matrix comes from OSRM before taking the write lock; the confirmation reuses it.
    with db() as connection:
        prepared = build_preview(connection, data)
    with transaction() as connection:
        preview = confirmed_preview(connection, data, prepared, STALE_PREVIEW_MESSAGE)
        code = persist_manual_route(connection, data, preview)
    with db() as connection:
        return jsonify(route=route_detail(connection, code)), 201


@blueprint.put("/api/routes/<code>")
def update_route(code):
    data = manual_input(
        body(
            ROUTE_INPUT_FIELDS | OPTIONAL_ROUTE_FIELDS | {"fingerprint", "route_code"},
            required=ROUTE_INPUT_FIELDS | {"fingerprint", "route_code"},
        )
    )
    if data["route_code"] != code:
        raise ApiError("El código de ruta no coincide con la ruta editada.", 400)
    with db() as connection:
        prepared = build_preview(connection, data)
    with transaction() as connection:
        route_id = find_route_id(connection, code)
        preview = confirmed_preview(
            connection,
            data,
            prepared,
            "La vista previa quedó obsoleta; genera una nueva vista previa.",
        )
        save_version(connection, route_id, "Editada en el asistente")
        persist_manual_route(connection, data, preview, route_id=route_id)
    with db() as connection:
        return jsonify(route=route_detail(connection, code))


@blueprint.get("/api/routes/<code>/versions")
def route_versions(code):
    with db() as connection:
        return jsonify(versions=list_versions(connection, find_route_id(connection, code)))


@blueprint.post("/api/routes/<code>/versions/<int:version_id>/restore")
def restore_route_version(code, version_id):
    with transaction() as connection:
        restore_version(connection, find_route_id(connection, code), version_id)
    with db() as connection:
        return jsonify(route=route_detail(connection, code))
