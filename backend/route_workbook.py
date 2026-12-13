"""The routes workbook: one Excel to export routes and to import changes or new routes in bulk.

Sheets: Instrucciones, Rutas (one row per route), Paradas (one row per stop and school it
serves, in entered order) and Horarios (one row per school), plus a hidden Control sheet with
each route's version so an old file never overwrites newer changes made in the app.

Reading turns the friendly sheets into the per-sheet records the import validators use
(Rutas, Paradas, Asignaciones, Horarios). Schools are referenced by name inside each route,
so the workbook carries no database ids.
"""

import hashlib
import io
import json
from datetime import datetime

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

from .coordinates import coordinate_key
from .domain import STUDENT_LEVELS, commune_names
from .route_summaries import route_summary
from .spreadsheets import (
    NOT_APPLICABLE,
    append_data_row,
    is_blank,
    minute_time,
    norm,
    workbook_bytes,
    workbook_size_issue,
    yes_no,
)

ROUTES, STOPS, SCHEDULES, HELP, CONTROL = "Rutas", "Paradas", "Horarios", "Instrucciones", "Control"
LISTS = "Listas"
LEVEL_HEADERS = ("Básica", "Media", "Párvulos", "Laboral")
NOT_APPLICABLE_STUDENTS = {
    "Va al colegio": NOT_APPLICABLE,
    **dict.fromkeys((*LEVEL_HEADERS, "Estudiantes"), NOT_APPLICABLE),
}
TIME_HEADERS = ("Entrada lun-jue", "Salida lun-jue", "Entrada viernes", "Salida viernes")
MODE_TOTAL, MODE_PER_STOP = "Totales por nivel", "Por parada"
KIND_STOP, KIND_SCHOOL = "Parada", "Colegio"
OPTIMIZED, PENDING = "Optimizada", "Por calcular"
SCHEDULE_MINUTE_COLUMNS = (
    "entrada_lunes_jueves_min",
    "salida_lunes_jueves_min",
    "entrada_viernes_min",
    "salida_viernes_min",
)

# (header, width, editable, note shown on the header cell). Grey columns are computed by the
# system and ignored on import.
LEVEL_NOTE_ROUTE = (
    "Modo Totales por nivel: estudiantes de la ruta en este nivel. "
    "Modo Por parada: se suman desde la hoja Paradas."
)
LEVEL_NOTE_STOP = (
    "Solo en rutas con modo Por parada: estudiantes de este nivel que suben aquí para ese colegio. "
    "Vacío cuenta como 0; «—» indica que no aplica."
)
TIME_NOTE = "Hora HH:MM. «—» si no aplica."
COLUMNS = {
    ROUTES: [
        (
            "Código de ruta",
            14,
            True,
            "Identifica la ruta. No lo cambies. Las rutas nuevas se crean en la hoja «Ruta nueva».",
        ),
        (
            "Comuna",
            16,
            True,
            "Nombre de la comuna de la ruta.",
        ),
        ("Colegios", 44, False, "Sale de las filas Colegio de la hoja Paradas."),
        ("Paradas", 9, False, "Cantidad de paradas, sin contar los colegios."),
        ("Modo estudiantes", 17, True, f"{MODE_TOTAL} o {MODE_PER_STOP}."),
        *((header, 9, True, LEVEL_NOTE_ROUTE) for header in LEVEL_HEADERS),
        ("Total estudiantes", 11, False, "Suma de los cuatro niveles."),
        ("Dos vueltas", 10, True, "Sí o No. Se guarda como información; no cambia el cálculo."),
        ("Auxiliar", 10, True, "Sí o No. Se guarda como información; no cambia el cálculo."),
        (
            "Km orden ingresado",
            12,
            False,
            "Distancia recorriendo las paradas en el orden de la columna Orden de la hoja Paradas.",
        ),
        ("Km optimizado", 12, False, "Distancia del orden calculado. Vacío si está por calcular."),
        ("Km ahorrados", 11, False, "Km orden ingresado menos km optimizado."),
        ("% ahorro", 9, False, "Km ahorrados sobre km orden ingresado."),
        ("Estado", 13, False, f"{OPTIMIZED}, o {PENDING} si falta calcular el orden óptimo."),
    ],
    STOPS: [
        ("Código de ruta", 14, True, "Código de la ruta, igual que en la hoja Rutas."),
        (
            "Orden",
            8,
            True,
            "Orden ingresado: 1, 2, 3… Los colegios van al final. "
            "Una parada que atiende a dos colegios repite su número en dos filas.",
        ),
        ("Tipo", 10, True, f"{KIND_STOP} o {KIND_SCHOOL}."),
        ("Nombre", 40, True, "Nombre de la parada o del colegio."),
        (
            "Va al colegio",
            36,
            True,
            "Solo en filas Parada: nombre del colegio al que van los estudiantes, "
            "igual que en su fila Colegio.",
        ),
        *((header, 9, True, LEVEL_NOTE_STOP) for header in LEVEL_HEADERS),
        ("Estudiantes", 11, False, "Suma de los cuatro niveles."),
        (
            "Latitud",
            12,
            True,
            "Coordenada decimal, por ejemplo -34.71. Identifica la parada en el catálogo.",
        ),
        (
            "Longitud",
            12,
            True,
            "Coordenada decimal, por ejemplo -71.04. Identifica la parada en el catálogo.",
        ),
        (
            "Orden optimizado",
            11,
            False,
            "Posición en el orden calculado. Vacío si está por calcular.",
        ),
    ],
    SCHEDULES: [
        ("Código de ruta", 14, True, "Código de la ruta, igual que en la hoja Rutas."),
        (
            "Colegio",
            44,
            True,
            "Nombre del colegio, igual que en su fila Colegio de la hoja Paradas.",
        ),
        *((header, 12, True, TIME_NOTE) for header in TIME_HEADERS),
    ],
}
REQUIRED = {
    ROUTES: ("Código de ruta", "Modo estudiantes", *LEVEL_HEADERS, "Dos vueltas", "Auxiliar"),
    STOPS: ("Código de ruta", "Orden", "Nombre", "Latitud", "Longitud"),
    SCHEDULES: ("Código de ruta", "Colegio"),
}

BLUE, GREY_HEADER, GREY_TEXT, INK = "0075C9", "6B7785", "4A5560", "1A1F24"
EDIT_HEADER = PatternFill("solid", fgColor=BLUE)
CALC_HEADER = PatternFill("solid", fgColor=GREY_HEADER)
# Blue cells are for the user, grey cells are calculated; «—» (not applicable) cells stay white.
EDIT_CELL = PatternFill("solid", fgColor="CFE3F5")
CALC_CELL = PatternFill("solid", fgColor="ECEEF0")
ROUTE_DIVIDER = Border(top=Side(style="thin", color="B9C2CC"))
VALIDATION_ROWS = 5000
NUMBER_FORMATS = {
    "Km orden ingresado": "0.0",
    "Km optimizado": "0.0",
    "Km ahorrados": "0.0",
    "% ahorro": "0.0%",
    "Latitud": "0.000000",
    "Longitud": "0.000000",
    **dict.fromkeys(TIME_HEADERS, "hh:mm"),
}

# «Ruta nueva»: a form for one new route. Labels sit in column A and are the same names the
# Rutas sheet uses, so a filled form reads into the same records. Duplicating the sheet adds a
# route; every sheet whose name starts with «Ruta nueva» is read.
FORM = "Ruta nueva"
FORM_FIELDS = [
    ("Código de ruta", "Un código que no exista, por ejemplo R-120."),
    ("Comuna", "Nombre de la comuna; si no existe, se crea."),
    ("Modo estudiantes", f"{MODE_TOTAL}: niveles aquí abajo. {MODE_PER_STOP}: en cada parada."),
    ("Dos vueltas", "Sí o No."),
    ("Auxiliar", "Sí o No."),
    *((header, f"Solo en {MODE_TOTAL}: estudiantes de la ruta.") for header in LEVEL_HEADERS),
]
FORM_STOP_HEADERS = (
    "Orden",
    "Tipo",
    "Nombre",
    "Va al colegio",
    *LEVEL_HEADERS,
    "Latitud",
    "Longitud",
)
FORM_SCHEDULE_HEADERS = ("Colegio", *TIME_HEADERS)
FORM_STOP_ROWS, FORM_SCHEDULE_ROWS = 40, 2


class SheetRow(int):
    """A row number that remembers its sheet (and route), so issues can say where to look."""

    code = None

    def __new__(cls, value, sheet):
        row = super().__new__(cls, value)
        row.sheet = sheet
        return row


def headers(sheet):
    return [column[0] for column in COLUMNS[sheet]]


def text(value):
    return "" if is_blank(value) else str(value).strip()


# ----------------------------------------------------------------------------------------------
# Rows built from the database (export, and the parts of a route a file leaves out)


def route_schools(connection, route_id):
    """The route's schools, in the order they appear in the route."""
    return connection.execute(
        "SELECT c.id,p.nombre,h.entrada_lunes_jueves_min,h.salida_lunes_jueves_min,"
        "h.entrada_viernes_min,h.salida_viernes_min "
        "FROM recorrido_colegio rc JOIN colegio c ON c.id=rc.colegio_id "
        "JOIN parada p ON p.id=c.parada_id "
        "LEFT JOIN recorrido_parada rp ON rp.recorrido_id=rc.recorrido_id "
        "AND rp.parada_id=c.parada_id "
        "LEFT JOIN horario_colegio h ON h.id=rc.horario_id "
        "WHERE rc.recorrido_id=? ORDER BY rp.posicion IS NULL, rp.posicion, c.id",
        (route_id,),
    ).fetchall()


def route_row(route, summary, schools, names):
    original, optimized = summary["distancia_original_km"], summary["distancia_optimizada_km"]
    saved = original - optimized if optimized is not None else None
    return {
        "Código de ruta": route["codigo"],
        "Comuna": names.get(route["comuna"], route["comuna"]),
        "Colegios": " y ".join(school["nombre"] for school in schools),
        "Paradas": summary["non_school_stops"],
        "Modo estudiantes": MODE_PER_STOP if route["alumnos_por_parada"] else MODE_TOTAL,
        **{
            header: route[f"alumnos_{level}"]
            for header, level in zip(LEVEL_HEADERS, STUDENT_LEVELS, strict=True)
        },
        "Total estudiantes": route["total_estudiantes"],
        "Dos vueltas": yes_no(route["permite_dos_vueltas"]),
        "Auxiliar": yes_no(route["requiere_auxiliar"]),
        "Km orden ingresado": round(original, 2),
        "Km optimizado": round(optimized, 2) if optimized is not None else None,
        "Km ahorrados": round(saved, 2) if saved is not None else None,
        "% ahorro": round(saved / original, 4) if saved is not None and original else None,
        "Estado": OPTIMIZED if optimized is not None else PENDING,
    }


def stop_rows(connection, route, summary, schools):
    """One row per stop and school it serves; schools get their own Colegio row."""
    route_id = route["id"]
    school_names = {school["id"]: school["nombre"] for school in schools}
    school_order = {school["id"]: index for index, school in enumerate(schools)}
    optimized = {
        route_stop_id: position
        for position, route_stop_id in enumerate(summary["optimized_order"] or [], start=1)
    }
    rows = []
    for point in connection.execute(
        "SELECT rp.id,rp.posicion,p.nombre,p.latitud,p.longitud,c.id AS school_id "
        "FROM recorrido_parada rp JOIN parada p ON p.id=rp.parada_id "
        "LEFT JOIN colegio c ON c.parada_id=p.id "
        "AND c.id IN (SELECT colegio_id FROM recorrido_colegio WHERE recorrido_id=?) "
        "WHERE rp.recorrido_id=? ORDER BY rp.posicion",
        (route_id, route_id),
    ):
        base = {
            "Código de ruta": route["codigo"],
            "Orden": point["posicion"],
            "Nombre": point["nombre"],
            "Latitud": point["latitud"],
            "Longitud": point["longitud"],
            "Orden optimizado": optimized.get(point["id"]),
        }
        if point["school_id"] is not None:
            rows.append({**base, "Tipo": KIND_SCHOOL, **NOT_APPLICABLE_STUDENTS})
            continue
        assignments = sorted(
            connection.execute(
                "SELECT colegio_id,cantidad_alumnos,alumnos_basica,alumnos_media,"
                "alumnos_parvulos,alumnos_laboral FROM alumnos_parada_colegio "
                "WHERE recorrido_parada_id=?",
                (point["id"],),
            ).fetchall(),
            key=lambda row: school_order.get(row["colegio_id"], len(school_order)),
        )
        if not assignments:
            rows.append({**base, "Tipo": KIND_STOP, **NOT_APPLICABLE_STUDENTS})
        for assignment in assignments:
            counts = (
                {
                    **{
                        header: assignment[f"alumnos_{level}"]
                        for header, level in zip(LEVEL_HEADERS, STUDENT_LEVELS, strict=True)
                    },
                    "Estudiantes": assignment["cantidad_alumnos"],
                }
                if route["alumnos_por_parada"]
                else dict.fromkeys((*LEVEL_HEADERS, "Estudiantes"), NOT_APPLICABLE)
            )
            rows.append(
                {
                    **base,
                    "Tipo": KIND_STOP,
                    "Va al colegio": school_names.get(assignment["colegio_id"]),
                    **counts,
                }
            )
    return rows


def schedule_rows(route, schools):
    return [
        {
            "Código de ruta": route["codigo"],
            "Colegio": school["nombre"],
            **{
                header: minute_time(school[column]) or NOT_APPLICABLE
                for header, column in zip(TIME_HEADERS, SCHEDULE_MINUTE_COLUMNS, strict=True)
            },
        }
        for school in schools
    ]


def route_snapshot(connection, route_id):
    """What an import can change on a route, by the label shown to the user."""
    route = connection.execute("SELECT * FROM recorrido WHERE id=?", (route_id,)).fetchone()
    assignments = connection.execute(
        "SELECT rp.parada_id,a.colegio_id,a.cantidad_alumnos,a.alumnos_basica,a.alumnos_media,"
        "a.alumnos_parvulos,a.alumnos_laboral FROM alumnos_parada_colegio a "
        "JOIN recorrido_parada rp ON rp.id=a.recorrido_parada_id "
        "WHERE a.recorrido_id=? ORDER BY rp.parada_id,a.colegio_id",
        (route_id,),
    ).fetchall()
    stops = connection.execute(
        "SELECT parada_id,posicion FROM recorrido_parada WHERE recorrido_id=? ORDER BY posicion",
        (route_id,),
    ).fetchall()
    schedules = connection.execute(
        "SELECT rc.colegio_id,h.entrada_lunes_jueves_min,h.salida_lunes_jueves_min,"
        "h.entrada_viernes_min,h.salida_viernes_min FROM recorrido_colegio rc "
        "LEFT JOIN horario_colegio h ON h.id=rc.horario_id "
        "WHERE rc.recorrido_id=? ORDER BY rc.colegio_id",
        (route_id,),
    ).fetchall()
    return {
        "Dos vueltas": route["permite_dos_vueltas"],
        "Auxiliar": route["requiere_auxiliar"],
        "Modo de estudiantes": route["alumnos_por_parada"],
        "Estudiantes": [
            route["total_estudiantes"],
            *(route[f"alumnos_{level}"] for level in STUDENT_LEVELS),
            *(list(row) for row in assignments),
        ],
        "Orden de paradas": [list(row) for row in stops],
        "Horarios": [list(row) for row in schedules],
    }


def route_version(connection, route_id):
    snapshot = json.dumps(route_snapshot(connection, route_id), sort_keys=True)
    return hashlib.sha256(snapshot.encode()).hexdigest()[:16]


def changed_labels(before, after):
    return [label for label in after if before.get(label) != after[label]]


# ----------------------------------------------------------------------------------------------
# Writing


def write_header(ws, sheet):
    ws.append(headers(sheet))
    for index, (header, width, editable, note) in enumerate(COLUMNS[sheet], start=1):
        cell = ws.cell(1, index)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = EDIT_HEADER if editable else CALC_HEADER
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        # An input message shows on selecting the header; notes would mark it with a red corner.
        help_text = DataValidation(showInputMessage=True, promptTitle=header[:32], prompt=note)
        ws.add_data_validation(help_text)
        help_text.add(cell)
        ws.column_dimensions[get_column_letter(index)].width = width
    ws.row_dimensions[1].height = 32
    ws.freeze_panes = "B2"


def write_rows(ws, sheet, rows, not_applicable=lambda row: ()):
    names = headers(sheet)
    calculated = {header for header, _w, editable, _n in COLUMNS[sheet] if not editable}
    previous_code = None
    for row in rows:
        append_data_row(ws, [row.get(header) for header in names])
        blank = set(not_applicable(row))
        divider = previous_code is not None and row["Código de ruta"] != previous_code
        previous_code = row["Código de ruta"]
        for index, header in enumerate(names, start=1):
            cell = ws.cell(ws.max_row, index)
            cell.alignment = Alignment(vertical="top", wrap_text=header in ("Colegios",))
            if header in NUMBER_FORMATS:
                cell.number_format = NUMBER_FORMATS[header]
            if header in calculated:
                cell.fill = CALC_CELL
                cell.font = Font(color=GREY_TEXT)
            elif header in blank:
                cell.font = Font(color=GREY_TEXT)
            else:
                cell.fill = EDIT_CELL
            if divider:
                cell.border = ROUTE_DIVIDER
    last_column = get_column_letter(len(names))
    ws.auto_filter.ref = f"A1:{last_column}{max(ws.max_row, 2)}"


def add_list(ws, sheet, header, options):
    column = get_column_letter(headers(sheet).index(header) + 1)
    validation = DataValidation(
        type="list", formula1=f'"{",".join(options)}"', allow_blank=True, showErrorMessage=True
    )
    validation.error = f"Elige {' o '.join(options)}."
    ws.add_data_validation(validation)
    validation.add(f"{column}2:{column}{VALIDATION_ROWS}")


def add_school_list(wb, ws, school_names):
    """Offer the file's schools in «Va al colegio»; other names stay allowed for new schools."""
    lists = wb.create_sheet(LISTS)
    for name in school_names:
        append_data_row(lists, [name])
    lists.sheet_state = "hidden"
    column = get_column_letter(headers(STOPS).index("Va al colegio") + 1)
    validation = DataValidation(
        type="list",
        formula1=f"={LISTS}!$A$1:$A${len(school_names)}",
        allow_blank=True,
        showErrorMessage=False,
    )
    ws.add_data_validation(validation)
    validation.add(f"{column}2:{column}{VALIDATION_ROWS}")


def write_help(ws, exported_at, scope):
    ws.title = HELP
    ws.sheet_view.showGridLines = False
    ws.column_dimensions["A"].width = 30
    ws.column_dimensions["B"].width = 100
    ws.append(["UOH Rutas"])
    ws["A1"].font = Font(bold=True, size=16, color=BLUE)
    ws.append([f"Descargado el {exported_at:%d-%m-%Y} a las {exported_at:%H:%M}. {scope}"])
    ws["A2"].font = Font(color=GREY_TEXT)
    sections = [
        (
            "Qué trae este archivo",
            [
                (ROUTES, "Una fila por ruta, con sus estudiantes y su resultado optimizado."),
                (
                    STOPS,
                    "Una fila por parada y colegio al que van sus estudiantes, en el orden "
                    "ingresado. Los colegios van al final, con Tipo Colegio.",
                ),
                (SCHEDULES, "Una fila por colegio de cada ruta, con sus horarios."),
                (FORM, "Una ficha vacía para crear una ruta nueva."),
            ],
        ),
        (
            "Colores",
            [
                ("Celda azul", "La completas o cambias tú."),
                ("Celda gris", "La calcula la app. No la cambies: se ignora al importar."),
                ("Celda blanca con —", "El dato no aplica a esa fila. Puedes dejarlo así."),
                ("Ayuda", "Selecciona un encabezado para ver qué va en esa columna."),
            ],
        ),
        (
            "Actualizar rutas",
            [
                ("1", "Edita las columnas azules de las rutas que quieras cambiar."),
                ("2", "En la app, abre Importar y sube este archivo."),
                ("3", "Revisa la lista de cambios por ruta y guarda."),
                ("4", "Las rutas con otro orden de paradas se calculan solas al guardar."),
                (
                    "Qué se puede cambiar",
                    "Modo de estudiantes, cantidades por nivel, Dos vueltas, Auxiliar, el orden "
                    "de las paradas y los horarios. Para agregar o quitar paradas o colegios de "
                    "una ruta existente, usa la app.",
                ),
                (
                    "Rutas que no tocas",
                    "Puedes dejarlas tal cual o borrar sus filas: solo se importan las rutas de "
                    "la hoja Rutas. Las que no cambian no se modifican.",
                ),
                (
                    "Archivo antiguo",
                    "Si una ruta cambió en la app después de descargar este archivo, se omite "
                    "al importar para no perder esos cambios. Descarga un archivo nuevo.",
                ),
            ],
        ),
        (
            "Crear rutas nuevas",
            [
                (
                    "Hoja Ruta nueva",
                    "Arriba, los datos de la ruta; abajo, sus paradas en orden y al final uno o "
                    "dos colegios (Tipo Colegio); al final, su horario.",
                ),
                (
                    "Varias rutas",
                    "Duplica la hoja (clic derecho en la pestaña, Mover o copiar). Se leen todas "
                    "las hojas cuyo nombre empieza con «Ruta nueva»; las vacías se ignoran.",
                ),
                (
                    "Paradas",
                    "Si unas coordenadas ya existen en el catálogo, se usa esa parada; si no, "
                    "se crea con el nombre que escribas.",
                ),
                (
                    "Va al colegio",
                    "En cada parada, el nombre de su colegio tal como en su fila Colegio. Si una "
                    "parada atiende a los dos colegios, usa dos filas con el mismo orden y "
                    "coordenadas.",
                ),
                (
                    "En la hoja Rutas",
                    "No agregues rutas nuevas ahí: un código que no existe se marca como error.",
                ),
                ("Después", "Al guardar, la app calcula las rutas nuevas."),
            ],
        ),
    ]
    for title, rows in sections:
        ws.append([])
        ws.append([title])
        ws.cell(ws.max_row, 1).font = Font(bold=True, size=12, color=INK)
        for label, body in rows:
            append_data_row(ws, [label, body])
            ws.cell(ws.max_row, 1).font = Font(bold=True, color=INK)
            for cell in ws[ws.max_row]:
                cell.alignment = Alignment(vertical="top", wrap_text=True)
            swatch = {"Celda azul": EDIT_CELL, "Celda gris": CALC_CELL}.get(label)
            if swatch:
                ws.cell(ws.max_row, 1).fill = swatch


def write_control(ws, exported_at, versions):
    ws.append(["Exportado", exported_at.isoformat(timespec="seconds")])
    ws.append(["Código de ruta", "Versión"])
    for code, version in versions:
        ws.append([code, version])
    ws.sheet_state = "hidden"


def form_section(ws, title):
    ws.append([])
    ws.append([title])
    ws.cell(ws.max_row, 1).font = Font(bold=True, size=12, color=INK)


def form_table(ws, header_names, rows):
    """A header row and `rows` empty rows to fill; returns the first and last data row."""
    ws.append(list(header_names))
    for cell in ws[ws.max_row]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = EDIT_HEADER
    first = ws.max_row + 1
    for _ in range(rows):
        ws.append([None] * len(header_names))
        for cell in ws[ws.max_row]:
            cell.fill = EDIT_CELL
    return first, ws.max_row


def form_list(ws, cells, options):
    validation = DataValidation(
        type="list", formula1=f'"{",".join(options)}"', allow_blank=True, showErrorMessage=True
    )
    validation.error = f"Elige {' o '.join(options)}."
    ws.add_data_validation(validation)
    validation.add(cells)


def write_form(ws, school_list_rows):
    """The «Ruta nueva» sheet: the route's data, its stops in order, then its schedules."""
    ws.title = FORM
    ws.sheet_view.showGridLines = False
    ws.append([FORM])
    ws["A1"].font = Font(bold=True, size=16, color=BLUE)
    ws.append(
        [
            "Una hoja por ruta nueva. Para crear otra, duplica esta hoja (clic derecho en la "
            "pestaña, Mover o copiar). Si la dejas vacía, se ignora."
        ]
    )
    ws["A2"].font = Font(color=GREY_TEXT)
    form_section(ws, "Datos de la ruta")
    for label, note in FORM_FIELDS:
        append_data_row(ws, [label, None, None, note])
        row = ws.max_row
        ws.cell(row, 1).font = Font(bold=True, color=INK)
        ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=3)
        ws.cell(row, 2).fill = EDIT_CELL
        ws.cell(row, 4).font = Font(color=GREY_TEXT)
        if label == "Modo estudiantes":
            form_list(ws, f"B{row}", (MODE_TOTAL, MODE_PER_STOP))
        elif label in ("Dos vueltas", "Auxiliar"):
            form_list(ws, f"B{row}", ("Sí", "No"))

    form_section(ws, "Paradas, en orden; al final, el colegio o los dos colegios")
    first, last = form_table(ws, FORM_STOP_HEADERS, FORM_STOP_ROWS)
    column = {header: get_column_letter(index) for index, header in enumerate(FORM_STOP_HEADERS, 1)}
    form_list(ws, f"{column['Tipo']}{first}:{column['Tipo']}{last}", (KIND_STOP, KIND_SCHOOL))
    if school_list_rows:
        schools = DataValidation(
            type="list",
            formula1=f"={LISTS}!$A$1:$A${school_list_rows}",
            allow_blank=True,
            showErrorMessage=False,
        )
        ws.add_data_validation(schools)
        target = column["Va al colegio"]
        schools.add(f"{target}{first}:{target}{last}")
    for row in ws.iter_rows(min_row=first, max_row=last):
        for header, cell in zip(FORM_STOP_HEADERS, row, strict=True):
            cell.number_format = NUMBER_FORMATS.get(header, "General")

    form_section(ws, "Horarios del colegio (opcional)")
    first, last = form_table(ws, FORM_SCHEDULE_HEADERS, FORM_SCHEDULE_ROWS)
    for row in ws.iter_rows(min_row=first, max_row=last, min_col=2):
        for cell in row:
            cell.number_format = "hh:mm"
    widths = (20, 12, 36, 34, 9, 9, 10, 9, 13, 13)
    for index, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(index)].width = width


def build_routes_workbook(connection, routes, scope, exported_at=None):
    """The routes workbook for the given routes; with no routes it is a blank planilla."""
    exported_at = exported_at or datetime.now()
    wb = Workbook()
    write_help(wb.active, exported_at, scope)
    route_values, stop_values, schedule_values, versions = [], [], [], []
    names = commune_names(connection)
    for route in routes:
        summary = route_summary(connection, route)
        schools = route_schools(connection, route["id"])
        route_values.append(route_row(route, summary, schools, names))
        stop_values.extend(stop_rows(connection, route, summary, schools))
        schedule_values.extend(schedule_rows(route, schools))
        versions.append((route["codigo"], route_version(connection, route["id"])))
    per_stop = {
        row["Código de ruta"] for row in route_values if row["Modo estudiantes"] == MODE_PER_STOP
    }

    ws = wb.create_sheet(ROUTES)
    write_header(ws, ROUTES)
    write_rows(
        ws,
        ROUTES,
        route_values,
        lambda row: LEVEL_HEADERS if row["Código de ruta"] in per_stop else (),
    )
    add_list(ws, ROUTES, "Modo estudiantes", (MODE_TOTAL, MODE_PER_STOP))
    add_list(ws, ROUTES, "Dos vueltas", ("Sí", "No"))
    add_list(ws, ROUTES, "Auxiliar", ("Sí", "No"))

    ws = wb.create_sheet(STOPS)
    write_header(ws, STOPS)
    write_rows(
        ws,
        STOPS,
        stop_values,
        lambda row: (
            (*LEVEL_HEADERS, "Va al colegio")
            if row["Tipo"] == KIND_SCHOOL
            else LEVEL_HEADERS
            if row["Código de ruta"] not in per_stop
            else ()
        ),
    )
    add_list(ws, STOPS, "Tipo", (KIND_STOP, KIND_SCHOOL))
    stops_sheet = ws

    ws = wb.create_sheet(SCHEDULES)
    write_header(ws, SCHEDULES)
    write_rows(ws, SCHEDULES, schedule_values)

    school_names = sorted(
        {row["Nombre"] for row in stop_values if row["Tipo"] == KIND_SCHOOL}, key=norm
    )
    write_form(wb.create_sheet(FORM), len(school_names))
    write_control(wb.create_sheet(CONTROL), exported_at, versions)
    if school_names:
        add_school_list(wb, stops_sheet, school_names)
    wb.active = 1 if routes else 0
    return workbook_bytes(wb)


# ----------------------------------------------------------------------------------------------
# Reading


def read_sheet(ws, sheet, issues):
    rows = ws.iter_rows(values_only=True)
    found = {
        norm(value): index for index, value in enumerate(next(rows, ())) if not is_blank(value)
    }
    known = {norm(header): header for header in headers(sheet)}
    missing = [header for header in REQUIRED[sheet] if norm(header) not in found]
    if missing:
        issues.append(
            {
                "row": SheetRow(1, sheet),
                "message": f"Faltan columnas: {', '.join(missing)}. Mantén los encabezados.",
            }
        )
        return []
    columns = {known[key]: index for key, index in found.items() if key in known}
    records = []
    for row_number, row in enumerate(rows, start=2):
        if all(is_blank(value) for value in row):
            continue
        record = {
            header: row[index] if index < len(row) else None for header, index in columns.items()
        }
        record["row"] = SheetRow(row_number, sheet)
        records.append(record)
    return records


def read_routes_workbook(content):
    """(records by sheet, control, issues). Control is None when the file has none."""
    try:
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception:
        return {}, None, [{"row": 0, "message": "El archivo no es un libro Excel válido."}]
    try:
        size_issue = workbook_size_issue(wb)
        if size_issue:
            return {}, None, [{"row": 0, "message": size_issue}]
        names = {norm(name): name for name in wb.sheetnames}
        forms = [name for name in wb.sheetnames if norm(name).startswith(norm(FORM))]
        if norm(ROUTES) not in names and norm(STOPS) not in names and not forms:
            return (
                {},
                None,
                [
                    {
                        "row": 0,
                        "message": "Este archivo no es una planilla de rutas. Descarga la planilla "
                        "en Importaciones, edítala y súbela aquí.",
                    }
                ],
            )
        issues = []
        records = {
            sheet: read_sheet(wb[names[norm(sheet)]], sheet, issues) if norm(sheet) in names else []
            for sheet in (ROUTES, STOPS, SCHEDULES)
        }
        records[FORM] = [form for name in forms if (form := read_form(wb[name], name))]
        control = read_control(wb[names[norm(CONTROL)]]) if norm(CONTROL) in names else None
    finally:
        wb.close()
    return records, control, issues


def read_control(ws):
    rows = list(ws.iter_rows(values_only=True))
    exported = rows[0][1] if rows and len(rows[0]) > 1 else None
    versions = {text(row[0]): text(row[1]) for row in rows[2:] if row and len(row) > 1 and row[0]}
    return {"exported": text(exported), "versions": versions}


def read_form(ws, sheet):
    """A filled «Ruta nueva» sheet as {route, stops, schedules} records; None when it is empty.

    Fields are found by their label in column A and tables by their header row, so rows the
    user inserts or removes do not break the reading.
    """
    fields = {norm(label): label for label, _note in FORM_FIELDS}
    route = {"row": SheetRow(0, sheet)}
    stops, schedules = [], []
    table, positions = None, {}
    for number, row in enumerate(ws.iter_rows(values_only=True), start=1):
        cells = [norm(value) for value in row]
        first = cells[0] if cells else ""
        if first == norm("Orden") and norm("Nombre") in cells:
            table, names = stops, FORM_STOP_HEADERS
        elif first == norm("Colegio") and norm(TIME_HEADERS[0]) in cells:
            table, names = schedules, FORM_SCHEDULE_HEADERS
        elif first in fields and table is None:
            route[fields[first]] = row[1] if len(row) > 1 else None
            if fields[first] == "Código de ruta":
                route["row"] = SheetRow(number, sheet)
            continue
        elif table is not None and not all(is_blank(value) for value in row):
            if table is stops and isinstance(row[0], str) and all(is_blank(v) for v in row[1:]):
                table = None  # a section title: the stops table has ended
                continue
            record = {"row": SheetRow(number, sheet)}
            record.update((header, row[index]) for index, header in positions.items())
            table.append(record)
            continue
        else:
            continue
        by_name = {norm(name): name for name in names}
        positions = {index: by_name[cell] for index, cell in enumerate(cells) if cell in by_name}
    if all(is_blank(route.get(label)) for label, _note in FORM_FIELDS) and not stops:
        return None
    return {"route": route, "stops": stops, "schedules": schedules}


def kind_of(record):
    kind = norm(record.get("Tipo"))
    if kind in ("", norm(KIND_STOP)):
        return KIND_STOP
    if kind == norm(KIND_SCHOOL):
        return KIND_SCHOOL
    return None


def blank_schedule(code, school_name):
    row = SheetRow(0, SCHEDULES)
    row.code = code
    return {"row": row, "Código de ruta": code, "Colegio": school_name}


class ImportPlan:
    """The workbook's routes as validator records, plus the routes left out and why.

    `forced` codes skip the old-file check (the user chose their version); `omitted` codes are
    left out on purpose, e.g. to import the rest of a file whose other routes have errors.
    """

    def __init__(self, connection, records, control, issues, forced=(), omitted=()):
        self.connection = connection
        self.issues = issues
        self.existing = {
            row["codigo"]: row for row in connection.execute("SELECT * FROM recorrido")
        }
        self.sheets = {ROUTES: [], STOPS: [], "Asignaciones": [], SCHEDULES: []}
        self.skipped = []
        self.codes = []
        self.forced = set(forced)
        self.omitted = set(omitted)
        # Codes with an error that leaving the route out resolves; they may be omitted.
        self.rejected = set()
        self.has_control = control is not None
        routes = self.route_records(records.get(ROUTES, []), control)
        stops = self.by_code(records.get(STOPS, []))
        schedules = self.by_code(records.get(SCHEDULES, []))
        for code, record in routes.items():
            self.codes.append(code)
            self.add_route(code, record, stops.get(code), schedules.get(code))
        for form in records.get(FORM, []):
            self.add_form(form, routes)
        if not self.codes and not issues and not self.skipped:
            self.issue(
                SheetRow(2, ROUTES),
                "El archivo no trae rutas: edita la hoja Rutas o llena la hoja Ruta nueva.",
            )

    def issue(self, row, message):
        self.issues.append({"row": row, "message": message})

    @staticmethod
    def by_code(records):
        grouped = {}
        for record in records:
            code = text(record.get("Código de ruta")).upper()
            record["row"].code = code or None
            grouped.setdefault(code, []).append(record)
        return grouped

    def route_records(self, records, control):
        routes = {}
        for record in records:
            code = text(record.get("Código de ruta")).upper()
            record["row"].code = code or None
            if not code:
                self.issue(record["row"], "Falta el código de ruta.")
            elif code in routes:
                self.issue(record["row"], f"La ruta {code} aparece dos veces en la hoja Rutas.")
            elif code in self.omitted:
                self.skipped.append(
                    {"code": code, "kind": "errors", "reason": "Tiene errores en el archivo."}
                )
            elif code not in self.existing:
                self.rejected.add(code)
                self.issue(
                    record["row"],
                    f"La ruta {code} no existe. Para crear una ruta nueva, llena la hoja "
                    "«Ruta nueva» de una planilla descargada en Importaciones.",
                )
            elif code not in self.forced and (reason := self.stale_reason(code, control)):
                self.skipped.append({"code": code, "kind": "stale", "reason": reason})
            else:
                routes[code] = record
        return routes

    def add_form(self, form, routes):
        """One filled «Ruta nueva» sheet: a new route with its stops and schedules."""
        route = form["route"]
        code = text(route.get("Código de ruta")).upper()
        for record in (route, *form["stops"], *form["schedules"]):
            record["row"].code = code or None
        if not code:
            self.issue(route["row"], "Falta el código de la ruta nueva.")
        elif code in self.omitted:
            self.skipped.append(
                {"code": code, "kind": "errors", "reason": "Tiene errores en el archivo."}
            )
        elif code in self.existing:
            self.rejected.add(code)
            self.issue(
                route["row"],
                f"La ruta {code} ya existe. Usa otro código, o cámbiala en la hoja Rutas.",
            )
        elif code in routes or code in self.codes:
            self.rejected.add(code)
            self.issue(route["row"], f"El código {code} está en dos hojas «Ruta nueva».")
        else:
            self.codes.append(code)
            # In a form, a level left empty means nobody of that level, not a missing column.
            for header in LEVEL_HEADERS:
                if is_blank(route.get(header)):
                    route[header] = 0
            self.add_route(code, route, form["stops"], form["schedules"] or None)

    def stale_reason(self, code, control):
        if control is None or code not in self.existing:
            return None
        version = control["versions"].get(code)
        if version is None:
            return "Se creó en la app después de descargar este archivo."
        if version != route_version(self.connection, self.existing[code]["id"]):
            return "Cambió en la app después de descargar este archivo."
        return None

    def database_rows(self, code):
        route = self.existing[code]
        summary = route_summary(self.connection, route)
        schools = route_schools(self.connection, route["id"])
        rows = stop_rows(self.connection, route, summary, schools), schedule_rows(route, schools)
        for sheet, sheet_rows in zip((STOPS, SCHEDULES), rows, strict=True):
            for row in sheet_rows:
                row["row"] = SheetRow(0, sheet)
                row["row"].code = code
        return rows

    def add_route(self, code, record, stops, schedules):
        if code in self.existing and (stops is None or schedules is None):
            stored_stops, stored_schedules = self.database_rows(code)
            stops = stops if stops is not None else stored_stops
            schedules = schedules if schedules is not None else stored_schedules
        stops = stops or []
        self.sheets[ROUTES].append(
            {
                "row": record["row"],
                "Código de ruta": code,
                "Comuna": record.get("Comuna"),
                "Modo estudiantes": record.get("Modo estudiantes"),
                **{header: record.get(header) for header in LEVEL_HEADERS},
                "Permite dos vueltas": "No"
                if is_blank(record.get("Dos vueltas"))
                else record.get("Dos vueltas"),
                "Requiere auxiliar": "No"
                if is_blank(record.get("Auxiliar"))
                else record.get("Auxiliar"),
            }
        )
        schools = self.add_stops(code, stops)
        if schedules is None:
            schedules = [blank_schedule(code, name) for _id, name in schools.values()]
        self.add_schedules(code, schedules, schools)

    def add_stops(self, code, rows):
        """Add Paradas and Asignaciones records; return school name -> (workbook id, name)."""
        schools = {}
        for row in rows:
            if kind_of(row) == KIND_SCHOOL:
                name = text(row.get("Nombre"))
                schools.setdefault(norm(name), (len(schools) + 1, name))
        seen = {}
        for row in rows:
            kind = kind_of(row)
            if kind is None:
                self.issue(row.get("row"), f"Tipo debe ser {KIND_STOP} o {KIND_SCHOOL}.")
                continue
            name = text(row.get("Nombre"))
            school = schools.get(norm(name)) if kind == KIND_SCHOOL else None
            identity = (text(row.get("Orden")), norm(name))
            place = self.place_key(row)
            if place not in seen:
                seen[place] = identity
                self.sheets[STOPS].append(
                    {
                        "row": row.get("row"),
                        "Código de ruta": code,
                        "Orden": row.get("Orden"),
                        "ID parada": None,
                        "Nombre parada": name,
                        "Latitud": row.get("Latitud"),
                        "Longitud": row.get("Longitud"),
                        "ID establecimiento de parada": school[0] if school else None,
                        "Establecimiento de parada": school[1] if school else None,
                    }
                )
            elif seen[place] != identity:
                self.issue(
                    row.get("row"),
                    "Las filas de una misma parada deben repetir su orden y nombre.",
                )
                continue
            target = text(row.get("Va al colegio"))
            if kind == KIND_SCHOOL or not target:
                continue
            assigned = schools.get(norm(target))
            if assigned is None:
                self.issue(
                    row.get("row"),
                    f"«{target}» no es un colegio de la ruta {code}. "
                    "Escribe el nombre tal como en su fila Colegio.",
                )
                continue
            levels = [row.get(header) for header in LEVEL_HEADERS]
            historical = all(is_blank(value) for value in levels)
            self.sheets["Asignaciones"].append(
                {
                    "row": row.get("row"),
                    "Código de ruta": code,
                    "Latitud": row.get("Latitud"),
                    "Longitud": row.get("Longitud"),
                    "ID establecimiento": assigned[0],
                    "Establecimiento": assigned[1],
                    # Estudiantes is computed; it only matters for old rows with no levels.
                    "Estudiantes": row.get("Estudiantes") if historical else None,
                    **{
                        header: value if historical or not is_blank(value) else 0
                        for header, value in zip(LEVEL_HEADERS, levels, strict=True)
                    },
                }
            )
        return schools

    @staticmethod
    def place_key(row):
        try:
            return coordinate_key(
                float(str(row.get("Latitud")).replace(",", ".")),
                float(str(row.get("Longitud")).replace(",", ".")),
            )
        except (TypeError, ValueError, OverflowError):
            return (text(row.get("Latitud")), text(row.get("Longitud")), id(row))

    def add_schedules(self, code, rows, schools):
        for row in rows:
            name = text(row.get("Colegio"))
            school = schools.get(norm(name))
            if school is None:
                self.issue(
                    row.get("row"),
                    f"«{name}» no es un colegio de la ruta {code}. "
                    "Escribe el nombre tal como en su fila Colegio de la hoja Paradas.",
                )
                continue
            self.sheets[SCHEDULES].append(
                {
                    "row": row.get("row"),
                    "Código de ruta": code,
                    "ID establecimiento": school[0],
                    "Establecimiento": school[1],
                    **{header: row.get(header) for header in TIME_HEADERS},
                }
            )

    def is_new(self, code):
        return code not in self.existing


def public_issues(issues):
    """Issues as {sheet, row, message}; the sheet comes from the row, when known."""
    public = []
    for item in issues:
        row = item.get("row") or 0
        message = str(item.get("message") or "")
        # Messages from the validators repeat "Fila N: "; the row is shown separately.
        if int(row) and message.startswith(f"Fila {int(row)}: "):
            message = message.split(": ", 1)[1]
        public.append({"sheet": getattr(row, "sheet", None), "row": int(row), "message": message})
    return public
