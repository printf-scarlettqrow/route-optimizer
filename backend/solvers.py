import math
import time

import pandas as pd
from ortools.linear_solver import pywraplp

ENFOQUES = ("F", "CF", "Seq1", "Seq2")
NODO_FICTICIO = object()
NODO_COMPARTIDO = object()
ESTADOS = {
    pywraplp.Solver.OPTIMAL: "OPTIMAL",
    pywraplp.Solver.FEASIBLE: "FEASIBLE",
    pywraplp.Solver.INFEASIBLE: "INFEASIBLE",
    pywraplp.Solver.UNBOUNDED: "UNBOUNDED",
    pywraplp.Solver.ABNORMAL: "ABNORMAL",
    pywraplp.Solver.NOT_SOLVED: "NOT_SOLVED",
}


def _validar_matriz(D):
    if not isinstance(D, pd.DataFrame):
        raise ValueError("D debe ser un DataFrame de pandas.")
    if D.index.hasnans or D.columns.hasnans or not D.index.is_unique or not D.columns.is_unique:
        raise ValueError("D debe tener etiquetas únicas y no vacías.")
    if D.shape[0] != D.shape[1] or set(D.index) != set(D.columns):
        raise ValueError("D debe ser cuadrada y tener las mismas etiquetas en filas y columnas.")
    try:
        values = D.to_numpy(dtype=float)
    except (TypeError, ValueError) as error:
        raise ValueError("D debe contener solo distancias numéricas.") from error
    if not all(math.isfinite(value) and value >= 0 for row in values for value in row):
        raise ValueError("D debe contener distancias finitas y no negativas.")
    return D.loc[:, D.index].astype(float)


def _crear_modelo_abierto(D):
    solver = pywraplp.Solver.CreateSolver("SCIP")
    if solver is None:
        raise RuntimeError("No se pudo crear el solver SCIP.")

    reales = list(D.index)
    nodos = [NODO_FICTICIO] + reales
    cantidad = len(reales)
    extendida = D.reindex(index=nodos, columns=nodos, fill_value=0.0)
    arcos = [(i, j) for i in nodos for j in nodos if i != j]
    x = {(i, j): solver.BoolVar(f"x[{i},{j}]") for i, j in arcos}
    u = {i: solver.NumVar(1, cantidad, f"u[{i}]") for i in reales}

    for i in nodos:
        solver.Add(solver.Sum(x[i, j] for j in nodos if j != i) == 1)
    for j in nodos:
        solver.Add(solver.Sum(x[i, j] for i in nodos if i != j) == 1)
    for i, j in arcos:
        if i != NODO_FICTICIO and j != NODO_FICTICIO:
            solver.Add(u[i] - u[j] + cantidad * x[i, j] <= cantidad - 1)

    solver.Minimize(solver.Sum(extendida.at[i, j] * x[i, j] for i, j in arcos))
    return solver, nodos, arcos, x, u


def _resolver(solver, nodos, arcos, x, etiquetas=None, solver_ready=None):
    started = time.perf_counter()
    if solver_ready is not None:
        solver_ready(solver)
    try:
        status = solver.Solve()
    finally:
        if solver_ready is not None:
            solver_ready(None)
    elapsed = round(time.perf_counter() - started, 2)
    found = status in (pywraplp.Solver.OPTIMAL, pywraplp.Solver.FEASIBLE)
    route = None
    if found:
        next_node = {i: j for i, j in arcos if x[i, j].solution_value() > 0.5}
        route = []
        node = next_node[NODO_FICTICIO]
        while node != NODO_FICTICIO:
            if node in route or len(route) >= len(nodos) - 1:
                raise RuntimeError("El solver devolvió una ruta inválida.")
            route.append(node)
            node = next_node[node]
        if len(route) != len(nodos) - 1:
            raise RuntimeError("El solver no visitó todas las paradas.")
        if etiquetas is not None:
            route = [etiquetas[node] for node in route]

    return {
        "estado": ESTADOS.get(status, str(status)),
        "optimo": status == pywraplp.Solver.OPTIMAL,
        "valor_objetivo": solver.Objective().Value() if found else None,
        "tiempo": elapsed,
        "iteraciones": solver.iterations() if found else None,
        "nodos_bb": solver.nodes() if found else None,
        "ruta": route,
    }


def solver_un_colegio(D, colegios, solver_ready=None):
    D = _validar_matriz(D)
    if len(colegios) != 1:
        raise ValueError("El solver requiere exactamente un colegio.")
    colegio = colegios[0]
    if colegio not in D.index:
        raise ValueError(f"El colegio {colegio!r} no está en la matriz D.")

    solver, nodos, arcos, x, u = _crear_modelo_abierto(D)
    u[colegio].SetLb(len(D.index))
    result = _resolver(solver, nodos, arcos, x, solver_ready=solver_ready)
    result.update(
        {"cant_var_x": len(x), "cant_var_u": len(u), "cant_restr": solver.NumConstraints()}
    )
    return result


def _validar_paradas(D, colegios, dict_paradas):
    if len(colegios) != 2 or colegios[0] == colegios[1]:
        raise ValueError("Se requieren dos colegios distintos.")
    faltan = [colegio for colegio in colegios if colegio not in D.index]
    if faltan:
        raise ValueError(f"Colegios ausentes en D: {faltan}.")
    if dict_paradas is None:
        dict_paradas = {colegio: [] for colegio in colegios}
    if not isinstance(dict_paradas, dict) or set(dict_paradas) != set(colegios):
        raise ValueError("dict_paradas debe tener exactamente una lista por colegio.")

    paradas = {}
    for colegio in colegios:
        values = dict_paradas[colegio]
        if not isinstance(values, (list, tuple)):
            raise ValueError(f"Las paradas de {colegio!r} deben ser una lista o tupla.")
        if len(values) != len(set(values)):
            raise ValueError(f"La lista de paradas de {colegio!r} contiene duplicados.")
        if colegio in values:
            raise ValueError(f"El colegio {colegio!r} no puede ser una parada de subida.")
        unknown = [stop for stop in values if stop not in D.index]
        if unknown:
            raise ValueError(f"Paradas de {colegio!r} ausentes en D: {unknown}.")
        paradas[colegio] = list(values)
    return paradas


def _duplicar_paradas_compartidas(D, colegios, paradas):
    shared = set(paradas[colegios[0]]) & set(paradas[colegios[1]])
    if not shared:
        return D, paradas, {}

    clones = {
        (stop, college): (NODO_COMPARTIDO, stop, college) for stop in shared for college in colegios
    }
    labels, originals = [], []
    for stop in D.index:
        for college in colegios if stop in shared else (None,):
            labels.append(clones[(stop, college)] if college is not None else stop)
            originals.append(stop)

    expanded = D.loc[originals, originals].copy()
    expanded.index = pd.Index(labels, dtype=object)
    expanded.columns = pd.Index(labels, dtype=object)
    for stop in shared:
        first, second = (clones[(stop, college)] for college in colegios)
        expanded.at[first, second] = 0.0
        expanded.at[second, first] = 0.0

    expanded_stops = {
        college: [clones[(stop, college)] if stop in shared else stop for stop in paradas[college]]
        for college in colegios
    }
    original_nodes = {
        (clones[(stop, college)] if stop in shared else stop): stop
        for stop in D.index
        for college in (colegios if stop in shared else (None,))
    }
    return expanded, expanded_stops, original_nodes


def _agregar_enfoque(solver, u, colegios, paradas, enfoque, cantidad):
    v1, v2 = colegios
    L1, L2 = paradas[v1], paradas[v2]
    shared = set(L1) & set(L2)

    if enfoque == "CF":
        for college in colegios:
            solver.Add(u[college] >= cantidad - 1)
    elif enfoque == "Seq1":
        solver.Add(u[v2] >= cantidad)
        for stop in set(L2) - shared:
            solver.Add(u[v1] + 1 <= u[stop])
    elif enfoque == "Seq2":
        z = solver.BoolVar("secuencia_seq2")
        for stop in set(L2) - shared:
            solver.Add(u[v1] + 1 <= u[stop] + (1 - z) * cantidad)
        for stop in set(L1) - shared:
            solver.Add(u[v2] + 1 <= u[stop] + z * cantidad)


def solver_dos_colegios(
    D, colegios, dict_paradas=None, enfoque="CF", tiempo_limite=None, solver_ready=None
):
    """Minimize an open route; sequential approaches visit shared stops per school.

    `CF` is the default. Unassigned stops have no school-order constraint.
    """
    D = _validar_matriz(D)
    if enfoque not in ENFOQUES:
        raise ValueError(f"Enfoque {enfoque!r} no válido. Opciones: {ENFOQUES}.")
    paradas = _validar_paradas(D, colegios, dict_paradas)
    original_nodes = {}
    if enfoque in ("Seq1", "Seq2"):
        D, paradas, original_nodes = _duplicar_paradas_compartidas(D, colegios, paradas)

    solver, nodos, arcos, x, u = _crear_modelo_abierto(D)

    if tiempo_limite is not None:
        if tiempo_limite <= 0:
            raise ValueError("tiempo_limite debe ser positivo.")
        solver.SetTimeLimit(int(tiempo_limite * 1000))

    for college in colegios:
        for stop in paradas[college]:
            solver.Add(u[stop] + 1 <= u[college])

    _agregar_enfoque(solver, u, colegios, paradas, enfoque, len(D.index))
    result = _resolver(solver, nodos, arcos, x, solver_ready=solver_ready)
    if original_nodes and result["ruta"] is not None:
        result["ruta_modelo"] = result["ruta"]
        result["ruta"] = [original_nodes[node] for node in result["ruta"]]
    result.update(
        {
            "v1": colegios[0],
            "v2": colegios[1],
            "enfoque": enfoque,
            "paradas_modelo": paradas,
            "ruta_modelo": result.get("ruta_modelo", result["ruta"]),
            "cant_var": solver.NumVariables(),
            "cant_var_x": len(x),
            "cant_var_u": len(u),
            "cant_restr": solver.NumConstraints(),
        }
    )
    return result
