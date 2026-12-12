import { Suspense, useState } from 'react';
import { ArrowLeft, ExternalLink, MapPin } from 'lucide-react';
import HelpTour from '../../../components/layout/HelpTour';
import { Button } from '../../../components/ui/button';
import type {
  CreateRouteDraft,
  RouteApproachResult,
  RoutePreviewResponse,
  RouteSolution,
} from '../../../types/routes';
import ErrorNotice from '../components/ErrorNotice';
import { previewGuideSteps } from '../guideSteps';
import { RouteOccupancyChart } from '../lazyComponents';
import { columnsFromSolution } from '../occupancy';
import { draftTotalStudents, hasUnknownStudentCounts } from '../routeDraft';
import { googleMapsDirectionsUrl } from '../routeDisplay';
import styles from './RouteWizard.module.css';
import ApproachResults from './ApproachResults';
import PreviewRouteMap, { draftVisits } from './PreviewRouteMap';
import type { PreviewMapOrder } from './PreviewRouteMap';

type Props = {
  draft: CreateRouteDraft;
  editingRouteCode: string | null;
  solution: RouteSolution | null;
  matrixPreview: RoutePreviewResponse | null;
  solving: boolean;
  solverError: string;
  saving: boolean;
  saveError: string;
  onSelectApproach: (candidate: RouteApproachResult) => void;
  onBack: () => void;
  onCalculate: () => void;
  onSave: () => void;
};

const oneDecimal = (value: number) => value.toLocaleString('es-CL', { maximumFractionDigits: 1 });

/**
 * Distance of the entered order, read from the preview matrix. The backend builds the matrix with
 * the stops in list order followed by the schools, which is exactly the entered order.
 */
function enteredDistance(matrix: number[][] | undefined, visitCount: number) {
  if (!matrix || matrix.length !== visitCount || visitCount < 2) return null;
  let total = 0;
  for (let index = 0; index < visitCount - 1; index += 1) {
    const leg = matrix[index]?.[index + 1];
    if (typeof leg !== 'number' || !Number.isFinite(leg)) return null;
    total += leg;
  }
  return total;
}

export default function RoutePreview({
  draft,
  editingRouteCode,
  solution,
  matrixPreview,
  solving,
  solverError,
  saving,
  saveError,
  onSelectApproach,
  onBack,
  onCalculate,
  onSave,
}: Props) {
  const [mapOrder, setMapOrder] = useState<PreviewMapOrder>('optimized');
  const comparesApproaches = matrixPreview?.approaches.length === 3;
  const totalStudents = draftTotalStudents(draft);
  const enteredKm = enteredDistance(matrixPreview?.matrixKm, draftVisits(draft).length);
  const optimizedKm = solution?.distanceKm ?? null;
  const savedKm = enteredKm !== null && optimizedKm !== null ? enteredKm - optimizedKm : null;
  const savedPercent = savedKm !== null && enteredKm ? (savedKm / enteredKm) * 100 : null;
  const shownVisits = mapOrder === 'entered' || !solution ? draftVisits(draft) : solution.orderedVisits;
  const googleMapsUrl = solution
    ? googleMapsDirectionsUrl(shownVisits.map(({ coordinate }) => coordinate))
    : null;
  const pending = <span className={styles.resultPending}>{solving ? 'Calculando…' : '—'}</span>;

  return (
    <div className={styles.preview}>
      <section className={styles.resultHead} aria-busy={solving}>
        <p className={styles.resultTitle}>
          {solving
            ? comparesApproaches || draft.schools.length === 2
              ? 'Comparando estrategias…'
              : 'Calculando el orden más corto…'
            : solution
              ? 'Resultado del cálculo'
              : 'Cálculo pendiente'}
          <HelpTour
            steps={previewGuideSteps({
              comparesApproaches,
              showsOccupancyChart: !!solution && draft.studentCountMode === 'by_stop',
            })}
            label="Ayuda para revisar la ruta"
          />
        </p>
        <dl className={styles.resultFigures} id="route-preview-metrics">
          <div>
            <dt>Distancia optimizada</dt>
            <dd>
              {optimizedKm === null ? pending : oneDecimal(optimizedKm)}
              {optimizedKm !== null && <small>km</small>}
            </dd>
          </div>
          <div>
            <dt>Orden ingresado</dt>
            <dd>
              {enteredKm === null ? pending : oneDecimal(enteredKm)}
              {enteredKm !== null && <small>km</small>}
            </dd>
          </div>
          <div>
            <dt>{savedKm !== null && savedKm < 0 ? 'Distancia extra' : 'Ahorro'}</dt>
            <dd className={savedKm !== null && savedKm > 0 ? styles.positive : undefined}>
              {savedPercent === null || savedKm === null ? (
                pending
              ) : (
                <>
                  {oneDecimal(Math.abs(savedPercent))}%<small>{oneDecimal(Math.abs(savedKm))} km</small>
                </>
              )}
            </dd>
          </div>
          {draft.studentCountMode === 'by_stop' ? (
            <div>
              <dt>Ocupación máxima</dt>
              <dd>
                {!solution ? pending : solution.maxOccupancy === null ? '—' : solution.maxOccupancy}
                {solution?.maxOccupancy != null && <small>estudiantes</small>}
              </dd>
            </div>
          ) : (
            <div>
              <dt>Estudiantes</dt>
              <dd>{totalStudents === null ? '—' : totalStudents.toLocaleString('es-CL')}</dd>
            </div>
          )}
        </dl>
      </section>

      {(solverError || saveError) && (
        <div className={styles.feedback} aria-live="polite">
          {solverError && <ErrorNotice title="No se pudo calcular la ruta" message={solverError} />}
          {saveError && <ErrorNotice title="No se pudo guardar la ruta" message={saveError} />}
        </div>
      )}

      {comparesApproaches && matrixPreview && (
        <ApproachResults
          preview={matrixPreview}
          enteredKm={enteredKm}
          solving={solving}
          onSelect={onSelectApproach}
        />
      )}

      <section id="route-preview-map" aria-label="Mapa del recorrido" aria-busy={solving}>
        <div className={styles.mapToolbar}>
          <div className={styles.segmented} role="group" aria-label="Orden que muestra el mapa">
            <button
              type="button"
              aria-pressed={mapOrder === 'optimized'}
              disabled={!solution}
              onClick={() => setMapOrder('optimized')}
            >
              Optimizado
            </button>
            <button
              type="button"
              aria-pressed={mapOrder === 'entered'}
              onClick={() => setMapOrder('entered')}
            >
              Orden ingresado
            </button>
          </div>
          {googleMapsUrl ? (
            <a
              className={styles.mapLink}
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Ver este orden en Google Maps"
            >
              <MapPin aria-hidden="true" />
              Ver en Google Maps
              <ExternalLink aria-hidden="true" />
            </a>
          ) : (
            solution && (
              <span className={styles.mapUnavailable}>Google Maps admite hasta 9 paradas intermedias</span>
            )
          )}
        </div>
        <div className={styles.previewMap}>
          <PreviewRouteMap
            className={styles.mapFill}
            draft={draft}
            solution={solution}
            loading={solving}
            order={mapOrder}
          />
        </div>
      </section>

      {solution && draft.studentCountMode === 'by_stop' && (
        <>
          {hasUnknownStudentCounts(draft) && (
            <p className={styles.hint} role="status">
              Las paradas sin colegio asignado aparecen sin cantidades en el gráfico.
            </p>
          )}
          <Suspense fallback={<p role="status">Preparando gráfico de estudiantes…</p>}>
            <RouteOccupancyChart
              columns={columnsFromSolution(solution, draft)}
              schoolNames={draft.schools.map((school) => school.name)}
            />
          </Suspense>
        </>
      )}

      <footer className={styles.actionBar} id="route-preview-actions">
        <Button className={styles.button} variant="ghost" onClick={onBack}>
          <ArrowLeft data-icon="inline-start" />
          Volver a paradas
        </Button>
        <div className={styles.actionGroup}>
          {solverError && (
            <Button className={styles.secondary} variant="outline" onClick={onCalculate} disabled={solving}>
              Reintentar cálculo
            </Button>
          )}
          <Button className={styles.button} onClick={onSave} disabled={!solution || saving || solving}>
            {saving ? 'Guardando…' : editingRouteCode ? 'Guardar cambios' : 'Guardar ruta'}
          </Button>
        </div>
      </footer>
    </div>
  );
}
