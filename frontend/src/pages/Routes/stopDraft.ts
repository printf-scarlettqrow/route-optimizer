import type { RouteCreationStopDraft } from '../../data/routeCreationDraft';
import type { StudentLevelDraft } from '../../types/routes';
import { studentLevelRowsTotal } from './studentCounts';

export type StopDraft = RouteCreationStopDraft;
type StopAssignment = Pick<StopDraft, 'assignedSchoolIds' | 'studentsBySchool' | 'studentLevelsBySchool'>;

/** Keeps a stop's assignments limited to `schoolIds`, falling back to all of them when none remain. */
export function assignStopToSchools<T extends StopAssignment>(
  stop: T,
  schoolIds: string[],
  replace = false,
): T {
  const assignedSchoolIds = replace
    ? schoolIds
    : stop.assignedSchoolIds.filter((id) => schoolIds.includes(id));
  const effectiveSchoolIds = assignedSchoolIds.length ? assignedSchoolIds : schoolIds;
  return {
    ...stop,
    assignedSchoolIds: effectiveSchoolIds,
    studentsBySchool: Object.fromEntries(
      effectiveSchoolIds.map((id) => [id, stop.studentsBySchool[id] ?? null]),
    ),
    studentLevelsBySchool: Object.fromEntries(
      effectiveSchoolIds.map((id) => [id, stop.studentLevelsBySchool[id] ?? []]),
    ),
  } as T;
}

/** A stop without explicit assignments belongs to the route's only school, if there is just one. */
export function effectiveSchoolIds(assignedSchoolIds: string[], routeSchoolIds: string[]) {
  if (assignedSchoolIds.length) return assignedSchoolIds;
  return routeSchoolIds.length === 1 ? [routeSchoolIds[0]] : [];
}

export function withStudentLevelRows(
  stop: StopDraft,
  schoolId: string,
  rows: StudentLevelDraft[],
): StopDraft {
  return {
    ...stop,
    studentsBySchool: { ...stop.studentsBySchool, [schoolId]: studentLevelRowsTotal(rows) },
    studentLevelsBySchool: { ...stop.studentLevelsBySchool, [schoolId]: rows },
  };
}

/** Unchecking a school drops its level rows and total, like `assignStopToSchools` does. */
export function withSchoolAssignment(stop: StopDraft, schoolId: string, checked: boolean): StopDraft {
  const studentsBySchool = { ...stop.studentsBySchool };
  const studentLevelsBySchool = { ...stop.studentLevelsBySchool };
  if (checked) studentsBySchool[schoolId] ??= null;
  else {
    delete studentsBySchool[schoolId];
    delete studentLevelsBySchool[schoolId];
  }
  const assignedSchoolIds = checked
    ? [...new Set([...stop.assignedSchoolIds, schoolId])]
    : stop.assignedSchoolIds.filter((id) => id !== schoolId);
  return { ...stop, assignedSchoolIds, studentsBySchool, studentLevelsBySchool };
}
