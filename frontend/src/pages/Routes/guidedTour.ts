import type { ApiRouteWaypoint, RouteGeometry } from '../../types/routes';

export type TourStep = {
  /** Geometry index where the vehicle reaches this point; null without a road line. */
  splitAt: number | null;
  /** Kilometres from the previous point; null for the first point or without a road line. */
  legKm: number | null;
  /** Kilometres from the start to this point; null without a road line. */
  cumulativeKm: number | null;
  /** Students who board (stops) or get off (schools) here; null when counts are per route. */
  studentsHere: number | null;
  /** Students on the bus after this point; null when counts are per route. */
  onBoard: number | null;
};

const EARTH_KM = 6371;

function haversineKm([lon1, lat1]: [number, number], [lon2, lat2]: [number, number]) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(a));
}

/** Nearest geometry vertex to each waypoint, never going back along the line. */
function splitIndexes(geometry: RouteGeometry, waypoints: ApiRouteWaypoint[]) {
  let from = 0;
  return waypoints.map((waypoint, index) => {
    if (index === 0) return 0;
    if (index === waypoints.length - 1) return geometry.length - 1;
    let best = from;
    let bestKm = Infinity;
    for (let i = from; i < geometry.length; i += 1) {
      const km = haversineKm(geometry[i], [waypoint.longitude, waypoint.latitude]);
      if (km < bestKm) {
        best = i;
        bestKm = km;
      }
    }
    from = best;
    return best;
  });
}

/**
 * One step per waypoint in the order shown. Leg lengths come from the road line and are scaled so
 * they add up to the route's stored distance, which keeps every number consistent with the header.
 */
export function tourSteps(
  waypoints: ApiRouteWaypoint[],
  geometry: RouteGeometry | null,
  totalKm: number | null,
  countsPerStop: boolean,
): TourStep[] {
  const line = geometry && geometry.length > 1 ? geometry : null;
  const splits = line ? splitIndexes(line, waypoints) : null;
  const lineKm = (from: number, to: number) => {
    let km = 0;
    for (let i = from; i < to; i += 1) km += haversineKm(line![i], line![i + 1]);
    return km;
  };
  const rawLegs = splits
    ? splits.map((split, index) => (index === 0 ? 0 : lineKm(splits[index - 1], split)))
    : null;
  const rawTotal = rawLegs?.reduce((sum, km) => sum + km, 0) ?? 0;
  const scale = totalKm !== null && rawTotal > 0 ? totalKm / rawTotal : 1;

  const pickedUp = new Map<string, number>();
  let onBoard = 0;
  let cumulative = 0;
  return waypoints.map((waypoint, index) => {
    const legKm = rawLegs ? rawLegs[index] * scale : null;
    if (legKm !== null) cumulative += legKm;
    let studentsHere: number | null = null;
    if (countsPerStop) {
      if (waypoint.isSchool) {
        const schoolId = String(waypoint.schoolId);
        studentsHere = pickedUp.get(schoolId) ?? 0;
        pickedUp.set(schoolId, 0);
        onBoard -= studentsHere;
      } else {
        studentsHere = 0;
        for (const schoolId of waypoint.assignedSchoolIds) {
          const count = waypoint.studentsBySchool[schoolId] ?? 0;
          pickedUp.set(schoolId, (pickedUp.get(schoolId) ?? 0) + count);
          studentsHere += count;
        }
        onBoard += studentsHere;
      }
    }
    return {
      splitAt: splits ? splits[index] : null,
      legKm: index === 0 ? null : legKm,
      cumulativeKm: legKm === null ? null : cumulative,
      studentsHere,
      onBoard: countsPerStop ? onBoard : null,
    };
  });
}
