import { Suspense, useEffect, useMemo, useState } from 'react';
import type { RefObject } from 'react';
import { FileSpreadsheet, MapPin, Plus, Search } from 'lucide-react';
import HelpTour from '../../../components/layout/HelpTour';
import { listStops } from '../../../data/routes';
import type { ComunaCode } from '../../../types/dashboard';
import type {
  SchoolCatalogRecord,
  StopCatalogRecord,
  StudentCategory,
  StudentCountMode,
} from '../../../types/routes';
import { distanceMeters, formatDistance } from '../../Catalog/coordinates';
import type { MapCandidate, MapPoint } from '../components/RouteMap';
import { stopsStepGuideSteps } from '../guideSteps';
import { RouteMap } from '../lazyComponents';
import { effectiveSchoolIds } from '../stopDraft';
import type { StopDraft } from '../stopDraft';
import styles from './RouteWizard.module.css';
import StopEntry from './StopEntry';
import type { StopPrefill } from './CreateStopDialog';

type Props = {
  comuna: ComunaCode;
  schools: SchoolCatalogRecord[];
  stops: StopDraft[];
  studentCountMode: StudentCountMode;
  activeStopId: string | null;
  onActivateStop: (stopId: string) => void;
  attemptedPreview: boolean;
  allStopsShared: boolean;
  onToggleAllStopsShared: () => void;
  onSetStopSchool: (stop: StopDraft, school: SchoolCatalogRecord, checked: boolean) => void;
  onSetLevelCount: (stopId: string, schoolId: string, level: StudentCategory, count: string) => void;
  onMoveStop: (stopId: string, offset: -1 | 1) => void;
  onDeleteStop: (stop: StopDraft, trigger: HTMLButtonElement) => void;
  addStopRef: RefObject<HTMLButtonElement | null>;
  onAddStop: (trigger: HTMLButtonElement) => void;
  onAddCatalogStop: (stop: StopCatalogRecord) => void;
  onCreateStop: (prefill: StopPrefill) => void;
  onImportStops: () => void;
};

/** The commune's catalog stops, loaded once per commune for the map. */
function useCommuneStops(comuna: ComunaCode) {
  const [stops, setStops] = useState<StopCatalogRecord[]>([]);
  useEffect(() => {
    let active = true;
    // A failed load only hides the clickable points; the search dialog still works.
    void listStops(comuna)
      .then((items) => active && setStops(items))
      .catch(() => active && setStops([]));
    return () => {
      active = false;
    };
  }, [comuna]);
  return stops;
}

export default function StopsStep({
  comuna,
  schools,
  stops,
  studentCountMode,
  activeStopId,
  onActivateStop,
  attemptedPreview,
  allStopsShared,
  onToggleAllStopsShared,
  onSetStopSchool,
  onSetLevelCount,
  onMoveStop,
  onDeleteStop,
  addStopRef,
  onAddStop,
  onAddCatalogStop,
  onCreateStop,
  onImportStops,
}: Props) {
  const communeStops = useCommuneStops(comuna);
  const schoolIds = schools.map(({ id }) => id);

  // Memoized so selecting a stop does not refit the map.
  const points = useMemo<MapPoint[]>(
    () => [
      ...stops.map((stop, index) => ({
        visit: {
          type: 'stop' as const,
          stopId: stop.id,
          name: stop.name,
          coordinate: stop.coordinate,
          schoolsAssigned: effectiveSchoolIds(
            stop.assignedSchoolIds,
            schools.map(({ id }) => id),
          ),
        },
        sequence: index + 1,
        schoolIndex: -1,
      })),
      ...schools.map((school, index) => ({
        visit: {
          type: 'school' as const,
          schoolId: school.id,
          name: school.name,
          coordinate: school.coordinate,
        },
        sequence: stops.length + index + 1,
        schoolIndex: index,
        hideSequence: true,
      })),
    ],
    [stops, schools],
  );
  const activePoints = useMemo(
    () =>
      points.map((point) =>
        point.visit.type === 'stop' && point.visit.stopId === activeStopId
          ? { ...point, active: true }
          : point,
      ),
    [points, activeStopId],
  );
  const candidates = useMemo<MapCandidate[]>(() => {
    const taken = new Set([...stops.map(({ id }) => id), ...schools.map(({ paradaId }) => String(paradaId))]);
    return communeStops.filter(({ id }) => !taken.has(id));
  }, [communeStops, stops, schools]);
  // Two route stops this close are probably the same place entered twice.
  const nearbyWarnings = useMemo(() => {
    const warnings = new Map<string, string>();
    stops.forEach((stop, index) => {
      const a = { lat: stop.coordinate.latitude, lng: stop.coordinate.longitude };
      stops.forEach((other, otherIndex) => {
        if (otherIndex === index || warnings.has(stop.id)) return;
        const meters = distanceMeters(a, { lat: other.coordinate.latitude, lng: other.coordinate.longitude });
        if (meters < 50) warnings.set(stop.id, `A ${formatDistance(meters)} de la parada ${otherIndex + 1}`);
      });
    });
    return warnings;
  }, [stops]);
  const boardingTotal = stops.reduce(
    (sum, stop) =>
      sum + Object.values(stop.studentsBySchool).reduce<number>((part, count) => part + (count ?? 0), 0),
    0,
  );

  const selectFromMap = (stopId: string) => {
    onActivateStop(stopId);
    document.getElementById(`route-stop-${stopId}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  return (
    <div className={styles.schoolsLayout}>
      <section className={styles.schoolsForm} aria-labelledby="route-stops-title">
        <div className={styles.formBlock} id="route-stop-actions">
          <div className={styles.blockHead}>
            <h3 id="route-stops-title" className={styles.titleRow}>
              Paradas <span className={styles.count}>{stops.length}</span>
              <HelpTour
                steps={stopsStepGuideSteps(studentCountMode, schools.length, stops.length)}
                label="Ayuda para agregar paradas"
              />
            </h3>
            {schools.length === 2 && stops.length > 0 && (
              <button
                type="button"
                id="route-share-all-stops"
                className={styles.textAction}
                aria-pressed={allStopsShared}
                onClick={onToggleAllStopsShared}
              >
                {allStopsShared ? 'Quitar asignación a ambos' : 'Asignar todas a ambos'}
              </button>
            )}
          </div>
          <p className={styles.hint}>
            El orden de la lista es el orden ingresado. En Ruta se compara con el orden optimizado.
          </p>
          {studentCountMode === 'by_stop' && stops.length > 0 && (
            <p className={styles.stopsTotal} aria-live="polite">
              <b>{boardingTotal.toLocaleString('es-CL')}</b> estudiantes suben en total
            </p>
          )}
        </div>

        {stops.length > 0 && (
          <ol className={styles.stopList} id="route-stop-list">
            {stops.map((stop, index) => (
              <StopEntry
                key={stop.id}
                stop={stop}
                number={index + 1}
                isFirst={index === 0}
                isLast={index === stops.length - 1}
                schools={schools}
                showStudents={studentCountMode === 'by_stop'}
                active={activeStopId === stop.id}
                onActivate={() => onActivateStop(stop.id)}
                attemptedPreview={attemptedPreview}
                onSetSchool={(school, checked) => onSetStopSchool(stop, school, checked)}
                onSetLevelCount={(schoolId, level, count) => onSetLevelCount(stop.id, schoolId, level, count)}
                onMove={(offset) => onMoveStop(stop.id, offset)}
                onDelete={(trigger) => onDeleteStop(stop, trigger)}
                warning={nearbyWarnings.get(stop.id)}
              />
            ))}
          </ol>
        )}

        <div className={styles.addStopRow}>
          <button
            id="route-add-stop"
            type="button"
            className={styles.addStopSlot}
            ref={addStopRef}
            disabled={!schools.length}
            onClick={(event) => onAddStop(event.currentTarget)}
          >
            <Search aria-hidden="true" />
            Buscar en el catálogo
          </button>
          <button
            id="route-create-stop"
            type="button"
            className={styles.addStopSlot}
            disabled={!schools.length}
            onClick={() => onCreateStop({})}
          >
            <Plus aria-hidden="true" />
            Crear parada nueva
          </button>
          <button
            id="route-import-stops"
            type="button"
            className={styles.addStopSlot}
            disabled={!schools.length}
            onClick={onImportStops}
          >
            <FileSpreadsheet aria-hidden="true" />
            Importar desde Excel
          </button>
        </div>
      </section>

      <div id="route-stops-map" className={`${styles.schoolsMap} ${styles.stopsMap}`}>
        <Suspense fallback={<div className={styles.mapPending} role="status" />}>
          <RouteMap
            className={styles.mapFill}
            points={activePoints}
            schoolIds={schoolIds}
            connectPoints
            candidates={candidates}
            onCandidateSelect={(id) => {
              const stop = communeStops.find((item) => item.id === id);
              if (stop) onAddCatalogStop(stop);
            }}
            onPointSelect={(point) => point.visit.type === 'stop' && selectFromMap(point.visit.stopId)}
            onCreateAt={(coordinate) => onCreateStop(coordinate)}
            createLabel="Crear parada aquí"
            legend={
              <div className={styles.mapHint}>
                <MapPin aria-hidden="true" />
                Clic en un punto gris para agregarlo, o en el mapa para crear una parada
              </div>
            }
          />
        </Suspense>
      </div>
    </div>
  );
}
