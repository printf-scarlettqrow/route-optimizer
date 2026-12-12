"""Backups the user makes and restores from the app, in the same «respaldos» folder as the
copies taken before each import.

A restore first copies the current data («antes de restaurar»), so a mistaken restore can be
undone by restoring that copy.
"""

import re
import sqlite3
from datetime import datetime

from .errors import ApiError
from .import_backup import LAST_IMPORT, backup_dir

# Prefix in the file name -> what the user sees.
KINDS = {
    "manual": "Manual",
    "antes-de-importar": "Antes de importar",
    "antes-de-restaurar": "Antes de restaurar",
}
KEEP_BEFORE_RESTORE = 5
NAME = re.compile(r"^(manual|antes-de-importar|antes-de-restaurar)-(\d{8}-\d{6})-\d{6}\.db$")


def list_backups(database_path):
    folder = backup_dir(database_path)
    if not folder.is_dir():
        return []
    backups = []
    for path in folder.iterdir():
        match = NAME.match(path.name)
        if not match:
            continue
        backups.append(
            {
                "name": path.name,
                "kind": match[1],
                "label": KINDS[match[1]],
                "created_at": datetime.strptime(match[2], "%Y%m%d-%H%M%S").isoformat(),
                "size_bytes": path.stat().st_size,
            }
        )
    return sorted(backups, key=lambda backup: backup["name"].split("-")[-3:], reverse=True)


def create_backup(database_path, kind="manual"):
    """Copy the database with SQLite's backup API, consistent even while the app is open."""
    folder = backup_dir(database_path)
    folder.mkdir(exist_ok=True)
    path = folder / f"{kind}-{datetime.now():%Y%m%d-%H%M%S-%f}.db"
    source = sqlite3.connect(database_path)
    target = sqlite3.connect(path)
    try:
        source.backup(target)
    finally:
        target.close()
        source.close()
    if kind == "antes-de-restaurar":
        for old in sorted(folder.glob("antes-de-restaurar-*.db"))[:-KEEP_BEFORE_RESTORE]:
            old.unlink()
    return path


def backup_path(database_path, name):
    """The backup file for a name from the list; anything else is rejected."""
    path = backup_dir(database_path) / name
    if not NAME.match(name) or not path.is_file():
        raise ApiError("No existe ese respaldo.", 404)
    return path


def restore_backup(database_path, name):
    """Replace the data with the backup's, after copying the current data aside."""
    path = backup_path(database_path, name)
    source = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        if (
            source.execute("PRAGMA quick_check").fetchone()[0] != "ok"
            or not source.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'recorrido'"
            ).fetchone()
        ):
            raise ApiError("El respaldo está dañado o no es una base de UOH Rutas.", 400)
        safety = create_backup(database_path, "antes-de-restaurar")
        target = sqlite3.connect(database_path)
        try:
            source.backup(target)
        finally:
            target.close()
    finally:
        source.close()
    # The import undo compares against data that is no longer there.
    (backup_dir(database_path) / LAST_IMPORT).unlink(missing_ok=True)
    return safety


def delete_backup(database_path, name):
    backup_path(database_path, name).unlink()
