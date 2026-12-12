import os
from pathlib import Path

from flask import Flask

from .api import register_blueprints
from .errors import register_error_handlers
from .migrations import migrate_database
from .osrm import request_osrm_matrix, request_osrm_route
from .route_calculations import RouteCalculations
from .route_imports import MAX_UPLOAD_BYTES

ROOT = Path(__file__).resolve().parent
DATABASE_PATH = Path(os.environ.get("UOH_DB_PATH", ROOT / "data" / "rutas.db"))
OSRM_URL = os.environ.get("UOH_OSRM_URL", "https://router.project-osrm.org")


def create_app(
    database_path=DATABASE_PATH, osrm_url=OSRM_URL, matrix_provider=None, route_provider=None
):
    frontend_dist = os.environ.get("UOH_FRONTEND_DIST")
    if frontend_dist and not Path(frontend_dist).is_dir():
        raise RuntimeError(f"No existe la interfaz compilada: {frontend_dist}")
    source_data_dir = Path(os.environ.get("UOH_SOURCE_DATA_DIR", ROOT / "data")).resolve()
    app = Flask(__name__, static_folder=None)
    app.config.update(
        DATABASE_PATH=str(Path(database_path).resolve()),
        FRONTEND_DIST=str(Path(frontend_dist).resolve()) if frontend_dist else None,
        SOURCE_DATA_DIR=str(source_data_dir),
        OSRM_URL=osrm_url,
        MATRIX_PROVIDER=matrix_provider or request_osrm_matrix,
        ROUTE_PROVIDER=route_provider or request_osrm_route,
        MAX_CONTENT_LENGTH=MAX_UPLOAD_BYTES,
    )
    app.extensions["route_calculations"] = RouteCalculations()
    with app.app_context():
        migrate_database(source_data_dir)
    register_error_handlers(app)
    register_blueprints(app)
    return app


if __name__ == "__main__":
    create_app().run(host="127.0.0.1", port=8000)
