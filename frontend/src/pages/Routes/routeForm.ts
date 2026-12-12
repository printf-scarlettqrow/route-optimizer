import { getCommunes, routeStopsForEditing } from '../../data/catalog';
import type { RouteCreationSession } from '../../data/routeCreationDraft';
import type { ComunaCode } from '../../types/dashboard';
import { studentCategoryKeys } from '../../types/routes';
import type {
  ApiRoute,
  ApiRouteWaypoint,
  SchoolCatalogRecord,
  StudentCategory,
  StudentCategoryInputs,
  StudentCountMode,
  StudentLevelDraft,
} from '../../types/routes';
import { formatCoordinate } from './routeDisplay';
import { assignStopToSchools } from './stopDraft';
import type { StopDraft } from './stopDraft';
import { emptyStudentCategoryInputs } from './studentCounts';

/** Editable wizard fields, declared in the order they are persisted in the draft session. */
export type RouteForm = {
  comuna: ComunaCode;
  permiteDosVueltas: boolean;
  studentCountMode: StudentCountMode;
  studentCategoryInputs: StudentCategoryInputs;
  schoolStudentCategoryInputs: Record<string, StudentCategoryInputs>;
  requiereAuxiliar: boolean;
  allowSchoolPickups: boolean;
  schools: SchoolCatalogRecord[];
  stops: StopDraft[];
};

export type WizardPosition = {
  wizardStep: 1 | 2;
  stopSetupStep: 1 | 2;
  activeStopId: string | null;
};

export const newRouteCreationSession = (): RouteCreationSession => ({
  version: 1,
  mode: 'method',
  wizardStep: 1,
  stopSetupStep: 1,
  selectedApproach: null,
  comuna: getCommunes()[0]?.[0] ?? '',
  permiteDosVueltas: false,
  studentCountMode: 'total',
  studentCategoryInputs: emptyStudentCategoryInputs,
  schoolStudentCategoryInputs: {},
  requiereAuxiliar: false,
  allowSchoolPickups: false,
  schools: [],
  stops: [],
});

export function routeFormFromSession(session: RouteCreationSession): RouteForm {
  const schoolIds = session.schools.map(({ id }) => id);
  return {
    comuna: session.comuna,
    permiteDosVueltas: session.permiteDosVueltas,
    studentCountMode: session.studentCountMode,
    studentCategoryInputs: session.studentCategoryInputs ?? emptyStudentCategoryInputs,
    schoolStudentCategoryInputs: session.schoolStudentCategoryInputs ?? {},
    requiereAuxiliar: session.requiereAuxiliar,
    allowSchoolPickups: session.allowSchoolPickups ?? false,
    schools: session.schools,
    stops: session.stops.map((stop) => assignStopToSchools(stop, schoolIds)),
  };
}

export function wizardPositionFromSession(session: RouteCreationSession): WizardPosition {
  return {
    wizardStep: session.wizardStep,
    stopSetupStep: session.stopSetupStep ?? (session.stops.length ? 2 : 1),
    activeStopId: session.stops[session.stops.length - 1]?.id ?? null,
  };
}

export function routeFormFromRoute(route: ApiRoute): RouteForm {
  const comuna = route.comuna as ComunaCode;
  const schools = schoolsFromRoute(route, comuna);
  const schoolIds = schools.map(({ id }) => id);
  return {
    comuna,
    permiteDosVueltas: route.permiteDosVueltas ?? false,
    studentCountMode: route.studentCountMode,
    studentCategoryInputs: categoryInputs((key) => route.studentCategories[key]),
    schoolStudentCategoryInputs: Object.fromEntries(
      schoolIds.map((id) => [id, categoryInputs((key) => route.schoolStudentCategories?.[id]?.[key])]),
    ),
    requiereAuxiliar: route.requiresAuxiliary,
    allowSchoolPickups: false,
    schools,
    stops: routeStopsForEditing(route.waypoints).map((waypoint) =>
      stopFromWaypoint(waypoint, comuna, schoolIds),
    ),
  };
}

function categoryInputs(count: (key: StudentCategory) => number | null | undefined): StudentCategoryInputs {
  return Object.fromEntries(
    studentCategoryKeys.map((key) => {
      const value = count(key);
      return [key, value == null ? '' : String(value)];
    }),
  ) as StudentCategoryInputs;
}

function schoolsFromRoute(route: ApiRoute, comuna: ComunaCode): SchoolCatalogRecord[] {
  return route.waypoints
    .filter((waypoint) => waypoint.isSchool && waypoint.schoolId !== null)
    .map((waypoint) => ({
      id: String(waypoint.schoolId),
      comuna,
      name: waypoint.name ?? `Colegio ${waypoint.schoolId}`,
      address: formatCoordinate(waypoint),
      paradaId: waypoint.id,
      coordinate: { latitude: waypoint.latitude, longitude: waypoint.longitude },
    }));
}

function stopFromWaypoint(waypoint: ApiRouteWaypoint, comuna: ComunaCode, schoolIds: string[]): StopDraft {
  return assignStopToSchools<StopDraft>(
    {
      id: String(waypoint.id),
      comuna,
      name: waypoint.name ?? `Parada ${waypoint.id}`,
      address: formatCoordinate(waypoint),
      coordinate: { latitude: waypoint.latitude, longitude: waypoint.longitude },
      assignedSchoolIds: waypoint.assignedSchoolIds,
      studentsBySchool: waypoint.studentsBySchool,
      studentLevelsBySchool: Object.fromEntries(
        waypoint.assignedSchoolIds.map((schoolId) => [
          schoolId,
          studentLevelsFromWaypoint(waypoint, schoolId),
        ]),
      ),
    },
    schoolIds,
  );
}

function studentLevelsFromWaypoint(waypoint: ApiRouteWaypoint, schoolId: string): StudentLevelDraft[] {
  const categories = waypoint.studentCategoriesBySchool[schoolId];
  if (categories)
    return studentCategoryKeys
      .filter((key) => categories[key] > 0)
      .map((key) => ({ level: key, count: String(categories[key]) }));
  const count = waypoint.studentsBySchool[schoolId];
  return count == null ? [] : [{ level: 'unclassified', count: String(count) }];
}
