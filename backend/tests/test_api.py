import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from threading import Event, Thread

from backend.app import create_app
from backend.build_database import read_excel_routes
from backend.migrations import (
    migrate_route_origin_schema,
    migrate_route_total_categories_consistency,
    migrate_student_categories_schema,
    migrate_student_count_schema,
    migrate_two_school_subtotals_from_workbook,
)
from backend.osrm import OSRMUnavailable, request_osrm_matrix, request_osrm_route

BACKEND = Path(__file__).resolve().parents[1]


def deterministic_matrix(coordinates, _osrm_url):
    return [
        [
            0.0 if origin == destination else 1.0 + abs(origin - destination) / 10
            for destination in range(len(coordinates))
        ]
        for origin in range(len(coordinates))
    ]


def deterministic_route(coordinates, _osrm_url):
    return [[longitude, latitude] for latitude, longitude in coordinates]


class ApiTests(unittest.TestCase):
    def test_mismatched_legacy_general_total_becomes_null_once(self):
        with sqlite3.connect(":memory:") as connection:
            connection.execute(
                "CREATE TABLE recorrido (alumnos_por_parada INTEGER, total_estudiantes INTEGER, "
                "alumnos_basica INTEGER, alumnos_media INTEGER, alumnos_parvulos INTEGER, "
                "alumnos_laboral INTEGER)"
            )
            connection.executemany(
                "INSERT INTO recorrido VALUES (?, ?, ?, ?, ?, ?)",
                [(0, 11, 30, 0, 0, 0), (0, 30, 30, 0, 0, 0), (1, 11, 30, 0, 0, 0)],
            )
            migrate_route_total_categories_consistency(connection)
            self.assertEqual(
                connection.execute("SELECT total_estudiantes FROM recorrido").fetchall(),
                [(None,), (30,), (11,)],
            )
            connection.execute(
                "UPDATE recorrido SET total_estudiantes=11 WHERE total_estudiantes=30"
            )
            migrate_route_total_categories_consistency(connection)
            self.assertEqual(
                connection.execute("SELECT total_estudiantes FROM recorrido").fetchall(),
                [(None,), (11,), (11,)],
            )

    def test_importing_backend_module_does_not_create_database(self):
        with tempfile.TemporaryDirectory() as directory:
            database_path = Path(directory) / "must-not-exist.db"
            environment = {**os.environ, "UOH_DB_PATH": str(database_path)}
            result = subprocess.run(
                [sys.executable, "-c", "import backend.app"],
                cwd=BACKEND.parent,
                env=environment,
                capture_output=True,
                text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertFalse(database_path.exists())

    def test_parse_time_rejects_seconds_and_fractional_minutes(self):
        from datetime import datetime, time

        from backend.spreadsheets import parse_time

        self.assertEqual(parse_time("8:05"), 485)
        self.assertEqual(parse_time(time(8, 5)), 485)
        self.assertEqual(parse_time(datetime(2025, 1, 1, 8, 5)), 485)
        self.assertEqual(parse_time(485 / 1440), 485)
        for value in (
            "08:30:59",
            "08:30:99",
            time(8, 30, 1),
            datetime(2025, 1, 1, 8, 30, 1),
            485.5 / 1440,
        ):
            with self.subTest(value=value), self.assertRaises(ValueError):
                parse_time(value)

    def test_osrm_responses_are_size_limited(self):
        from io import BytesIO
        from unittest.mock import patch

        coordinates = [(-34.7, -71.0), (-34.8, -71.1)]
        with (
            patch("backend.osrm.MAX_OSRM_RESPONSE_BYTES", 4),
            patch("backend.osrm.urlopen", side_effect=lambda *args, **kwargs: BytesIO(b"12345")),
        ):
            for operation in (request_osrm_matrix, request_osrm_route):
                with (
                    self.subTest(operation=operation.__name__),
                    self.assertRaisesRegex(OSRMUnavailable, "demasiado grande"),
                ):
                    operation(coordinates, "https://example.test")

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "routes.db"
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("PRAGMA foreign_keys = ON")
            connection.executescript((BACKEND / "schema.sql").read_text(encoding="utf-8"))
            connection.executemany(
                "INSERT INTO comuna (codigo, nombre) VALUES (?, ?)",
                [("rancagua", "Rancagua"), ("san-fernando", "San Fernando")],
            )
            connection.execute(
                "INSERT INTO recorrido "
                "(id, codigo, comuna, origen, permite_dos_vueltas, requiere_auxiliar, "
                "total_estudiantes, alumnos_por_parada) "
                "VALUES (1, 'R-001', 'rancagua', 'licitacion', 0, 0, 25, 0)"
            )
            connection.executemany(
                "INSERT INTO parada (id, nombre, latitud, longitud, comuna) VALUES (?, ?, ?, ?, ?)",
                [
                    (1, "Parada Norte", -34.7, -71.0, "rancagua"),
                    (2, "Parada Sur", -34.8, -71.1, "rancagua"),
                    (3, "Escuela A", -34.75, -71.2, "rancagua"),
                    (4, "Escuela B", -34.8, -71.3, "rancagua"),
                ],
            )
            connection.executemany(
                "INSERT INTO recorrido_parada VALUES (?, 1, ?, ?)",
                [(101, 1, 1), (102, 2, 2), (103, 3, 3), (104, 4, 4)],
            )
            connection.executemany("INSERT INTO colegio VALUES (?, ?)", [(11, 3), (12, 4)])
            connection.executemany(
                "INSERT INTO recorrido_colegio (recorrido_id, colegio_id) VALUES (1, ?)",
                [(11,), (12,)],
            )
            connection.execute(
                "INSERT INTO alumnos_parada_colegio "
                "(recorrido_id, recorrido_parada_id, colegio_id, cantidad_alumnos) "
                "VALUES (1, 101, 11, NULL)"
            )
            for origin in range(1, 5):
                for destination in range(1, 5):
                    distance = (
                        0.0 if origin == destination else 1.0 + abs(origin - destination) / 10
                    )
                    connection.execute(
                        "INSERT INTO distancia_parada VALUES (1, ?, ?, ?)",
                        (origin + 100, destination + 100, distance),
                    )
        self.app = create_app(
            self.database_path,
            matrix_provider=deterministic_matrix,
            route_provider=deterministic_route,
        )
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def rows(self, query, parameters=()):
        with sqlite3.connect(self.database_path) as connection:
            return connection.execute(query, parameters).fetchall()

    def manual_body(self):
        return {
            "comuna": "rancagua",
            "colegio_ids": [11, 12],
            "pickup_ids": [1, 2],
            "assignments": [
                {
                    "parada_id": 1,
                    "colegio_id": 11,
                    "cantidad_alumnos": None,
                    "estudiantes_por_nivel": None,
                },
                {
                    "parada_id": 2,
                    "colegio_id": 12,
                    "cantidad_alumnos": None,
                    "estudiantes_por_nivel": None,
                },
            ],
            "enfoque": "CF",
            "permite_dos_vueltas": False,
            "requiere_auxiliar": True,
            "alumnos_por_parada": False,
            "total_estudiantes": 25,
            "alumnos_basica": 15,
            "alumnos_media": 5,
            "alumnos_parvulos": 3,
            "alumnos_laboral": 2,
        }

    def test_route_preview_rejects_invalid_student_category_counts(self):
        for field, value in (
            ("alumnos_basica", -1),
            ("alumnos_media", 1.5),
            ("alumnos_laboral", True),
        ):
            with self.subTest(field=field, value=value):
                response = self.client.post(
                    "/api/routes/preview",
                    json={**self.manual_body(), field: value},
                )
                self.assertEqual(response.status_code, 400)

    def test_total_only_two_school_routes_keep_assignments_and_compare_approaches(self):
        body = {**self.manual_body(), "probar_enfoques": True}
        response = self.client.post("/api/routes/preview", json=body)
        self.assertEqual(response.status_code, 200, response.get_json())
        preview = response.get_json()
        self.assertEqual(
            [candidate["id"] for candidate in preview["approaches"]],
            ["schools-last", "flexible", "sequential"],
        )
        sequential = next(
            candidate for candidate in preview["approaches"] if candidate["id"] == "sequential"
        )
        body.pop("probar_enfoques")
        created = self.client.post(
            "/api/routes",
            json={**body, "enfoque": "Seq2", "fingerprint": sequential["fingerprint"]},
        )
        self.assertEqual(created.status_code, 201, created.get_json())
        route_id = created.get_json()["route"]["route"]["id"]
        self.assertEqual(
            self.rows(
                "SELECT rp.parada_id, apc.colegio_id, apc.cantidad_alumnos "
                "FROM alumnos_parada_colegio apc "
                "JOIN recorrido_parada rp ON rp.id = apc.recorrido_parada_id "
                "WHERE apc.recorrido_id = ? ORDER BY rp.parada_id, apc.colegio_id",
                (route_id,),
            ),
            [(1, 11, None), (2, 12, None)],
        )

    def test_total_only_two_school_route_without_assignments_shares_every_stop(self):
        body = {**self.manual_body(), "assignments": []}
        preview = self.client.post("/api/routes/preview", json=body).get_json()
        created = self.client.post(
            "/api/routes", json={**body, "fingerprint": preview["fingerprint"]}
        )
        self.assertEqual(created.status_code, 201, created.get_json())
        route_id = created.get_json()["route"]["route"]["id"]
        self.assertEqual(
            self.rows(
                "SELECT rp.parada_id, apc.colegio_id FROM alumnos_parada_colegio apc "
                "JOIN recorrido_parada rp ON rp.id = apc.recorrido_parada_id "
                "WHERE apc.recorrido_id = ? ORDER BY rp.parada_id, apc.colegio_id",
                (route_id,),
            ),
            [(1, 11), (1, 12), (2, 11), (2, 12)],
        )

    def test_cancelling_route_preview_during_matrix_build_discards_result(self):
        matrix_started = Event()
        release_matrix = Event()
        response_holder = {}

        def blocking_matrix(coordinates, osrm_url):
            matrix_started.set()
            if not release_matrix.wait(5):
                raise TimeoutError("La matriz de prueba no fue liberada.")
            return deterministic_matrix(coordinates, osrm_url)

        self.app.config["MATRIX_PROVIDER"] = blocking_matrix
        calculation_id = "route-preview-cancel-test"

        def request_preview():
            with self.app.test_client() as client:
                response_holder["response"] = client.post(
                    "/api/routes/preview",
                    json={**self.manual_body(), "calculation_id": calculation_id},
                )

        worker = Thread(target=request_preview)
        worker.start()
        try:
            self.assertTrue(matrix_started.wait(2))
            cancelled = self.client.post(
                "/api/routes/preview/cancel",
                json={"calculation_id": calculation_id},
            )
            self.assertEqual(cancelled.status_code, 200)
            self.assertTrue(cancelled.get_json()["cancelled"])
        finally:
            release_matrix.set()
            worker.join(5)

        self.assertFalse(worker.is_alive())
        self.assertEqual(response_holder["response"].status_code, 409)
        self.assertEqual(self.rows("SELECT COUNT(*) FROM recorrido"), [(1,)])

    def test_route_school_student_categories_validate_and_persist_on_create_and_update(self):
        body = {
            **self.manual_body(),
            "school_student_categories": [
                {
                    "colegio_id": 11,
                    "estudiantes_por_nivel": {
                        "basica": 10,
                        "media": 3,
                        "parvulos": 1,
                        "laboral": 1,
                    },
                },
                {
                    "colegio_id": 12,
                    "estudiantes_por_nivel": {"basica": 5, "media": 2, "parvulos": 2, "laboral": 1},
                },
            ],
        }
        invalid = {
            **body,
            "school_student_categories": [
                {
                    "colegio_id": 11,
                    "estudiantes_por_nivel": {"basica": 9, "media": 3, "parvulos": 1, "laboral": 1},
                },
                body["school_student_categories"][1],
            ],
        }
        response = self.client.post("/api/routes/preview", json=invalid)
        self.assertEqual(response.status_code, 400)

        preview = self.client.post("/api/routes/preview", json=body).get_json()
        created = self.client.post(
            "/api/routes", json={**body, "fingerprint": preview["fingerprint"]}
        )
        self.assertEqual(created.status_code, 201, created.get_json())
        route = created.get_json()["route"]
        code = route["route"]["codigo"]
        self.assertEqual(
            {
                school["id"]: school["estudiantes_por_nivel"]
                for school in route["route"]["colegios"]
            },
            {
                11: {"basica": 10, "media": 3, "parvulos": 1, "laboral": 1},
                12: {"basica": 5, "media": 2, "parvulos": 2, "laboral": 1},
            },
        )

        updated_body = {
            **self.manual_body(),
            "route_code": code,
            "school_student_categories": [
                {
                    "colegio_id": 11,
                    "estudiantes_por_nivel": {"basica": 7, "media": 1, "parvulos": 3, "laboral": 2},
                },
                {
                    "colegio_id": 12,
                    "estudiantes_por_nivel": {"basica": 8, "media": 4, "parvulos": 0, "laboral": 0},
                },
            ],
        }
        updated_preview = self.client.post("/api/routes/preview", json=updated_body).get_json()
        updated = self.client.put(
            f"/api/routes/{code}",
            json={**updated_body, "fingerprint": updated_preview["fingerprint"]},
        )
        self.assertEqual(updated.status_code, 200, updated.get_json())
        self.assertEqual(
            {
                school["id"]: school["total_estudiantes"]
                for school in updated.get_json()["route"]["route"]["colegios"]
            },
            {11: 13, 12: 12},
        )
        route_id = route["route"]["id"]
        self.assertEqual(
            self.rows(
                "SELECT colegio_id, cantidad_alumnos, alumnos_basica, alumnos_media, "
                "alumnos_parvulos, alumnos_laboral FROM alumnos_colegio_recorrido "
                "WHERE recorrido_id = ? ORDER BY colegio_id",
                (route_id,),
            ),
            [(11, 13, 7, 1, 3, 2), (12, 12, 8, 4, 0, 0)],
        )

    def test_excel_route_reader_imports_school_subtotals_and_student_categories(self):
        routes = read_excel_routes(
            BACKEND / "data" / "rutas.xlsx",
            {"R-001", "R-005", "R-008"},
        )
        self.assertEqual(
            routes["R-001"]["student_categories"],
            {
                "basica": 25,
                "media": 0,
                "parvulos": 0,
                "laboral": 0,
            },
        )
        self.assertEqual(
            [school["total_students"] for school in routes["R-001"]["schools"]],
            [4, 21],
        )
        self.assertEqual(
            [school["student_categories"] for school in routes["R-001"]["schools"]],
            [
                {"basica": 4, "laboral": 0, "media": 0, "parvulos": 0},
                {"basica": 21, "laboral": 0, "media": 0, "parvulos": 0},
            ],
        )
        self.assertEqual(
            [school["total_students"] for school in routes["R-005"]["schools"]],
            [9, 1],
        )
        self.assertEqual(
            routes["R-008"]["student_categories"],
            {
                "basica": 4,
                "media": 0,
                "parvulos": 6,
                "laboral": 7,
            },
        )

    def test_migration_repairs_saved_two_school_distribution_from_workbook(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.row_factory = sqlite3.Row
            connection.execute("UPDATE parada SET nombre='Escuela Los Aromos' WHERE id=3")
            connection.execute("UPDATE parada SET nombre='Liceo Valle Central' WHERE id=4")
            connection.executemany(
                "INSERT INTO alumnos_colegio_recorrido "
                "(recorrido_id, colegio_id, cantidad_alumnos, alumnos_basica, alumnos_media, "
                "alumnos_parvulos, alumnos_laboral) VALUES (1, ?, ?, ?, 0, 0, 0)",
                [(11, 25, 25), (12, 0, 0)],
            )
            connection.execute(
                "DELETE FROM app_migrations WHERE name = 'two_school_subtotals_from_workbook_v1'"
            )
            migrate_two_school_subtotals_from_workbook(connection, BACKEND / "data" / "rutas.xlsx")
            rows = connection.execute(
                "SELECT colegio_id, cantidad_alumnos, alumnos_basica "
                "FROM alumnos_colegio_recorrido ORDER BY colegio_id"
            ).fetchall()
            self.assertEqual(
                [tuple(row) for row in rows],
                [(11, 4, 4), (12, 21, 21)],
            )
        detail = self.client.get("/api/routes/R-001").get_json()["route"]
        self.assertEqual(
            {school["id"]: school["total_estudiantes"] for school in detail["colegios"]},
            {11: 4, 12: 21},
        )

    def test_route_detail_reads_legacy_school_subtotals_from_workbook(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE parada SET nombre='Escuela Los Aromos' WHERE id=3")
            connection.execute("UPDATE parada SET nombre='Liceo Valle Central' WHERE id=4")
        detail = self.client.get("/api/routes/R-001").get_json()["route"]
        self.assertEqual(
            {school["id"]: school["total_estudiantes"] for school in detail["colegios"]},
            {11: 4, 12: 21},
        )

    def test_route_detail_aggregates_known_students_by_school(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "UPDATE recorrido SET origen='nueva',alumnos_por_parada=1,total_estudiantes=NULL "
                "WHERE id=1"
            )
            connection.execute(
                "UPDATE alumnos_parada_colegio SET cantidad_alumnos=7 "
                "WHERE recorrido_parada_id=101 AND colegio_id=11"
            )
            connection.execute(
                "INSERT INTO alumnos_parada_colegio "
                "(recorrido_id,recorrido_parada_id,colegio_id,cantidad_alumnos) "
                "VALUES (1,102,12,3)"
            )
        detail = self.client.get("/api/routes/R-001").get_json()["route"]
        self.assertEqual(detail["total_estudiantes"], 10)
        self.assertEqual(
            {school["id"]: school["total_estudiantes"] for school in detail["colegios"]},
            {11: 7, 12: 3},
        )

    def test_migration_preserves_legacy_totals_and_marks_seed_route_origins(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "legacy.db"
            with sqlite3.connect(path) as connection:
                connection.row_factory = sqlite3.Row
                connection.execute(
                    "CREATE TABLE recorrido (id INTEGER PRIMARY KEY, codigo TEXT, "
                    "permite_dos_vueltas INTEGER, requiere_auxiliar INTEGER, "
                    "total_estudiantes_excel INTEGER)"
                )
                connection.executemany(
                    "INSERT INTO recorrido VALUES (?, ?, 0, 0, ?)",
                    [(1, "R-001", 25), (2, "TEST-NUEVA-99", None)],
                )
                migrate_student_count_schema(connection)
                migrate_route_origin_schema(connection, BACKEND / "data" / "informacion.json")
                migrate_student_categories_schema(connection, BACKEND / "data" / "rutas.xlsx")
                columns = {
                    row["name"] for row in connection.execute("PRAGMA table_info(recorrido)")
                }
                routes = {
                    row["id"]: row
                    for row in connection.execute("SELECT * FROM recorrido ORDER BY id")
                }
        self.assertIn("total_estudiantes", columns)
        self.assertNotIn("total_estudiantes_excel", columns)
        self.assertEqual(routes[1]["total_estudiantes"], 25)
        self.assertEqual(routes[1]["alumnos_por_parada"], 0)
        self.assertEqual(routes[1]["origen"], "licitacion")
        self.assertEqual(routes[2]["origen"], "nueva")
        self.assertEqual(
            tuple(
                routes[1][name]
                for name in (
                    "alumnos_basica",
                    "alumnos_media",
                    "alumnos_parvulos",
                    "alumnos_laboral",
                )
            ),
            (25, 0, 0, 0),
        )
        self.assertEqual(
            tuple(
                routes[2][name]
                for name in (
                    "alumnos_basica",
                    "alumnos_media",
                    "alumnos_parvulos",
                    "alumnos_laboral",
                )
            ),
            (0, 0, 0, 0),
        )

    def test_category_seed_migration_does_not_overwrite_later_edits(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE recorrido SET alumnos_basica = 99 WHERE codigo = 'R-001'")
            migrate_student_categories_schema(connection, BACKEND / "data" / "rutas.xlsx")
            count = connection.execute(
                "SELECT alumnos_basica FROM recorrido WHERE codigo = 'R-001'"
            ).fetchone()[0]
        self.assertEqual(count, 99)

    def test_desktop_health_endpoint_confirms_database_ready(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["status"], "ok")
        self.assertTrue(response.get_json()["database_ok"])

    def test_dashboard_and_route_list_report_database_metrics(self):
        dashboard = self.client.get("/api/dashboard?comuna=rancagua")
        self.assertEqual(dashboard.status_code, 200)
        metrics = dashboard.get_json()["metrics"]
        self.assertEqual((metrics["routes"], metrics["schools"], metrics["stops"]), (1, 2, 2))
        self.assertEqual(metrics["distance_original_km"], 3.3)
        self.assertEqual(len(dashboard.get_json()["distance_distribution"]), 5)

        routes = self.client.get("/api/routes?comuna=rancagua&q=R-001")
        self.assertEqual(routes.status_code, 200)
        route = routes.get_json()["routes"][0]
        self.assertEqual(route["origen"], "licitacion")
        self.assertEqual(route["codigo"], "R-001")
        self.assertEqual((route["paradas"], route["colegios"], route["optimizada"]), (4, 2, False))
        self.assertEqual(route["paradas_no_escolares"], 2)
        self.assertEqual(route["total_estudiantes"], 25)
        self.assertFalse(route["requiere_auxiliar"])
        stops = self.client.get("/api/stops?comuna=rancagua").get_json()["stops"]
        self.assertEqual([stop["id"] for stop in stops], [1, 2])
        self.assertTrue(all(stop["comuna"] == "rancagua" for stop in stops))
        schools = self.client.get("/api/establishments").get_json()["establishments"]
        self.assertEqual([school["id"] for school in schools], [11, 12])
        self.assertTrue(all(school["comuna"] == "rancagua" for school in schools))
        matrix = self.client.post("/api/matrix", json={"parada_ids": [1, 2]})
        self.assertEqual(matrix.status_code, 200)
        self.assertEqual(matrix.get_json()["matrix_km"], [[0.0, 1.1], [1.1, 0.0]])
        deleted = self.client.delete("/api/routes/R-001")
        self.assertEqual(deleted.status_code, 200)
        dashboard_after_delete = self.client.get("/api/dashboard").get_json()
        metrics_after_delete = dashboard_after_delete["metrics"]
        self.assertEqual(
            (
                metrics_after_delete["routes"],
                metrics_after_delete["schools"],
                metrics_after_delete["stops"],
                metrics_after_delete["optimized"],
                metrics_after_delete["distance_original_km"],
                metrics_after_delete["distance_optimized_km"],
                metrics_after_delete["distance_saved_km"],
            ),
            (0, 0, 0, 0, 0, 0, 0),
        )
        self.assertTrue(
            all(item["count"] == 0 for item in dashboard_after_delete["distance_distribution"])
        )

    def test_aggregate_student_total_is_independent_of_stop_allocations(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "UPDATE alumnos_parada_colegio SET cantidad_alumnos = 8 "
                "WHERE recorrido_id = 1 AND recorrido_parada_id = 101"
            )
            connection.execute(
                "INSERT INTO alumnos_parada_colegio "
                "(recorrido_id, recorrido_parada_id, colegio_id, cantidad_alumnos) "
                "VALUES (1, 102, 12, NULL)"
            )
            connection.execute("UPDATE recorrido SET requiere_auxiliar = 1 WHERE id = 1")

        detail = self.client.get("/api/routes/R-001").get_json()["route"]
        summary = self.client.get("/api/routes").get_json()["routes"][0]
        self.assertEqual(detail["total_estudiantes"], 25)
        self.assertEqual(summary["total_estudiantes"], 25)
        self.assertFalse(detail["alumnos_por_parada"])
        self.assertTrue(detail["requiere_auxiliar"])

    def test_route_detail_and_saved_matrix_optimization(self):
        before = self.client.get("/api/routes/R-001").get_json()
        self.assertEqual(before["route"]["origen"], "licitacion")
        self.assertEqual([stop["id"] for stop in before["original"]], [101, 102, 103, 104])
        expected_original_geometry = [
            [-71.0, -34.7],
            [-71.1, -34.8],
            [-71.2, -34.75],
            [-71.3, -34.8],
        ]
        self.assertEqual(before["original_geometry"], expected_original_geometry)
        self.assertIsNone(before["optimized_geometry"])
        self.assertEqual(
            [school["id"] for school in before["route"]["colegios"]],
            [11, 12],
        )
        self.assertIsNone(before["optimized"])
        self.assertIsNone(before["original"][0]["colegios"][0]["cantidad_alumnos"])

        response = self.client.post("/api/routes/R-001/solve", json={"enfoque": "CF"})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["result"]["guardada"])
        after = response.get_json()["route"]
        self.assertEqual([stop["id"] for stop in after["original"]], [101, 102, 103, 104])
        self.assertIsNotNone(after["optimized"])
        self.assertEqual(after["original_geometry"], expected_original_geometry)
        self.assertEqual(
            after["optimized_geometry"],
            [[stop["longitud"], stop["latitud"]] for stop in after["optimized"]],
        )
        self.assertEqual(self.rows("SELECT COUNT(*) FROM comparacion_parada"), [(8,)])
        self.assertEqual(
            self.rows("SELECT id FROM recorrido_parada WHERE recorrido_id = 1 ORDER BY posicion"),
            [(101,), (102,), (103,), (104,)],
        )

    def test_route_detail_survives_unavailable_osrm_geometry(self):
        def unavailable_route(_coordinates, _osrm_url):
            raise OSRMUnavailable("OSRM no disponible.")

        self.app.config["ROUTE_PROVIDER"] = unavailable_route
        response = self.client.get("/api/routes/R-001")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.get_json()["original_geometry"])
        self.assertIsNone(response.get_json()["optimized_geometry"])
        self.assertEqual(len(response.get_json()["original"]), 4)

    def test_startup_commune_migration_includes_route_school_links(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "INSERT INTO parada (id, nombre, latitud, longitud) VALUES (5, 'Escuela sin "
                "visita', -35.1, -71.4)"
            )
            connection.execute("INSERT INTO colegio (id, parada_id) VALUES (13, 5)")
            connection.execute(
                "INSERT INTO recorrido_colegio (recorrido_id, colegio_id) VALUES (1, 13)"
            )
            connection.execute("ALTER TABLE parada DROP COLUMN comuna")
        create_app(
            self.database_path,
            matrix_provider=deterministic_matrix,
            route_provider=deterministic_route,
        )
        self.assertEqual(self.rows("SELECT comuna FROM parada WHERE id = 5"), [("rancagua",)])

    def test_catalog_create_update_validation_and_coordinate_updates(self):
        bad = self.client.post(
            "/api/stops",
            json={"nombre": "N", "comuna": "rancagua", "latitud": 91, "longitud": 0},
        )
        self.assertEqual(bad.status_code, 400)
        extra = self.client.post(
            "/api/stops",
            json={"nombre": "N", "comuna": "rancagua", "latitud": 0, "longitud": 0, "extra": True},
        )
        self.assertEqual(extra.status_code, 400)
        duplicate = self.client.post(
            "/api/stops",
            json={"nombre": "Dup", "comuna": "rancagua", "latitud": -34.7, "longitud": -71.0},
        )
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(
            duplicate.get_json()["error"],
            "Ya existe una parada en esas coordenadas: «Parada Norte».",
        )
        duplicate_establishment = self.client.post(
            "/api/establishments",
            json={
                "nombre": "Dup colegio",
                "comuna": "rancagua",
                "latitud": -34.7000004,
                "longitud": -71.0000004,
            },
        )
        self.assertEqual(duplicate_establishment.status_code, 409)
        self.assertEqual(
            duplicate_establishment.get_json()["error"],
            "Ya existe una parada en esas coordenadas: «Parada Norte».",
        )
        duplicate_stop = self.client.post(
            "/api/stops",
            json={
                "nombre": "Dup parada",
                "comuna": "rancagua",
                "latitud": -34.7500004,
                "longitud": -71.2000004,
            },
        )
        self.assertEqual(duplicate_stop.status_code, 409)
        self.assertEqual(
            duplicate_stop.get_json()["error"],
            "Ya existe un establecimiento en esas coordenadas: «Escuela A».",
        )

        created = self.client.post(
            "/api/stops",
            json={
                "nombre": "Nueva parada",
                "comuna": "rancagua",
                "latitud": -34.6,
                "longitud": -71.4,
            },
        )
        self.assertEqual(created.status_code, 201)
        stop = created.get_json()["stop"]
        self.assertEqual(stop["comuna"], "rancagua")
        updated = self.client.put(
            f"/api/stops/{stop['id']}",
            json={
                "nombre": "Parada editada",
                "comuna": "rancagua",
                "latitud": -34.61,
                "longitud": -71.41,
            },
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.get_json()["stop"]["nombre"], "Parada editada")
        self.assertEqual(updated.get_json()["affected_routes"], [])
        self.assertEqual(
            self.rows("SELECT latitud, longitud FROM parada WHERE id = ?", (stop["id"],)),
            [(-34.61, -71.41)],
        )
        invalid_update = self.client.put(
            f"/api/stops/{stop['id']}",
            json={"nombre": "Parada editada", "comuna": "rancagua", "latitud": -91, "longitud": 0},
        )
        self.assertEqual(invalid_update.status_code, 400)
        invalid_longitude = self.client.put(
            f"/api/stops/{stop['id']}",
            json={"nombre": "Parada editada", "comuna": "rancagua", "latitud": 0, "longitud": 181},
        )
        self.assertEqual(invalid_longitude.status_code, 400)
        self.assertEqual(
            self.rows("SELECT latitud, longitud FROM parada WHERE id = ?", (stop["id"],)),
            [(-34.61, -71.41)],
        )

        school = self.client.post(
            "/api/establishments",
            json={
                "nombre": "Nuevo colegio",
                "comuna": "rancagua",
                "latitud": -34.55,
                "longitud": -71.45,
            },
        )
        self.assertEqual(school.status_code, 201)
        establishment = school.get_json()["establishment"]
        self.assertEqual(establishment["comuna"], "rancagua")
        updated_school = self.client.put(
            f"/api/establishments/{establishment['id']}",
            json={
                "nombre": "Colegio editado",
                "comuna": "rancagua",
                "latitud": -34.56,
                "longitud": -71.46,
            },
        )
        self.assertEqual(updated_school.status_code, 200)
        self.assertEqual(updated_school.get_json()["affected_routes"], [])
        self.assertEqual(
            self.rows(
                "SELECT latitud, longitud FROM parada WHERE id = ?",
                (establishment["parada_id"],),
            ),
            [(-34.56, -71.46)],
        )
        duplicate_update = self.client.put(
            f"/api/establishments/{establishment['id']}",
            json={
                "nombre": "Colegio editado",
                "comuna": "rancagua",
                "latitud": -34.61,
                "longitud": -71.41,
            },
        )
        self.assertEqual(duplicate_update.status_code, 409)
        self.assertEqual(
            self.rows(
                "SELECT latitud, longitud FROM parada WHERE id = ?",
                (establishment["parada_id"],),
            ),
            [(-34.56, -71.46)],
        )
        preview = self.client.post(
            "/api/routes/preview",
            json={
                **self.manual_body(),
                "colegio_ids": [11, establishment["id"]],
                "pickup_ids": [stop["id"]],
                "assignments": [
                    {
                        "parada_id": stop["id"],
                        "colegio_id": 11,
                        "cantidad_alumnos": None,
                        "estudiantes_por_nivel": None,
                    }
                ],
                "total_estudiantes": 1,
                "alumnos_basica": 1,
                "alumnos_media": 0,
                "alumnos_parvulos": 0,
                "alumnos_laboral": 0,
            },
        )
        self.assertEqual(preview.status_code, 200)
        self.assertIn(stop["id"], preview.get_json()["route_parada_ids"])

    def test_coordinate_changes_invalidate_derived_route_data_only(self):
        unchanged = self.client.put(
            "/api/stops/1",
            json={
                "nombre": "Parada Norte editada",
                "comuna": "rancagua",
                "latitud": -34.7,
                "longitud": -71.0,
            },
        )
        self.assertEqual(unchanged.status_code, 200)
        self.assertEqual(unchanged.get_json()["affected_routes"], [])
        self.assertEqual(
            self.rows("SELECT COUNT(*) FROM distancia_parada WHERE recorrido_id = 1"), [(16,)]
        )

        solved = self.client.post("/api/routes/R-001/solve", json={"enfoque": "CF"})
        self.assertEqual(solved.status_code, 200)
        self.assertTrue(solved.get_json()["result"]["guardada"])
        updated = self.client.put(
            "/api/stops/1",
            json={
                "nombre": "Parada Norte editada",
                "comuna": "rancagua",
                "latitud": -34.65,
                "longitud": -70.95,
            },
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.get_json()["affected_routes"], ["R-001"])
        self.assertEqual(
            self.rows("SELECT COUNT(*) FROM distancia_parada WHERE recorrido_id = 1"), [(0,)]
        )
        self.assertEqual(
            self.rows("SELECT COUNT(*) FROM comparacion_actual WHERE recorrido_id = 1"), [(0,)]
        )
        self.assertEqual(
            self.rows("SELECT COUNT(*) FROM recorrido_parada WHERE recorrido_id = 1"), [(4,)]
        )
        self.assertEqual(
            self.rows("SELECT COUNT(*) FROM alumnos_parada_colegio WHERE recorrido_id = 1"), [(1,)]
        )
        route = self.client.get("/api/routes?comuna=rancagua").get_json()["routes"][0]
        self.assertFalse(route["optimizada"])
        self.assertIsNone(route["distancia_original_km"])

        updated_school = self.client.put(
            "/api/establishments/11",
            json={
                "nombre": "Escuela A",
                "comuna": "rancagua",
                "latitud": -34.75,
                "longitud": -71.15,
            },
        )
        self.assertEqual(updated_school.status_code, 200)
        self.assertEqual(updated_school.get_json()["affected_routes"], ["R-001"])
        self.assertEqual(
            self.rows("SELECT latitud, longitud FROM parada WHERE id = 3"),
            [(-34.75, -71.15)],
        )

    def test_school_coordinate_edit_with_cross_commune_routes(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "INSERT INTO recorrido (id, codigo, comuna, origen, permite_dos_vueltas, "
                "requiere_auxiliar, total_estudiantes, alumnos_por_parada) "
                "VALUES (2, 'SF-01', 'san-fernando', 'nueva', 0, 0, NULL, 0)"
            )
            connection.execute("INSERT INTO recorrido_colegio VALUES (2, 11, NULL)")
        response = self.client.put(
            "/api/establishments/11",
            json={
                "nombre": "Escuela A",
                "comuna": "rancagua",
                "latitud": -34.75,
                "longitud": -71.15,
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["affected_routes"], ["R-001", "SF-01"])
        self.assertEqual(
            self.rows("SELECT latitud, longitud FROM parada WHERE id = 3"), [(-34.75, -71.15)]
        )

    def test_replace_stop_moves_route_slots_and_can_delete_original(self):
        twice = self.client.post("/api/stops/1/replace", json={"reemplazo_id": 2})
        self.assertEqual(twice.status_code, 409)
        self.assertIn("R-001", twice.get_json()["error"])
        self.assertEqual(
            self.client.post("/api/stops/1/replace", json={"reemplazo_id": 3}).status_code, 404
        )
        other_commune = self.client.post(
            "/api/stops",
            json={
                "nombre": "Lejos",
                "comuna": "san-fernando",
                "latitud": -34.58,
                "longitud": -70.98,
            },
        ).get_json()["stop"]
        self.assertEqual(
            self.client.post(
                "/api/stops/1/replace", json={"reemplazo_id": other_commune["id"]}
            ).status_code,
            409,
        )
        duplicate = self.client.post(
            "/api/stops",
            json={
                "nombre": "Norte bis",
                "comuna": "rancagua",
                "latitud": -34.701,
                "longitud": -71.001,
            },
        ).get_json()["stop"]

        replaced = self.client.post(
            "/api/stops/1/replace",
            json={"reemplazo_id": duplicate["id"], "eliminar_original": True},
        )
        self.assertEqual(replaced.status_code, 200)
        self.assertEqual(replaced.get_json()["affected_routes"], ["R-001"])
        self.assertEqual(
            self.rows("SELECT parada_id FROM recorrido_parada WHERE id = 101"), [(duplicate["id"],)]
        )
        # The slot keeps its student assignment; only derived distances are dropped.
        self.assertEqual(
            self.rows(
                "SELECT COUNT(*) FROM alumnos_parada_colegio WHERE recorrido_parada_id = 101"
            ),
            [(1,)],
        )
        self.assertEqual(
            self.rows("SELECT COUNT(*) FROM distancia_parada WHERE recorrido_id = 1"), [(0,)]
        )
        self.assertEqual(self.rows("SELECT COUNT(*) FROM parada WHERE id = 1"), [(0,)])

    def test_catalog_delete_blocks_linked_items_and_deletes_unused_items(self):
        self.assertEqual(self.client.delete("/api/stops/1").status_code, 409)
        self.assertEqual(self.client.delete("/api/establishments/11").status_code, 409)
        created_stop = self.client.post(
            "/api/stops",
            json={"nombre": "Libre", "comuna": "rancagua", "latitud": -34.4, "longitud": -71.4},
        ).get_json()["stop"]
        created_school = self.client.post(
            "/api/establishments",
            json={
                "nombre": "Libre colegio",
                "comuna": "rancagua",
                "latitud": -34.3,
                "longitud": -71.4,
            },
        ).get_json()["establishment"]
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "INSERT INTO horario_colegio (colegio_id) VALUES (?)", (created_school["id"],)
            )
        self.assertEqual(self.client.delete(f"/api/stops/{created_stop['id']}").status_code, 200)
        self.assertEqual(
            self.client.delete(f"/api/establishments/{created_school['id']}").status_code, 200
        )
        self.assertEqual(
            self.rows(
                "SELECT COUNT(*) FROM horario_colegio WHERE colegio_id = ?", (created_school["id"],)
            ),
            [(0,)],
        )

    def test_route_delete_removes_route_data_but_preserves_catalog(self):
        self.client.post("/api/routes/R-001/solve", json={"enfoque": "CF"})
        response = self.client.delete("/api/routes/R-001")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.rows("SELECT COUNT(*) FROM recorrido"), [(0,)])
        for table in (
            "comparacion_actual",
            "comparacion_parada",
            "alumnos_parada_colegio",
            "distancia_parada",
            "recorrido_colegio",
            "recorrido_parada",
        ):
            self.assertEqual(self.rows(f"SELECT COUNT(*) FROM {table}"), [(0,)], table)
        self.assertEqual(self.rows("SELECT COUNT(*) FROM colegio"), [(2,)])
        self.assertEqual(self.rows("SELECT COUNT(*) FROM parada"), [(4,)])
        self.assertEqual(self.client.delete("/api/routes/R-001").status_code, 404)

    def test_stale_preview_does_not_create_partial_route(self):
        calls = 0

        def changing_matrix(coordinates, osrm_url):
            nonlocal calls
            calls += 1
            value = float(calls)
            return [
                [0.0 if i == j else value for j in range(len(coordinates))]
                for i in range(len(coordinates))
            ]

        self.app.config["MATRIX_PROVIDER"] = changing_matrix
        body = self.manual_body()
        preview = self.client.post("/api/routes/preview", json=body)
        self.assertEqual(preview.status_code, 200)
        stale_body = {**body, "fingerprint": preview.get_json()["fingerprint"]}
        saved = self.client.post("/api/routes", json=stale_body)
        self.assertEqual(saved.status_code, 409)
        self.assertEqual(self.rows("SELECT COUNT(*) FROM recorrido"), [(1,)])
        self.assertEqual(self.rows("SELECT COUNT(*) FROM distancia_parada"), [(16,)])

    def test_detailed_two_school_preview_compares_and_saves_three_strategy_families(self):
        body = self.manual_body()
        body.update(
            assignments=[
                {
                    "parada_id": 1,
                    "colegio_id": 11,
                    "cantidad_alumnos": 8,
                    "estudiantes_por_nivel": {"basica": 8, "media": 0, "parvulos": 0, "laboral": 0},
                },
                {
                    "parada_id": 2,
                    "colegio_id": 12,
                    "cantidad_alumnos": 6,
                    "estudiantes_por_nivel": {"basica": 6, "media": 0, "parvulos": 0, "laboral": 0},
                },
            ],
            alumnos_por_parada=True,
            total_estudiantes=None,
            probar_enfoques=True,
        )
        response = self.client.post("/api/routes/preview", json=body)
        self.assertEqual(response.status_code, 200, response.get_json())
        preview = response.get_json()
        self.assertEqual(
            [item["id"] for item in preview["approaches"]],
            ["schools-last", "flexible", "sequential"],
        )
        self.assertEqual(
            next(
                candidate for candidate in preview["approaches"] if candidate["id"] == "sequential"
            )["enfoque"],
            "Seq2",
        )
        for candidate in preview["approaches"]:
            self.assertEqual(set(candidate["solution_parada_ids"]), {1, 2, 3, 4})
            self.assertIsNotNone(candidate["fingerprint"])
        best = min(preview["approaches"], key=lambda item: item["distance_km"])
        self.assertEqual(preview["selected_approach"], best["id"])
        self.assertEqual(preview["fingerprint"], best["fingerprint"])

        save_body = {**body, "enfoque": preview["enfoque"], "fingerprint": preview["fingerprint"]}
        save_body.pop("probar_enfoques")
        saved = self.client.post("/api/routes", json=save_body)
        self.assertEqual(saved.status_code, 201, saved.get_json())

    def test_sequential_preview_and_saved_order_repeat_shared_stop_per_school(self):
        body = self.manual_body()
        body.update(
            enfoque="Seq2",
            assignments=[
                {
                    "parada_id": 1,
                    "colegio_id": 11,
                    "cantidad_alumnos": 8,
                    "estudiantes_por_nivel": {"basica": 8, "media": 0, "parvulos": 0, "laboral": 0},
                },
                {
                    "parada_id": 1,
                    "colegio_id": 12,
                    "cantidad_alumnos": 3,
                    "estudiantes_por_nivel": {"basica": 3, "media": 0, "parvulos": 0, "laboral": 0},
                },
                {
                    "parada_id": 2,
                    "colegio_id": 12,
                    "cantidad_alumnos": 6,
                    "estudiantes_por_nivel": {"basica": 6, "media": 0, "parvulos": 0, "laboral": 0},
                },
            ],
            alumnos_por_parada=True,
            total_estudiantes=None,
        )
        preview_response = self.client.post("/api/routes/preview", json=body)
        self.assertEqual(preview_response.status_code, 200, preview_response.get_json())
        preview = preview_response.get_json()
        solution = preview["solution_parada_ids"]
        self.assertEqual(Counter(solution), Counter({1: 2, 2: 1, 3: 1, 4: 1}))
        first_school = min(solution.index(3), solution.index(4))
        second_school = max(solution.index(3), solution.index(4))
        shared_visits = [index for index, stop_id in enumerate(solution) if stop_id == 1]
        self.assertLess(shared_visits[0], first_school)
        self.assertLess(first_school, shared_visits[1])
        self.assertLess(shared_visits[1], second_school)

        saved_response = self.client.post(
            "/api/routes", json={**body, "fingerprint": preview["fingerprint"]}
        )
        self.assertEqual(saved_response.status_code, 201, saved_response.get_json())
        saved = saved_response.get_json()["route"]
        self.assertEqual(
            Counter(stop["parada_id"] for stop in saved["optimized"]),
            Counter({1: 2, 2: 1, 3: 1, 4: 1}),
        )
        self.assertEqual([stop["parada_id"] for stop in saved["original"]].count(1), 1)

    def test_approach_preview_optimizes_stops_without_school_assignment(self):
        body = self.manual_body()
        body.update(
            assignments=[
                {
                    "parada_id": 1,
                    "colegio_id": 11,
                    "cantidad_alumnos": 8,
                    "estudiantes_por_nivel": {"basica": 8, "media": 0, "parvulos": 0, "laboral": 0},
                }
            ],
            alumnos_por_parada=True,
            total_estudiantes=None,
            probar_enfoques=True,
        )
        response = self.client.post("/api/routes/preview", json=body)
        self.assertEqual(response.status_code, 200, response.get_json())
        approaches = response.get_json()["approaches"]
        self.assertEqual(len(approaches), 3)
        for candidate in approaches:
            self.assertEqual(set(candidate["solution_parada_ids"]), {1, 2, 3, 4})

    def test_edit_preview_keeps_existing_pickup_that_is_a_school_on_another_route(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "INSERT INTO recorrido (id, codigo, comuna, origen, permite_dos_vueltas, "
                "requiere_auxiliar, total_estudiantes, alumnos_por_parada) "
                "VALUES (2, 'R-002', 'rancagua', 'nueva', 0, 0, NULL, 0)"
            )
            connection.execute("INSERT INTO colegio VALUES (13, 1)")
            connection.execute("INSERT INTO recorrido_colegio VALUES (2, 13, NULL)")
            connection.execute("INSERT INTO recorrido_parada VALUES (201, 2, 1, 1)")
        response = self.client.post(
            "/api/routes/preview",
            json={**self.manual_body(), "route_code": "R-001"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["route_parada_ids"], [1, 2, 3, 4])

    def test_update_route_replaces_stops_schools_and_student_counts(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("INSERT INTO horario_colegio (id, colegio_id) VALUES (51, 11)")
            connection.execute(
                "UPDATE recorrido_colegio SET horario_id = 51 "
                "WHERE recorrido_id = 1 AND colegio_id = 11"
            )
        body = {
            "route_code": "R-001",
            "comuna": "rancagua",
            "colegio_ids": [11],
            "pickup_ids": [1, 2],
            "assignments": [
                {
                    "parada_id": 1,
                    "colegio_id": 11,
                    "cantidad_alumnos": 8,
                    "estudiantes_por_nivel": {"basica": 5, "media": 1, "parvulos": 1, "laboral": 1},
                },
                {
                    "parada_id": 2,
                    "colegio_id": 11,
                    "cantidad_alumnos": 0,
                    "estudiantes_por_nivel": {"basica": 0, "media": 0, "parvulos": 0, "laboral": 0},
                },
            ],
            "enfoque": "CF",
            "permite_dos_vueltas": True,
            "requiere_auxiliar": True,
            "alumnos_por_parada": True,
            "total_estudiantes": None,
            "alumnos_basica": 5,
            "alumnos_media": 1,
            "alumnos_parvulos": 1,
            "alumnos_laboral": 1,
        }
        incomplete = {
            **body,
            "assignments": [
                dict(body["assignments"][0], cantidad_alumnos=None),
                body["assignments"][1],
            ],
        }
        self.assertEqual(self.client.post("/api/routes/preview", json=incomplete).status_code, 400)
        preview = self.client.post("/api/routes/preview", json=body).get_json()
        response = self.client.put(
            "/api/routes/R-001",
            json={**body, "fingerprint": preview["fingerprint"]},
        )
        self.assertEqual(response.status_code, 200)
        route = response.get_json()["route"]
        self.assertEqual(route["route"]["codigo"], "R-001")
        self.assertEqual(route["route"]["total_estudiantes"], 8)
        self.assertEqual(
            tuple(
                route["route"][key]
                for key in (
                    "alumnos_basica",
                    "alumnos_media",
                    "alumnos_parvulos",
                    "alumnos_laboral",
                )
            ),
            (5, 1, 1, 1),
        )
        self.assertTrue(route["route"]["alumnos_por_parada"])
        self.assertTrue(route["route"]["permite_dos_vueltas"])
        self.assertTrue(route["route"]["requiere_auxiliar"])
        self.assertEqual([college["id"] for college in route["route"]["colegios"]], [11])
        self.assertEqual([stop["parada_id"] for stop in route["original"]], [1, 2, 3])
        self.assertEqual(
            [stop["colegios"][0]["cantidad_alumnos"] for stop in route["original"][:2]],
            [8, 0],
        )
        self.assertEqual(
            self.rows("SELECT horario_id FROM recorrido_colegio WHERE recorrido_id = 1"),
            [(51,)],
        )
        self.assertEqual(self.rows("SELECT COUNT(*) FROM distancia_parada"), [(9,)])
        self.assertEqual(self.rows("SELECT COUNT(*) FROM comparacion_parada"), [(6,)])

    def test_stale_route_edit_leaves_saved_route_unchanged(self):
        body = self.manual_body()
        response = self.client.put(
            "/api/routes/R-001",
            json={**body, "route_code": "R-001", "fingerprint": "0" * 64},
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            self.rows("SELECT id FROM recorrido_parada WHERE recorrido_id = 1 ORDER BY posicion"),
            [(101,), (102,), (103,), (104,)],
        )
        self.assertEqual(
            self.rows(
                "SELECT colegio_id FROM recorrido_colegio WHERE recorrido_id = 1 ORDER BY "
                "colegio_id"
            ),
            [(11,), (12,)],
        )
        self.assertEqual(
            self.rows("SELECT COUNT(*) FROM alumnos_parada_colegio WHERE recorrido_id = 1"),
            [(1,)],
        )

    def test_route_geometry_follows_ordered_coordinates_and_validates_input(self):
        requested = []

        def street_route(coordinates, _osrm_url):
            requested.append(coordinates)
            return [[-71.1, -34.8], [-71.05, -34.75], [-71.0, -34.7]]

        self.app.config["ROUTE_PROVIDER"] = street_route
        response = self.client.post(
            "/api/routes/geometry",
            json={
                "coordinates": [
                    {"latitude": -34.8, "longitude": -71.1},
                    {"latitude": -34.7, "longitude": -71.0},
                ],
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(requested, [[(-34.8, -71.1), (-34.7, -71.0)]])
        self.assertEqual(
            response.get_json()["geometry"],
            [
                [-71.1, -34.8],
                [-71.05, -34.75],
                [-71.0, -34.7],
            ],
        )

        invalid = self.client.post(
            "/api/routes/geometry",
            json={
                "coordinates": [
                    {"latitude": True, "longitude": -71.1},
                    {"latitude": -34.7, "longitude": -71.0},
                ],
            },
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(len(requested), 1)

    def test_manual_route_persists_matrix_assignments_and_comparison_atomically(self):
        observed_coordinates = []

        def provider(coordinates, osrm_url):
            observed_coordinates.append(coordinates)
            return deterministic_matrix(coordinates, osrm_url)

        self.app.config["MATRIX_PROVIDER"] = provider
        body = self.manual_body()
        preview_response = self.client.post("/api/routes/preview", json=body)
        self.assertEqual(preview_response.status_code, 200)
        preview = preview_response.get_json()
        self.assertEqual(preview["route_parada_ids"], [1, 2, 3, 4])
        self.assertEqual(set(preview["solution_parada_ids"]), {1, 2, 3, 4})
        expected_coordinates = [(-34.7, -71.0), (-34.8, -71.1), (-34.75, -71.2), (-34.8, -71.3)]
        self.assertEqual(observed_coordinates[0], expected_coordinates)

        response = self.client.post(
            "/api/routes", json={**body, "fingerprint": preview["fingerprint"]}
        )
        self.assertEqual(response.status_code, 201)
        route = response.get_json()["route"]
        self.assertEqual(route["route"]["origen"], "nueva")
        self.assertEqual(route["route"]["codigo"], "R-002")
        self.assertEqual(
            tuple(
                route["route"][key]
                for key in (
                    "alumnos_basica",
                    "alumnos_media",
                    "alumnos_parvulos",
                    "alumnos_laboral",
                )
            ),
            (15, 5, 3, 2),
        )
        self.assertEqual([stop["parada_id"] for stop in route["original"]], [1, 2, 3, 4])
        new_route_id = route["route"]["id"]
        self.assertEqual(self.rows("SELECT COUNT(*) FROM recorrido"), [(2,)])
        self.assertEqual(
            self.rows(
                "SELECT COUNT(*) FROM distancia_parada WHERE recorrido_id = ?", (new_route_id,)
            ),
            [(16,)],
        )
        self.assertEqual(
            self.rows(
                "SELECT COUNT(*) FROM comparacion_parada WHERE recorrido_id = ?", (new_route_id,)
            ),
            [(8,)],
        )
        saved_assignments = self.rows(
            "SELECT rp.posicion, a.colegio_id, a.cantidad_alumnos "
            "FROM alumnos_parada_colegio a JOIN recorrido_parada rp ON rp.id = "
            "a.recorrido_parada_id "
            "WHERE a.recorrido_id = ? ORDER BY rp.posicion, a.colegio_id",
            (new_route_id,),
        )
        self.assertEqual(saved_assignments, [(1, 11, None), (2, 12, None)])
        self.assertEqual(
            self.rows("SELECT id FROM recorrido_parada WHERE recorrido_id = 1 ORDER BY posicion"),
            [(101,), (102,), (103,), (104,)],
        )

    def test_manual_route_code_continues_after_highest_number(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE recorrido SET codigo = 'R-042' WHERE id = 1")

        body = self.manual_body()
        preview = self.client.post("/api/routes/preview", json=body).get_json()
        response = self.client.post(
            "/api/routes", json={**body, "fingerprint": preview["fingerprint"]}
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.get_json()["route"]["route"]["codigo"], "R-043")

    def test_manual_route_supports_unassigned_stops_and_shared_student_counts(self):
        body = self.manual_body()
        body.update(
            {
                "assignments": [
                    {
                        "parada_id": 1,
                        "colegio_id": 11,
                        "cantidad_alumnos": 4,
                        "estudiantes_por_nivel": {
                            "basica": 4,
                            "media": 0,
                            "parvulos": 0,
                            "laboral": 0,
                        },
                    },
                    {
                        "parada_id": 1,
                        "colegio_id": 12,
                        "cantidad_alumnos": 6,
                        "estudiantes_por_nivel": {
                            "basica": 0,
                            "media": 6,
                            "parvulos": 0,
                            "laboral": 0,
                        },
                    },
                ],
                "alumnos_por_parada": True,
                "total_estudiantes": None,
            }
        )
        preview_response = self.client.post("/api/routes/preview", json=body)
        self.assertEqual(preview_response.status_code, 200)
        preview = preview_response.get_json()
        self.assertEqual(set(preview["solution_parada_ids"]), {1, 2, 3, 4})

        response = self.client.post(
            "/api/routes", json={**body, "fingerprint": preview["fingerprint"]}
        )
        self.assertEqual(response.status_code, 201)
        self.assertIsNone(response.get_json()["route"]["route"]["total_estudiantes"])
        self.assertEqual(
            self.rows(
                "SELECT rp.parada_id, a.colegio_id, a.cantidad_alumnos, a.alumnos_basica, "
                "a.alumnos_media, a.alumnos_parvulos, a.alumnos_laboral "
                "FROM alumnos_parada_colegio a "
                "JOIN recorrido_parada rp ON rp.id = a.recorrido_parada_id "
                "WHERE a.recorrido_id = 2 ORDER BY rp.parada_id, a.colegio_id"
            ),
            [(1, 11, 4, 4, 0, 0, 0), (1, 12, 6, 0, 6, 0, 0)],
        )
        self.assertEqual(
            tuple(
                response.get_json()["route"]["route"][key]
                for key in (
                    "alumnos_basica",
                    "alumnos_media",
                    "alumnos_parvulos",
                    "alumnos_laboral",
                )
            ),
            (4, 6, 0, 0),
        )

    def test_manual_route_shares_all_stops_without_explicit_school_assignments(self):
        body = self.manual_body()
        body["assignments"] = []
        preview_response = self.client.post("/api/routes/preview", json=body)
        self.assertEqual(preview_response.status_code, 200)
        preview = preview_response.get_json()
        self.assertEqual(set(preview["solution_parada_ids"]), {1, 2, 3, 4})

        response = self.client.post(
            "/api/routes", json={**body, "fingerprint": preview["fingerprint"]}
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            self.rows(
                "SELECT rp.parada_id, a.colegio_id FROM alumnos_parada_colegio a "
                "JOIN recorrido_parada rp ON rp.id = a.recorrido_parada_id "
                "WHERE a.recorrido_id = 2 ORDER BY rp.parada_id, a.colegio_id"
            ),
            [(1, 11), (1, 12), (2, 11), (2, 12)],
        )

    def export_book(self, query="?comuna=rancagua"):
        from io import BytesIO

        from openpyxl import load_workbook

        response = self.client.get(f"/api/exports/routes.xlsx{query}")
        self.assertEqual(response.status_code, 200)
        return load_workbook(BytesIO(response.data))

    def post_book(self, path, book, **fields):
        from io import BytesIO

        data = BytesIO()
        book.save(data)
        return self.client.post(
            path,
            data={"file": (BytesIO(data.getvalue()), "rutas.xlsx"), **fields},
            content_type="multipart/form-data",
        )

    @staticmethod
    def sheet_records(sheet):
        header = [cell.value for cell in sheet[1]]
        return [
            dict(zip(header, (cell.value for cell in row), strict=True))
            for row in sheet.iter_rows(min_row=2)
        ]

    @staticmethod
    def set_cell(sheet, row, header, value):
        columns = [cell.value for cell in sheet[1]]
        sheet.cell(row, columns.index(header) + 1).value = value

    @staticmethod
    def append_record(sheet, values):
        sheet.append([values.get(cell.value) for cell in sheet[1]])

    def save_optimization(self, order):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("INSERT INTO comparacion_actual (recorrido_id) VALUES (1)")
            connection.executemany(
                "INSERT INTO comparacion_parada "
                "(recorrido_id, configuracion, posicion, recorrido_parada_id) "
                "VALUES (1, 'optimizada', ?, ?)",
                list(enumerate(order, start=1)),
            )

    def test_routes_workbook_export_layout(self):
        formula_like_name = '=HYPERLINK("https://example.com","clic")'
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE parada SET nombre=? WHERE id=1", (formula_like_name,))
        book = self.export_book()
        self.assertEqual(
            book.sheetnames,
            ["Instrucciones", "Rutas", "Paradas", "Horarios", "Ruta nueva", "Control", "Listas"],
        )
        self.assertEqual(book["Listas"].sheet_state, "hidden")
        self.assertEqual([row[0] for row in book["Listas"].values], ["Escuela A", "Escuela B"])
        self.assertEqual(book["Control"].sheet_state, "hidden")
        [route] = self.sheet_records(book["Rutas"])
        self.assertEqual(route["Código de ruta"], "R-001")
        self.assertEqual(route["Comuna"], "Rancagua")
        self.assertEqual(route["Colegios"], "Escuela A y Escuela B")
        self.assertEqual(route["Paradas"], 2)
        self.assertEqual(route["Modo estudiantes"], "Totales por nivel")
        self.assertEqual((route["Estado"], route["Km optimizado"]), ("Por calcular", None))
        stops = self.sheet_records(book["Paradas"])
        self.assertEqual(
            [(row["Orden"], row["Tipo"], row["Va al colegio"]) for row in stops],
            [
                (1, "Parada", "Escuela A"),
                (2, "Parada", "—"),
                (3, "Colegio", "—"),
                (4, "Colegio", "—"),
            ],
        )
        name_cell = book["Paradas"].cell(2, 4)
        self.assertEqual((name_cell.value, name_cell.data_type), (formula_like_name, "s"))
        self.assertEqual(
            [row["Colegio"] for row in self.sheet_records(book["Horarios"])],
            ["Escuela A", "Escuela B"],
        )

        self.save_optimization([102, 101, 103, 104])
        book = self.export_book("?codigo=R-001")
        [route] = self.sheet_records(book["Rutas"])
        self.assertEqual(route["Estado"], "Optimizada")
        self.assertIsNotNone(route["Km optimizado"])
        self.assertEqual(
            route["Km ahorrados"], round(route["Km orden ingresado"] - route["Km optimizado"], 2)
        )
        self.assertEqual(
            [row["Orden optimizado"] for row in self.sheet_records(book["Paradas"])], [2, 1, 3, 4]
        )

        blank = self.export_book("?vacia=1")
        self.assertEqual(self.sheet_records(blank["Rutas"]), [])
        self.assertEqual(self.sheet_records(blank["Paradas"]), [])
        self.assertEqual(self.client.get("/api/exports/routes.xlsx?codigo=R-404").status_code, 404)

    def test_route_report_reads_in_driving_order_without_blank_cells(self):
        from io import BytesIO

        from openpyxl import load_workbook

        def report(query):
            response = self.client.get(f"/api/exports/report.xlsx{query}")
            self.assertEqual(response.status_code, 200)
            return load_workbook(BytesIO(response.data))

        def table(sheet, header_text):
            rows = list(sheet.iter_rows(values_only=True))
            start = next(i for i, row in enumerate(rows) if row[0] == header_text)
            header = rows[start]
            body = []
            for row in rows[start + 1 :]:
                if row[0] is None:
                    break
                body.append(dict(zip(header, row, strict=True)))
            return body

        book = report("?comuna=rancagua")
        self.assertEqual(book.sheetnames, ["Resumen", "Recorridos", "Horarios"])
        [route] = table(book["Resumen"], "Ruta")
        self.assertEqual(route["Km optimizado"], "Por calcular")
        self.assertTrue(all(value not in (None, "") for value in route.values()))

        self.save_optimization([102, 101, 103, 104])
        stops = table(report("?codigo=R-001")["Recorridos"], "N°")
        self.assertEqual(
            [(row["Orden ingresado"], row["Va a"]) for row in stops],
            [(2, "—"), (1, "Escuela A"), (3, "Llegada al colegio"), (4, "Llegada al colegio")],
        )
        self.assertEqual(stops[0]["Km desde la anterior"], "Inicio")
        self.assertAlmostEqual(
            stops[-1]["Km acumulado"], sum(row["Km desde la anterior"] for row in stops[1:]), 2
        )
        self.assertNotIn("Estudiantes", stops[0])
        self.assertTrue(all(value not in (None, "") for row in stops for value in row.values()))
        self.assertEqual(self.client.get("/api/exports/report.xlsx?codigo=R-404").status_code, 404)

    def test_routes_workbook_round_trip_reports_and_applies_changes(self):
        book = self.export_book()
        unchanged = self.post_book("/api/imports/routes/preview", book).get_json()
        self.assertTrue(unchanged["valid"], unchanged["issues"])
        self.assertEqual(
            unchanged["routes"], [{"code": "R-001", "status": "unchanged", "changes": []}]
        )
        self.assertEqual(unchanged["pending"], ["R-001"])

        self.set_cell(book["Rutas"], 2, "Dos vueltas", "Sí")
        self.set_cell(book["Rutas"], 2, "Básica", 10)
        self.set_cell(book["Horarios"], 2, "Entrada lun-jue", "08:00")
        preview = self.post_book("/api/imports/routes/preview", book).get_json()
        self.assertEqual(
            preview["routes"],
            [
                {
                    "code": "R-001",
                    "status": "changed",
                    "changes": ["Dos vueltas", "Estudiantes", "Horarios"],
                }
            ],
        )
        self.assertEqual(self.rows("SELECT permite_dos_vueltas FROM recorrido"), [(0,)])

        applied = self.post_book("/api/imports/routes/apply", book)
        self.assertEqual(applied.status_code, 200)
        self.assertEqual(
            self.rows(
                "SELECT permite_dos_vueltas, alumnos_basica, total_estudiantes FROM recorrido"
            ),
            [(1, 10, 10)],
        )
        self.assertEqual(
            self.rows(
                "SELECT h.entrada_lunes_jueves_min FROM recorrido_colegio rc "
                "JOIN horario_colegio h ON h.id=rc.horario_id WHERE rc.colegio_id=11"
            ),
            [(480,)],
        )

    def test_routes_workbook_order_change_drops_optimization(self):
        self.save_optimization([102, 101, 103, 104])
        book = self.export_book()
        self.set_cell(book["Paradas"], 2, "Orden", 2)
        self.set_cell(book["Paradas"], 3, "Orden", 1)
        preview = self.post_book("/api/imports/routes/preview", book).get_json()
        self.assertEqual(preview["routes"][0]["changes"], ["Orden de paradas"])
        self.assertEqual(preview["pending"], ["R-001"])
        self.assertEqual(self.post_book("/api/imports/routes/apply", book).status_code, 200)
        self.assertEqual(self.rows("SELECT COUNT(*) FROM comparacion_actual"), [(0,)])
        self.assertEqual(
            self.rows("SELECT parada_id FROM recorrido_parada ORDER BY posicion"),
            [(2,), (1,), (3,), (4,)],
        )

    def test_routes_workbook_per_stop_levels_point_to_their_row(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "UPDATE recorrido SET alumnos_por_parada=1, total_estudiantes=2, alumnos_basica=2"
            )
            connection.execute(
                "UPDATE alumnos_parada_colegio SET cantidad_alumnos=2, alumnos_basica=2, "
                "alumnos_media=0, alumnos_parvulos=0, alumnos_laboral=0"
            )
        book = self.export_book()
        self.set_cell(book["Paradas"], 2, "Básica", 4)
        preview = self.post_book("/api/imports/routes/preview", book).get_json()
        self.assertEqual(preview["routes"][0]["changes"], ["Estudiantes"])
        self.set_cell(book["Paradas"], 2, "Básica", -1)
        invalid = self.post_book("/api/imports/routes/preview", book).get_json()
        self.assertFalse(invalid["valid"])
        self.assertEqual(
            (invalid["issues"][0]["sheet"], invalid["issues"][0]["row"]), ("Paradas", 2)
        )

    def test_routes_workbook_skips_routes_changed_after_download(self):
        book = self.export_book()
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE recorrido SET requiere_auxiliar=1")
        self.set_cell(book["Rutas"], 2, "Dos vueltas", "Sí")
        preview = self.post_book("/api/imports/routes/preview", book).get_json()
        self.assertTrue(preview["valid"])
        self.assertEqual(preview["routes"], [])
        self.assertEqual(
            [(route["code"], route["kind"]) for route in preview["skipped"]], [("R-001", "stale")]
        )
        self.assertEqual(self.post_book("/api/imports/routes/apply", book).status_code, 200)
        self.assertEqual(
            self.rows("SELECT permite_dos_vueltas, requiere_auxiliar FROM recorrido"), [(0, 1)]
        )
        # «Usar mi versión»: the user's file wins over the change made in the app.
        forced = self.post_book("/api/imports/routes/preview", book, forzar="R-001").get_json()
        self.assertEqual(forced["skipped"], [])
        self.assertIn("Dos vueltas", forced["routes"][0]["changes"])
        self.assertTrue(forced["has_control"])
        # A file without the Control sheet is not checked for age, and the response says so.
        del book["Control"]
        unchecked = self.post_book("/api/imports/routes/preview", book).get_json()
        self.assertEqual(unchecked["routes"][0]["status"], "changed")
        self.assertFalse(unchecked["has_control"])

    def test_routes_workbook_with_only_rutas_keeps_stops_and_schedules(self):
        book = self.export_book()
        del book["Paradas"]
        del book["Horarios"]
        self.set_cell(book["Rutas"], 2, "Auxiliar", "Sí")
        preview = self.post_book("/api/imports/routes/preview", book).get_json()
        self.assertTrue(preview["valid"], preview["issues"])
        self.assertEqual(preview["routes"][0]["changes"], ["Auxiliar"])

    @staticmethod
    def fill_form(book, title, fields, stops, schedules=()):
        """Fill a «Ruta nueva» sheet (a copy of the blank one when `title` is new)."""
        if title in book.sheetnames:
            ws = book[title]
        else:
            ws = book.copy_worksheet(book["Ruta nueva"])
            ws.title = title
        rows = {row[0].value: row[0].row for row in ws.iter_rows() if row[0].value}
        for label, value in fields.items():
            ws.cell(rows[label], 2).value = value
        for header_label, values in (("Orden", stops), ("Colegio", schedules)):
            header_row = rows[header_label]
            header = [cell.value for cell in ws[header_row]]
            for offset, record in enumerate(values, start=1):
                for name, value in record.items():
                    ws.cell(header_row + offset, header.index(name) + 1).value = value
        return ws

    def test_routes_workbook_creates_new_routes_by_name_atomically(self):
        def new_route_book(*routes):
            book = self.export_book("?vacia=1")
            for index, (code, school) in enumerate(routes):
                stops = [
                    {"Orden": 1, "Nombre": "Parada Norte", "Básica": 3, "Latitud": -34.7},
                    {
                        "Orden": 2,
                        "Nombre": f"Parada nueva {code}",
                        "Básica": 2,
                        "Media": 1,
                        "Latitud": -34.72 - int(code[-1]) / 100,
                    },
                ]
                stops = [
                    {"Tipo": "Parada", "Va al colegio": school, "Longitud": -71.0, **values}
                    for values in stops
                ]
                stops.append(
                    {
                        "Orden": 3,
                        "Tipo": "Colegio",
                        "Nombre": "Escuela A",
                        "Latitud": -34.75,
                        "Longitud": -71.2,
                    }
                )
                self.fill_form(
                    book,
                    "Ruta nueva" if index == 0 else f"Ruta nueva ({index + 1})",
                    {
                        "Código de ruta": code,
                        "Comuna": "Rancagua",
                        "Modo estudiantes": "Por parada",
                    },
                    stops,
                    [{"Colegio": "Escuela A", "Entrada lun-jue": "08:00"}],
                )
            return book

        book = new_route_book(("R-002", "Escuela A"))
        preview = self.post_book("/api/imports/routes/preview", book).get_json()
        self.assertTrue(preview["valid"], preview["issues"])
        self.assertEqual(preview["routes"], [{"code": "R-002", "status": "new", "changes": []}])
        self.assertEqual((preview["created_points"], preview["pending"]), (1, ["R-002"]))
        self.assertEqual(
            [(stop["name"], stop["school"]) for stop in preview["created_stops"]],
            [("Parada nueva R-002", False)],
        )
        self.assertEqual(self.rows("SELECT COUNT(*) FROM recorrido"), [(1,)])

        self.assertEqual(self.post_book("/api/imports/routes/apply", book).status_code, 200)
        self.assertEqual(
            self.rows(
                "SELECT alumnos_por_parada, total_estudiantes, alumnos_basica, alumnos_media "
                "FROM recorrido WHERE codigo='R-002'"
            ),
            [(1, 6, 5, 1)],
        )
        self.assertEqual(
            self.rows(
                "SELECT p.nombre FROM recorrido_parada rp JOIN parada p ON p.id=rp.parada_id "
                "JOIN recorrido r ON r.id=rp.recorrido_id WHERE r.codigo='R-002' "
                "ORDER BY rp.posicion"
            ),
            [("Parada Norte",), ("Parada nueva R-002",), ("Escuela A",)],
        )

        before = self.rows("SELECT COUNT(*) FROM parada")
        mixed = new_route_book(("R-003", "Escuela A"), ("R-004", "Escuela Z"))
        invalid = self.post_book("/api/imports/routes/preview", mixed).get_json()
        self.assertFalse(invalid["valid"])
        self.assertEqual(invalid["issues"][0]["sheet"], "Ruta nueva (2)")
        self.assertEqual(self.post_book("/api/imports/routes/apply", mixed).status_code, 400)
        self.assertEqual(self.rows("SELECT COUNT(*) FROM recorrido"), [(2,)])
        self.assertEqual(self.rows("SELECT COUNT(*) FROM parada"), before)
        # The error belongs to R-004 only, so the rest of the file can go in without it.
        self.assertEqual(invalid["error_routes"], ["R-004"])
        rest = self.post_book("/api/imports/routes/preview", mixed, omitir="R-004").get_json()
        self.assertTrue(rest["valid"], rest["issues"])
        self.assertEqual([route["code"] for route in rest["routes"]], ["R-003"])
        self.assertEqual(
            [(route["code"], route["kind"]) for route in rest["skipped"]], [("R-004", "errors")]
        )

    def test_import_can_be_undone_until_the_data_changes_again(self):
        def apply_auxiliar(value):
            book = self.export_book()
            self.set_cell(book["Rutas"], 2, "Auxiliar", value)
            applied = self.post_book("/api/imports/routes/apply", book).get_json()
            self.assertTrue(applied["undo_available"])

        apply_auxiliar("Sí")
        self.assertEqual(self.rows("SELECT requiere_auxiliar FROM recorrido"), [(1,)])
        # Calculating routes after importing does not block undo.
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("INSERT INTO comparacion_actual (recorrido_id) VALUES (1)")
        undone = self.client.post("/api/imports/undo")
        self.assertEqual(undone.get_json(), {"undone": True, "routes": ["R-001"]})
        self.assertEqual(self.rows("SELECT requiere_auxiliar FROM recorrido"), [(0,)])
        self.assertEqual(self.rows("SELECT COUNT(*) FROM comparacion_actual"), [(0,)])
        self.assertEqual(self.client.post("/api/imports/undo").status_code, 404)

        apply_auxiliar("Sí")
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE recorrido SET permite_dos_vueltas=1")
        blocked = self.client.post("/api/imports/undo")
        self.assertEqual(blocked.status_code, 409)
        self.assertEqual(self.rows("SELECT requiere_auxiliar FROM recorrido"), [(1,)])

    def test_route_change_can_be_reverted_from_its_versions(self):
        before = self.client.get("/api/routes/R-001").get_json()
        book = self.export_book()
        self.set_cell(book["Rutas"], 2, "Auxiliar", "Sí")
        self.post_book("/api/imports/routes/apply", book)
        versions = self.client.get("/api/routes/R-001/versions").get_json()["versions"]
        self.assertEqual([version["reason"] for version in versions], ["Actualizada desde Excel"])

        restored = self.client.post(f"/api/routes/R-001/versions/{versions[0]['id']}/restore")
        self.assertEqual(restored.status_code, 200)
        after = restored.get_json()["route"]
        self.assertEqual(self.rows("SELECT requiere_auxiliar FROM recorrido"), [(0,)])
        # Same stops in the same order, with their distances.
        self.assertEqual(
            [stop["nombre"] for stop in after["original"]],
            [stop["nombre"] for stop in before["original"]],
        )
        self.assertEqual(after["distance_original_km"], before["distance_original_km"])
        self.assertEqual(
            [
                version["reason"]
                for version in self.client.get("/api/routes/R-001/versions").get_json()["versions"]
            ],
            ["Antes de volver a una versión anterior", "Actualizada desde Excel"],
        )
        self.assertEqual(
            self.client.post("/api/routes/R-001/versions/999/restore").status_code, 404
        )

    def test_only_the_last_ten_versions_of_a_route_are_kept(self):
        from backend.route_versions import save_version

        with sqlite3.connect(self.database_path) as connection:
            for number in range(12):
                save_version(connection, 1, f"Cambio {number}")
        reasons = [row[0] for row in self.rows("SELECT motivo FROM version_recorrido ORDER BY id")]
        self.assertEqual(reasons, [f"Cambio {number}" for number in range(2, 12)])

    def test_manual_backup_restores_data_and_keeps_a_copy_of_what_it_replaced(self):
        created = self.client.post("/api/backups")
        self.assertEqual(created.status_code, 201)
        name = created.get_json()["name"]
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE recorrido SET requiere_auxiliar = 1")

        restored = self.client.post(f"/api/backups/{name}/restore").get_json()
        self.assertEqual(self.rows("SELECT requiere_auxiliar FROM recorrido"), [(0,)])
        listed = self.client.get("/api/backups").get_json()["backups"]
        self.assertEqual(
            sorted((backup["name"], backup["label"]) for backup in listed),
            sorted([(name, "Manual"), (restored["safety"], "Antes de restaurar")]),
        )
        # Restoring the safety copy brings back the change the restore replaced.
        self.client.post(f"/api/backups/{restored['safety']}/restore")
        self.assertEqual(self.rows("SELECT requiere_auxiliar FROM recorrido"), [(1,)])

        for bad in ("../routes.db", "otro.db"):
            self.assertEqual(self.client.post(f"/api/backups/{bad}/restore").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/backups/{name}").status_code, 200)
        self.assertEqual(self.client.post(f"/api/backups/{name}/restore").status_code, 404)

    def test_new_routes_come_only_from_the_ruta_nueva_sheet(self):
        # An old planilla that created routes in the Rutas sheet lists each of them.
        book = self.export_book()
        self.set_cell(book["Rutas"], 2, "Auxiliar", "Sí")
        for code in ("R-050", "R-051"):
            self.append_record(
                book["Rutas"],
                {
                    "Código de ruta": code,
                    "Comuna": "Rancagua",
                    "Modo estudiantes": "Totales por nivel",
                },
            )
        invalid = self.post_book("/api/imports/routes/preview", book).get_json()
        self.assertEqual(
            [(issue["sheet"], issue["row"]) for issue in invalid["issues"]],
            [("Rutas", 3), ("Rutas", 4)],
        )
        self.assertIn("«Ruta nueva»", invalid["issues"][0]["message"])
        self.assertEqual(invalid["error_routes"], ["R-050", "R-051"])
        rest = self.post_book("/api/imports/routes/preview", book, omitir="R-050,R-051").get_json()
        self.assertEqual([route["changes"] for route in rest["routes"]], [["Auxiliar"]])

        # A form cannot reuse a code that exists, and an empty form is ignored.
        book = self.export_book()
        self.fill_form(book, "Ruta nueva", {"Código de ruta": "R-001"}, [])
        existing = self.post_book("/api/imports/routes/preview", book).get_json()
        self.assertEqual(
            [(issue["sheet"], issue["message"]) for issue in existing["issues"]],
            [
                (
                    "Ruta nueva",
                    "La ruta R-001 ya existe. Usa otro código, o cámbiala en la hoja Rutas.",
                )
            ],
        )
        blank = self.post_book("/api/imports/routes/preview", self.export_book()).get_json()
        self.assertTrue(blank["valid"], blank["issues"])

    def test_routes_workbook_errors_point_to_sheet_and_row(self):
        book = self.export_book()
        self.set_cell(book["Horarios"], 2, "Entrada lun-jue", "25:99")
        [issue] = self.post_book("/api/imports/routes/preview", book).get_json()["issues"]
        self.assertEqual((issue["sheet"], issue["row"]), ("Horarios", 2))

        book = self.export_book()
        self.set_cell(book["Paradas"], 2, "Va al colegio", "Escuela Z")
        [issue] = self.post_book("/api/imports/routes/preview", book).get_json()["issues"]
        self.assertEqual((issue["sheet"], issue["row"]), ("Paradas", 2))
        self.assertIn("Escuela Z", issue["message"])

        book = self.export_book()
        self.set_cell(book["Rutas"], 1, "Auxiliar", None)
        [issue] = self.post_book("/api/imports/routes/preview", book).get_json()["issues"]
        self.assertEqual((issue["sheet"], issue["row"]), ("Rutas", 1))
        self.assertIn("Auxiliar", issue["message"])

    def test_wizard_imports_stops_from_paradas_sheet(self):
        import json

        schools = json.dumps(
            [{"schoolId": "11", "name": "Escuela A"}, {"schoolId": "12", "name": "Escuela B"}]
        )

        def import_stops(book, mode):
            return self.post_book(
                "/api/routes/import-stops",
                book,
                comuna="rancagua",
                student_mode=mode,
                schools=schools,
            )

        book = self.export_book("?vacia=1")
        for values in (
            {"Orden": 1, "Nombre": "Parada Norte", "Va al colegio": "1", "Básica": 2},
            {
                "Orden": 2,
                "Nombre": "Paradero nuevo",
                "Va al colegio": "Escuela B",
                "Básica": 1,
                "Media": 1,
                "Latitud": -34.71,
                "Longitud": -71.04,
            },
            {"Orden": 3, "Tipo": "Colegio", "Nombre": "Escuela A", "Latitud": -34.75},
        ):
            self.append_record(book["Paradas"], {"Latitud": -34.7, "Longitud": -71.0, **values})
        response = import_stops(book, "by_stop")
        self.assertEqual(response.status_code, 200, response.get_json())
        first, second = response.get_json()["stops"]
        self.assertEqual(
            (first["stopId"], first["created"], first["studentsBySchool"]), ("1", False, {"11": 2})
        )
        self.assertEqual((second["created"], second["assignedSchoolIds"]), (True, ["12"]))
        self.assertEqual(
            second["studentLevelsBySchool"]["12"],
            [{"level": "basica", "count": "1"}, {"level": "media", "count": "1"}],
        )
        total = import_stops(book, "total").get_json()
        self.assertEqual(total["stops"][0]["studentsBySchool"], {"11": None})

        self.set_cell(book["Paradas"], 2, "Código de ruta", "R-008")
        self.set_cell(book["Paradas"], 3, "Código de ruta", "R-009")
        several = import_stops(book, "total")
        self.assertEqual(several.status_code, 400)
        self.assertIn("varias rutas", several.get_json()["issues"][0]["message"])

        invalid = self.export_book("?vacia=1")
        self.append_record(
            invalid["Paradas"],
            {
                "Orden": 1,
                "Nombre": "Parada imposible",
                "Va al colegio": "1",
                "Latitud": -95,
                "Longitud": -70.66,
            },
        )
        before = self.rows("SELECT COUNT(*) FROM parada")
        rejected = import_stops(invalid, "total")
        self.assertEqual(rejected.status_code, 400)
        self.assertIn("fuera de rango", rejected.get_json()["issues"][0]["message"])
        self.assertEqual(self.rows("SELECT COUNT(*) FROM parada"), before)

    def test_desktop_mode_serves_react_routes_and_assets_from_flask(self):
        from unittest.mock import patch

        with tempfile.TemporaryDirectory() as directory:
            frontend = Path(directory)
            (frontend / "assets").mkdir()
            (frontend / "index.html").write_text("<main>desktop app</main>", encoding="utf-8")
            (frontend / "assets" / "app.js").write_text("window.ready = true;", encoding="utf-8")
            with patch.dict("os.environ", {"UOH_FRONTEND_DIST": str(frontend)}):
                app = create_app(
                    self.database_path,
                    matrix_provider=deterministic_matrix,
                    route_provider=deterministic_route,
                )
            app.config["TESTING"] = True
            client = app.test_client()
            self.assertIn("desktop app", client.get("/rutas/R-001").get_data(as_text=True))
            self.assertEqual(
                client.get("/assets/app.js").get_data(as_text=True), "window.ready = true;"
            )
            self.assertEqual(client.get("/api/unknown").status_code, 404)

    def test_cancel_before_preview_registration_is_honored(self):
        matrix_calls = []
        self.app.config["MATRIX_PROVIDER"] = lambda coordinates, url: (
            matrix_calls.append(coordinates) or deterministic_matrix(coordinates, url)
        )
        calculation_id = "cancel-before-preview"
        cancelled = self.client.post(
            "/api/routes/preview/cancel", json={"calculation_id": calculation_id}
        )
        self.assertEqual(cancelled.status_code, 200)
        response = self.client.post(
            "/api/routes/preview",
            json={**self.manual_body(), "calculation_id": calculation_id},
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(matrix_calls, [])

    def test_coordinates_anywhere_are_accepted_and_out_of_range_rejected(self):
        santiago = self.client.post(
            "/api/stops",
            json={
                "nombre": "Parada Santiago",
                "comuna": "rancagua",
                "latitud": -33.45,
                "longitud": -70.66,
            },
        )
        self.assertEqual(santiago.status_code, 201)
        impossible = self.client.post(
            "/api/stops",
            json={"nombre": "Imposible", "comuna": "rancagua", "latitud": -95, "longitud": -70.66},
        )
        self.assertEqual(impossible.status_code, 400)
        body = self.manual_body()
        body.update(pickup_ids=[santiago.get_json()["stop"]["id"]], assignments=[])
        self.assertEqual(self.client.post("/api/routes/preview", json=body).status_code, 200)

    def test_communes_can_be_created_and_routes_get_r_codes(self):
        created = self.client.post("/api/communes", json={"nombre": "  Machalí "})
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.get_json()["commune"], {"code": "machali", "name": "Machalí"})
        again = self.client.post("/api/communes", json={"nombre": "machali"})
        self.assertEqual(again.get_json()["commune"]["code"], "machali")
        names = [item["name"] for item in self.client.get("/api/communes").get_json()["communes"]]
        self.assertEqual(names, ["Machalí", "Rancagua", "San Fernando"])
        self.assertEqual(self.client.post("/api/communes", json={"nombre": " "}).status_code, 400)
        self.assertEqual(self.client.get("/api/stops?comuna=no-existe").status_code, 400)
        body = self.manual_body()
        preview = self.client.post("/api/routes/preview", json=body).get_json()
        saved = self.client.post(
            "/api/routes", json={**body, "fingerprint": preview["fingerprint"]}
        )
        self.assertEqual(saved.status_code, 201, saved.get_json())
        self.assertEqual(saved.get_json()["route"]["route"]["codigo"], "R-002")

    def test_import_rejects_expanded_workbook_limit(self):
        import zipfile
        from io import BytesIO

        content = BytesIO()
        with zipfile.ZipFile(content, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("xl/worksheets/sheet1.xml", b"0" * (32 * 1024 * 1024 + 1))
        response = self.client.post(
            "/api/imports/routes/preview",
            data={"file": (BytesIO(content.getvalue()), "inflado.xlsx")},
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.get_json()["valid"])
        self.assertIn("descomprimido", response.get_json()["issues"][0]["message"])

    def test_route_save_does_not_hold_write_lock_during_matrix_request(self):
        matrix_started = Event()
        release_matrix = Event()
        route_response = {}
        catalog_response = {}
        catalog_done = Event()

        preview = self.client.post("/api/routes/preview", json=self.manual_body())
        self.assertEqual(preview.status_code, 200)
        request_body = {**self.manual_body(), "fingerprint": preview.get_json()["fingerprint"]}

        def blocking_matrix(coordinates, url):
            matrix_started.set()
            if not release_matrix.wait(5):
                raise TimeoutError("matrix test release timed out")
            return deterministic_matrix(coordinates, url)

        def save_route():
            with self.app.test_client() as client:
                route_response["response"] = client.post("/api/routes", json=request_body)

        def write_catalog():
            try:
                with self.app.test_client() as client:
                    catalog_response["response"] = client.post(
                        "/api/stops",
                        json={
                            "nombre": "Concurrente",
                            "comuna": "rancagua",
                            "latitud": -34.6,
                            "longitud": -71.3,
                        },
                    )
            finally:
                catalog_done.set()

        self.app.config["MATRIX_PROVIDER"] = blocking_matrix
        save_thread = Thread(target=save_route)
        save_thread.start()
        try:
            self.assertTrue(matrix_started.wait(2))
            write_thread = Thread(target=write_catalog)
            write_thread.start()
            self.assertTrue(catalog_done.wait(2))
            self.assertIn("response", catalog_response)
            self.assertEqual(catalog_response["response"].status_code, 201)
        finally:
            release_matrix.set()
            save_thread.join(5)
        self.assertIn("response", route_response)
        self.assertEqual(route_response["response"].status_code, 201)


if __name__ == "__main__":
    unittest.main()
