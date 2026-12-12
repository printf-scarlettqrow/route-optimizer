import re

from .domain import STUDENT_LEVELS
from .errors import ApiError
from .solvers import ENFOQUES
from .validation import validate_calculation_id, validate_ids

ROUTE_INPUT_FIELDS = frozenset(
    {
        "comuna",
        "colegio_ids",
        "pickup_ids",
        "assignments",
        "enfoque",
        "permite_dos_vueltas",
        "requiere_auxiliar",
        "alumnos_por_parada",
        "total_estudiantes",
        "alumnos_basica",
        "alumnos_media",
        "alumnos_parvulos",
        "alumnos_laboral",
    }
)
OPTIONAL_ROUTE_FIELDS = frozenset(
    {"school_schedules", "allow_school_pickups", "school_student_categories"}
)
ASSIGNMENT_FIELDS = {"parada_id", "colegio_id", "cantidad_alumnos", "estudiantes_por_nivel"}


def is_level_breakdown(levels):
    return (
        isinstance(levels, dict)
        and set(levels) == set(STUDENT_LEVELS)
        and all(type(levels[level]) is int and levels[level] >= 0 for level in STUDENT_LEVELS)
    )


def optional_bool(value, field):
    flag = value.get(field, False)
    if type(flag) is not bool:
        raise ApiError(f"{field} debe ser booleano.", 400)
    return flag


def validate_route_options(value, colleges):
    if value["enfoque"] not in ENFOQUES:
        raise ApiError(f"enfoque debe ser uno de: {', '.join(ENFOQUES)}.", 400)
    if len(colleges) == 1 and value["enfoque"] != "CF":
        raise ApiError("Los enfoques F, Seq1 y Seq2 requieren dos colegios.", 400)
    for field in ("permite_dos_vueltas", "requiere_auxiliar", "alumnos_por_parada"):
        if type(value[field]) is not bool:
            raise ApiError(f"{field} debe ser booleano.", 400)
    for level in STUDENT_LEVELS:
        field = f"alumnos_{level}"
        if type(value[field]) is not int or value[field] < 0:
            raise ApiError(f"{field} debe ser un entero no negativo.", 400)


def parse_assignment(item, require_levels):
    if not isinstance(item, dict) or set(item) != ASSIGNMENT_FIELDS:
        raise ApiError(
            "Cada asignación requiere parada_id, colegio_id, cantidad_alumnos "
            "y estudiantes_por_nivel.",
            400,
        )
    stop_id, college_id = item["parada_id"], item["colegio_id"]
    count, levels = item["cantidad_alumnos"], item["estudiantes_por_nivel"]
    if type(stop_id) is not int or type(college_id) is not int or stop_id <= 0 or college_id <= 0:
        raise ApiError("Los identificadores de asignación deben ser enteros positivos.", 400)
    if count is not None and (type(count) is not int or count < 0):
        raise ApiError("cantidad_alumnos debe ser un entero no negativo o null.", 400)
    if levels is not None:
        if not is_level_breakdown(levels):
            raise ApiError(
                "estudiantes_por_nivel debe contener cantidades enteras no negativas "
                "para los cuatro niveles o null.",
                400,
            )
        if count != sum(levels.values()):
            raise ApiError(
                "La cantidad por asignación debe coincidir con la suma de sus niveles.", 400
            )
    elif require_levels:
        raise ApiError("Cada nueva asignación por parada requiere cantidades por nivel.", 400)
    return {
        "parada_id": stop_id,
        "colegio_id": college_id,
        "cantidad_alumnos": count,
        "estudiantes_por_nivel": levels,
    }


def parse_assignments(items, colleges, pickups, require_levels):
    assignments = []
    seen = set()
    for item in items:
        assignment = parse_assignment(item, require_levels)
        key = (assignment["parada_id"], assignment["colegio_id"])
        if key in seen:
            raise ApiError("Hay asignaciones repetidas para una parada y colegio.", 400)
        seen.add(key)
        if key[0] not in pickups or key[1] not in colleges:
            raise ApiError(
                "Cada asignación debe referirse a una parada y colegio seleccionados.", 400
            )
        assignments.append(assignment)
    return assignments


def per_stop_student_totals(manual_total, assignments, pickups, level_totals):
    """Route total and level totals derived from per-stop assignment counts."""
    if manual_total is not None or any(
        assignment["cantidad_alumnos"] is None for assignment in assignments
    ):
        raise ApiError(
            "El detalle por parada requiere una cantidad por colegio y no acepta total manual.",
            400,
        )
    assigned_pickups = {assignment["parada_id"] for assignment in assignments}
    total = (
        sum(assignment["cantidad_alumnos"] for assignment in assignments)
        if assigned_pickups == set(pickups)
        else None
    )
    if assignments and all(item["estudiantes_por_nivel"] is not None for item in assignments):
        level_totals = {
            level: sum(item["estudiantes_por_nivel"][level] for item in assignments)
            for level in STUDENT_LEVELS
        }
    return total, level_totals


def general_student_total(manual_total, assignments, level_totals):
    derived_total = sum(level_totals.values())
    if type(manual_total) is not int or manual_total != derived_total:
        raise ApiError("El total de estudiantes debe coincidir con la suma de los niveles.", 400)
    if any(
        assignment["cantidad_alumnos"] is not None
        or assignment["estudiantes_por_nivel"] is not None
        for assignment in assignments
    ):
        raise ApiError("El modo general no acepta cantidades por parada.", 400)
    return derived_total


def parse_school_student_categories(items, colleges, students_by_stop, level_totals):
    if not isinstance(items, list):
        raise ApiError("school_student_categories debe ser una lista.", 400)
    categories = []
    counted_colleges = set()
    for item in items:
        if not isinstance(item, dict) or set(item) != {"colegio_id", "estudiantes_por_nivel"}:
            raise ApiError("Cada desglose requiere colegio_id y estudiantes_por_nivel.", 400)
        school_id, levels = item["colegio_id"], item["estudiantes_por_nivel"]
        if (
            type(school_id) is not int
            or school_id not in colleges
            or not is_level_breakdown(levels)
        ):
            raise ApiError(
                "Cada colegio requiere cantidades enteras no negativas para los cuatro niveles.",
                400,
            )
        if school_id in counted_colleges:
            raise ApiError("Hay desglose repetido para un colegio.", 400)
        counted_colleges.add(school_id)
        categories.append(
            {
                "colegio_id": school_id,
                "cantidad_alumnos": sum(levels.values()),
                "estudiantes_por_nivel": levels,
            }
        )
    if categories:
        if students_by_stop:
            raise ApiError(
                "El desglose por colegio se usa con niveles de toda la ruta, "
                "no con el detalle por parada.",
                400,
            )
        if counted_colleges != set(colleges):
            raise ApiError("Incluye el desglose por nivel de cada colegio de la ruta.", 400)
        if any(
            sum(item["estudiantes_por_nivel"][level] for item in categories) != level_totals[level]
            for level in STUDENT_LEVELS
        ):
            raise ApiError(
                "Los niveles por colegio deben coincidir con los totales por nivel de la ruta.",
                400,
            )
    return categories


def is_valid_schedule_minute(value):
    return value is None or (type(value) is int and 0 <= value < 1440)


def parse_school_schedules(items, colleges):
    if not isinstance(items, list):
        raise ApiError("school_schedules debe ser una lista.", 400)
    schedules = []
    scheduled_colleges = set()
    for item in items:
        if not isinstance(item, dict) or set(item) != {"school_id", "times"}:
            raise ApiError("Cada horario requiere school_id y times.", 400)
        school_id, times = item["school_id"], item["times"]
        if (
            type(school_id) is not int
            or school_id not in colleges
            or school_id in scheduled_colleges
            or not isinstance(times, list)
            or len(times) != 4
            or not all(is_valid_schedule_minute(minute) for minute in times)
        ):
            raise ApiError(
                "Los horarios deben incluir cuatro minutos válidos o null, "
                "uno por establecimiento.",
                400,
            )
        scheduled_colleges.add(school_id)
        schedules.append({"school_id": school_id, "times": times})
    if scheduled_colleges != set(colleges):
        raise ApiError("Debe existir un horario para cada establecimiento seleccionado.", 400)
    return schedules


def manual_input(value):
    """Validate a route form body (already filtered by `body`) into normalized route data."""
    commune = value["comuna"]
    # The preview and the save check that the commune exists.
    if not isinstance(commune, str) or not commune.strip():
        raise ApiError("Elige una comuna.", 400)
    commune = commune.strip()
    colleges = validate_ids(value["colegio_ids"], "colegio_ids", 1, 2)
    pickups = validate_ids(value["pickup_ids"], "pickup_ids", 0, 100)
    if len(colleges) + len(pickups) > 100:
        raise ApiError("La ruta supera el máximo de 100 paradas de OSRM.", 400)
    if not isinstance(value["assignments"], list):
        raise ApiError("assignments debe ser una lista.", 400)
    validate_route_options(value, colleges)
    allow_school_pickups = optional_bool(value, "allow_school_pickups")
    compare_approaches = optional_bool(value, "probar_enfoques")
    students_by_stop = value["alumnos_por_parada"]
    if compare_approaches and len(colleges) != 2:
        raise ApiError("La comparación de enfoques requiere dos colegios.", 400)

    existing_route_edit = isinstance(value.get("route_code"), str) and bool(
        value["route_code"].strip()
    )
    assignments = parse_assignments(
        value["assignments"],
        colleges,
        pickups,
        require_levels=students_by_stop and not existing_route_edit,
    )
    level_totals = {level: value[f"alumnos_{level}"] for level in STUDENT_LEVELS}
    if students_by_stop:
        total_students, level_totals = per_stop_student_totals(
            value["total_estudiantes"], assignments, pickups, level_totals
        )
    else:
        total_students = general_student_total(
            value["total_estudiantes"], assignments, level_totals
        )
        if len(colleges) == 2 and not assignments:
            assignments = [
                {
                    "parada_id": stop_id,
                    "colegio_id": college_id,
                    "cantidad_alumnos": None,
                    "estudiantes_por_nivel": None,
                }
                for stop_id in pickups
                for college_id in colleges
            ]
    school_student_categories = parse_school_student_categories(
        value.get("school_student_categories", []), colleges, students_by_stop, level_totals
    )
    if "school_schedules" in value:
        school_schedules = parse_school_schedules(value["school_schedules"], colleges)

    normalized = {
        "comuna": commune,
        "colegio_ids": colleges,
        "pickup_ids": pickups,
        "assignments": assignments,
        "school_student_categories": school_student_categories,
        "enfoque": value["enfoque"],
        "permite_dos_vueltas": value["permite_dos_vueltas"],
        "requiere_auxiliar": value["requiere_auxiliar"],
        "alumnos_por_parada": students_by_stop,
        "total_estudiantes": total_students,
        **{f"alumnos_{level}": level_totals[level] for level in STUDENT_LEVELS},
        "probar_enfoques": compare_approaches,
        "allow_school_pickups": allow_school_pickups,
    }
    if "calculation_id" in value:
        normalized["calculation_id"] = validate_calculation_id(value["calculation_id"])
    if "school_schedules" in value:
        normalized["school_schedules"] = school_schedules
    if "route_code" in value:
        if not isinstance(value["route_code"], str) or not value["route_code"].strip():
            raise ApiError("route_code debe identificar una ruta existente.", 400)
        normalized["route_code"] = value["route_code"].strip()
    if "fingerprint" in value:
        if not isinstance(value["fingerprint"], str) or not re.fullmatch(
            r"[0-9a-f]{64}", value["fingerprint"]
        ):
            raise ApiError("fingerprint debe ser un SHA-256 hexadecimal.", 400)
        normalized["fingerprint"] = value["fingerprint"]
    return normalized
