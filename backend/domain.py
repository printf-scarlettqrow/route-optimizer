import re
import unicodedata

from .errors import ApiError

STUDENT_LEVELS = ("basica", "media", "parvulos", "laboral")
ROUTE_CODE_PREFIX = "R-"


def commune_names(connection):
    """Commune code -> name, alphabetical by name."""
    return {
        row[0]: row[1]
        for row in connection.execute("SELECT codigo, nombre FROM comuna ORDER BY nombre")
    }


def get_commune(connection, value):
    """The code of an existing commune, accepting its code or its name."""
    if not isinstance(value, str) or not value.strip():
        raise ApiError("Elige una comuna.", 400)
    wanted = commune_key(value)
    for code, name in commune_names(connection).items():
        if wanted in (commune_key(code), commune_key(name)):
            return code
    raise ApiError(f"No existe la comuna «{value.strip()}».", 400)


def commune_key(value):
    text = unicodedata.normalize("NFKD", str(value).strip().casefold())
    text = "".join(char for char in text if not unicodedata.combining(char))
    return "-".join(re.findall(r"[a-z0-9]+", text))


def create_commune(connection, name):
    """Code of the commune with this name, creating it when it does not exist."""
    if not isinstance(name, str) or not name.strip() or len(name.strip()) > 80:
        raise ApiError("Escribe el nombre de la comuna (hasta 80 caracteres).", 400)
    name = " ".join(name.split())
    code = commune_key(name)
    if not code:
        raise ApiError("El nombre de la comuna debe tener letras o números.", 400)
    existing = connection.execute("SELECT codigo FROM comuna WHERE codigo = ?", (code,)).fetchone()
    if existing is None:
        connection.execute("INSERT INTO comuna (codigo, nombre) VALUES (?, ?)", (code, name))
    return code


def next_route_code(connection):
    """R-001, R-002…: one past the highest R- number in use."""
    numbers = [
        int(row[0][len(ROUTE_CODE_PREFIX) :])
        for row in connection.execute(
            "SELECT codigo FROM recorrido WHERE codigo LIKE ?", (f"{ROUTE_CODE_PREFIX}%",)
        )
        if row[0][len(ROUTE_CODE_PREFIX) :].isdigit()
    ]
    return f"{ROUTE_CODE_PREFIX}{max(numbers, default=0) + 1:03d}"
