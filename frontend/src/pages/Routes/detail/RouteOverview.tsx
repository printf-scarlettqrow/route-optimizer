import { Suspense, useCallback, useMemo, useState } from 'react';
import { ExternalLink, Footprints } from 'lucide-react';
import type { ApiRoute, ApiRouteWaypoint } from '../../../types/routes';
import MapLegend from '../components/MapLegend';
import type { MapFocus } from '../components/RouteMap';
import { tourSteps } from '../guidedTour';
import { RouteMap, RouteOccupancyChart } from '../lazyComponents';
import { columnsFromWaypoints } from '../occupancy';
import { formatKm } from '../routeDisplay';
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
  const occupancy = useMemo(
    () =>
      route.studentCountMode === 'by_stop' ? columnsFromWaypoints(model.waypoints, model.schoolIds) : null,
    [route.studentCountMode, model.waypoints, model.schoolIds],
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
        {guideIndex !== null && occupancy && (
          <Suspense fallback={null}>
            <RouteOccupancyChart
              className={styles.guideChart}
              columns={occupancy}
              schoolNames={model.schoolIds.map((schoolId) => model.schoolNames[schoolId] ?? 'Colegio')}
              current={guideIndex}
              onSelect={setGuideIndex}
            />
          </Suspense>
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
  // With two schools, coloured dots say which school each stop serves; names would repeat on every row.
  const served = twoSchools
    ? waypoint.assignedSchoolIds.map((schoolId) => model.schoolIds.indexOf(schoolId)).sort((a, b) => a - b)
    : [];

  return (
    <li className={waypoint.isSchool ? styles.timelineSchool : undefined}>
      <span
        className={styles.marker}
        data-school={schoolIndex >= 0 ? schoolIndex + 1 : undefined}
        aria-hidden="true"
      >
        {waypoint.isSchool ? '' : index + 1}
      </span>
      <span className={styles.stepBody}>
        <strong>{waypointName(waypoint, index)}</strong>
        {(served.length > 0 || studentsHere !== null) && !waypoint.isSchool && (
          <small>
            {served.length > 0 && (
              <span
                className={styles.servedDots}
                title={served.map((i) => model.schoolNames[model.schoolIds[i]] ?? 'Colegio').join(' y ')}
              >
                {served.map((i) => (
                  <i key={i} className={i === 1 ? styles.schoolTwoDot : styles.schoolOneDot} />
                ))}
              </span>
            )}
            {studentsHere !== null && `${studentsHere} ${studentsHere === 1 ? 'estudiante' : 'estudiantes'}`}
          </small>
        )}
      </span>
    </li>
  );
}
