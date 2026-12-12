"""A copy of the database taken right before an import is applied, so it can be undone.

The copy lives in a «respaldos» folder next to the database; the five newest are kept. Undo
restores the copy only while the imported data is untouched: calculating routes afterwards is
fine, any other change in the app since the import blocks it, so no later work is lost.
"""

import hashlib
import json
import shutil
import sqlite3
from datetime import datetime
from pathlib import Path

from .errors import ApiError

KEEP = 5
LAST_IMPORT = "ultima-importacion.json"
# Calculations write only comparacion_*; everything else counts as a change to the data.
SOURCE_TABLES = (
    "comuna",
    "parada",
    "colegio",
    "horario_colegio",
    "recorrido",
    "recorrido_parada",
    "recorrido_colegio",
    "alumnos_colegio_recorrido",
    "alumnos_parada_colegio",
    "distancia_parada",
)


def backup_dir(database_path):
    return Path(database_path).resolve().parent / "respaldos"


def fingerprint(connection):
    digest = hashlib.sha256()
    for table in SOURCE_TABLES:
        columns = len(connection.execute(f"PRAGMA table_info({table})").fetchall())
        order = ",".join(str(index) for index in range(1, columns + 1))
        for row in connection.execute(f"SELECT * FROM {table} ORDER BY {order}"):
            digest.update(repr(tuple(row)).encode())
    return digest.hexdigest()


def backup_before_import(database_path):
    """Copy the database file; call after BEGIN IMMEDIATE and before the import writes anything.

    The write lock keeps other writers out and, with SQLite's default rollback journal, the
    file on disk holds exactly the committed data. (The backup API would wait forever on the
    lock this same connection holds.)
    """
    folder = backup_dir(database_path)
    folder.mkdir(exist_ok=True)
    path = folder / f"antes-de-importar-{datetime.now():%Y%m%d-%H%M%S-%f}.db"
    shutil.copyfile(database_path, path)
    for old in sorted(folder.glob("antes-de-importar-*.db"))[:-KEEP]:
        old.unlink()
    return path


def record_import(connection, database_path, backup_path, codes):
    """Remember the backup and what the data looked like right after the import."""
    (backup_dir(database_path) / LAST_IMPORT).write_text(
        json.dumps(
            {
                "backup": backup_path.name,
                "fingerprint": fingerprint(connection),
                "routes": codes,
                "applied_at": datetime.now().isoformat(timespec="seconds"),
            }
        ),
        encoding="utf-8",
    )


def last_import(database_path):
    path = backup_dir(database_path) / LAST_IMPORT
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def undo_last_import(database_path):
    """Restore the copy taken before the last import; return the routes it had touched."""
    record = last_import(database_path)
    backup = backup_dir(database_path) / record["backup"] if record else None
    if backup is None or not backup.exists():
        raise ApiError("No hay una importación para deshacer.", 404)
    target = sqlite3.connect(database_path)
    try:
        target.execute("BEGIN IMMEDIATE")
        if fingerprint(target) != record["fingerprint"]:
            target.rollback()
            raise ApiError(
                "Hubo cambios en la app después de importar. Deshacer los borraría, así que no "
                "se deshizo nada.",
                409,
            )
        target.rollback()
        source = sqlite3.connect(backup)
        try:
            source.backup(target)
        finally:
            source.close()
    finally:
        target.close()
    (backup_dir(database_path) / LAST_IMPORT).unlink()
    return record["routes"]
