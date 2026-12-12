from flask import request

from .errors import ApiError


def body(allowed, required=(), optional=False):
    value = request.get_json(silent=True)
    if value is None and optional:
        return {}
    if not isinstance(value, dict):
        raise ApiError("El cuerpo debe ser un objeto JSON.", 400)
    unknown = set(value) - set(allowed)
    missing = set(required) - set(value)
    if unknown:
        raise ApiError(f"Campos no permitidos: {', '.join(sorted(unknown))}.", 400)
    if missing:
        raise ApiError(f"Faltan campos requeridos: {', '.join(sorted(missing))}.", 400)
    return value


def validate_ids(value, field, minimum=1, maximum=100):
    if not isinstance(value, list) or not minimum <= len(value) <= maximum:
        raise ApiError(f"{field} debe contener entre {minimum} y {maximum} identificadores.", 400)
    if any(type(item) is not int or item <= 0 for item in value):
        raise ApiError(f"{field} debe contener enteros positivos.", 400)
    if len(value) != len(set(value)):
        raise ApiError(f"{field} no puede contener identificadores repetidos.", 400)
    return value


def validate_calculation_id(value):
    if not isinstance(value, str) or not value or len(value) > 100:
        raise ApiError("calculation_id debe ser un identificador de texto válido.", 400)
    return value
