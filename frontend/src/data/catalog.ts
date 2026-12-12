import { useSyncExternalStore } from 'react';
import type { ApiRoute, ApiRouteWaypoint, RouteGeometry, StudentCategoryCounts } from '../types/routes';

export function routeStopsForEditing(waypoints: ApiRouteWaypoint[]): ApiRouteWaypoint[] {
  const stops = new Map<number, ApiRouteWaypoint>();
  for (const waypoint of waypoints) {
    if (waypoint.isSchool) continue;
    const existing = stops.get(waypoint.id);
    if (!existing) {
      stops.set(waypoint.id, { ...waypoint, assignedSchoolIds: [...waypoint.assignedSchoolIds] });
      continue;
    }
    existing.assignedSchoolIds = [...new Set([...existing.assignedSchoolIds, ...waypoint.assignedSchoolIds])];
    existing.studentsBySchool = { ...existing.studentsBySchool, ...waypoint.studentsBySchool };
    existing.studentCategoriesBySchool = {
      ...existing.studentCategoriesBySchool,
      ...waypoint.studentCategoriesBySchool,
    };
  }
  return [...stops.values()];
}

/** [code, name] of every commune, loaded from the API before the app renders. */
let communeList: [string, string][] = [];
const communeListeners = new Set<() => void>();

export async function loadCommunes(): Promise<void> {
  const { communes } = await request<{ communes: { code: string; name: string }[] }>('/api/communes');
  communeList = communes.map(({ code, name }) => [code, name]);
  communeListeners.forEach((listener) => listener());
}

export const getCommunes = () => communeList;

/** Communes, re-rendering when one is created. */
export function useCommunes() {
  return useSyncExternalStore((listener) => {
    communeListeners.add(listener);
    return () => communeListeners.delete(listener);
  }, getCommunes);
}

/** Creates a commune (or finds it by name) and returns its code. */
export async function createCommune(name: string): Promise<string> {
  const { commune } = await request<{ commune: { code: string } }>('/api/communes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre: name }),
  });
  await loadCommunes();
  return commune.code;
}

export function comunaName(code: string | null) {
  if (code === null) return 'Comuna no asociada';
  return communeList.find(([key]) => key === code)?.[1] ?? code;
}

export type Establishment = {
  id: number;
  code: string;
  name: string;
  comuna: string | null;
  address: string | null;
  paradaId: number;
  lat: number | null;
  lng: number | null;
  routeCodes: string[];
};
export type Stop = {
  id: number;
  name: string;
  address: string | null;
  comuna: string | null;
  lat: number;
  lng: number;
  sector: string | null;
  routeCodes: string[];
};

type ApiEstablishment = {
  id: number;
  parada_id: number;
  nombre: string;
  comuna: string | null;
  latitud: number | null;
  longitud: number | null;
  route_codes: string[];
};
type ApiStop = {
  id: number;
  nombre: string;
  comuna: string | null;
  latitud: number;
  longitud: number;
  route_codes: string[];
};
type ApiRouteSummary = {
  id: number;
  codigo: string;
  comuna: string;
  origen: 'licitacion' | 'nueva';
  paradas: number;
  paradas_no_escolares: number;
  colegios: number;
  total_estudiantes: number | null;
  alumnos_por_parada: boolean;
  alumnos_basica: number;
  alumnos_media: number;
  alumnos_parvulos: number;
  alumnos_laboral: number;
  requiere_auxiliar: boolean;
  parada_nombres: string[];
  optimizada: boolean;
  distancia_original_km: number | null;
  distancia_optimizada_km: number | null;
};
type ApiRouteDetailStop = {
  id: number;
  parada_id: number;
  posicion: number;
  nombre: string;
  latitud: number;
  longitud: number;
  colegios: {
    id: number;
    nombre: string;
    cantidad_alumnos: number | null;
    estudiantes_por_nivel: StudentCategoryCounts | null;
  }[];
};
type ApiRouteDetail = {
  route: {
    id: number;
    codigo: string;
    origen: 'licitacion' | 'nueva';
    comuna: string;
    total_estudiantes: number | null;
    alumnos_por_parada: boolean;
    alumnos_basica: number;
    alumnos_media: number;
    alumnos_parvulos: number;
    alumnos_laboral: number;
    requiere_auxiliar: boolean;
    permite_dos_vueltas: boolean;
    colegios: {
      id: number;
      nombre: string;
      total_estudiantes: number | null;
      estudiantes_por_nivel: StudentCategoryCounts | null;
      entrada_min: number | null;
    }[];
  };
  original: ApiRouteDetailStop[];
  optimized: ApiRouteDetailStop[] | null;
  distance_original_km: number | null;
  distance_optimized_km: number | null;
  original_geometry: RouteGeometry | null;
  optimized_geometry: RouteGeometry | null;
  enfoque: string | null;
  arrivals_original: number[] | null;
  arrivals_optimized: number[] | null;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = (await response.json().catch(() => null)) as
    ({ error?: string } & Record<string, unknown>) | null;
  if (!response.ok) throw new Error(body?.error ?? `No se pudo completar la solicitud (${response.status}).`);
  if (body === null) throw new Error('El backend devolvió una respuesta vacía.');
  return body as T;
}

function routeSummary(row: ApiRouteSummary): ApiRoute {
  return {
    id: row.id,
    code: row.codigo,
    comuna: row.comuna,
    origin: row.origen,
    solver: { status: null, solved: row.optimizada, version: null },
    declaredKm: null,
    originalKm: row.distancia_original_km,
    originalMinutes: null,
    optimalKm: row.distancia_optimizada_km,
    optimalMinutes: null,
    originalGeometry: null,
    optimalGeometry: null,
    waypoints: [],
    waypointNames: row.parada_nombres,
    waypointCount: row.paradas,
    nonSchoolStopCount: row.paradas_no_escolares,
    schoolCount: row.colegios,
    totalStudents: row.total_estudiantes,
    studentCategories: {
      basica: row.alumnos_basica,
      media: row.alumnos_media,
      parvulos: row.alumnos_parvulos,
      laboral: row.alumnos_laboral,
    },
    studentCountMode: row.alumnos_por_parada ? 'by_stop' : 'total',
    requiresAuxiliary: row.requiere_auxiliar,
    matrix: null,
    matrixHash: null,
  };
}

function routeDetail(detail: ApiRouteDetail, establishments: Establishment[]): ApiRoute {
  const schools = new Map(establishments.map((item) => [item.paradaId, item]));
  const routeSchoolIds = new Set(detail.route.colegios.map((school) => school.id));
  const schoolByStop = new Map(
    [...schools.values()]
      .filter((item) => routeSchoolIds.has(item.id))
      .map((item) => [item.paradaId, String(item.id)]),
  );
  const waypoints: ApiRouteWaypoint[] = detail.original.map((stop) => {
    const establishment = schools.get(stop.parada_id);
    const schoolId = establishment && routeSchoolIds.has(establishment.id) ? establishment.id : null;
    return {
      id: stop.parada_id,
      routeWaypointId: stop.id,
      originalOrder: stop.posicion,
      currentOrder: stop.posicion,
      optimalOrder: null,
      latitude: stop.latitud,
      longitude: stop.longitud,
      name: stop.nombre,
      comuna: detail.route.comuna,
      isSchool: schoolId !== null,
      schoolId,
      assignedSchoolIds: stop.colegios.map((school) => String(school.id)),
      studentsBySchool: Object.fromEntries(
        stop.colegios.map((school) => [String(school.id), school.cantidad_alumnos]),
      ),
      studentCategoriesBySchool: Object.fromEntries(
        stop.colegios.map((school) => [String(school.id), school.estudiantes_por_nivel]),
      ),
    };
  });
  const waypointById = new Map(waypoints.map((waypoint) => [waypoint.routeWaypointId, waypoint]));
  const optimized = detail.optimized ?? [];
  const occurrenceCounts = new Map<number, number>();
  for (const stop of optimized) occurrenceCounts.set(stop.id, (occurrenceCounts.get(stop.id) ?? 0) + 1);
  const occurrences = new Map<number, number>();
  for (const [index, stop] of optimized.entries()) {
    const waypoint = waypointById.get(stop.id);
    if (!waypoint) continue;
    const occurrence = occurrences.get(stop.id) ?? 0;
    occurrences.set(stop.id, occurrence + 1);
    const nextSchoolId = optimized
      .slice(index + 1)
      .map((next) => schoolByStop.get(next.parada_id))
      .find(Boolean);
    if (occurrence === 0) {
      waypoint.optimalOrder = stop.posicion;
      if (occurrenceCounts.get(stop.id)! > 1 && nextSchoolId) waypoint.assignedSchoolIds = [nextSchoolId];
    } else {
      waypoints.push({
        ...waypoint,
        originalOrder: null,
        currentOrder: null,
        optimalOrder: stop.posicion,
        assignedSchoolIds: nextSchoolId ? [nextSchoolId] : waypoint.assignedSchoolIds,
      });
    }
  }
  const originalWaypoints = waypoints.filter((waypoint) => waypoint.originalOrder !== null);
  return {
    id: detail.route.id,
    code: detail.route.codigo,
    comuna: detail.route.comuna,
    origin: detail.route.origen,
    solver: { status: null, solved: detail.optimized !== null, version: null },
    declaredKm: null,
    originalKm: detail.distance_original_km,
    originalMinutes: null,
    optimalKm: detail.distance_optimized_km,
    optimalMinutes: null,
    originalGeometry: detail.original_geometry,
    optimalGeometry: detail.optimized_geometry,
    approach: detail.enfoque,
    arrivals: { original: detail.arrivals_original, optimized: detail.arrivals_optimized },
    schoolEntryMinutes: Object.fromEntries(
      detail.route.colegios.map((school) => [String(school.id), school.entrada_min]),
    ),
    waypoints,
    waypointCount: originalWaypoints.length,
    nonSchoolStopCount: originalWaypoints.filter((stop) => !stop.isSchool).length,
    schoolCount: routeSchoolIds.size,
    totalStudents: detail.route.total_estudiantes,
    studentCategories: {
      basica: detail.route.alumnos_basica,
      media: detail.route.alumnos_media,
      parvulos: detail.route.alumnos_parvulos,
      laboral: detail.route.alumnos_laboral,
    },
    schoolStudentCounts: Object.fromEntries(
      detail.route.colegios.map((school) => [String(school.id), school.total_estudiantes]),
    ),
    schoolStudentCategories: Object.fromEntries(
      detail.route.colegios.map((school) => [String(school.id), school.estudiantes_por_nivel]),
    ),
    studentCountMode: detail.route.alumnos_por_parada ? 'by_stop' : 'total',
    requiresAuxiliary: detail.route.requiere_auxiliar,
    permiteDosVueltas: detail.route.permite_dos_vueltas,
    waypointNames: originalWaypoints.map((stop) => stop.name ?? ''),
    matrix: null,
    matrixHash: null,
  };
}

export async function getEstablishments(): Promise<Establishment[]> {
  const { establishments } = await request<{ establishments: ApiEstablishment[] }>('/api/establishments');
  return establishments.map((item) => ({
    id: item.id,
    code: String(item.id),
    name: item.nombre,
    comuna: item.comuna,
    address: null,
    paradaId: item.parada_id,
    lat: item.latitud,
    lng: item.longitud,
    routeCodes: item.route_codes,
  }));
}

type CatalogWrite = { nombre: string; comuna: string; latitud: number; longitud: number };

export async function createEstablishment(data: CatalogWrite): Promise<void> {
  await request('/api/establishments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function updateEstablishment(id: number, data: CatalogWrite): Promise<string[]> {
  const result = await request<{ affected_routes: string[] }>(`/api/establishments/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return result.affected_routes;
}

export async function deleteEstablishment(id: number): Promise<void> {
  await request(`/api/establishments/${id}`, { method: 'DELETE' });
}

/** Creates a catalog stop and returns it, so callers can use it right away (e.g. add it to a route). */
export async function createStop(data: CatalogWrite): Promise<Stop> {
  const { stop } = await request<{ stop: ApiStop }>('/api/stops', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return stopFromApi(stop);
}

export async function updateStop(id: number, data: CatalogWrite): Promise<string[]> {
  const result = await request<{ affected_routes: string[] }>(`/api/stops/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return result.affected_routes;
}

export async function deleteStop(id: number): Promise<void> {
  await request(`/api/stops/${id}`, { method: 'DELETE' });
}

/** Puts `replacementId` in the stop's place on every route; returns the routes to recalculate. */
export async function replaceStop(
  id: number,
  replacementId: number,
  deleteOriginal: boolean,
): Promise<string[]> {
  const result = await request<{ affected_routes: string[] }>(`/api/stops/${id}/replace`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reemplazo_id: replacementId, eliminar_original: deleteOriginal }),
  });
  return result.affected_routes;
}

export async function getRoutes(): Promise<ApiRoute[]> {
  const { routes } = await request<{ routes: ApiRouteSummary[] }>('/api/routes', { cache: 'no-store' });
  return routes.map(routeSummary);
}

export async function getRoute(code: string): Promise<ApiRoute> {
  const [detail, establishments] = await Promise.all([
    request<ApiRouteDetail>(`/api/routes/${encodeURIComponent(code)}`),
    getEstablishments(),
  ]);
  return routeDetail(detail, establishments);
}

const stopFromApi = (item: ApiStop): Stop => ({
  id: item.id,
  name: item.nombre,
  address: null,
  comuna: item.comuna,
  lat: item.latitud,
  lng: item.longitud,
  routeCodes: item.route_codes,
  sector: null,
});

export async function getStops(comuna?: string): Promise<Stop[]> {
  const query = comuna ? `?comuna=${encodeURIComponent(comuna)}` : '';
  const { stops } = await request<{ stops: ApiStop[] }>(`/api/stops${query}`);
  return stops.map(stopFromApi);
}
