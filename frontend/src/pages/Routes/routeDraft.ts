import type {
  CreateRouteDraft,
  StudentCategoryCounts,
  StudentCategoryInputs,
  StudentLevelDraft,
} from '../../types/routes';
import { studentCategoryKeys } from '../../types/routes';
import type { RouteForm } from './routeForm';
import { effectiveSchoolIds } from './stopDraft';
import type { StopDraft } from './stopDraft';
import {
  emptyStudentCategoryCounts,
  emptyStudentCategoryInputs,
  hasRepeatedLevels,
  isStudentCountText,
  parseStudentCategoryInputs,
  sumStudentCategoryCounts,
  sumStudentLevelRows,
} from './studentCounts';

type RouteDraftResult = { draft: CreateRouteDraft; error?: never } | { draft?: never; error: string };

/** Validates the wizard form and turns it into the draft sent to the preview API. */
export function buildRouteDraft(form: RouteForm, editing: boolean): RouteDraftResult {
  const { schools, stops, studentCountMode } = form;
  const schoolIds = schools.map(({ id }) => id);
  const stopSchoolIds = (stop: StopDraft) => effectiveSchoolIds(stop.assignedSchoolIds, schoolIds);
  if (!schools.length) return { error: 'Agrega al menos un colegio antes de continuar.' };
  if (!stops.length) return { error: 'Agrega al menos una parada antes de continuar.' };
  if (stops.some((stop) => stopSchoolIds(stop).length === 0))
    return { error: 'Asigna cada parada a por lo menos un colegio.' };

  const byStop = studentCountMode === 'by_stop' ? byStopLevelTotals(stops, schoolIds, editing) : undefined;
  if (byStop === null)
    return {
      error:
        'Completa el nivel y la cantidad de estudiantes para cada colegio. No repitas niveles dentro de una parada.',
    };

  let studentCategories: StudentCategoryCounts;
  const schoolStudentCategories: Record<string, StudentCategoryCounts> = {};
  if (studentCountMode === 'total' && schools.length === 2) {
    studentCategories = emptyStudentCategoryCounts();
    for (const school of schools) {
      const categories = parseStudentCategoryInputs(
        form.schoolStudentCategoryInputs[school.id] ?? emptyStudentCategoryInputs,
      );
      if (!categories)
        return { error: `Ingresa cantidades enteras iguales o mayores que cero para ${school.name}.` };
      schoolStudentCategories[school.id] = categories;
      for (const key of studentCategoryKeys) studentCategories[key] += categories[key];
    }
  } else if (studentCountMode === 'total' || byStop?.hasUnclassified) {
    const categories = parseStudentCategoryInputs(form.studentCategoryInputs);
    if (!categories)
      return { error: 'Ingresa cantidades enteras iguales o mayores que cero para los cuatro niveles.' };
    studentCategories = categories;
  } else studentCategories = byStop!.totals;

  return {
    draft: {
      comuna: form.comuna,
      schools: schools.map(({ id, paradaId, name, coordinate }) => ({
        schoolId: id,
        paradaId,
        name,
        coordinate,
      })),
      stops: stops.map((stop) => ({
        stopId: stop.id,
        name: stop.name,
        coordinate: stop.coordinate,
        assignedSchoolIds: stopSchoolIds(stop),
        studentsBySchool: { ...stop.studentsBySchool },
        studentLevelsBySchool: Object.fromEntries(
          Object.entries(stop.studentLevelsBySchool).map(([schoolId, rows]) => [
            schoolId,
            rows.map((row) => ({ ...row })),
          ]),
        ),
      })),
      studentCountMode,
      totalStudents: studentCountMode === 'total' ? sumStudentCategoryCounts(studentCategories) : null,
      studentCategories,
      permiteDosVueltas: form.permiteDosVueltas,
      requiereAuxiliar: form.requiereAuxiliar,
      schoolStudentCategories: Object.keys(schoolStudentCategories).length
        ? schoolStudentCategories
        : undefined,
      allowSchoolPickups: form.allowSchoolPickups,
    },
  };
}

/**
 * Sums the level rows of every stop–school assignment, or returns null when any is incomplete.
 * A single historical row without level is accepted only while editing a saved route.
 */
function byStopLevelTotals(stops: StopDraft[], schoolIds: string[], allowUnclassified: boolean) {
  const totals = emptyStudentCategoryCounts();
  let hasUnclassified = false;
  const isIncomplete = (rows: StudentLevelDraft[], total: number | null | undefined) => {
    if (!rows.length) return total !== 0;
    if (!rows.every((row) => isStudentCountText(row.count))) return true;
    if (rows.some((row) => row.level === 'unclassified')) {
      if (!allowUnclassified || rows.length !== 1) return true;
      hasUnclassified = true;
    } else if (rows.some((row) => !row.level) || hasRepeatedLevels(rows)) return true;
    if (sumStudentLevelRows(rows) !== total) return true;
    for (const row of rows)
      if (row.level && row.level !== 'unclassified') totals[row.level] += Number(row.count);
    return false;
  };
  const incomplete = stops.some((stop) =>
    effectiveSchoolIds(stop.assignedSchoolIds, schoolIds).some((schoolId) =>
      isIncomplete(stop.studentLevelsBySchool[schoolId] ?? [], stop.studentsBySchool[schoolId]),
    ),
  );
  return incomplete ? null : { totals, hasUnclassified };
}

/**
 * Route-level inputs equivalent to complete per-stop level rows, used when switching back to totals.
 * Returns null when there are no details or any assignment is incomplete.
 */
export function stopLevelTotalsAsInputs(
  stops: StopDraft[],
  schoolIds: string[],
): StudentCategoryInputs | null {
  const totals = emptyStudentCategoryCounts();
  let hasDetails = false;
  for (const stop of stops) {
    for (const schoolId of effectiveSchoolIds(stop.assignedSchoolIds, schoolIds)) {
      const rows = stop.studentLevelsBySchool[schoolId] ?? [];
      const count = stop.studentsBySchool[schoolId];
      if (!rows.length) {
        if (count !== 0) return null;
        continue;
      }
      hasDetails = true;
      if (
        rows.some((row) => !row.level || row.level === 'unclassified' || !isStudentCountText(row.count)) ||
        hasRepeatedLevels(rows) ||
        sumStudentLevelRows(rows) !== count
      )
        return null;
      for (const row of rows) totals[row.level as keyof StudentCategoryCounts] += Number(row.count);
    }
  }
  if (!hasDetails) return null;
  return Object.fromEntries(
    studentCategoryKeys.map((key) => [key, String(totals[key])]),
  ) as StudentCategoryInputs;
}

const draftStopSchoolIds = (draft: CreateRouteDraft, stop: CreateRouteDraft['stops'][number]) =>
  effectiveSchoolIds(
    stop.assignedSchoolIds,
    draft.schools.map(({ schoolId }) => schoolId),
  );

export const hasUnknownStudentCounts = (draft: CreateRouteDraft) =>
  draft.studentCountMode === 'by_stop' &&
  draft.stops.some((stop) => {
    const schoolIds = draftStopSchoolIds(draft, stop);
    return !schoolIds.length || schoolIds.some((schoolId) => stop.studentsBySchool[schoolId] == null);
  });

export function draftTotalStudents(draft: CreateRouteDraft) {
  if (draft.studentCountMode === 'total') return draft.totalStudents;
  if (hasUnknownStudentCounts(draft)) return null;
  return draft.stops.reduce(
    (total, stop) =>
      total +
      draftStopSchoolIds(draft, stop).reduce(
        (sum, schoolId) => sum + (stop.studentsBySchool[schoolId] ?? 0),
        0,
      ),
    0,
  );
}
