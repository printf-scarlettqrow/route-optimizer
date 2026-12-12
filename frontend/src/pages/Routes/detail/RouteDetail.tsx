import { Suspense, useState } from 'react';
import { ArrowLeft, FileSpreadsheet, History, Pencil, Trash2 } from 'lucide-react';
import { comunaName } from '../../../data/catalog';
import type { ApiRoute } from '../../../types/routes';
import { RouteComparisons } from '../lazyComponents';
import styles from './RouteDetail.module.css';
import type { RouteMapOrder } from '../types';
import DeleteRouteDialog from './DeleteRouteDialog';
import RouteApproaches from './RouteApproaches';
import RouteHero from './RouteHero';
import RouteOverview from './RouteOverview';
import { routeDetailModel } from './routeDetailModel';
import RouteStudentSummary from './RouteStudentSummary';
import RouteVersionsDialog from './RouteVersionsDialog';

type DetailTab = 'map' | 'students' | 'comparison';

type Props = {
  route: ApiRoute;
  routes: ApiRoute[];
  mapOrder: RouteMapOrder;
  onMapOrderChange: (order: RouteMapOrder) => void;
  onBack: () => void;
  onEdit: (route: ApiRoute) => void;
  onDeleted: (route: ApiRoute) => void;
  exportingRouteCode: string | null;
  exportError: string;
  onExport: (code: string) => void;
  /** Reloads the route after an earlier version was put back. */
  onRestored: (code: string) => Promise<void>;
};

export default function RouteDetail({
  route,
  routes,
  mapOrder,
  onMapOrderChange,
  onBack,
  onEdit,
  onDeleted,
  exportingRouteCode,
  exportError,
  onExport,
  onRestored,
}: Props) {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [tab, setTab] = useState<DetailTab>('map');
  const model = routeDetailModel(route, mapOrder);
  const comunaLabel = comunaName(route.comuna);
  const tabs: { id: DetailTab; label: string }[] = [
    { id: 'map', label: 'Mapa e itinerario' },
    { id: 'students', label: 'Estudiantes' },
    { id: 'comparison', label: `Comparación con ${comunaLabel}` },
  ];

  return (
    <div className={styles.detail}>
      <RouteHero
        route={route}
        schoolCount={model.schoolIds.length}
        onBack={onBack}
        actions={
          <>
            <button
              type="button"
              className={styles.bandIconButton}
              aria-label={`Eliminar ruta ${route.code}`}
              title="Eliminar ruta"
              onClick={() => setDeleteDialogOpen(true)}
            >
              <Trash2 aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.bandIconButton}
              aria-label={`Versiones anteriores de ${route.code}`}
              title="Versiones anteriores"
              onClick={() => setVersionsOpen(true)}
            >
              <History aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.bandButton}
              disabled={exportingRouteCode !== null}
              onClick={() => onExport(route.code)}
              aria-label={`Exportar ruta ${route.code} a Excel`}
            >
              <FileSpreadsheet aria-hidden="true" />
              {exportingRouteCode === route.code ? 'Preparando…' : 'Excel'}
            </button>
            <button
              type="button"
              className={`${styles.bandButton} ${styles.bandPrimary}`}
              onClick={() => onEdit(route)}
            >
              <Pencil aria-hidden="true" />
              Editar recorrido
            </button>
          </>
        }
      />
      {exportError && (
        <p className={styles.exportError} role="alert">
          {exportError}
        </p>
      )}

      <div className={styles.tabs} role="tablist" aria-label={`Detalle de ${route.code}`}>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`route-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`route-panel-${item.id}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`route-panel-${tab}`}
        aria-labelledby={`route-tab-${tab}`}
        className={styles.tabPanel}
      >
        {tab === 'map' && <RouteOverview route={route} model={model} onMapOrderChange={onMapOrderChange} />}
        {tab === 'students' && (
          <RouteStudentSummary
            route={route}
            waypoints={model.waypoints}
            schoolIds={model.schoolIds}
            schoolNames={model.schoolNames}
          />
        )}
        {tab === 'comparison' &&
          (model.hasOptimalOrder ? (
            <>
              {model.schoolIds.length === 2 && <RouteApproaches route={route} />}
              <Suspense fallback={<p role="status">Preparando comparación…</p>}>
                <RouteComparisons route={route} routes={routes} comunaLabel={comunaLabel} />
              </Suspense>
            </>
          ) : (
            <p className={styles.notice} role="status">
              Esta ruta aún no tiene un orden óptimo. Al editarla, se calculará nuevamente.
            </p>
          ))}
      </div>
      <DeleteRouteDialog
        route={deleteDialogOpen ? route : null}
        onClose={() => setDeleteDialogOpen(false)}
        onDeleted={() => onDeleted(route)}
      />
      <RouteVersionsDialog
        code={route.code}
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        onRestored={() => onRestored(route.code)}
      />
    </div>
  );
}

/** Same band as the loaded page, so the layout does not jump when the route arrives. */
export function RouteDetailLoading({ error, onBack }: { error: string; onBack: () => void }) {
  return (
    <div className={styles.detail}>
      <header className={styles.band} role={error ? 'alert' : 'status'}>
        <div className={styles.identity}>
          <button type="button" className={styles.back} onClick={onBack}>
            <ArrowLeft aria-hidden="true" />
            Todas las rutas
          </button>
          <p className={styles.loadTitle}>
            {error ? 'No se pudo cargar el recorrido' : 'Cargando recorrido…'}
          </p>
          {error && <p className={styles.loadError}>{error}</p>}
        </div>
      </header>
    </div>
  );
}
