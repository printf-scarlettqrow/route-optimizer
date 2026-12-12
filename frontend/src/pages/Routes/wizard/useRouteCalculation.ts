import { useEffect, useRef, useState } from 'react';
import {
  cancelRoutePreview,
  getRouteGeometry,
  previewRoute,
  saveRoute,
  updateRoute,
} from '../../../data/routes';
import type {
  ApiRoute,
  CreateRouteDraft,
  RouteApproachResult,
  RoutePreviewResponse,
  RouteSolution,
} from '../../../types/routes';
import { SLOW_ROUTE_STOP_THRESHOLD, shouldWarnForSlowRoute } from '../slowRouteWarning';

const withRoadGeometry = async (solution: RouteSolution): Promise<RouteSolution> => ({
  ...solution,
  geometry: await getRouteGeometry(solution.orderedVisits).catch(() => []),
});

const withSelectedApproach = (
  preview: RoutePreviewResponse,
  candidate: RouteApproachResult,
  solution: RouteSolution | null,
): RoutePreviewResponse => ({
  ...preview,
  matrixInputHash: candidate.fingerprint,
  enfoque: candidate.enfoque,
  selectedApproach: candidate.id,
  solution,
});

/** Restores the approach chosen before a reload, if it still has a valid solution. */
async function withPreferredApproach(result: RoutePreviewResponse, preferredApproachId: string | null) {
  const preferred = preferredApproachId
    ? result.approaches.find((candidate) => candidate.id === preferredApproachId && candidate.solution)
    : undefined;
  if (!preferred?.solution) return result;
  return withSelectedApproach(result, preferred, await withRoadGeometry(preferred.solution));
}

/** Preview calculation, approach selection and saving of the wizard's route draft. */
export function useRouteCalculation(editingRouteCode: string | null, stopCount: number) {
  const [draft, setDraft] = useState<CreateRouteDraft | null>(null);
  const [solution, setSolution] = useState<RouteSolution | null>(null);
  const [matrixPreview, setMatrixPreview] = useState<RoutePreviewResponse | null>(null);
  const [solving, setSolving] = useState(false);
  const [solverError, setSolverError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [slowCalculationStopCount, setSlowCalculationStopCount] = useState<number | null>(null);
  const [slowRouteThresholdDialogOpen, setSlowRouteThresholdDialogOpen] = useState(false);
  const calculationGenerationRef = useRef(0);
  const slowRouteWarningSeenRef = useRef(false);
  const activeCalculationIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (stopCount < SLOW_ROUTE_STOP_THRESHOLD) {
      slowRouteWarningSeenRef.current = false;
      return;
    }
    if (slowRouteWarningSeenRef.current) return;
    slowRouteWarningSeenRef.current = true;
    setSlowRouteThresholdDialogOpen(true);
  }, [stopCount]);

  const invalidate = () => {
    setSolution(null);
    setMatrixPreview(null);
    setSaveError('');
  };
  const reset = (nextDraft: CreateRouteDraft | null = null) => {
    setDraft(nextDraft);
    setSolution(null);
    setMatrixPreview(null);
    setSaveError('');
    setSolverError('');
  };
  const stopCalculation = () => {
    calculationGenerationRef.current += 1;
    const calculationId = activeCalculationIdRef.current;
    activeCalculationIdRef.current = null;
    if (calculationId) void cancelRoutePreview(calculationId).catch(() => {});
    setSolving(false);
    setSlowCalculationStopCount(null);
  };
  const discard = () => {
    stopCalculation();
    setDraft(null);
  };
  const interrupt = () => {
    if (solving) {
      stopCalculation();
      setSolution(null);
      setMatrixPreview(null);
      setSolverError('');
    }
    setSaveError('');
  };

  const calculate = async (routeDraft = draft, preferredApproachId: string | null = null) => {
    if (!routeDraft) return;
    if (shouldWarnForSlowRoute(routeDraft.stops.length, slowRouteWarningSeenRef.current)) return;
    const calculationGeneration = ++calculationGenerationRef.current;
    const calculationId = crypto.randomUUID();
    activeCalculationIdRef.current = calculationId;
    if (routeDraft.stops.length >= SLOW_ROUTE_STOP_THRESHOLD)
      setSlowCalculationStopCount(routeDraft.stops.length);
    setSolving(true);
    setSolverError('');
    setSaveError('');
    try {
      const result = await previewRoute(routeDraft, editingRouteCode ?? undefined, calculationId);
      if (calculationGeneration !== calculationGenerationRef.current) return;
      const restoredResult = await withPreferredApproach(result, preferredApproachId);
      if (calculationGeneration !== calculationGenerationRef.current) return;
      setSolution(restoredResult.solution);
      setMatrixPreview(restoredResult);
      setSolverError(
        restoredResult.solution
          ? ''
          : 'Ningún enfoque encontró una ruta válida. Revisa las asignaciones de colegios.',
      );
    } catch (cause) {
      if (calculationGeneration !== calculationGenerationRef.current) return;
      setSolverError(cause instanceof Error ? cause.message : 'No se pudo calcular la ruta.');
      setSolution(null);
      setMatrixPreview(null);
    } finally {
      if (calculationId === activeCalculationIdRef.current) activeCalculationIdRef.current = null;
      if (calculationGeneration === calculationGenerationRef.current) {
        setSolving(false);
        setSlowCalculationStopCount(null);
      }
    }
  };

  const selectApproach = async (candidate: RouteApproachResult) => {
    if (!matrixPreview) return;
    setSolving(true);
    const selectedSolution = candidate.solution ? await withRoadGeometry(candidate.solution) : null;
    setSolution(selectedSolution);
    setMatrixPreview(withSelectedApproach(matrixPreview, candidate, selectedSolution));
    setSolverError(
      candidate.solution ? '' : (candidate.error ?? 'Este enfoque no encontró una ruta válida.'),
    );
    setSaveError('');
    setSolving(false);
  };

  const save = async (onSaved: (route: ApiRoute) => Promise<void>) => {
    if (!draft || !solution || !matrixPreview?.matrixInputHash || saving) return;
    setSaving(true);
    setSaveError('');
    try {
      await onSaved(
        editingRouteCode
          ? await updateRoute(editingRouteCode, draft, matrixPreview)
          : await saveRoute(draft, matrixPreview),
      );
    } catch (cause) {
      setSaveError(
        cause instanceof Error ? cause.message : 'No se pudo guardar la ruta. Puedes intentarlo de nuevo.',
      );
    } finally {
      setSaving(false);
    }
  };

  return {
    draft,
    solution,
    matrixPreview,
    solving,
    solverError,
    saving,
    saveError,
    slowCalculationStopCount,
    slowRouteThresholdDialogOpen,
    closeSlowRouteThresholdDialog: () => setSlowRouteThresholdDialogOpen(false),
    invalidate,
    reset,
    discard,
    interrupt,
    calculate,
    selectApproach,
    save,
  };
}
