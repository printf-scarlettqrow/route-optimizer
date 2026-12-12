"""The routes report: a workbook to read and share, separate from the editable import planilla.

Sheets: Resumen (one row per route, with totals), Recorridos (each route's stops in the order the
bus drives them, with the distance of every leg) and Horarios. Every cell says something: data
that does not exist is written as a dash, never left blank.
"""

from datetime import datetime

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from .domain import STUDENT_LEVELS, commune_names
from .route_summaries import route_summary
from .route_workbook import route_schools
from .spreadsheets import append_data_row, minute_time, workbook_bytes

BLUE, INK, MUTED, TINT, LINE = "0075C9", "1A1F24", "6B7077", "EEF5FB", "D3D7DC"
DASH = "—"
TITLE = Font(bold=True, size=16, color=BLUE)
SUBTITLE = Font(color=MUTED)
HEADER_FONT = Font(bold=True, color=INK)
HEADER_FILL = PatternFill("solid", fgColor=TINT)
HEADER_BORDER = Border(bottom=Side(style="thin", color=BLUE))
ROW_BORDER = Border(bottom=Side(style="hair", color=LINE))
TOTAL_BORDER = Border(top=Side(style="thin", color=INK))
LINK = Font(color=BLUE, underline="single")
KM, PERCENT = "0.0", "0%"


def km(value):
    return round(value, 2) if value is not None else DASH


def conditions(route):
    labels = [
        label
        for label, enabled in (
            ("Dos vueltas", route["permite_dos_vueltas"]),
            ("Auxiliar", route["requiere_auxiliar"]),
        )
        if enabled
    ]
    return " y ".join(labels).capitalize() if labels else "Ninguna"


def title_rows(ws, title, subtitle):
    ws.append([title])
    ws.cell(ws.max_row, 1).font = TITLE
    ws.append([subtitle])
    ws.cell(ws.max_row, 1).font = SUBTITLE
    ws.append([])


def header_row(ws, headers):
    ws.append(headers)
    for cell in ws[ws.max_row]:
        cell.font = HEADER_FONT
        cell.fill = HEADER_FILL
        cell.border = HEADER_BORDER
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    ws.row_dimensions[ws.max_row].height = 30


def data_row(ws, values, formats=None):
    append_data_row(ws, values)
    for index, cell in enumerate(ws[ws.max_row]):
        cell.border = ROW_BORDER
        cell.alignment = Alignment(vertical="top", wrap_text=isinstance(cell.value, str))
        if formats and formats.get(index) and isinstance(cell.value, (int, float)):
            cell.number_format = formats[index]


def widths(ws, values):
    for index, width in enumerate(values, start=1):
        ws.column_dimensions[get_column_letter(index)].width = width


def print_setup(ws):
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.sheet_view.showGridLines = False


def route_stops(connection, route, summary, schools):
    """The route's points in driving order, with leg distances and students per point."""
    points = {
        row["id"]: row
        for row in connection.execute(
            "SELECT rp.id,rp.posicion,p.nombre,p.latitud,p.longitud,c.id AS school_id "
            "FROM recorrido_parada rp JOIN parada p ON p.id=rp.parada_id "
            "LEFT JOIN colegio c ON c.parada_id=p.id "
            "AND c.id IN (SELECT colegio_id FROM recorrido_colegio WHERE recorrido_id=?) "
            "WHERE rp.recorrido_id=?",
            (route["id"], route["id"]),
        )
    }
    order = summary["optimized_order"] or summary["stops"]
    legs = {
        (row[0], row[1]): row[2]
        for row in connection.execute(
            "SELECT origen_parada_id,destino_parada_id,distancia_km FROM distancia_parada "
            "WHERE recorrido_id=?",
            (route["id"],),
        )
    }
    school_names = {school["id"]: school["nombre"] for school in schools}
    assignments = {}
    for row in connection.execute(
        "SELECT recorrido_parada_id,colegio_id,cantidad_alumnos FROM alumnos_parada_colegio "
        "WHERE recorrido_id=?",
        (route["id"],),
    ):
        assignments.setdefault(row[0], []).append((row[1], row[2]))
    delivered = {}
    for rows in assignments.values():
        for school_id, count in rows:
            delivered[school_id] = delivered.get(school_id, 0) + (count or 0)

    stops, cumulative, previous = [], 0.0, None
    for number, point_id in enumerate(order, start=1):
        point = points[point_id]
        leg = None if previous is None else legs.get((previous, point_id))
        if previous is not None:
            cumulative = None if cumulative is None or leg is None else cumulative + leg
        served = assignments.get(point_id, [])
        if point["school_id"] is not None:
            goes_to = "Llegada al colegio"
            students = delivered.get(point["school_id"], 0)
        else:
            names = [
                school_names[school_id] for school_id, _count in served if school_id in school_names
            ]
            goes_to = " y ".join(names) or DASH
            students = sum(count or 0 for _school, count in served)
        stops.append(
            {
                "number": number,
                "name": point["nombre"],
                "school": point["school_id"] is not None,
                "goes_to": goes_to,
                "students": students,
                "leg": "Inicio" if previous is None else km(leg),
                "cumulative": km(cumulative),
                "entered": point["posicion"],
                "latitude": point["latitud"],
                "longitude": point["longitud"],
            }
        )
        previous = point_id
    return stops


def write_summary(ws, routes, names, subtitle):
    ws.title = "Resumen"
    title_rows(ws, "UOH Rutas", subtitle)
    if not routes:
        ws.append(["No hay rutas en esta selección."])
        widths(ws, [60])
        return
    level_headers = ["Básica", "Media", "Párvulos", "Laboral"]
    header_row(
        ws,
        [
            "Ruta",
            "Comuna",
            "Colegios",
            "Paradas",
            "Estudiantes",
            *level_headers,
            "Km orden ingresado",
            "Km optimizado",
            "Ahorro",
            "Condiciones",
        ],
    )
    header_at = ws.max_row
    formats = {9: KM, 10: KM, 11: PERCENT}
    # Savings compare only calculated routes; pending ones are named in the subtitle.
    totals = {"stops": 0, "students": 0, "levels": [0] * 4, "original": 0.0, "optimized": 0.0}
    compared = 0.0
    for route, summary, schools in routes:
        original, optimized = summary["distancia_original_km"], summary["distancia_optimizada_km"]
        levels = [route[f"alumnos_{level}"] or 0 for level in STUDENT_LEVELS]
        data_row(
            ws,
            [
                route["codigo"],
                names.get(route["comuna"], route["comuna"]),
                " y ".join(school["nombre"] for school in schools) or DASH,
                summary["non_school_stops"],
                route["total_estudiantes"] or 0,
                *levels,
                km(original),
                km(optimized) if optimized is not None else "Por calcular",
                (original - optimized) / original if optimized is not None and original else DASH,
                conditions(route),
            ],
            formats,
        )
        totals["stops"] += summary["non_school_stops"]
        totals["students"] += route["total_estudiantes"] or 0
        totals["levels"] = [a + b for a, b in zip(totals["levels"], levels, strict=True)]
        totals["original"] += original or 0
        if optimized is not None:
            totals["optimized"] += optimized
            compared += original or 0
    if len(routes) > 1:
        saving = (compared - totals["optimized"]) / compared if compared else DASH
        data_row(
            ws,
            [
                "Total",
                "",
                f"{len(routes)} rutas",
                totals["stops"],
                totals["students"],
                *totals["levels"],
                km(totals["original"]),
                km(totals["optimized"]) if compared else DASH,
                saving,
                "",
            ],
            formats,
        )
        for cell in ws[ws.max_row]:
            cell.font = Font(bold=True, color=INK)
            cell.border = TOTAL_BORDER
    widths(ws, [10, 15, 42, 9, 12, 9, 9, 10, 9, 12, 12, 9, 22])
    ws.freeze_panes = ws.cell(header_at + 1, 2)
    ws.auto_filter.ref = f"A{header_at}:M{header_at + len(routes)}"
    print_setup(ws)


def write_stops(ws, connection, routes, names):
    ws.title = "Recorridos"
    for route, summary, schools in routes:
        stops = route_stops(connection, route, summary, schools)
        optimized = summary["distancia_optimizada_km"]
        heading = f"{route['codigo']}, {names.get(route['comuna'], route['comuna'])}"
        ws.append([heading])
        ws.cell(ws.max_row, 1).font = Font(bold=True, size=13, color=BLUE)
        students = route["total_estudiantes"] or 0
        detail = f"{students} estudiantes" + (
            "" if route["alumnos_por_parada"] else ", sin detalle por parada"
        )
        if optimized is not None:
            order = (
                f"Orden optimizado: {optimized:.1f} km (orden ingresado: "
                f"{summary['distancia_original_km']:.1f} km)"
            ).replace(".", ",")
        else:
            order = "Por calcular: se muestra el orden ingresado"
        ws.append([f"{' y '.join(school['nombre'] for school in schools)}. {detail}. {order}."])
        ws.cell(ws.max_row, 1).font = SUBTITLE
        # Students per stop exist only on routes counted by stop; the column is left out otherwise.
        per_stop = bool(route["alumnos_por_parada"])
        header_row(
            ws,
            [
                "N°",
                "Parada",
                "Va a",
                "Km desde la anterior",
                "Km acumulado",
                "Orden ingresado",
                "Ubicación",
                *(["Estudiantes"] if per_stop else []),
            ],
        )
        for stop in stops:
            location = f"{stop['latitude']:.5f}, {stop['longitude']:.5f}"
            data_row(
                ws,
                [
                    stop["number"],
                    stop["name"],
                    stop["goes_to"],
                    stop["leg"],
                    stop["cumulative"],
                    stop["entered"],
                    location,
                    *([stop["students"]] if per_stop else []),
                ],
                {3: KM, 4: KM},
            )
            row = ws[ws.max_row]
            row[1].font = Font(bold=stop["school"], color=INK)
            row[
                6
            ].hyperlink = f"https://www.google.com/maps?q={stop['latitude']},{stop['longitude']}"
            row[6].font = LINK
            for cell in (row[0], row[5], *row[7:]):
                cell.alignment = Alignment(horizontal="center", vertical="top")
        ws.append([])
    widths(ws, [6, 38, 38, 12, 12, 11, 22, 12])
    print_setup(ws)


def write_schedules(ws, routes):
    ws.title = "Horarios"
    header_row(
        ws,
        [
            "Ruta",
            "Colegio",
            "Entrada lun-jue",
            "Salida lun-jue",
            "Entrada viernes",
            "Salida viernes",
        ],
    )
    columns = (
        "entrada_lunes_jueves_min",
        "salida_lunes_jueves_min",
        "entrada_viernes_min",
        "salida_viernes_min",
    )
    for route, _summary, schools in routes:
        for school in schools:
            times = [minute_time(school[column]) for column in columns]
            data_row(ws, [route["codigo"], school["nombre"], *(t or DASH for t in times)])
            for cell in ws[ws.max_row][2:]:
                if cell.value != DASH:
                    cell.number_format = "hh:mm"
                cell.alignment = Alignment(horizontal="center", vertical="top")
    widths(ws, [10, 42, 15, 15, 15, 15])
    ws.freeze_panes = "A2"
    print_setup(ws)


def build_route_report(connection, routes, scope, exported_at=None):
    """The report for the given routes; scope names the selection, e.g. «Rancagua»."""
    exported_at = exported_at or datetime.now()
    names = commune_names(connection)
    data = [
        (route, route_summary(connection, route), route_schools(connection, route["id"]))
        for route in routes
    ]
    count = f"{len(routes)} ruta{'' if len(routes) == 1 else 's'}"
    pending = sum(summary["distancia_optimizada_km"] is None for _route, summary, _s in data)
    waiting = (
        f" {pending} {'está' if pending == 1 else 'están'} por calcular y no "
        f"{'suma' if pending == 1 else 'suman'} km optimizado."
        if pending
        else ""
    )
    subtitle = (
        f"{scope}, {count}.{waiting} "
        f"Descargado el {exported_at:%d-%m-%Y} a las {exported_at:%H:%M}."
    )
    wb = Workbook()
    write_summary(wb.active, data, names, subtitle)
    if data:
        write_stops(wb.create_sheet(), connection, data, names)
        write_schedules(wb.create_sheet(), data)
    return workbook_bytes(wb)
