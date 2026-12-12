import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation, useOutletContext, useSearchParams } from 'react-router-dom';
import HelpTour from '../../components/layout/HelpTour';
import { comunaName, getRoute, getRoutes } from '../../data/catalog';
import { readRouteCreationSession } from '../../data/routeCreationDraft';
import type { ApiRoute } from '../../types/routes';
import ConfirmDialog from './components/ConfirmDialog';
import RouteDetail, { RouteDetailLoading } from './detail/RouteDetail';
import { useSelectedRoute } from './detail/useSelectedRoute';
import { routeListGuideSteps } from './guideSteps';
import { sumStudentCategoryInputs } from './studentCounts';
import RouteList from './list/RouteList';
import styles from './RoutesPage.module.css';
import type { RouteMapOrder, RoutesPageMode } from './types';
import { useHistoricalRoutes } from './useHistoricalRoutes';
import { useRouteExport } from './useRouteExport';
import ComunaPicker from './wizard/ComunaPicker';
import CatalogSearchDialog from './wizard/CatalogSearchDialog';
import CreateStopDialog from './wizard/CreateStopDialog';
import type { StopPrefill } from './wizard/CreateStopDialog';
import ImportStopsDialog from './wizard/ImportStopsDialog';
import MethodChooser from './wizard/MethodChooser';
import RoutePreview from './wizard/RoutePreview';
import SchoolsStep from './wizard/SchoolsStep';
import SlowRouteNotice from './wizard/SlowRouteNotice';
import StopSetupCard from './wizard/StopSetupCard';
import StopsStep from './wizard/StopsStep';
import StudentsStep from './wizard/StudentsStep';
import { useRouteWizard } from './wizard/useRouteWizard';
import WizardNavigation from './wizard/WizardNavigation';
import WizardStepper from './wizard/WizardStepper';
import wizardStyles from './wizard/RouteWizard.module.css';

type LayoutContext = {
  setBreadcrumbSuffix: (suffix: string | null) => void;
  setPageTitleHelp: (help: ReactNode | null) => void;
};

export default function RoutesPage() {
  const { setBreadcrumbSuffix, setPageTitleHelp } = useOutletContext<LayoutContext>();
  const [searchParams, setSearchParams] = useSearchParams();
  const createRequested = searchParams.get('crear');
  const requestedRouteCode = searchParams.get('ruta');
  const [restoredSession] = useState(readRouteCreationSession);
  const [mode, setMode] = useState<RoutesPageMode>(restoredSession?.mode ?? 'list');
  // Clicking «Rutas» in the sidebar while already here goes back to the list; arriving keeps the restored mode.
  const navReset = (useLocation().state as { navReset?: number } | null)?.navReset;
  const [arrivalNavReset] = useState(navReset);
  useEffect(() => {
    if (navReset && navReset !== arrivalNavReset) setMode('list');
  }, [navReset, arrivalNavReset]);
  const historical = useHistoricalRoutes();
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const selected = useSelectedRoute(mode === 'detail', selectedRouteId, historical.routes);
  const [routeMapOrder, setRouteMapOrder] = useState<RouteMapOrder>('optimized');
  // List state lives here so returning from a route's detail keeps the same page and filter.
  const [routeQuery, setRouteQuery] = useState('');
  const [routeComunaFilter, setRouteComunaFilter] = useState('all');
  const [routePage, setRoutePage] = useState(1);
  const routeExport = useRouteExport();
  const wizard = useRouteWizard({
    restoredSession,
    mode,
    setMode,
    onSaved: async (route) => {
      historical.setRoutes(await getRoutes());
      selected.setRoute(route);
      selected.setError('');
      setSelectedRouteId(`db-${route.id}`);
    },
  });
  const { routeForm, calculation, search, editingRouteCode } = wizard;
  const { form, stopSetupStep } = routeForm;
  const selectedRouteCode =
    historical.routes.find((route) => `db-${route.id}` === selectedRouteId)?.code ?? 'Ruta';

  useEffect(() => {
    setBreadcrumbSuffix(
      mode === 'list'
        ? null
        : mode === 'detail'
          ? selectedRouteCode
          : editingRouteCode
            ? `Editar ${editingRouteCode}`
            : 'Nueva Ruta',
    );
    return () => setBreadcrumbSuffix(null);
  }, [mode, selectedRouteCode, editingRouteCode, setBreadcrumbSuffix]);
  useEffect(() => {
    setPageTitleHelp(
      mode === 'list' ? <HelpTour steps={routeListGuideSteps} label="Ayuda de rutas" /> : null,
    );
    return () => setPageTitleHelp(null);
  }, [mode, setPageTitleHelp]);
  useEffect(() => {
    if (createRequested !== '1') return;
    if (mode === 'list') wizard.startNewRoute();
    const next = new URLSearchParams(searchParams);
    next.delete('crear');
    setSearchParams(next, { replace: true });
  }, [createRequested, mode, searchParams, setSearchParams, wizard]);

  const openRoute = (route: ApiRoute) => {
    setRouteMapOrder('optimized');
    setSelectedRouteId(`db-${route.id}`);
    selected.setRoute(null);
    setMode('detail');
  };
  // Links from Establecimientos/Paradas open a route by code (?ruta=R-001).
  useEffect(() => {
    if (!requestedRouteCode || historical.loading) return;
    const route = historical.routes.find((item) => item.code === requestedRouteCode);
    if (route) openRoute(route);
    const next = new URLSearchParams(searchParams);
    next.delete('ruta');
    setSearchParams(next, { replace: true });
  }, [requestedRouteCode, historical.loading, historical.routes, searchParams, setSearchParams, openRoute]);
  const removeDeletedRoute = (deleted: ApiRoute) => {
    historical.setRoutes((routes) => routes.filter((route) => route.code !== deleted.code));
    selected.setRoute(null);
    setSelectedRouteId('');
    setMode('list');
  };
  const [stopPrefill, setStopPrefill] = useState<StopPrefill | null>(null);
  const [importStopsOpen, setImportStopsOpen] = useState(false);
  const detailRoute = selected.route?.id === Number(selectedRouteId.slice(3)) ? selected.route : null;
  // Mirrors backend next_route_code so the user sees the code before saving.
  const routeNumbers = historical.routes
    .map((route) => /^R-(\d+)$/.exec(route.code)?.[1])
    .filter((digits): digits is string => digits !== undefined)
    .map(Number);
  const nextRouteCode = `R-${String(Math.max(0, ...routeNumbers) + 1).padStart(3, '0')}`;
  const wizardNavigation = (
    <WizardNavigation
      editing={editingRouteCode !== null}
      busy={calculation.solving || calculation.saving}
      canDiscard={form.schools.length > 0 || form.stops.length > 0}
      onBack={wizard.leaveWizard}
      onDiscard={() => wizard.setDiscardRoutePending(true)}
    />
  );
  const stepper = (currentStep: number) => (
    <WizardStepper
      editing={editingRouteCode !== null}
      routeCode={editingRouteCode ?? nextRouteCode}
      comunaLabel={comunaName(form.comuna)}
      comunaControl={
        currentStep === 1 && editingRouteCode === null ? (
          <ComunaPicker comuna={form.comuna} onChange={routeForm.changeComuna} />
        ) : undefined
      }
      currentStep={currentStep}
    />
  );

  return (
    <main className={styles.page}>
      {mode === 'list' && (
        <RouteList
          routes={historical.routes}
          loading={historical.loading}
          error={historical.error}
          query={routeQuery}
          onQueryChange={(query) => {
            setRouteQuery(query);
            setRoutePage(1);
          }}
          comunaFilter={routeComunaFilter}
          onComunaFilterChange={(comuna) => {
            setRouteComunaFilter(comuna);
            setRoutePage(1);
          }}
          page={routePage}
          onPageChange={setRoutePage}
          hasRouteDraft={wizard.hasRouteDraft}
          onStartRoute={wizard.startNewRoute}
          onDiscardDraft={() => wizard.setDiscardRoutePending(true)}
          onOpenRoute={openRoute}
          exportingRouteCode={routeExport.exportingRouteCode}
          exportError={routeExport.exportError}
          onExportRoute={(code) => void routeExport.exportRoute(code)}
        />
      )}

      {mode === 'detail' &&
        selectedRouteId.startsWith('db-') &&
        (detailRoute ? (
          <RouteDetail
            route={detailRoute}
            routes={historical.routes}
            mapOrder={routeMapOrder}
            onMapOrderChange={setRouteMapOrder}
            onBack={() => setMode('list')}
            onEdit={wizard.startEditingRoute}
            onDeleted={removeDeletedRoute}
            exportingRouteCode={routeExport.exportingRouteCode}
            exportError={routeExport.exportError}
            onExport={(code) => void routeExport.exportRoute(code)}
            onRestored={async (code) => {
              const [route, routes] = await Promise.all([getRoute(code), getRoutes()]);
              historical.setRoutes(routes);
              selected.setRoute(route);
            }}
          />
        ) : (
          <RouteDetailLoading error={selected.error} onBack={() => setMode('list')} />
        ))}

      {mode === 'method' && (
        <MethodChooser
          onBack={() => setMode('list')}
          onCreateManually={() => {
            routeForm.showStep(1, 1);
            setMode('form');
          }}
        />
      )}

      {mode === 'form' && (
        <>
          {wizardNavigation}
          {stepper(routeForm.wizardStep === 1 ? 1 : stopSetupStep === 1 ? 2 : 3)}
          {routeForm.wizardStep === 1 ? (
            <SchoolsStep
              schools={form.schools}
              onAddSchool={(trigger) => search.open('school', trigger)}
              onRemoveSchool={routeForm.removeSchool}
              options={form}
              onOptionChange={routeForm.setOption}
              onContinue={() => routeForm.showStep(2, 1)}
            />
          ) : (
            <StopSetupCard
              stopSetupStep={stopSetupStep}
              error={routeForm.error}
              nextDisabled={
                stopSetupStep === 1 &&
                form.studentCountMode === 'total' &&
                sumStudentCategoryInputs(form.studentCategoryInputs) === null
              }
              onBack={() => routeForm.showStep(stopSetupStep === 1 ? 1 : 2, 1)}
              onNext={() => (stopSetupStep === 1 ? routeForm.showStep(2, 2) : wizard.preview())}
            >
              {stopSetupStep === 1 ? (
                <StudentsStep
                  studentCountMode={form.studentCountMode}
                  onSelectMode={routeForm.selectStudentCountMode}
                  schools={form.schools}
                  studentCategoryInputs={form.studentCategoryInputs}
                  schoolStudentCategoryInputs={form.schoolStudentCategoryInputs}
                  onInputChange={routeForm.setStudentCategoryInput}
                  onSchoolInputChange={routeForm.setSchoolStudentCategoryInput}
                />
              ) : (
                <StopsStep
                  comuna={form.comuna}
                  schools={form.schools}
                  stops={form.stops}
                  studentCountMode={form.studentCountMode}
                  activeStopId={routeForm.activeStopId}
                  onActivateStop={routeForm.setActiveStopId}
                  attemptedPreview={routeForm.attemptedPreview}
                  allStopsShared={routeForm.allStopsShared}
                  onToggleAllStopsShared={routeForm.toggleAllStopsShared}
                  onSetStopSchool={routeForm.setStopSchool}
                  onSetLevelCount={routeForm.setStudentLevelCount}
                  onMoveStop={routeForm.moveStop}
                  onDeleteStop={wizard.requestStopDelete}
                  addStopRef={wizard.stopAddTriggerRef}
                  onAddStop={(trigger) => search.open('stop', trigger)}
                  onAddCatalogStop={routeForm.addStop}
                  onCreateStop={setStopPrefill}
                  onImportStops={() => setImportStopsOpen(true)}
                />
              )}
            </StopSetupCard>
          )}
        </>
      )}

      {mode === 'preview' &&
        (calculation.draft ? (
          <>
            {wizardNavigation}
            {stepper(4)}
            <RoutePreview
              draft={calculation.draft}
              editingRouteCode={editingRouteCode}
              solution={calculation.solution}
              matrixPreview={calculation.matrixPreview}
              solving={calculation.solving}
              solverError={calculation.solverError}
              saving={calculation.saving}
              saveError={calculation.saveError}
              onSelectApproach={(candidate) => void calculation.selectApproach(candidate)}
              onBack={wizard.requestReturnToStopSetup}
              onCalculate={() => void calculation.calculate()}
              onSave={() => void wizard.saveRoute()}
            />
          </>
        ) : (
          <p className={`${wizardStyles.status} ${wizardStyles.statusRunning}`} role="status">
            Recuperando el cálculo guardado…
          </p>
        ))}

      <CatalogSearchDialog
        kind={search.kind}
        query={search.query}
        onQueryChange={search.setQuery}
        searchRef={search.searchRef}
        comuna={form.comuna}
        schools={form.schools}
        stops={form.stops}
        onSelect={wizard.selectSearchResult}
        onClose={search.close}
        onCreateStop={(name) => {
          search.close();
          setStopPrefill({ name });
        }}
      />
      <CreateStopDialog
        prefill={stopPrefill}
        comuna={form.comuna}
        onCreated={(stop, created) => {
          wizard.addCreatedStop(stop, created);
          setStopPrefill(null);
        }}
        onClose={() => setStopPrefill(null)}
      />
      <ImportStopsDialog
        open={importStopsOpen}
        comuna={form.comuna}
        studentCountMode={form.studentCountMode}
        schools={form.schools}
        onImported={wizard.addImportedStops}
        onClose={() => setImportStopsOpen(false)}
      />
      <ConfirmDialog
        open={!!wizard.stopToDelete}
        onClose={wizard.closeStopDelete}
        title="Eliminar parada"
        cancelLabel="Cancelar"
        onCancel={wizard.cancelStopDelete}
        confirmLabel="Eliminar parada"
        onConfirm={wizard.confirmStopDelete}
        destructive
      >
        ¿Eliminar la parada {wizard.stopToDelete?.name}? Esta acción no se puede deshacer.
      </ConfirmDialog>
      <ConfirmDialog
        open={routeForm.pendingComuna !== null}
        onClose={routeForm.closeComunaChange}
        title="¿Cambiar comuna?"
        cancelLabel="Cancelar"
        confirmLabel="Cambiar comuna"
        onConfirm={() => routeForm.pendingComuna && routeForm.applyComuna(routeForm.pendingComuna)}
      >
        Al cambiar la comuna se quitarán los colegios y las paradas que agregaste. ¿Quieres continuar?
      </ConfirmDialog>
      <ConfirmDialog
        open={routeForm.studentModeChangePending}
        onClose={routeForm.closeStudentModeChange}
        className={wizardStyles.studentModeDialog}
        title="¿Usar totales por nivel en la ruta?"
        cancelLabel="Seguir con detalle por parada"
        confirmLabel="Usar totales por nivel"
        onConfirm={() => routeForm.applyStudentCountMode('total')}
      >
        Dejarás de usar el detalle por parada. Todas las paradas se considerarán compartidas y el recorrido
        dejará ambos colegios para el final. Revisa los totales por nivel antes de continuar.
      </ConfirmDialog>
      <ConfirmDialog
        open={wizard.discardRoutePending}
        onClose={() => wizard.setDiscardRoutePending(false)}
        title="¿Descartar esta ruta?"
        cancelLabel="Continuar ruta"
        confirmLabel="Descartar ruta"
        onConfirm={wizard.discardRouteDraft}
        destructive
      >
        Se borrarán los colegios, paradas y condiciones de este borrador. Volverás al listado para crear otra
        ruta.
      </ConfirmDialog>
      <ConfirmDialog
        open={wizard.returnToStopsPending}
        onClose={() => wizard.setReturnToStopsPending(false)}
        title="¿Volver a las paradas?"
        cancelLabel="Seguir optimizando"
        confirmLabel="Volver a paradas"
        onConfirm={wizard.returnToStopSetup}
      >
        La optimización actual se interrumpirá. Al volver a calcular la ruta, el proceso empezará desde cero.
      </ConfirmDialog>
      <ConfirmDialog
        open={calculation.slowRouteThresholdDialogOpen}
        onClose={calculation.closeSlowRouteThresholdDialog}
        title="15 paradas en la ruta"
        confirmLabel="Entendido, continuar"
        onConfirm={calculation.closeSlowRouteThresholdDialog}
      >
        El cálculo puede tardar más desde este punto. Puedes seguir agregando paradas y continuar con la
        optimización cuando quieras.
      </ConfirmDialog>
      {calculation.slowCalculationStopCount !== null && (
        <SlowRouteNotice
          stopCount={calculation.slowCalculationStopCount}
          onDiscard={() => wizard.setDiscardRoutePending(true)}
        />
      )}
    </main>
  );
}
