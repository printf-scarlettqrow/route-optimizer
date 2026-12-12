import { Suspense, useEffect, useMemo, useState } from 'react';
import { getRouteGeometry } from '../../../data/routes';
import type { CreateRouteDraft, RouteGeometry, RouteSolution, RouteVisit } from '../../../types/routes';
import MapLegend from '../components/MapLegend';
import type { MapPoint } from '../components/RouteMap';
import { RouteMap } from '../lazyComponents';
import styles from './RouteWizard.module.css';

export type PreviewMapOrder = 'optimized' | 'entered';

/** The entered order: the stops as listed, then the schools. */
export function draftVisits(draft: CreateRouteDraft): RouteVisit[] {
  return [
    ...draft.stops.map((stop) => ({
      type: 'stop' as const,
      stopId: stop.stopId,
      name: stop.name,
      coordinate: stop.coordinate,
      schoolsAssigned: stop.assignedSchoolIds,
      studentsBySchool: stop.studentsBySchool,
    })),
    ...draft.schools.map((school) => ({
      type: 'school' as const,
      schoolId: school.schoolId,
      name: school.name,
      coordinate: school.coordinate,
    })),
  ];
}

function mapPoints(draft: CreateRouteDraft, visits: RouteVisit[]): MapPoint[] {
  const schoolNames = Object.fromEntries(draft.schools.map((school) => [school.schoolId, school.name]));
  return visits.map((visit, index) => {
    const stop = visit.type === 'stop' ? draft.stops.find((item) => item.stopId === visit.stopId) : undefined;
    return {
      visit:
        visit.type === 'stop'
          ? { ...visit, schoolsAssigned: visit.schoolsAssigned ?? stop?.assignedSchoolIds }
          : visit,
      sequence: index + 1,
      schoolIndex:
        visit.type === 'school'
          ? draft.schools.findIndex((school) => school.schoolId === visit.schoolId)
          : -1,
      studentsBySchool: stop?.studentsBySchool,
      schoolNames,
    };
  });
}

type Props = {
  draft: CreateRouteDraft;
  solution: RouteSolution | null;
  loading: boolean;
  order?: PreviewMapOrder;
  className?: string;
};

export default function PreviewRouteMap({ draft, solution, loading, order = 'optimized', className }: Props) {
  const entered = order === 'entered' || !solution;
  const visits = useMemo(
    () => (entered ? draftVisits(draft) : solution.orderedVisits),
    [entered, draft, solution],
  );
  const points = useMemo(() => mapPoints(draft, visits), [draft, visits]);
  // The entered order's road trace is only fetched when it is first shown.
  const [enteredGeometry, setEnteredGeometry] = useState<RouteGeometry | undefined>();
  useEffect(() => {
    setEnteredGeometry(undefined);
  }, [draft]);
  useEffect(() => {
    if (order !== 'entered' || enteredGeometry) return;
    let active = true;
    void getRouteGeometry(draftVisits(draft))
      .then((geometry) => active && setEnteredGeometry(geometry))
      .catch(() => active && setEnteredGeometry([]));
    return () => {
      active = false;
    };
  }, [order, draft, enteredGeometry]);

  return (
    <Suspense
      fallback={
        <div className={styles.mapPending} role="status">
          Preparando mapa…
        </div>
      }
    >
      <RouteMap
        className={className}
        points={points}
        geometry={order === 'entered' ? enteredGeometry : solution?.geometry}
        loading={loading}
        showNumbers={!!solution}
        connectPoints={!solution}
        schoolIds={draft.schools.map((school) => school.schoolId)}
        legend={<MapLegend schoolNames={draft.schools.map((school) => school.name)} />}
      />
    </Suspense>
  );
}
