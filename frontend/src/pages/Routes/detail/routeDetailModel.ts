import type { ApiRoute, ApiRouteWaypoint, RouteGeometry } from '../../../types/routes';
import type { MapPoint } from '../components/RouteMap';
import { googleMapsDirectionsUrl } from '../routeDisplay';
import type { RouteMapOrder } from '../types';

export const waypointName = (waypoint: ApiRouteWaypoint, index: number) =>
  waypoint.name ?? `Punto de ruta ${String(index + 1).padStart(2, '0')}`;

const isSchoolWaypoint = (waypoint: ApiRouteWaypoint) => waypoint.isSchool && waypoint.schoolId !== null;

export type RouteDetailModel = {
  hasOptimalOrder: boolean;
  displayedOrder: RouteMapOrder;
  waypoints: ApiRouteWaypoint[];
  points: MapPoint[];
  schoolIds: string[];
  schoolNames: Record<string, string>;
  geometry: RouteGeometry | null;
  distanceKm: number | null;
  googleMapsUrl: string | null;
  googleMapsNote: string | null;
  /** Estimated minute of the day at each waypoint, aligned with `waypoints`; null when unknown. */
  arrivals: number[] | null;
};

/** Map, itinerary and link data for the order currently shown in the route detail. */
export function routeDetailModel(route: ApiRoute, mapOrder: RouteMapOrder): RouteDetailModel {
  const originalWaypoints = route.waypoints
    .filter((waypoint) => waypoint.originalOrder !== null || waypoint.currentOrder !== null)
    .sort(
      (a, b) =>
        (a.originalOrder ?? a.currentOrder ?? Infinity) - (b.originalOrder ?? b.currentOrder ?? Infinity),
    );
  const hasOptimalOrder =
    route.solver.solved &&
    route.waypoints.length > 0 &&
    route.waypoints.every((waypoint) => waypoint.optimalOrder !== null);
  const displayedOrder: RouteMapOrder =
    mapOrder === 'optimized' && hasOptimalOrder ? 'optimized' : 'original';
  const waypoints =
    displayedOrder === 'optimized'
      ? route.waypoints.slice().sort((a, b) => (a.optimalOrder ?? Infinity) - (b.optimalOrder ?? Infinity))
      : originalWaypoints;
  const schoolWaypoints = originalWaypoints.filter(isSchoolWaypoint);
  const schoolIds = schoolWaypoints.map((waypoint) => String(waypoint.schoolId));
  const schoolNames = Object.fromEntries(
    schoolWaypoints.map((waypoint) => [
      String(waypoint.schoolId),
      waypoint.name ?? `Colegio ${waypoint.schoolId}`,
    ]),
  );
  const points: MapPoint[] = waypoints.map((waypoint, index) => {
    const coordinate = { latitude: waypoint.latitude, longitude: waypoint.longitude };
    const schoolIndex = isSchoolWaypoint(waypoint) ? schoolIds.indexOf(String(waypoint.schoolId)) : -1;
    return {
      visit: isSchoolWaypoint(waypoint)
        ? {
            type: 'school',
            schoolId: String(waypoint.schoolId),
            name: waypoint.name ?? `Colegio ${schoolIndex + 1}`,
            coordinate,
          }
        : {
            type: 'stop',
            stopId: String(waypoint.routeWaypointId),
            name: waypointName(waypoint, index),
            coordinate,
            schoolsAssigned: waypoint.assignedSchoolIds,
          },
      sequence: index + 1,
      schoolIndex,
      studentsBySchool: waypoint.studentsBySchool,
      schoolNames,
    };
  });
  return {
    hasOptimalOrder,
    displayedOrder,
    waypoints,
    points,
    schoolIds,
    schoolNames,
    geometry: displayedOrder === 'original' ? route.originalGeometry : route.optimalGeometry,
    distanceKm: displayedOrder === 'original' ? route.originalKm : route.optimalKm,
    googleMapsUrl: googleMapsDirectionsUrl(waypoints),
    googleMapsNote:
      waypoints.length < 2
        ? 'Se necesitan al menos dos puntos para compartir el recorrido.'
        : waypoints.length > 11
          ? 'Google Maps admite hasta 9 paradas intermedias por enlace.'
          : null,
    arrivals: (displayedOrder === 'original' ? route.arrivals?.original : route.arrivals?.optimized) ?? null,
  };
}

/** Solver result relative to the entered order: positive values mean less distance. */
export function distanceComparison({ originalKm, optimalKm }: ApiRoute) {
  const percent =
    originalKm !== null && originalKm > 0 && optimalKm !== null
      ? ((originalKm - optimalKm) / originalKm) * 100
      : null;
  const changeKm = originalKm !== null && optimalKm !== null ? originalKm - optimalKm : null;
  return {
    changeKm,
    percent,
    value:
      percent === null ? '—' : `${Math.abs(percent).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%`,
    label:
      percent === null
        ? 'Sin comparación disponible'
        : percent > 0
          ? 'menos distancia con el solver'
          : percent < 0
            ? 'más distancia con el solver'
            : 'sin cambio de distancia',
  };
}
