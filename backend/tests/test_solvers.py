import unittest
from itertools import pairwise

import pandas as pd

from backend.solvers import ENFOQUES, solver_dos_colegios, solver_un_colegio


class SolverTests(unittest.TestCase):
    def matrix(self, labels):
        D = pd.DataFrame(10.0, index=labels, columns=labels)
        for node in labels:
            D.at[node, node] = 0.0
        return D

    def route_for(self, labels, assignments, approach):
        return solver_dos_colegios(self.matrix(labels), ["A", "B"], assignments, enfoque=approach)[
            "ruta"
        ]

    def test_one_school_ends_at_college_and_dummy_does_not_collide_with_zero(self):
        labels = [0, 1, "S"]
        D = self.matrix(labels)
        for i, j, value in (
            (0, 1, 1),
            (1, "S", 1),
            (0, "S", 50),
            (1, 0, 50),
            ("S", 0, 50),
            ("S", 1, 50),
        ):
            D.at[i, j] = value
        result = solver_un_colegio(D, ["S"])
        self.assertEqual(result["ruta"], [0, 1, "S"])
        self.assertEqual(result["estado"], "OPTIMAL")

    def test_default_two_school_mode_puts_both_colleges_last(self):
        D = self.matrix(["x", "y", "A", "B"])
        result = solver_dos_colegios(D, ["A", "B"])
        self.assertEqual(set(result["ruta"][-2:]), {"A", "B"})
        self.assertEqual(set(result["ruta"]), {"x", "y", "A", "B"})
        self.assertEqual(result["enfoque"], "CF")

    def test_flexible_mode_can_place_first_school_before_other_group_pickups(self):
        labels = ["x", "y", "A", "B"]
        D = self.matrix(labels)
        for i in labels:
            for j in labels:
                if i != j:
                    D.at[i, j] = 100.0
        D.at["x", "A"] = 1.0
        D.at["A", "y"] = 1.0
        D.at["y", "B"] = 1.0
        result = solver_dos_colegios(D, ["A", "B"], {"A": ["x"], "B": ["y"]}, enfoque="F")
        self.assertEqual(result["ruta"], ["x", "A", "y", "B"])

    def test_flexible_mode_visits_shared_stop_once_before_both_schools(self):
        labels = ["x", "y", "shared", "A", "B"]
        assignments = {"A": ["x", "shared"], "B": ["y", "shared"]}
        route = self.route_for(labels, assignments, "F")
        positions = {node: route.index(node) for node in route}
        self.assertEqual(len(route), len(set(route)))
        self.assertLess(positions["x"], positions["A"])
        self.assertLess(positions["y"], positions["B"])
        self.assertLess(positions["shared"], positions["A"])
        self.assertLess(positions["shared"], positions["B"])

    def test_seq1_visits_school_one_group_then_school_two_group(self):
        labels = ["x", "y", "shared", "A", "B"]
        assignments = {"A": ["x", "shared"], "B": ["y", "shared"]}
        route = self.route_for(labels, assignments, "Seq1")
        positions = {node: route.index(node) for node in ("A", "B", "x", "y")}
        shared_positions = [index for index, node in enumerate(route) if node == "shared"]

        self.assertEqual(route[-1], "B")
        self.assertEqual(len(shared_positions), 2)
        self.assertLess(shared_positions[0], positions["A"])
        self.assertLess(positions["A"], shared_positions[1])
        self.assertLess(shared_positions[1], positions["B"])
        self.assertLess(positions["x"], positions["A"])
        self.assertLess(positions["A"], positions["y"])
        self.assertLess(positions["y"], positions["B"])

    def test_seq2_visits_shared_stop_once_for_each_school_phase(self):
        labels = ["x", "y", "shared", "A", "B"]
        assignments = {"A": ["x", "shared"], "B": ["y", "shared"]}
        result = solver_dos_colegios(self.matrix(labels), ["A", "B"], assignments, enfoque="Seq2")
        route = result["ruta"]
        positions = {node: route.index(node) for node in ("A", "B", "x", "y")}
        shared_positions = [index for index, node in enumerate(route) if node == "shared"]
        first_school, second_school = sorted((positions["A"], positions["B"]))

        self.assertEqual(set(route), set(labels))
        self.assertEqual(len(route), len(labels) + 1)
        self.assertEqual(len(shared_positions), 2)
        self.assertLess(shared_positions[0], first_school)
        self.assertLess(first_school, shared_positions[1])
        self.assertLess(shared_positions[1], second_school)
        self.assertLess(positions["x"], positions["A"])
        self.assertLess(positions["y"], positions["B"])
        if positions["A"] < positions["B"]:
            self.assertLess(positions["A"], positions["y"])
        else:
            self.assertLess(positions["B"], positions["x"])
        self.assertEqual(len(result["ruta_modelo"]), len(route))

    def test_three_strategy_families_can_produce_different_distances(self):
        labels = ["x", "z", "y", "A", "B"]
        matrix = self.matrix(labels)
        values = [
            [0, 25, 27, 3, 17],
            [33, 0, 32, 26, 20],
            [31, 23, 0, 38, 14],
            [33, 9, 19, 0, 9],
            [7, 40, 17, 35, 0],
        ]
        for row, origin in enumerate(labels):
            for column, destination in enumerate(labels):
                matrix.at[origin, destination] = values[row][column]
        assignments = {"A": ["x", "z"], "B": ["y"]}
        routes = {
            approach: solver_dos_colegios(matrix, ["A", "B"], assignments, enfoque=approach)["ruta"]
            for approach in ("CF", "F", "Seq2")
        }

        def distance(route):
            return sum(matrix.at[a, b] for a, b in pairwise(route))

        strategy_distances = (
            distance(routes["CF"]),
            distance(routes["F"]),
            distance(routes["Seq2"]),
        )
        self.assertEqual(strategy_distances, (68, 53, 69))
        self.assertEqual(len(set(strategy_distances)), 3)

    def test_all_modes_optimize_unassigned_stops_without_losing_school_ordering(self):
        labels = ["x", "y", "unassigned", "A", "B"]
        assignments = {"A": ["x"], "B": ["y"]}
        positions_by_approach = {}
        for approach in ENFOQUES:
            with self.subTest(approach=approach):
                route = solver_dos_colegios(
                    self.matrix(labels), ["A", "B"], assignments, enfoque=approach
                )["ruta"]
                positions = {stop: route.index(stop) for stop in route}
                self.assertEqual(set(route), set(labels))
                self.assertLess(positions["x"], positions["A"])
                self.assertLess(positions["y"], positions["B"])
                positions_by_approach[approach] = positions
        self.assertGreaterEqual(positions_by_approach["CF"]["A"], 3)
        self.assertGreaterEqual(positions_by_approach["CF"]["B"], 3)

    def test_invalid_assignments_and_distance_matrices_fail_clearly(self):
        labels = ["x", "A", "B"]
        D = self.matrix(labels)
        with self.assertRaisesRegex(ValueError, "dos colegios distintos"):
            solver_dos_colegios(D, ["A", "A"])
        with self.assertRaisesRegex(ValueError, "ausentes en D"):
            solver_dos_colegios(D, ["A", "B"], {"A": ["missing"], "B": []}, enfoque="F")
        D.at["x", "A"] = float("nan")
        with self.assertRaisesRegex(ValueError, "finitas y no negativas"):
            solver_dos_colegios(D, ["A", "B"])


if __name__ == "__main__":
    unittest.main()
