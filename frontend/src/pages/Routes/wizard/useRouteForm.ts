import { useState } from 'react';
import type { RouteCreationSession } from '../../../data/routeCreationDraft';
import type { ComunaCode } from '../../../types/dashboard';
import { studentCategoryKeys } from '../../../types/routes';
import type {
  SchoolCatalogRecord,
  StopCatalogRecord,
  StudentCategory,
  StudentCountMode,
  StudentLevelDraft,
} from '../../../types/routes';
import { routeFormFromSession, wizardPositionFromSession } from '../routeForm';
import type { RouteForm, WizardPosition } from '../routeForm';
import { stopLevelTotalsAsInputs } from '../routeDraft';
import { assignStopToSchools, withSchoolAssignment, withStudentLevelRows } from '../stopDraft';
import type { StopDraft } from '../stopDraft';
import { emptyStudentCategoryInputs } from '../studentCounts';

/**
 * Wizard form fields, step position and validation feedback.
 * `onEdit` runs after every change that makes a calculated route stale.
 */
export function useRouteForm(initialSession: RouteCreationSession, onEdit: () => void) {
  const [initialPosition] = useState(() => wizardPositionFromSession(initialSession));
  const [form, setForm] = useState(() => routeFormFromSession(initialSession));
  const [wizardStep, setWizardStep] = useState(initialPosition.wizardStep);
  const [stopSetupStep, setStopSetupStep] = useState(initialPosition.stopSetupStep);
  const [activeStopId, setActiveStopId] = useState(initialPosition.activeStopId);
  const [error, setError] = useState('');
  const [attemptedPreview, setAttemptedPreview] = useState(false);
  const [pendingComuna, setPendingComuna] = useState<ComunaCode | null>(null);
  const [studentModeChangePending, setStudentModeChangePending] = useState(false);
  const schoolIds = form.schools.map(({ id }) => id);

  const markEdited = () => {
    setError('');
    onEdit();
  };
  const updateStops = (change: (stops: StopDraft[]) => StopDraft[]) =>
    setForm((current) => ({ ...current, stops: change(current.stops) }));
  const updateStop = (stopId: string, change: (stop: StopDraft) => StopDraft) =>
    updateStops((stops) => stops.map((stop) => (stop.id === stopId ? change(stop) : stop)));

  const load = (nextForm: RouteForm, position: WizardPosition) => {
    setForm(nextForm);
    setWizardStep(position.wizardStep);
    setStopSetupStep(position.stopSetupStep);
    setActiveStopId(position.activeStopId);
    setError('');
    setAttemptedPreview(false);
  };
  const showStep = (nextWizardStep: 1 | 2, nextStopSetupStep: 1 | 2) => {
    setError('');
    setAttemptedPreview(false);
    setWizardStep(nextWizardStep);
    setStopSetupStep(nextStopSetupStep);
  };

  const setOption = (option: 'permiteDosVueltas' | 'requiereAuxiliar', value: boolean) =>
    setForm((current) => ({ ...current, [option]: value }));
  const setStudentCategoryInput = (key: StudentCategory, value: string) => {
    setForm((current) => ({
      ...current,
      studentCategoryInputs: { ...current.studentCategoryInputs, [key]: value },
    }));
    setError('');
  };
  const setSchoolStudentCategoryInput = (schoolId: string, key: StudentCategory, value: string) => {
    setForm((current) => ({
      ...current,
      schoolStudentCategoryInputs: {
        ...current.schoolStudentCategoryInputs,
        [schoolId]: {
          ...(current.schoolStudentCategoryInputs[schoolId] ?? emptyStudentCategoryInputs),
          [key]: value,
        },
      },
    }));
    setError('');
  };

  const addSchool = (school: SchoolCatalogRecord) => {
    if (form.schools.length >= 2 || schoolIds.includes(school.id)) return;
    const assignedSchoolIds = [...schoolIds, school.id];
    setForm((current) => ({
      ...current,
      schools: [...current.schools, school],
      stops: current.stops.map((stop) => assignStopToSchools(stop, assignedSchoolIds, true)),
    }));
    markEdited();
  };
  const removeSchool = (school: SchoolCatalogRecord) => {
    const remainingSchools = form.schools.filter((item) => item.id !== school.id);
    const remainingIds = remainingSchools.map(({ id }) => id);
    setForm((current) => ({
      ...current,
      schools: remainingSchools,
      schoolStudentCategoryInputs: Object.fromEntries(
        Object.entries(current.schoolStudentCategoryInputs).filter(([id]) => remainingIds.includes(id)),
      ),
      stops: current.stops.map((stop) => assignStopToSchools(stop, remainingIds, remainingIds.length === 1)),
    }));
    markEdited();
  };
  const addStop = (stop: StopCatalogRecord) => {
    if (form.stops.some((selected) => selected.id === stop.id)) return;
    const newStop = { ...stop, assignedSchoolIds: [], studentsBySchool: {}, studentLevelsBySchool: {} };
    updateStops((stops) => [...stops, assignStopToSchools(newStop, schoolIds, true)]);
    setActiveStopId(stop.id);
    markEdited();
  };
  /** Appends stops read from Excel, skipping those already in the route; returns how many were added. */
  const addImportedStops = (stops: StopDraft[]) => {
    const known = new Set(form.stops.map((stop) => stop.id));
    const fresh = stops.filter((stop) => !known.has(stop.id));
    if (!fresh.length) return 0;
    updateStops((current) => [...current, ...fresh]);
    setActiveStopId(fresh[fresh.length - 1].id);
    markEdited();
    return fresh.length;
  };
  const deleteStop = (stop: StopDraft) => {
    const remainingStops = form.stops.filter((item) => item.id !== stop.id);
    updateStops(() => remainingStops);
    setActiveStopId((current) =>
      current === stop.id ? (remainingStops[remainingStops.length - 1]?.id ?? null) : current,
    );
    markEdited();
  };
  const setStopSchool = (stop: StopDraft, school: SchoolCatalogRecord, checked: boolean) => {
    updateStop(stop.id, (item) => withSchoolAssignment(item, school.id, checked));
    markEdited();
  };
  const allStopsShared =
    form.schools.length === 2 &&
    form.stops.length > 0 &&
    form.stops.every((stop) => schoolIds.every((id) => stop.assignedSchoolIds.includes(id)));
  const toggleAllStopsShared = () => {
    const assignedSchoolIds = allStopsShared ? [] : schoolIds;
    updateStops((stops) => stops.map((stop) => assignStopToSchools(stop, assignedSchoolIds, true)));
    markEdited();
  };

  /** The stop list order is the entered order the optimizer is compared against. */
  const moveStop = (stopId: string, offset: -1 | 1) => {
    updateStops((stops) => {
      const index = stops.findIndex((stop) => stop.id === stopId);
      const target = index + offset;
      if (index < 0 || target < 0 || target >= stops.length) return stops;
      const next = [...stops];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setActiveStopId(stopId);
    markEdited();
  };
  /** One count per level; blank levels are dropped, and a historical unleveled row stays until a level is typed. */
  const setStudentLevelCount = (stopId: string, schoolId: string, level: StudentCategory, count: string) => {
    updateStop(stopId, (stop) => {
      const rows = stop.studentLevelsBySchool[schoolId] ?? [];
      const counts: Partial<Record<StudentCategory, string>> = Object.fromEntries(
        rows.flatMap((row) => (row.level && row.level !== 'unclassified' ? [[row.level, row.count]] : [])),
      );
      counts[level] = count;
      const levelRows: StudentLevelDraft[] = studentCategoryKeys
        .filter((key) => (counts[key] ?? '').trim() !== '')
        .map((key) => ({ level: key, count: counts[key] ?? '' }));
      const unclassified = rows.filter((row) => row.level === 'unclassified');
      return withStudentLevelRows(stop, schoolId, levelRows.length ? levelRows : unclassified);
    });
    markEdited();
  };

  const applyComuna = (comuna: ComunaCode) => {
    setForm((current) => ({ ...current, comuna, schools: [], stops: [] }));
    setStopSetupStep(1);
    setActiveStopId(null);
    setAttemptedPreview(false);
    markEdited();
    setPendingComuna(null);
  };
  const changeComuna = (comuna: ComunaCode) => {
    if (comuna === form.comuna) return;
    if (form.schools.length || form.stops.length) setPendingComuna(comuna);
    else applyComuna(comuna);
  };

  /** Switching back to totals keeps the per-stop counts as route totals when they are complete. */
  const applyStudentCountMode = (studentCountMode: StudentCountMode) => {
    const totals =
      form.studentCountMode === 'by_stop' && studentCountMode === 'total'
        ? stopLevelTotalsAsInputs(form.stops, schoolIds)
        : null;
    setForm((current) => ({
      ...current,
      studentCountMode,
      studentCategoryInputs: totals ?? current.studentCategoryInputs,
      schoolStudentCategoryInputs: studentCountMode === 'by_stop' ? {} : current.schoolStudentCategoryInputs,
    }));
    setStudentModeChangePending(false);
    markEdited();
  };
  const selectStudentCountMode = (studentCountMode: StudentCountMode) => {
    if (studentCountMode === form.studentCountMode) return;
    if (form.studentCountMode === 'by_stop' && studentCountMode === 'total') {
      setError('');
      setStudentModeChangePending(true);
      return;
    }
    applyStudentCountMode(studentCountMode);
  };

  return {
    form,
    wizardStep,
    setWizardStep,
    stopSetupStep,
    activeStopId,
    setActiveStopId,
    error,
    setError,
    attemptedPreview,
    setAttemptedPreview,
    pendingComuna,
    closeComunaChange: () => setPendingComuna(null),
    studentModeChangePending,
    closeStudentModeChange: () => setStudentModeChangePending(false),
    load,
    showStep,
    setOption,
    setStudentCategoryInput,
    setSchoolStudentCategoryInput,
    addSchool,
    removeSchool,
    addStop,
    addImportedStops,
    deleteStop,
    setStopSchool,
    allStopsShared,
    toggleAllStopsShared,
    moveStop,
    setStudentLevelCount,
    changeComuna,
    applyComuna,
    selectStudentCountMode,
    applyStudentCountMode,
  };
}
