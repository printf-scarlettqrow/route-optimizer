import { getEstablishments, getRoute, getStops } from './catalog';
import type {
  ApiRoute,
  CreateRouteDraft,
  RouteApproachResult,
  RouteGeometry,
  RouteLeg,
  RoutePreviewResponse,
  RouteSolution,
  RouteVisit,
  SchoolCatalogRecord,
  StopCatalogRecord,
  VisitLoad,
} from '../types/routes';
import type { ComunaCode } from '../types/dashboard';

async function send<T>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = (await response.json().catch(() => null)) as
    ({ error?: string } & Record<string, unknown>) | null;
  if (!response.ok) throw new Error(result?.error ?? `Solicitud fallida (${response.status}).`);
  if (result === null) throw new Error('El backend devolvió una respuesta vacía.');
  return result as T;
}

export async function listSchools(comuna: ComunaCode, query = ''): Promise<SchoolCatalogRecord[]> {
  const normalizedQuery = query.trim().toLocaleLowerCase('es-CL');
  const schools = await getEstablishments();
  return schools
    .filter(
      (school) =>
        school.comuna === comuna &&
        school.lat !== null &&
        school.lng !== null &&
        `${school.name}`.toLocaleLowerCase('es-CL').includes(normalizedQuery),
    )
    .map((school) => ({
      id: String(school.id),
      comuna,
      name: school.name,
      address: school.address ?? '',
      paradaId: school.paradaId,
      coordinate: { latitude: school.lat!, longitude: school.lng! },
    }));
}

export async function listStops(comuna: ComunaCode, query = ''): Promise<StopCatalogRecord[]> {
  const normalizedQuery = query.trim().toLocaleLowerCase('es-CL');
  const stops = await getStops(comuna);
  return stops
    .filter((stop) => `${stop.name}`.toLocaleLowerCase('es-CL').includes(normalizedQuery))
    .map((stop) => ({
      id: String(stop.id),
      comuna,
      name: stop.name,
      address: stop.address ?? '',
      coordinate: { latitude: stop.lat, longitude: stop.lng },
    }));
}

export async function getRoadDistanceMatrix(
  paradaIds: number[],
): Promise<{ parada_ids: number[]; matrix_km: (number | null)[][] }> {
  return send('/api/matrix', 'POST', { parada_ids: paradaIds });
}

export async function getRouteGeometry(orderedVisits: RouteVisit[]): Promise<RouteGeometry> {
  const result = await send<{ geometry: RouteGeometry }>('/api/routes/geometry', 'POST', {
    coordinates: orderedVisits.map(({ coordinate }) => coordinate),
  });
  return result.geometry;
}

function assignmentCategories(
  rows: CreateRouteDraft['stops'][number]['studentLevelsBySchool'][string],
  total: number | null,
) {
  if (rows.some((row) => row.level === 'unclassified')) return null;
  if (!rows.length && total === 0) return { basica: 0, media: 0, parvulos: 0, laboral: 0 };
  const counts = { basica: 0, media: 0, parvulos: 0, laboral: 0 };
  for (const row of rows) {
    if (
      !row.level ||
      row.level === 'unclassified' ||
      !row.count.trim() ||
      !Number.isSafeInteger(Number(row.count)) ||
      Number(row.count) < 0
    )
      return null;
    counts[row.level] += Number(row.count);
  }
  return counts;
}

function routePayload(draft: CreateRouteDraft, routeCode?: string, enfoque = 'CF', probarEnfoques = false) {
  return {
    comuna: draft.comuna,
    colegio_ids: draft.schools.map((school) => Number(school.schoolId)),
    pickup_ids: draft.stops.map((stop) => Number(stop.stopId)),
    assignments: draft.stops.flatMap((stop) =>
      stop.assignedSchoolIds.map((schoolId) => ({
        parada_id: Number(stop.stopId),
        colegio_id: Number(schoolId),
        cantidad_alumnos:
          draft.studentCountMode === 'by_stop' ? (stop.studentsBySchool[schoolId] ?? null) : null,
        estudiantes_por_nivel:
          draft.studentCountMode === 'by_stop'
            ? assignmentCategories(
                stop.studentLevelsBySchool[schoolId] ?? [],
                stop.studentsBySchool[schoolId] ?? null,
              )
            : null,
      })),
    ),
    enfoque,
    permite_dos_vueltas: draft.permiteDosVueltas,
    requiere_auxiliar: draft.requiereAuxiliar,
    alumnos_por_parada: draft.studentCountMode === 'by_stop',
    total_estudiantes: draft.totalStudents,
    ...(draft.schoolStudentCategories
      ? {
          school_student_categories: Object.entries(draft.schoolStudentCategories).map(
            ([schoolId, studentsByLevel]) => ({
              colegio_id: Number(schoolId),
              estudiantes_por_nivel: studentsByLevel,
            }),
          ),
        }
      : {}),
    alumnos_basica: draft.studentCategories.basica,
    alumnos_media: draft.studentCategories.media,
    alumnos_parvulos: draft.studentCategories.parvulos,
    alumnos_laboral: draft.studentCategories.laboral,
    ...(draft.allowSchoolPickups ? { allow_school_pickups: true } : {}),
    ...(probarEnfoques ? { probar_enfoques: true } : {}),
    ...(routeCode ? { route_code: routeCode } : {}),
  };
}

type ApiRouteResult = {
  route_parada_ids: number[];
  solution_parada_ids: number[] | null;
  distance_km: number | null;
  matrix_km: number[][];
};

type ApiApproach = {
  id: string;
  label: string;
  enfoque: string;
  fingerprint: string | null;
  solution_parada_ids: number[] | null;
  distance_km: number | null;
  status: string;
  error?: string | null;
};

type ApiPreview = ApiRouteResult & {
  fingerprint: string | null;
  status: string;
  enfoque: string;
  selected_approach: string | null;
  approaches: ApiApproach[];
};

/** The two-school strategies by solver code; Seq1 and Seq2 differ only in which school goes first. */
const sequential = {
  label: 'Un colegio y luego el otro',
  description:
    'Lleva primero a los estudiantes de un colegio y después a los del otro, partiendo por el que más convenga.',
};
export const twoSchoolApproaches: Record<string, { label: string; description: string }> = {
  CF: {
    label: 'Colegios al final',
    description: 'Recoge a todos los estudiantes y deja los dos colegios al final.',
  },
  F: {
    label: 'Orden flexible',
    description: 'Puede pasar por un colegio a mitad de camino si eso acorta el recorrido.',
  },
  Seq1: sequential,
  Seq2: sequential,
};

export type SavedRouteApproach = { enfoque: string; distanceKm: number | null; error: string | null };

/** Distance of each two-school strategy for a saved route, solved on the spot; nothing is saved. */
export async function getRouteApproaches(code: string): Promise<SavedRouteApproach[]> {
  const { approaches } = await send<{
    approaches: { enfoque: string; distancia_km: number | null; error: string | null }[];
  }>(`/api/routes/${encodeURIComponent(code)}/approaches`, 'GET');
  return approaches.map((item) => ({
    enfoque: item.enfoque,
    distanceKm: item.distancia_km,
    error: item.error,
  }));
}

export type RouteVersion = {
  id: number;
  createdAt: string;
  reason: string;
  stops: number;
  enteredKm: number | null;
};

/** Earlier versions of a route, newest first. */
export async function listRouteVersions(code: string): Promise<RouteVersion[]> {
  const { versions } = await send<{
    versions: { id: number; created_at: string; reason: string; stops: number; entered_km: number | null }[];
  }>(`/api/routes/${encodeURIComponent(code)}/versions`, 'GET');
  return versions.map((item) => ({
    id: item.id,
    createdAt: item.created_at,
    reason: item.reason,
    stops: item.stops,
    enteredKm: item.entered_km,
  }));
}

export async function restoreRouteVersion(code: string, versionId: number): Promise<void> {
  await send(`/api/routes/${encodeURIComponent(code)}/versions/${versionId}/restore`, 'POST');
}

function visitsByParadaId(draft: CreateRouteDraft) {
  const visits = new Map<number, RouteVisit>();
  for (const stop of draft.stops) {
    visits.set(Number(stop.stopId), {
      type: 'stop',
      stopId: stop.stopId,
      name: stop.name,
      coordinate: stop.coordinate,
      schoolsAssigned: stop.assignedSchoolIds,
    });
  }
  for (const school of draft.schools) {
    visits.set(school.paradaId, {
      type: 'school',
      schoolId: school.schoolId,
      name: school.name,
      coordinate: school.coordinate,
    });
  }
  return visits;
}

/** A stop visited more than once is attributed, on each visit, to the next school in the route. */
function orderedRouteVisits(
  draft: CreateRouteDraft,
  orderedIds: number[],
  visitByParadaId: Map<number, RouteVisit>,
): RouteVisit[] {
  const occurrenceCounts = new Map<number, number>();
  for (const id of orderedIds) occurrenceCounts.set(id, (occurrenceCounts.get(id) ?? 0) + 1);
  const schoolByParadaId = new Map(draft.schools.map((school) => [school.paradaId, school.schoolId]));
  return orderedIds.map((id, index) => {
    const visit = visitByParadaId.get(id);
    if (!visit) throw new Error('La vista previa devolvió una parada desconocida.');
    if (visit.type !== 'stop' || occurrenceCounts.get(id) === 1) return visit;
    const nextSchool = orderedIds
      .slice(index + 1)
      .map((nextId) => schoolByParadaId.get(nextId))
      .find(Boolean);
    return nextSchool ? { ...visit, schoolsAssigned: [nextSchool] } : visit;
  });
}

function routeLegs(
  preview: ApiRouteResult,
  orderedIds: number[],
  visitByParadaId: Map<number, RouteVisit>,
): RouteLeg[] {
  const matrixIndex = new Map(preview.route_parada_ids.map((id, index) => [id, index]));
  return orderedIds.slice(1).map((toId, index) => {
    const fromId = orderedIds[index];
    const fromIndex = matrixIndex.get(fromId);
    const toIndex = matrixIndex.get(toId);
    if (fromIndex === undefined || toIndex === undefined) {
      throw new Error('La matriz de vista previa no coincide con la ruta.');
    }
    return {
      from: visitByParadaId.get(fromId)!,
      to: visitByParadaId.get(toId)!,
      distanceKm: preview.matrix_km[fromIndex][toIndex],
    };
  });
}

/** Students on board after each visit; unknown counts make the affected loads unknown (null). */
function visitLoads(draft: CreateRouteDraft, orderedVisits: RouteVisit[]): VisitLoad[] {
  const occupancyBySchool: Record<string, number | null> = Object.fromEntries(
    draft.schools.map((school) => [school.schoolId, 0]),
  );
  return orderedVisits.map((visit) => {
    let boarded: number | null = 0;
    let alighted: number | null = 0;
    if (visit.type === 'stop') {
      const stop = draft.stops.find((item) => item.stopId === visit.stopId);
      const assignedSchoolIds = visit.schoolsAssigned ?? stop?.assignedSchoolIds ?? [];
      for (const schoolId of assignedSchoolIds) {
        const count = stop?.studentsBySchool[schoolId] ?? null;
        if (count === null) {
          occupancyBySchool[schoolId] = null;
          boarded = null;
        } else {
          if (boarded !== null) boarded += count;
          const current = occupancyBySchool[schoolId];
          occupancyBySchool[schoolId] = current === null ? null : current + count;
        }
      }
    } else {
      alighted = occupancyBySchool[visit.schoolId] ?? null;
      occupancyBySchool[visit.schoolId] = 0;
    }
    const schoolLoads = Object.values(occupancyBySchool);
    const occupancy = schoolLoads.some((count) => count === null)
      ? null
      : schoolLoads.reduce<number>((sum, count) => sum + (count ?? 0), 0);
    return {
      visit,
      occupancy,
      boarded,
      alighted,
      occupancyBySchool: { ...occupancyBySchool },
    };
  });
}

function maxOccupancy(draft: CreateRouteDraft, loads: VisitLoad[]) {
  if (draft.studentCountMode === 'total') return draft.totalStudents;
  const countsKnown = draft.stops.every(
    (stop) =>
      stop.assignedSchoolIds.length > 0 &&
      stop.assignedSchoolIds.every((schoolId) => stop.studentsBySchool[schoolId] !== null),
  );
  return countsKnown ? Math.max(0, ...loads.map((load) => load.occupancy ?? 0)) : null;
}

function routeSolution(draft: CreateRouteDraft, preview: ApiRouteResult): RouteSolution | null {
  const orderedIds = preview.solution_parada_ids;
  if (!orderedIds || preview.distance_km === null) return null;
  const visitByParadaId = visitsByParadaId(draft);
  const orderedVisits = orderedRouteVisits(draft, orderedIds, visitByParadaId);
  const legs = routeLegs(preview, orderedIds, visitByParadaId);
  const loads = visitLoads(draft, orderedVisits);
  return {
    orderedVisits,
    legs,
    geometry: [],
    visitLoads: loads,
    distanceKm: preview.distance_km,
    maxOccupancy: maxOccupancy(draft, loads),
  };
}

export async function previewRoute(
  draft: CreateRouteDraft,
  routeCode?: string,
  calculationId?: string,
): Promise<RoutePreviewResponse> {
  const compareApproaches = draft.schools.length === 2;
  const result = await send<ApiPreview>('/api/routes/preview', 'POST', {
    ...routePayload(draft, routeCode, 'CF', compareApproaches),
    ...(calculationId ? { calculation_id: calculationId } : {}),
  });
  const untracedSolution = routeSolution(draft, result);
  const solution = untracedSolution
    ? {
        ...untracedSolution,
        geometry: await getRouteGeometry(untracedSolution.orderedVisits).catch(() => []),
      }
    : null;
  const approaches: RouteApproachResult[] = result.approaches.map((candidate) => ({
    id: candidate.id,
    label: twoSchoolApproaches[candidate.enfoque]?.label ?? candidate.label,
    description: twoSchoolApproaches[candidate.enfoque]?.description ?? '',
    enfoque: candidate.enfoque,
    fingerprint: candidate.fingerprint,
    status: candidate.status,
    distanceKm: candidate.distance_km,
    solution:
      candidate.id === result.selected_approach
        ? solution
        : routeSolution(draft, {
            ...candidate,
            route_parada_ids: result.route_parada_ids,
            matrix_km: result.matrix_km,
          }),
    error: candidate.error ?? null,
  }));
  return {
    matrixKm: result.matrix_km,
    matrixInputHash: result.fingerprint,
    enfoque: result.enfoque,
    selectedApproach: result.selected_approach,
    approaches,
    solution,
  };
}
export async function cancelRoutePreview(calculationId: string): Promise<void> {
  await send<{ cancelled: boolean }>('/api/routes/preview/cancel', 'POST', { calculation_id: calculationId });
}

async function persistRoute(
  path: string,
  method: 'POST' | 'PUT',
  draft: CreateRouteDraft,
  preview: RoutePreviewResponse,
  routeCode?: string,
): Promise<ApiRoute> {
  if (!preview.matrixInputHash)
    throw new Error('Selecciona un enfoque con una ruta válida antes de guardar.');
  const result = await send<{ route: { route: { codigo: string } } }>(path, method, {
    ...routePayload(draft, routeCode, preview.enfoque),
    fingerprint: preview.matrixInputHash,
  });
  return getRoute(result.route.route.codigo);
}

export function saveRoute(draft: CreateRouteDraft, preview: RoutePreviewResponse): Promise<ApiRoute> {
  return persistRoute('/api/routes', 'POST', draft, preview);
}

export function updateRoute(
  code: string,
  draft: CreateRouteDraft,
  preview: RoutePreviewResponse,
): Promise<ApiRoute> {
  return persistRoute(`/api/routes/${encodeURIComponent(code)}`, 'PUT', draft, preview, code);
}

export async function deleteRoute(code: string): Promise<void> {
  await send<{ deleted: boolean }>(`/api/routes/${encodeURIComponent(code)}`, 'DELETE');
}

/** Calculates and saves a stored route's optimal order. */
export async function calculateRoute(code: string): Promise<void> {
  const { result } = await send<{ result: { guardada: boolean } }>(
    `/api/routes/${encodeURIComponent(code)}/solve`,
    'POST',
    {},
  );
  if (!result.guardada) throw new Error('No se encontró un orden válido para esta ruta.');
}
