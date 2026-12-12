"""Estimated time the bus reaches each point of a route, so it arrives at every school by its
entry time (Monday to Thursday).

The bus is assumed to average SPEED_KMH on the stored road distances and to stop STOP_MINUTES at
every point but the last. The departure is the latest one that still reaches each school on time;
schools reached earlier show how long before entry the bus arrives.
"""

from itertools import pairwise

SPEED_KMH = 30
STOP_MINUTES = 1


def school_entries(connection, route_id):
    """Entry minute (Monday to Thursday) of each school, keyed by its route stop row."""
    return {
        row[0]: row[1]
        for row in connection.execute(
            "SELECT rp.id, h.entrada_lunes_jueves_min FROM recorrido_colegio rc "
            "JOIN colegio c ON c.id = rc.colegio_id "
            "JOIN recorrido_parada rp ON rp.recorrido_id = rc.recorrido_id "
            "AND rp.parada_id = c.parada_id "
            "JOIN horario_colegio h ON h.id = rc.horario_id "
            "WHERE rc.recorrido_id = ? AND h.entrada_lunes_jueves_min IS NOT NULL",
            (route_id,),
        )
    }


def arrival_minutes(order, distances, entries):
    """Minute of the day the bus reaches each point of `order`; None without a known entry time
    or a complete distance for every leg."""
    targets = [(index, entries[stop]) for index, stop in enumerate(order) if stop in entries]
    if not targets:
        return None
    elapsed = [0.0]
    for origin, destination in pairwise(order):
        km = distances.get((origin, destination))
        if km is None:
            return None
        elapsed.append(elapsed[-1] + STOP_MINUTES + km / SPEED_KMH * 60)
    start = min(entry - elapsed[index] for index, entry in targets)
    return [round(start + minutes) for minutes in elapsed]


def route_arrivals(connection, route_id, order):
    if not order:
        return None
    distances = {
        (row[0], row[1]): row[2]
        for row in connection.execute(
            "SELECT origen_parada_id, destino_parada_id, distancia_km FROM distancia_parada "
            "WHERE recorrido_id = ?",
            (route_id,),
        )
    }
    return arrival_minutes(order, distances, school_entries(connection, route_id))
