import math
from decimal import ROUND_HALF_UP, Decimal

COORDINATE_QUANTUM = Decimal("0.000001")


def coordinate_key(latitude, longitude):
    return tuple(
        float(Decimal(str(value)).quantize(COORDINATE_QUANTUM, rounding=ROUND_HALF_UP))
        for value in (latitude, longitude)
    )


def is_finite_number(value):
    return not isinstance(value, bool) and isinstance(value, (int, float)) and math.isfinite(value)


def is_valid_coordinate(latitude, longitude):
    return (
        is_finite_number(latitude)
        and is_finite_number(longitude)
        and -90 <= latitude <= 90
        and -180 <= longitude <= 180
    )
