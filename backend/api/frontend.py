from pathlib import Path

from flask import Blueprint, abort, current_app, send_from_directory

blueprint = Blueprint("frontend", __name__)


@blueprint.get("/")
def frontend_index():
    return send_from_directory(current_app.config["FRONTEND_DIST"], "index.html")


@blueprint.get("/<path:asset_path>")
def frontend_assets(asset_path):
    if asset_path == "api" or asset_path.startswith("api/"):
        abort(404)
    frontend_dist = current_app.config["FRONTEND_DIST"]
    filename = asset_path if (Path(frontend_dist) / asset_path).is_file() else "index.html"
    return send_from_directory(frontend_dist, filename)
