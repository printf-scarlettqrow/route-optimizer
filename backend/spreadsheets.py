"""Small helpers shared by the Excel export and import: limits, cell parsing and output."""

import io
import re
import unicodedata
import zipfile
from datetime import datetime, time

MAX_WORKBOOK_EXPANDED_BYTES = 32 * 1024 * 1024
MAX_WORKBOOK_MEMBERS = 256
MAX_WORKBOOK_ROWS = 50_000
MAX_WORKBOOK_COLUMNS = 64
MAX_WORKBOOK_SHEETS = 10


def append_data_row(ws, values):
    """Append values; text stays text so names like "=SUM()" are never read as formulas."""
    ws.append(values)
    for cell in ws[ws.max_row]:
        if isinstance(cell.value, str):
            cell.data_type = "s"


def workbook_size_issue(wb):
    if len(wb.worksheets) > MAX_WORKBOOK_SHEETS or any(
        (ws.max_row or 0) > MAX_WORKBOOK_ROWS or (ws.max_column or 0) > MAX_WORKBOOK_COLUMNS
        for ws in wb.worksheets
    ):
        return "El libro supera los límites permitidos de hojas, filas o columnas."
    return None


def workbook_archive_issue(content):
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            members = archive.infolist()
            expanded_bytes = sum(member.file_size for member in members)
            if len(members) > MAX_WORKBOOK_MEMBERS or expanded_bytes > MAX_WORKBOOK_EXPANDED_BYTES:
                return "El archivo Excel supera el límite de contenido descomprimido."
    except (OSError, zipfile.BadZipFile):
        return "El archivo no es un libro Excel válido."
    return None


NOT_APPLICABLE = "—"


def is_blank(value):
    """Empty, or the «—» the exported files write where a value does not apply."""
    return value is None or (isinstance(value, str) and value.strip() in ("", NOT_APPLICABLE))


def yes_no(value):
    return "Sí" if value else "No"


def workbook_bytes(wb):
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def minute_time(value):
    if value is None:
        return None
    return time(value // 60, value % 60)


def parse_time(value):
    if isinstance(value, (datetime, time)):
        if value.second or value.microsecond:
            raise ValueError("Hora inválida; use HH:MM sin segundos.")
        return value.hour * 60 + value.minute
    if isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value < 1:
        minutes = value * 1440
        rounded = round(minutes)
        if abs(minutes - rounded) <= 1e-7:
            return rounded % 1440
    if isinstance(value, str):
        match = re.fullmatch(r"\s*(\d{1,2}):(\d{2})\s*", value)
        if match and int(match[1]) < 24 and int(match[2]) < 60:
            return int(match[1]) * 60 + int(match[2])
    raise ValueError("Hora inválida; use HH:MM.")


def parse_bool(value):
    if type(value) is bool:
        return int(value)
    if isinstance(value, (int, float)) and value in (0, 1):
        return int(value)
    if isinstance(value, str):
        value = value.strip().casefold()
        if value in ("sí", "si", "yes", "true", "1"):
            return 1
        if value in ("no", "false", "0"):
            return 0
    raise ValueError("Use Sí o No.")


def norm(value):
    text = unicodedata.normalize("NFKD", str(value or "").strip().casefold())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return " ".join(re.findall(r"[a-z0-9]+", text))
