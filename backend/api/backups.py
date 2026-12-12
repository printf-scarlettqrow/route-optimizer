from pathlib import Path

from flask import Blueprint, current_app, jsonify

from ..backups import create_backup, delete_backup, list_backups, restore_backup
from ..import_backup import backup_dir
from ..migrations import migrate_database

blueprint = Blueprint("backups", __name__)


def database_path():
    return current_app.config["DATABASE_PATH"]


@blueprint.get("/api/backups")
def backups():
    return jsonify(backups=list_backups(database_path()), folder=str(backup_dir(database_path())))


@blueprint.post("/api/backups")
def backups_create():
    path = create_backup(database_path())
    return jsonify(name=path.name), 201


@blueprint.post("/api/backups/<name>/restore")
def backups_restore(name):
    safety = restore_backup(database_path(), name)
    # An older backup may predate columns the app now needs.
    migrate_database(Path(current_app.config["SOURCE_DATA_DIR"]))
    return jsonify(restored=name, safety=safety.name)


@blueprint.delete("/api/backups/<name>")
def backups_delete(name):
    delete_backup(database_path(), name)
    return jsonify(deleted=name)
