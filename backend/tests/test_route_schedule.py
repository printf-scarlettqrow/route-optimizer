import unittest

from backend.route_schedule import arrival_minutes

# 5 km at 30 km/h is 10 minutes, plus 1 minute stopped at each point but the last.
DISTANCES = {(1, 2): 5.0, (2, 3): 5.0, (3, 4): 5.0}


class ArrivalMinutesTests(unittest.TestCase):
    def test_departure_reaches_the_only_school_exactly_at_entry(self):
        self.assertEqual(arrival_minutes([1, 2, 3], DISTANCES, {3: 8 * 60}), [458, 469, 480])

    def test_the_tighter_school_sets_the_departure_and_the_other_arrives_early(self):
        # School 3 enters at 8:00 and school 4 at 9:00: leaving for 8:00 reaches 4 at 8:11.
        self.assertEqual(
            arrival_minutes([1, 2, 3, 4], DISTANCES, {3: 480, 4: 540}), [458, 469, 480, 491]
        )
        # With school 4 entering at 8:05, it sets the departure and school 3 is reached early.
        self.assertEqual(
            arrival_minutes([1, 2, 3, 4], DISTANCES, {3: 480, 4: 485}), [452, 463, 474, 485]
        )

    def test_no_times_without_an_entry_time_or_a_distance(self):
        self.assertIsNone(arrival_minutes([1, 2, 3], DISTANCES, {}))
        self.assertIsNone(arrival_minutes([1, 2, 3], {(1, 2): 5.0}, {3: 480}))


if __name__ == "__main__":
    unittest.main()
