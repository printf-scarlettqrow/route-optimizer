export type Coordinates = { lat: number; lng: number };

const number = String.raw`([-+]?\d{1,3}(?:\.\d+)?)`;
// Most precise first: a Google Maps place pin (!3d…!4d…) beats the viewport centre (@lat,lng).
const patterns = [
  new RegExp(String.raw`!3d${number}!4d${number}`),
  new RegExp(String.raw`@${number},\s*${number}`),
  new RegExp(String.raw`[?&](?:q|query|ll|destination)=${number},\s*${number}`),
  new RegExp(String.raw`^${number}\s*[,;\s]\s*${number}$`),
];

/** Reads "lat, lng" or a Google Maps link; null when neither gives a valid point. */
export function parseCoordinates(text: string): Coordinates | null {
  let value = text.trim();
  try {
    value = decodeURIComponent(value);
  } catch {}
  for (const pattern of patterns) {
    const match = pattern.exec(value);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

/** Great-circle distance in metres. */
export function distanceMeters(a: Coordinates, b: Coordinates) {
  const radians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * radians;
  const dLng = (b.lng - a.lng) * radians;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

export function formatDistance(meters: number) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`;
}
