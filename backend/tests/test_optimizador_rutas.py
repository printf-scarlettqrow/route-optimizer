import sqlite3
import tempfile
import unittest
from pathlib import Path

from backend.optimizador_rutas import comparar_enfoques, optimizar_recorrido

ROOT = Path(__file__).resolve().parents[1]


class RouteOptimizerTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "routes.db"
        connection = sqlite3.connect(self.database_path)
        connection.execute("PRAGMA foreign_keys = ON")
        connection.executescript((ROOT / "schema.sql").read_text())
        connection.execute("INSERT INTO comuna (codigo, nombre) VALUES ('rancagua', 'Rancagua')")
        connection.executemany(
            "INSERT INTO recorrido (id, codigo, comuna, permite_dos_vueltas, requiere_auxiliar) "
            "VALUES (?, ?, 'rancagua', 0, 0)",
            [(1, "TWO"), (2, "ONE")],
        )
        connection.executemany(
            "INSERT INTO parada (id, nombre, latitud, longitud, comuna) VALUES (?, ?, ?, ?, ?)",
            [(i, f"P{i}", float(i), float(i), "rancagua") for i in range(1, 8)],
        )
        connection.executemany(
            "INSERT INTO recorrido_parada VALUES (?, ?, ?, ?)",
            [
                (102, 1, 1, 2),
                (101, 1, 2, 1),
                (104, 1, 3, 4),
                (103, 1, 4, 3),
                (202, 2, 1, 6),
                (201, 2, 2, 5),
                (203, 2, 3, 7),
            ],
        )
        connection.executemany("INSERT INTO colegio VALUES (?, ?)", [(1, 3), (2, 4), (3, 7)])
        connection.executemany(
            "INSERT INTO recorrido_colegio (recorrido_id, colegio_id) VALUES (?, ?)",
            [(1, 1), (1, 2), (2, 3)],
        )
        for route_id, stop_ids, desired_edges in (
            (1, [101, 102, 103, 104], {(101, 102), (102, 103), (103, 104)}),
            (2, [201, 202, 203], {(201, 202), (202, 203)}),
        ):
            for origin in stop_ids:
                for destination in stop_ids:
                    distance = 0.0 if origin == destination else 50.0
                    if (origin, destination) in desired_edges:
                        distance = 1.0
                    connection.execute(
                        "INSERT INTO distancia_parada VALUES (?, ?, ?, ?)",
                        (route_id, origin, destination, distance),
                    )
        connection.commit()
        connection.close()

    def tearDown(self):
        self.temp_dir.cleanup()

    def rows(self, query, parameters=()):
        with sqlite3.connect(self.database_path) as connection:
            return connection.execute(query, parameters).fetchall()

    def test_two_school_default_saves_latest_comparison_without_reordering_source(self):
        result = optimizar_recorrido(self.database_path, "TWO")
        self.assertEqual(result["estado"], "OPTIMAL")
        self.assertEqual(result["enfoque"], "CF")
        self.assertEqual(result["ruta"], [101, 102, 103, 104])
        self.assertEqual(
            self.rows("SELECT id FROM recorrido_parada WHERE recorrido_id = 1 ORDER BY posicion"),
            [(102,), (101,), (104,), (103,)],
        )
        saved = self.rows(
            "SELECT configuracion, recorrido_parada_id FROM comparacion_parada "
            "WHERE recorrido_id = 1 ORDER BY configuracion, posicion"
        )
        self.assertEqual(
            saved,
            [
                ("entrada", 102),
                ("entrada", 101),
                ("entrada", 104),
                ("entrada", 103),
                ("optimizada", 101),
                ("optimizada", 102),
                ("optimizada", 103),
                ("optimizada", 104),
            ],
        )

        optimizar_recorrido(self.database_path, "TWO")
        self.assertEqual(self.rows("SELECT COUNT(*) FROM comparacion_actual"), [(1,)])
        self.assertEqual(self.rows("SELECT COUNT(*) FROM comparacion_parada"), [(8,)])

    def test_two_school_default_saves_shortest_strategy_and_comparison_lists_all(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.executemany(
                "INSERT INTO alumnos_parada_colegio "
                "(recorrido_id, recorrido_parada_id, colegio_id, cantidad_alumnos) "
                "VALUES (1, ?, ?, 1)",
                [(101, 1), (102, 2)],
            )
            # Dropping school 1's student on the way is short; both schools last is not.
            connection.execute(
                "UPDATE distancia_parada SET distancia_km = 50 "
                "WHERE recorrido_id = 1 AND origen_parada_id != destino_parada_id"
            )
            connection.executemany(
                "UPDATE distancia_parada SET distancia_km = 1 "
                "WHERE recorrido_id = 1 AND origen_parada_id = ? AND destino_parada_id = ?",
                [(101, 103), (103, 102), (102, 104)],
            )
        result = optimizar_recorrido(self.database_path, "TWO")
        self.assertEqual((result["enfoque"], result["ruta"]), ("F", [101, 103, 102, 104]))
        self.assertEqual(
            self.rows("SELECT enfoque FROM comparacion_actual WHERE recorrido_id = 1"), [("F",)]
        )
        self.assertEqual(
            [
                (item["enfoque"], item["distancia_km"])
                for item in comparar_enfoques(self.database_path, "TWO")
            ],
            [("CF", 101.0), ("F", 3.0), ("Seq2", 3.0)],
        )
        self.assertEqual(comparar_enfoques(self.database_path, "ONE"), [])

    def test_total_only_two_school_route_uses_school_assignments_for_sequential(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.executemany(
                "INSERT INTO alumnos_parada_colegio "
                "(recorrido_id, recorrido_parada_id, colegio_id, cantidad_alumnos) "
                "VALUES (?, ?, ?, NULL)",
                [(1, 101, 2), (1, 102, 1)],
            )
        result = optimizar_recorrido(self.database_path, "TWO", enfoque="Seq2")
        route = result["ruta"]
        self.assertTrue(result["guardada"])
        self.assertLess(route.index(102), route.index(103))
        self.assertLess(route.index(101), route.index(104))

    def test_one_school_route_saves_optimized_order(self):
        result = optimizar_recorrido(self.database_path, "ONE")
        self.assertEqual(result["ruta"], [201, 202, 203])
        self.assertEqual(result["ruta"][-1], 203)
        self.assertEqual(result["enfoque"], "UN_COLEGIO")
        self.assertEqual(
            self.rows(
                "SELECT recorrido_parada_id FROM comparacion_parada "
                "WHERE recorrido_id = 2 AND configuracion = 'optimizada' ORDER BY posicion"
            ),
            [(201,), (202,), (203,)],
        )

    def test_advanced_mode_rejects_missing_memberships_without_saving(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE recorrido SET alumnos_por_parada = 1 WHERE id = 1")
        with self.assertRaisesRegex(ValueError, "requiere asignar todas"):
            optimizar_recorrido(self.database_path, "TWO", enfoque="F")
        self.assertEqual(self.rows("SELECT COUNT(*) FROM comparacion_actual"), [(0,)])

    def test_membership_rows_feed_solver_by_college_and_allow_zero_or_unknown_counts(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE recorrido SET alumnos_por_parada = 1 WHERE id = 1")
            connection.executemany(
                "INSERT INTO alumnos_parada_colegio "
                "(recorrido_id, recorrido_parada_id, colegio_id, cantidad_alumnos) "
                "VALUES (?, ?, ?, ?)",
                [(1, 101, 1, None), (1, 102, 2, 0)],
            )
        result = optimizar_recorrido(self.database_path, "TWO", enfoque="F")
        positions = {stop: result["ruta"].index(stop) for stop in result["ruta"]}
        self.assertLess(positions[101], positions[103])
        self.assertLess(positions[102], positions[104])
        self.assertTrue(result["guardada"])

    def test_sequential_shared_pickup_is_saved_once_per_school_phase(self):
        with sqlite3.connect(self.database_path) as connection:
            connection.execute("UPDATE recorrido SET alumnos_por_parada = 1 WHERE id = 1")
            connection.executemany(
                "INSERT INTO alumnos_parada_colegio "
                "(recorrido_id, recorrido_parada_id, colegio_id, cantidad_alumnos) "
                "VALUES (?, ?, ?, ?)",
                [(1, 101, 1, 4), (1, 101, 2, 6)],
            )
        result = optimizar_recorrido(self.database_path, "TWO", enfoque="Seq2")
        route = result["ruta"]
        shared_visits = [index for index, stop_id in enumerate(route) if stop_id == 101]
        school_positions = sorted((route.index(103), route.index(104)))

        self.assertCountEqual(route, [101, 101, 102, 103, 104])
        self.assertEqual(len(shared_visits), 2)
        self.assertLess(shared_visits[0], school_positions[0])
        self.assertLess(school_positions[0], shared_visits[1])
        self.assertLess(shared_visits[1], school_positions[1])
        self.assertEqual(
            self.rows(
                "SELECT recorrido_parada_id FROM comparacion_parada "
                "WHERE recorrido_id = 1 AND configuracion = 'optimizada' ORDER BY posicion"
            ),
            [(stop_id,) for stop_id in route],
        )

    def test_incomplete_matrix_fails_without_overwriting_saved_comparison(self):
        optimizar_recorrido(self.database_path, "TWO")
        before = self.rows(
            "SELECT configuracion, posicion, recorrido_parada_id "
            "FROM comparacion_parada WHERE recorrido_id = 1 "
            "ORDER BY configuracion, posicion"
        )
        with sqlite3.connect(self.database_path) as connection:
            connection.execute(
                "DELETE FROM distancia_parada "
                "WHERE recorrido_id = 1 AND origen_parada_id = 101 AND destino_parada_id = 102"
            )
        with self.assertRaisesRegex(ValueError, "Matriz.*incompleta"):
            optimizar_recorrido(self.database_path, "TWO")
        self.assertEqual(
            self.rows(
                "SELECT configuracion, posicion, recorrido_parada_id "
                "FROM comparacion_parada WHERE recorrido_id = 1 "
                "ORDER BY configuracion, posicion"
            ),
            before,
        )


if __name__ == "__main__":
    unittest.main()
