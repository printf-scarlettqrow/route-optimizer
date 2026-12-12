from threading import Event, Lock
from time import monotonic

from flask import current_app

from .errors import ApiError

PENDING_CANCELLATION_SECONDS = 30
MAX_PENDING_CANCELLATIONS = 128


class RouteCalculationCancelled(Exception):
    pass


class RouteCalculations:
    """In-flight route previews, so another request can cancel them by id.

    A cancel may arrive before its preview registers; it is kept as pending for a short time.
    """

    def __init__(self):
        self._lock = Lock()
        self._active = {}
        self._pending_cancellations = {}

    def start(self, calculation_id):
        with self._lock:
            self._expire_pending_cancellations()
            if calculation_id in self._active:
                raise ApiError("Ya existe un cálculo con ese identificador.", 409)
            cancellation = Event()
            if self._pending_cancellations.pop(calculation_id, None) is not None:
                cancellation.set()
            self._active[calculation_id] = {"cancelled": cancellation, "solver": None}

    def finish(self, calculation_id):
        with self._lock:
            self._active.pop(calculation_id, None)

    def is_cancelled(self, calculation_id):
        with self._lock:
            calculation = self._active.get(calculation_id)
            return calculation is None or calculation["cancelled"].is_set()

    def raise_if_cancelled(self, calculation_id):
        if calculation_id and self.is_cancelled(calculation_id):
            raise RouteCalculationCancelled()

    def register_solver(self, calculation_id, solver):
        with self._lock:
            calculation = self._active.get(calculation_id)
            cancelled = calculation is None
            if calculation is not None:
                calculation["solver"] = solver
                cancelled = calculation["cancelled"].is_set()
        if cancelled:
            if solver is not None:
                solver.InterruptSolve()
            raise RouteCalculationCancelled()

    def cancel(self, calculation_id):
        with self._lock:
            self._expire_pending_cancellations()
            calculation = self._active.get(calculation_id)
            if calculation:
                calculation["cancelled"].set()
                solver = calculation["solver"]
            else:
                expiry = monotonic() + PENDING_CANCELLATION_SECONDS
                self._pending_cancellations[calculation_id] = expiry
                self._expire_pending_cancellations()
                solver = None
        if solver is not None:
            solver.InterruptSolve()

    def _expire_pending_cancellations(self):
        now = monotonic()
        pending = self._pending_cancellations
        for key in [key for key, expiry in pending.items() if expiry <= now]:
            del pending[key]
        while len(pending) > MAX_PENDING_CANCELLATIONS:
            pending.pop(next(iter(pending)))


def route_calculations():
    return current_app.extensions["route_calculations"]
