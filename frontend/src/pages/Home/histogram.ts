import type { ApiRoute } from '../../types/routes';

export type DistanceBin = { start: number; end: number; original: number; optimized: number };

export function makeDistanceHistogram(routes: Pick<ApiRoute, 'originalKm' | 'optimalKm'>[]) {
  const pairs = routes.filter((route) => route.originalKm !== null && route.optimalKm !== null);
  const width = 10;
  if (!pairs.length) return { bins: [] as DistanceBin[], width, maxRange: 50 };

  let maxDistance = 0;
  for (const route of pairs) {
    maxDistance = Math.max(maxDistance, route.originalKm!, route.optimalKm!);
  }
  const maxRange = Math.max(50, Math.ceil(maxDistance / width) * width);
  const bins = Array.from({ length: maxRange / width }, (_, index) => ({
    start: index * width,
    end: (index + 1) * width,
    original: 0,
    optimized: 0,
  }));
  for (const route of pairs) {
    const originalBin = Math.min(bins.length - 1, Math.floor(route.originalKm! / width));
    const optimizedBin = Math.min(bins.length - 1, Math.floor(route.optimalKm! / width));
    bins[originalBin].original += 1;
    bins[optimizedBin].optimized += 1;
  }
  return { bins, width, maxRange };
}
