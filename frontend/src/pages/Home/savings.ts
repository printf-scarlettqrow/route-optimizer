import type { ApiRoute } from '../../types/routes';

type ComparableRoute = Pick<ApiRoute, 'originalKm' | 'optimalKm'>;
type RouteWithDistances = ComparableRoute & { originalKm: number; optimalKm: number };
export type RouteDistanceComparison = { originalKm: number; optimalKm: number };

export function summarizeRouteSavings(routes: ComparableRoute[]) {
  const comparable = routes.filter(
    (route): route is RouteWithDistances => route.originalKm !== null && route.optimalKm !== null,
  );
  const comparaciones = comparable
    .map(({ originalKm, optimalKm }) => ({ originalKm, optimalKm }))
    .sort((a, b) => a.originalKm - b.originalKm);
  return {
    kmOriginal: comparable.reduce((sum, route) => sum + route.originalKm, 0),
    kmOptimizado: comparable.reduce((sum, route) => sum + route.optimalKm, 0),
    rutasComparables: comparable.length,
    comparaciones,
  };
}

export function groupRouteComparisons(comparaciones: RouteDistanceComparison[]) {
  const groupCount = Math.min(10, comparaciones.length);
  const groups = Array.from({ length: groupCount }, () => ({ originalKm: 0, optimalKm: 0, count: 0 }));
  comparaciones.forEach((route, index) => {
    const group = groups[Math.floor((index * groupCount) / comparaciones.length)];
    group.originalKm += route.originalKm;
    group.optimalKm += route.optimalKm;
    group.count += 1;
  });
  return groups.map(({ originalKm, optimalKm, count }) => ({
    originalKm: originalKm / count,
    optimalKm: optimalKm / count,
  }));
}
