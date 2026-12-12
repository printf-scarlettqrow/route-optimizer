import { Suspense, useCallback, useMemo, useState } from 'react';
import { Book, ExternalLink, Footprints } from 'lucide-react';
import type { ApiRoute, ApiRouteWaypoint } from '../../../types/routes';
import MapLegend from '../components/MapLegend';
import type { MapFocus } from '../components/RouteMap';
import { tourSteps } from '../guidedTour';
import { RouteMap } from '../lazyComponents';
import { formatClock, formatKm } from '../routeDisplay';
import type { RouteMapOrder } from '../types';
import styles from './RouteDetail.module.css';
import RouteGuide from './RouteGuide';
import { waypointName } from './routeDetailModel';
import type { RouteDetailModel } from './routeDetailModel';

type Props = {
  route: ApiRoute;
  model: RouteDetailModel;
  onMapOrderChange: (order: RouteMapOrder) => void;
};

/** Map on the left, itinerary on the right; the order switch above the itinerary drives both. */
export default function RouteOverview({ route, model, onMapOrderChange }: Props) {
  const { displayedOrder, points, geometry } = model;
  const twoSchools = model.schoolIds.length > 1;
  // Index of the point shown in the stop-by-stop view; null shows the whole itinerary.
  const [guideIndex, setGuideIndex] = useState<number | null>(null);
  const steps = useMemo(
    () => tourSteps(model.waypoints, geometry, model.distanceKm, route.studentCountMode === 'by_stop'),
    [model.waypoints, geometry, model.distanceKm, route.studentCountMode],
  );
  const focus = useMemo<MapFocus | null>(
    () =>
      guideIndex === null
        ? null
        : {
            index: guideIndex,
            splitAt: steps[guideIndex]?.splitAt ?? null,
            previousSplitAt: steps[guideIndex - 1]?.splitAt ?? null,
          },
    [guideIndex, steps],
  );
  const exitGuide = useCallback(() => setGuideIndex(null), []);
  const changeOrder = (order: RouteMapOrder) => {
    onMapOrderChange(order);
    setGuideIndex((current) => (current === null ? null : 0));
  };

  return (
    <div className={styles.overview}>
      <div className={styles.mapColumn}>
        {points.length > 0 ? (
          <Suspense
            fallback={
              <div className={styles.mapFallback} role="status">
                Preparando mapa del recorrido…
              </div>
            }
          >
            <RouteMap
              className={styles.map}
              points={points}
              geometry={geometry ?? undefined}
              showNumbers
              schoolIds={model.schoolIds}
              legend={
                <MapLegend
                  schoolNames={model.schoolIds.map((schoolId) => model.schoolNames[schoolId] ?? 'Colegio')}
                />
              }
              focus={focus}
              onPointSelect={guideIndex === null ? undefined : (point) => setGuideIndex(point.sequence - 1)}
            />
          </Suspense>
        ) : (
          <p className={styles.mapFallback} role="status">
            Este recorrido no tiene puntos para mostrar.
          </p>
        )}
        {points.length > 1 && (!geometry || geometry.length < 2) && (
          <p className={styles.mapNote} role="status">
            No se pudo calcular la línea vial. Las ubicaciones siguen visibles.
          </p>
        )}
      </div>

      <section className={styles.itinerary} aria-labelledby="itinerary-title">
        <header className={styles.itineraryHeader}>
          <h3 id="itinerary-title" className="sr-only">
            Itinerario
          </h3>
          <div
            className={styles.segmented}
            role="group"
            aria-label="Orden mostrado en el mapa y el itinerario"
          >
            <button
              type="button"
              aria-pressed={displayedOrder === 'optimized'}
              disabled={!model.hasOptimalOrder}
              onClick={() => changeOrder('optimized')}
            >
              Optimizado
            </button>
            <button
              type="button"
              aria-pressed={displayedOrder === 'original'}
              onClick={() => changeOrder('original')}
            >
              Orden ingresado
            </button>
          </div>
          <p className={styles.orderLine} aria-live="polite" aria-atomic="true">
            <span>
              {model.waypoints.length} puntos ·{' '}
              <strong>{model.distanceKm === null ? '—' : `${formatKm(model.distanceKm)} km`}</strong>
            </span>
            {model.googleMapsUrl ? (
              <a
                className={styles.mapsLink}
                href={model.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={model.googleMapsNote ?? undefined}
                aria-label={`Ver orden ${displayedOrder === 'optimized' ? 'optimizado' : 'ingresado'} de ${route.code} en Google Maps`}
              >
                Google Maps
                <ExternalLink aria-hidden="true" />
              </a>
            ) : (
              <span className={styles.mapsUnavailable}>
                {route.waypoints.length < 2 ? 'Se necesitan dos puntos' : 'Supera el límite de Google Maps'}
              </span>
            )}
          </p>
          {/* Same assumptions as backend/route_schedule.py. */}
          {model.arrivals && (
            <p className={styles.scheduleLine}>
              Salida {formatClock(model.arrivals[0])}, llegada{' '}
              {formatClock(model.arrivals[model.arrivals.length - 1])}. Horas estimadas a 30 km/h, con 1
              minuto por parada.
            </p>
          )}
        </header>
        {guideIndex === null ? (
          <>
            {model.waypoints.length > 1 && (
              <button type="button" className={styles.guideStart} onClick={() => setGuideIndex(0)}>
                <Footprints aria-hidden="true" />
                Ver parada por parada
              </button>
            )}
            <ol className={styles.timeline}>
              {model.waypoints.map((waypoint, index) => (
                <ItineraryItem
                  key={`${waypoint.routeWaypointId}-${index}`}
                  route={route}
                  waypoint={waypoint}
                  index={index}
                  model={model}
                  twoSchools={twoSchools}
                />
              ))}
            </ol>
          </>
        ) : (
          <RouteGuide
            model={model}
            steps={steps}
            index={guideIndex}
            onMove={setGuideIndex}
            onExit={exitGuide}
          />
        )}
      </section>
    </div>
  );
}

type ItineraryItemProps = {
  route: ApiRoute;
  waypoint: ApiRouteWaypoint;
  index: number;
  model: RouteDetailModel;
  twoSchools: boolean;
};

function ItineraryItem({ route, waypoint, index, model, twoSchools }: ItineraryItemProps) {
  const schoolIndex = waypoint.isSchool ? model.schoolIds.indexOf(String(waypoint.schoolId)) : -1;
  const studentsHere =
    route.studentCountMode === 'by_stop'
      ? waypoint.assignedSchoolIds.reduce(
          (sum, schoolId) => sum + (waypoint.studentsBySchool[schoolId] ?? 0),
          0,
        )
      : null;
  const served = waypoint.assignedSchoolIds
    .map((schoolId) => model.schoolIds.indexOf(schoolId))
    .filter((position) => position >= 0);
  // Same colours as the map pins: the school a stop serves, or purple when it serves both.
  const tone = waypoint.isSchool
    ? String(schoolIndex + 1)
    : served.length > 1
      ? 'shared'
      : served.length === 1
        ? String(served[0] + 1)
        : undefined;
  const servedLabel = !twoSchools
    ? null
    : served.length > 1
      ? 'Ambos colegios'
      : served.length === 1
        ? (model.schoolNames[model.schoolIds[served[0]]] ?? 'Colegio')
        : null;
  const droppedOff = waypoint.isSchool ? route.schoolStudentCounts?.[String(waypoint.schoolId)] : null;
  const arrival = model.arrivals?.[index];
  const entry = waypoint.isSchool ? route.schoolEntryMinutes?.[String(waypoint.schoolId)] : null;
  const early = arrival !== undefined && entry != null ? entry - arrival : 0;
  const schoolFacts = [
    droppedOff != null && `Bajan ${droppedOff} ${droppedOff === 1 ? 'estudiante' : 'estudiantes'}`,
    entry != null && `Entra ${formatClock(entry)}${early > 0 ? `, llega ${early} min antes` : ''}`,
  ].filter((fact): fact is string => Boolean(fact));

  return (
    <li className={waypoint.isSchool ? styles.timelineSchool : undefined}>
      <span className={styles.marker} data-tone={tone} aria-hidden="true">
        {waypoint.isSchool ? <Book /> : index + 1}
      </span>
      <span className={styles.stepBody}>
        <strong>{waypointName(waypoint, index)}</strong>
        {waypoint.isSchool
          ? schoolFacts.length > 0 && (
              <small>
                {schoolFacts.map((fact) => (
                  <span key={fact}>{fact}</span>
                ))}
              </small>
            )
          : (servedLabel || studentsHere !== null) && (
              <small>
                {servedLabel && (
                  <span className={styles.servedLabel}>
                    <i data-tone={tone} aria-hidden="true" />
                    {servedLabel}
                  </span>
                )}
                {studentsHere !== null && (
                  <span>
                    {studentsHere} {studentsHere === 1 ? 'estudiante' : 'estudiantes'}
                  </span>
                )}
              </small>
            )}
      </span>
      {arrival !== undefined && <time className={styles.stepTime}>{formatClock(arrival)}</time>}
    </li>
  );
}
