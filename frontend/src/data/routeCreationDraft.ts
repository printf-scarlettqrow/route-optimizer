import { getCommunes } from './catalog';
import type { ComunaCode } from '../types/dashboard';
import { studentCategoryKeys } from '../types/routes';
import type {
  SchoolCatalogRecord,
  StudentCategoryInputs,
  StudentCountMode,
  StudentLevelDraft,
  StopCatalogRecord,
} from '../types/routes';

export type RouteCreationStopDraft = StopCatalogRecord & {
  assignedSchoolIds: string[];
  studentsBySchool: Record<string, number | null>;
  studentLevelsBySchool: Record<string, StudentLevelDraft[]>;
};

export type RouteCreationSession = {
  version: 1;
  mode: 'method' | 'form' | 'preview';
  wizardStep: 1 | 2;
  stopSetupStep?: 1 | 2;
  selectedApproach?: string | null;
  comuna: ComunaCode;
  permiteDosVueltas: boolean;
  studentCountMode: StudentCountMode;
  studentCategoryInputs?: StudentCategoryInputs;
  requiereAuxiliar: boolean;
  allowSchoolPickups?: boolean;
  schools: SchoolCatalogRecord[];
  stops: RouteCreationStopDraft[];
  schoolStudentCategoryInputs?: Record<string, StudentCategoryInputs>;
};

export const routeDraftKey = 'uoh-route-creation-draft';

export function storeRouteCreationSession(session: RouteCreationSession) {
  localStorage.setItem(routeDraftKey, JSON.stringify(session));
}

export function clearRouteCreationSession() {
  try {
    localStorage.removeItem(routeDraftKey);
  } catch {}
}

export function readRouteCreationSession(): RouteCreationSession | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(routeDraftKey) ?? 'null');
    if (!isRouteCreationSession(value)) return null;
    const stops = value.stops.map((stop) => ({
      ...stop,
      studentLevelsBySchool: isStudentLevelDraftBySchool(stop.studentLevelsBySchool)
        ? stop.studentLevelsBySchool
        : legacyStudentLevels(stop.studentsBySchool),
    }));
    return { ...value, stopSetupStep: value.stopSetupStep ?? (stops.length ? 2 : 1), stops };
  } catch {
    return null;
  }
}

/** Drafts saved before levels existed only have totals; keep them as unclassified rows. */
function legacyStudentLevels(studentsBySchool: Record<string, number | null>) {
  return Object.fromEntries(
    Object.entries(studentsBySchool).map(([schoolId, count]): [string, StudentLevelDraft[]] => [
      schoolId,
      count === null ? [] : [{ level: 'unclassified', count: String(count) }],
    ]),
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isOneOf = (value: unknown, options: string[]) => options.includes(String(value));
const isOptional = (value: unknown, guard: (value: unknown) => boolean) =>
  value === undefined || guard(value);

function isStudentCategoryInputs(value: unknown): value is StudentCategoryInputs {
  return isRecord(value) && studentCategoryKeys.every((key) => typeof value[key] === 'string');
}

function isStudentLevelDraft(value: unknown): value is StudentLevelDraft {
  return (
    isRecord(value) &&
    (value.level === '' ||
      value.level === 'unclassified' ||
      studentCategoryKeys.some((key) => key === value.level)) &&
    typeof value.count === 'string'
  );
}

function isStudentLevelDraftBySchool(value: unknown): value is Record<string, StudentLevelDraft[]> {
  return (
    isRecord(value) &&
    Object.values(value).every((rows) => Array.isArray(rows) && rows.every(isStudentLevelDraft))
  );
}

function isCatalogRecord(value: unknown): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.address === 'string' &&
    typeof value.comuna === 'string' &&
    isRecord(value.coordinate) &&
    Number.isFinite(value.coordinate.latitude) &&
    Number.isFinite(value.coordinate.longitude)
  );
}

function isSchoolRecord(value: unknown) {
  return isCatalogRecord(value) && Number.isSafeInteger(value.paradaId);
}

function isStopDraft(value: unknown) {
  return (
    isCatalogRecord(value) &&
    Array.isArray(value.assignedSchoolIds) &&
    value.assignedSchoolIds.every((id) => typeof id === 'string') &&
    isRecord(value.studentsBySchool) &&
    Object.values(value.studentsBySchool).every(
      (count) => count === null || (Number.isSafeInteger(count) && (count as number) >= 0),
    ) &&
    isOptional(value.studentLevelsBySchool, isStudentLevelDraftBySchool)
  );
}

function isRouteCreationSession(value: unknown): value is RouteCreationSession {
  return (
    isRecord(value) &&
    value.version === 1 &&
    isOneOf(value.mode, ['method', 'form', 'preview']) &&
    (value.wizardStep === 1 || value.wizardStep === 2) &&
    isOptional(value.stopSetupStep, (step) => step === 1 || step === 2) &&
    isOneOf(
      value.comuna,
      getCommunes().map(([code]) => code),
    ) &&
    typeof value.permiteDosVueltas === 'boolean' &&
    isOneOf(value.studentCountMode, ['total', 'by_stop']) &&
    typeof value.requiereAuxiliar === 'boolean' &&
    isOptional(value.allowSchoolPickups, (allow) => typeof allow === 'boolean') &&
    isOptional(value.selectedApproach, (approach) => approach === null || typeof approach === 'string') &&
    isOptional(
      value.schoolStudentCategoryInputs,
      (inputs) => isRecord(inputs) && Object.values(inputs).every(isStudentCategoryInputs),
    ) &&
    Array.isArray(value.schools) &&
    value.schools.every(isSchoolRecord) &&
    Array.isArray(value.stops) &&
    value.stops.every(isStopDraft)
  );
}
