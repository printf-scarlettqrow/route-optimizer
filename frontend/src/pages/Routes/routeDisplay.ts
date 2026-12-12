import type { MapCoordinate } from '../../types/routes';

export const formatKm = (value: number) => value.toLocaleString('es-CL', { maximumFractionDigits: 3 });

/** Minute of the day as a 24-hour clock, e.g. 455 → "7:35". */
export const formatClock = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

export const formatCoordinate = ({ latitude, longitude }: MapCoordinate) =>
  `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

/** Google Maps accepts an origin, a destination and at most nine intermediate waypoints. */
export function googleMapsDirectionsUrl(waypoints: MapCoordinate[]) {
  if (waypoints.length < 2 || waypoints.length > 11) return null;
  const coordinate = (waypoint: MapCoordinate) =>
    `${waypoint.latitude.toFixed(6)},${waypoint.longitude.toFixed(6)}`;
  const params = new URLSearchParams({
    api: '1',
    origin: coordinate(waypoints[0]),
    destination: coordinate(waypoints[waypoints.length - 1]),
    travelmode: 'driving',
  });
  if (waypoints.length > 2) params.set('waypoints', waypoints.slice(1, -1).map(coordinate).join('|'));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
