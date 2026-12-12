import { useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  MapPin,
  Plus,
  School,
  Search,
  Users,
} from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { comunaName, getCommunes } from '../../../data/catalog';
import type { ApiRoute } from '../../../types/routes';
import ErrorNotice from '../components/ErrorNotice';
import { pageItems } from '../pagination';
import DraftNotice from './DraftNotice';
import styles from './RouteList.module.css';

// Four rows of four: the whole page, pager included, fits a 900px-tall window.
const pageSize = 16;

type Props = {
  routes: ApiRoute[];
  loading: boolean;
  error: string;
  query: string;
  onQueryChange: (query: string) => void;
  comunaFilter: string;
  onComunaFilterChange: (comuna: string) => void;
  page: number;
  onPageChange: (page: number) => void;
  hasRouteDraft: boolean;
  onStartRoute: () => void;
  onDiscardDraft: () => void;
  onOpenRoute: (route: ApiRoute) => void;
  exportingRouteCode: string | null;
  exportError: string;
  onExportRoute: (code: string) => void;
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function RouteCard({
  route,
  exporting,
  exportDisabled,
  onOpen,
  onExport,
}: {
  route: ApiRoute;
  exporting: boolean;
  exportDisabled: boolean;
  onOpen: () => void;
  onExport: () => void;
}) {
  // Schools close the stop list, so the first of the trailing names is the route's destination.
  const school = route.schoolCount
    ? route.waypointNames[route.waypointNames.length - route.schoolCount]?.split(',')[0]
    : undefined;

  return (
    <article className={styles.card}>
      {/* The code's button stretches over the whole card, so the card opens on any click. */}
      <h3>
        <button type="button" className={styles.cardOpen} onClick={onOpen}>
          {route.code}
        </button>
      </h3>
      {school && (
        <p className={styles.cardSchool} title={school}>
          <School aria-hidden="true" />
          <span>
            {school}
            {route.schoolCount > 1 && <span className={styles.more}> +{route.schoolCount - 1}</span>}
          </span>
        </p>
      )}
      <p className={styles.cardMeta}>
        <span>
          <MapPin aria-hidden="true" />
          {plural(route.nonSchoolStopCount, 'parada', 'paradas')}
        </span>
        {route.totalStudents != null && (
          <span>
            <Users aria-hidden="true" />
            {plural(route.totalStudents, 'estudiante', 'estudiantes')}
          </span>
        )}
      </p>
      <button
        type="button"
        className={styles.exportButton}
        aria-label={`Exportar ruta ${route.code} a Excel`}
        title={exporting ? 'Preparando Excel…' : 'Exportar a Excel'}
        disabled={exportDisabled}
        onClick={onExport}
      >
        <FileSpreadsheet aria-hidden="true" />
      </button>
    </article>
  );
}

export default function RouteList({
  routes,
  loading,
  error,
  query,
  onQueryChange,
  comunaFilter,
  onComunaFilterChange,
  page,
  onPageChange,
  hasRouteDraft,
  onStartRoute,
  onDiscardDraft,
  onOpenRoute,
  exportingRouteCode,
  exportError,
  onExportRoute,
}: Props) {
  const searchedRoutes = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('es-CL');
    return routes
      .filter((route) =>
        `${route.code} ${comunaName(route.comuna)} ${route.waypointNames.join(' ')}`
          .toLocaleLowerCase('es-CL')
          .includes(normalizedQuery),
      )
      .sort((a, b) => a.code.localeCompare(b.code, 'es-CL', { numeric: true }));
  }, [routes, query]);
  const visibleRoutes = searchedRoutes.filter(
    (route) => comunaFilter === 'all' || route.comuna === comunaFilter,
  );

  const pageCount = Math.max(1, Math.ceil(visibleRoutes.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const firstIndex = (currentPage - 1) * pageSize;
  const pageRoutes = visibleRoutes.slice(firstIndex, firstIndex + pageSize);
  const communeTabs = [
    { code: 'all', name: 'Todas', count: searchedRoutes.length },
    ...getCommunes().map(([code, name]) => ({
      code,
      name,
      count: searchedRoutes.filter((route) => route.comuna === code).length,
    })),
  ];
  const showCatalog = !loading && !error && routes.length > 0;
  const createButton = (
    <Button id="route-create-button" onClick={onStartRoute}>
      <Plus data-icon="inline-start" />
      Crear ruta
    </Button>
  );

  return (
    <>
      {(loading || error) && <div className={styles.toolbarEnd}>{createButton}</div>}
      {hasRouteDraft && <DraftNotice onContinue={onStartRoute} onDiscard={onDiscardDraft} />}
      {loading && (
        <p className={styles.status} role="status">
          Cargando rutas…
        </p>
      )}
      {error && (
        <ErrorNotice className={styles.listError} title="No se pudieron cargar las rutas" message={error} />
      )}
      {showCatalog && (
        <section className={styles.catalog} aria-labelledby="route-catalog-title">
          <h2 id="route-catalog-title" className="sr-only">
            Recorridos registrados
          </h2>
          <div className={styles.toolbar}>
            <div className={styles.tabs} role="group" aria-label="Filtrar por comuna">
              {communeTabs.map((tab) => (
                <button
                  key={tab.code}
                  type="button"
                  aria-pressed={comunaFilter === tab.code}
                  onClick={() => onComunaFilterChange(tab.code)}
                >
                  {tab.name}
                  <span>{tab.count}</span>
                </button>
              ))}
            </div>
            <div className={styles.filters}>
              <span className={styles.searchField}>
                <Search aria-hidden="true" />
                <Input
                  id="historical-route-search"
                  type="search"
                  placeholder="Código, comuna o punto"
                  aria-label="Buscar por código, comuna o punto del recorrido"
                  value={query}
                  onChange={(event) => onQueryChange(event.target.value)}
                />
              </span>
              {createButton}
            </div>
          </div>
          {exportError && (
            <p className={styles.exportError} role="alert">
              {exportError}
            </p>
          )}
          {pageRoutes.length ? (
            <div className={styles.grid} id="route-catalog-grid">
              {pageRoutes.map((route) => (
                <RouteCard
                  key={route.id}
                  route={route}
                  exporting={exportingRouteCode === route.code}
                  exportDisabled={exportingRouteCode !== null}
                  onOpen={() => onOpenRoute(route)}
                  onExport={() => onExportRoute(route.code)}
                />
              ))}
            </div>
          ) : (
            <p className={styles.status} role="status">
              No hay rutas que coincidan con esos filtros.
            </p>
          )}
          {pageCount > 1 && (
            <nav className={styles.pager} aria-label="Páginas de rutas">
              <button
                type="button"
                className={styles.pagerArrow}
                aria-label="Página anterior"
                disabled={currentPage === 1}
                onClick={() => onPageChange(currentPage - 1)}
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              {pageItems(currentPage, pageCount).map((item, index) =>
                item === 'gap' ? (
                  <span key={`gap-${index}`} aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    aria-current={item === currentPage ? 'page' : undefined}
                    aria-label={`Página ${item}`}
                    onClick={() => onPageChange(item)}
                  >
                    {item}
                  </button>
                ),
              )}
              <button
                type="button"
                className={styles.pagerArrow}
                aria-label="Página siguiente"
                disabled={currentPage === pageCount}
                onClick={() => onPageChange(currentPage + 1)}
              >
                <ChevronRight aria-hidden="true" />
              </button>
            </nav>
          )}
        </section>
      )}
      {!routes.length && !loading && !error && (
        <section className={styles.empty}>
          <h2>Aún no hay rutas</h2>
          <p>Cuando importes datos o guardes una ruta, aparecerá aquí.</p>
          <Button variant="outline" size="lg" className={styles.secondaryButton} onClick={onStartRoute}>
            <Plus data-icon="inline-start" />
            Crear ruta
          </Button>
        </section>
      )}
    </>
  );
}
