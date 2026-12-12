import { useEffect, useRef, useState } from 'react';
import { readRouteCreationSession } from '../../../data/routeCreationDraft';
import type { RouteCreationSession } from '../../../data/routeCreationDraft';
import type { ApiRoute, SchoolCatalogRecord, StopCatalogRecord } from '../../../types/routes';
import { buildRouteDraft } from '../routeDraft';
import {
  newRouteCreationSession,
  routeFormFromRoute,
  routeFormFromSession,
  wizardPositionFromSession,
} from '../routeForm';
import type { StopDraft } from '../stopDraft';
import type { RoutesPageMode } from '../types';
import { useCatalogSearch } from './useCatalogSearch';
import { useRouteCalculation } from './useRouteCalculation';
import { useRouteDraftPersistence } from './useRouteDraftPersistence';
import { useRouteForm } from './useRouteForm';
import { useCreatedStops } from './useCreatedStops';

type Options = {
  restoredSession: RouteCreationSession | null;
  mode: RoutesPageMode;
  setMode: (mode: RoutesPageMode) => void;
  onSaved: (route: ApiRoute) => Promise<void>;
};

/** State and actions of the route creation/edit wizard; it outlives the wizard screens. */
export function useRouteWizard({ restoredSession, mode, setMode, onSaved }: Options) {
  const [initialSession] = useState(() => restoredSession ?? newRouteCreationSession());
  const [editingRouteCode, setEditingRouteCode] = useState<string | null>(null);
  const [resumePreviewPending, setResumePreviewPending] = useState(restoredSession?.mode === 'preview');
  const [resumeApproachId, setResumeApproachId] = useState(restoredSession?.selectedApproach ?? null);
  const [stopToDelete, setStopToDelete] = useState<StopDraft | null>(null);
  const [discardRoutePending, setDiscardRoutePending] = useState(false);
  const [returnToStopsPending, setReturnToStopsPending] = useState(false);
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const stopAddTriggerRef = useRef<HTMLButtonElement>(null);
  const createdStops = useCreatedStops();

  // Edits make the calculated route stale; `calculation` is declared below because it needs the stop count.
  const routeForm = useRouteForm(initialSession, () => calculation.invalidate());
  const { form } = routeForm;
  const calculation = useRouteCalculation(editingRouteCode, form.stops.length);
  const persistence = useRouteDraftPersistence({
    restoredSession,
    mode,
    editingRouteCode,
    form,
    wizardStep: routeForm.wizardStep,
    stopSetupStep: routeForm.stopSetupStep,
    selectedApproach: calculation.matrixPreview?.selectedApproach ?? resumeApproachId,
  });
  const search = useCatalogSearch();

  useEffect(() => {
    if (!stopToDelete && deleteTriggerRef.current) {
      if (deleteTriggerRef.current.isConnected) deleteTriggerRef.current.focus();
      else stopAddTriggerRef.current?.focus();
      deleteTriggerRef.current = null;
    }
  }, [stopToDelete]);

  const restore = (session: RouteCreationSession) => {
    persistence.startDraft(session.mode);
    setResumePreviewPending(session.mode === 'preview');
    setResumeApproachId(session.selectedApproach ?? null);
    setEditingRouteCode(null);
    routeForm.load(routeFormFromSession(session), wizardPositionFromSession(session));
    calculation.reset();
    search.reset();
    setMode(session.mode);
  };
  const startNewRoute = () => restore(readRouteCreationSession() ?? newRouteCreationSession());
  const startEditingRoute = (route: ApiRoute) => {
    setEditingRouteCode(route.code);
    routeForm.load(routeFormFromRoute(route), { wizardStep: 1, stopSetupStep: 1, activeStopId: null });
    calculation.reset();
    search.reset();
    setMode('form');
  };
  const cancelRouteEditing = () => {
    createdStops.discardAll();
    setEditingRouteCode(null);
    setMode('detail');
  };
  const discardRouteDraft = () => {
    calculation.discard();
    persistence.clearDraft();
    createdStops.discardAll();
    setDiscardRoutePending(false);
    setMode('list');
  };
  const returnToStopSetup = () => {
    calculation.interrupt();
    setReturnToStopsPending(false);
    setMode('form');
    routeForm.setWizardStep(2);
  };

  /** Validates the form and opens the route step; edits and resumed drafts calculate right away. */
  const preview = (resumePreview = false) => {
    routeForm.setAttemptedPreview(true);
    const result = buildRouteDraft(form, Boolean(editingRouteCode));
    if (result.error !== undefined) {
      routeForm.setError(result.error);
      if (resumePreview) setMode('form');
      return;
    }
    routeForm.setError('');
    calculation.reset(result.draft);
    setMode('preview');
    void calculation.calculate(result.draft, resumePreview ? resumeApproachId : null);
  };
  useEffect(() => {
    if (!resumePreviewPending) return;
    setResumePreviewPending(false);
    preview(true);
  }, [resumePreviewPending, preview]);

  return {
    editingRouteCode,
    hasRouteDraft: persistence.hasRouteDraft,
    routeForm,
    calculation,
    search,
    stopAddTriggerRef,
    stopToDelete,
    discardRoutePending,
    setDiscardRoutePending,
    returnToStopsPending,
    setReturnToStopsPending,
    startNewRoute,
    startEditingRoute,
    discardRouteDraft,
    returnToStopSetup,
    preview,
    leaveWizard: () => (editingRouteCode ? cancelRouteEditing() : setMode('list')),
    requestReturnToStopSetup: () =>
      calculation.solving ? setReturnToStopsPending(true) : returnToStopSetup(),
    saveRoute: () =>
      calculation.save(async (route) => {
        if (!editingRouteCode) persistence.clearDraft();
        createdStops.keepAll();
        await onSaved(route);
        setEditingRouteCode(null);
        setMode('detail');
      }),
    selectSearchResult: (item: SchoolCatalogRecord | StopCatalogRecord) => {
      if (search.kind === 'school') routeForm.addSchool(item as SchoolCatalogRecord);
      else if (search.kind === 'stop') routeForm.addStop(item as StopCatalogRecord);
      routeForm.setError('');
      search.close();
    },
    /** Adds a stop created from the wizard and remembers it, so abandoning the route removes it. */
    addCreatedStop: (stop: StopCatalogRecord, created: boolean) => {
      if (created) createdStops.track([stop.id]);
      routeForm.addStop(stop);
    },
    /** Adds stops read from Excel; the ones new to the catalog are tracked like hand-made ones. */
    addImportedStops: (stops: StopDraft[], createdIds: string[]) => {
      createdStops.track(createdIds);
      return routeForm.addImportedStops(stops);
    },
    requestStopDelete: (stop: StopDraft, trigger: HTMLButtonElement) => {
      deleteTriggerRef.current = trigger;
      setStopToDelete(stop);
    },
    closeStopDelete: () => setStopToDelete(null),
    cancelStopDelete: () => {
      if (deleteTriggerRef.current) {
        deleteTriggerRef.current.focus();
        deleteTriggerRef.current = null;
      }
    },
    confirmStopDelete: () => {
      if (!stopToDelete) return;
      routeForm.deleteStop(stopToDelete);
      createdStops.release(stopToDelete.id);
      setStopToDelete(null);
    },
  };
}
