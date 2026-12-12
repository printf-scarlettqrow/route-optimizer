import { useEffect, useState } from 'react';
import { clearRouteCreationSession, storeRouteCreationSession } from '../../../data/routeCreationDraft';
import type { RouteCreationSession } from '../../../data/routeCreationDraft';
import type { RouteForm } from '../routeForm';
import type { RoutesPageMode } from '../types';

type WizardMode = RouteCreationSession['mode'];

const isWizardMode = (mode: RoutesPageMode): mode is WizardMode =>
  mode === 'method' || mode === 'form' || mode === 'preview';

type Options = {
  restoredSession: RouteCreationSession | null;
  mode: RoutesPageMode;
  editingRouteCode: string | null;
  form: RouteForm;
  wizardStep: 1 | 2;
  stopSetupStep: 1 | 2;
  selectedApproach: string | null;
};

/** Saves the new-route draft in this browser so it can be resumed after leaving the wizard. */
export function useRouteDraftPersistence({
  restoredSession,
  mode,
  editingRouteCode,
  form,
  wizardStep,
  stopSetupStep,
  selectedApproach,
}: Options) {
  const [hasRouteDraft, setHasRouteDraft] = useState(Boolean(restoredSession));
  const [draftResumeMode, setDraftResumeMode] = useState<WizardMode>(restoredSession?.mode ?? 'method');

  useEffect(() => {
    if (isWizardMode(mode)) setDraftResumeMode(mode);
  }, [mode]);
  useEffect(() => {
    if (!hasRouteDraft || editingRouteCode || mode === 'detail') return;
    try {
      storeRouteCreationSession({
        version: 1,
        mode: isWizardMode(mode) ? mode : draftResumeMode,
        wizardStep: mode === 'preview' ? 2 : wizardStep,
        stopSetupStep,
        selectedApproach,
        ...form,
      });
    } catch {}
  }, [
    hasRouteDraft,
    editingRouteCode,
    mode,
    draftResumeMode,
    wizardStep,
    stopSetupStep,
    selectedApproach,
    form,
  ]);

  return {
    hasRouteDraft,
    startDraft: (resumeMode: WizardMode) => {
      setHasRouteDraft(true);
      setDraftResumeMode(resumeMode);
    },
    clearDraft: () => {
      clearRouteCreationSession();
      setHasRouteDraft(false);
    },
  };
}
