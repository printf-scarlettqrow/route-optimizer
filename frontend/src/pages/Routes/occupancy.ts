import type { ApiRouteWaypoint, CreateRouteDraft, RouteSolution } from '../../types/routes';

/** One point of a route in the students-on-board chart. */
export type OccupancyColumn = {
  key: string;
  /** Stop number, or the school's marker number. */
  label: string;
  school: number | null;
  name: string;
  /** On board after the visit, per school; null when a count is unknown. */
  counts: (number | null)[];
  total: number | null;
  /** Students who got off here (schools only). */
  dropoff: number;
};

const totalOf = (counts: (number | null)[]) =>
  counts.some((value) => value === null)
    ? null
    : counts.reduce<number>((sum, value) => sum + (value ?? 0), 0);

/** Columns of a route being built, from the solver's loads at each visit. */
export function columnsFromSolution(solution: RouteSolution, draft: CreateRouteDraft): OccupancyColumn[] {
  let stopNumber = 0;
  return solution.orderedVisits.flatMap<OccupancyColumn>((visit, index) => {
    const load = solution.visitLoads[index];
    const counts = draft.schools.map((school) => load?.occupancyBySchool[school.schoolId] ?? null);
    if (visit.type === 'school') {
      const school = draft.schools.findIndex((item) => item.schoolId === visit.schoolId);
      if (school < 0) return [];
      return [
        {
          key: `school-${index}`,
          label: String(school + 1),
          school,
          name: visit.name,
          counts,
          total: totalOf(counts),
          dropoff: load?.alighted ?? 0,
        },
      ];
    }
    stopNumber += 1;
    return [
      {
        key: `stop-${index}`,
        label: String(stopNumber),
        school: null,
        name: visit.name,
        counts,
        total: totalOf(counts),
        dropoff: 0,
      },
    ];
  });
}

/**
 * Columns of a saved route counted by stop, one per waypoint in the order shown: students board
 * at stops and get off at their own school. A missing count makes that school unknown until its
 * students get off.
 */
export function columnsFromWaypoints(waypoints: ApiRouteWaypoint[], schoolIds: string[]): OccupancyColumn[] {
  const onBoard = schoolIds.map(() => 0);
  const unknown = schoolIds.map(() => false);
  let stopNumber = 0;
  return waypoints.map((waypoint, index) => {
    let dropoff = 0;
    let school: number | null = null;
    if (waypoint.isSchool) {
      school = schoolIds.indexOf(String(waypoint.schoolId));
      if (school >= 0) {
        dropoff = onBoard[school];
        onBoard[school] = 0;
        unknown[school] = false;
      } else school = null;
    } else {
      stopNumber += 1;
      for (const schoolId of waypoint.assignedSchoolIds) {
        const position = schoolIds.indexOf(schoolId);
        if (position < 0) continue;
        const count = waypoint.studentsBySchool[schoolId];
        if (count == null) unknown[position] = true;
        else onBoard[position] += count;
      }
    }
    const counts = onBoard.map((value, position) => (unknown[position] ? null : value));
    return {
      key: `${waypoint.routeWaypointId}-${index}`,
      label: school === null ? String(stopNumber) : String(school + 1),
      school,
      name: waypoint.name ?? (school === null ? `Parada ${stopNumber}` : 'Colegio'),
      counts,
      total: totalOf(counts),
      dropoff,
    };
  });
}
