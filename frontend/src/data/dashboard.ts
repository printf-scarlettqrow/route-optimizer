import { getRoutes } from './catalog';
import type { DashboardData } from '../types/dashboard';
import type { ApiRoute } from '../types/routes';

type ApiDashboard = {
  metrics: { routes: number; schools: number; stops: number };
  communes: { code: string; name: string; routes: number; schools: number; stops: number }[];
};
type DistanceTotals = { routes: number; originalKm: number; optimizedKm: number };

async function getApiDashboard(): Promise<ApiDashboard> {
  const response = await fetch('/api/dashboard', { cache: 'no-store' });
  const body = (await response.json().catch(() => null)) as
    ({ error?: string } & Record<string, unknown>) | null;
  if (!response.ok) throw new Error(body?.error ?? `No se pudo cargar el panel (${response.status}).`);
  if (body === null) throw new Error('El backend devolvió una respuesta vacía.');
  return body as ApiDashboard;
}

function sumDistancesByComuna(routes: ApiRoute[]) {
  const totalsByComuna = new Map<string, DistanceTotals>();
  for (const route of routes) {
    if (route.originalKm === null || route.optimalKm === null) continue;
    const totals = totalsByComuna.get(route.comuna) ?? { routes: 0, originalKm: 0, optimizedKm: 0 };
    totals.routes += 1;
    totals.originalKm += route.originalKm;
    totals.optimizedKm += route.optimalKm;
    totalsByComuna.set(route.comuna, totals);
  }
  return totalsByComuna;
}

const roundKm = (value: number) => Math.round(value * 1000) / 1000;

export async function getDashboard(): Promise<DashboardData> {
  const [dashboard, routes] = await Promise.all([getApiDashboard(), getRoutes()]);
  const { communes } = dashboard;
  const countsBy = (field: 'routes' | 'schools' | 'stops') =>
    Object.fromEntries(communes.map((item) => [item.code, item[field]]));
  const distanceByComuna = sumDistancesByComuna(routes);

  return {
    comunaOptions: communes.map((item) => item.code),
    routes,
    metrics: [
      { key: 'routes', value: dashboard.metrics.routes, byComuna: countsBy('routes') },
      { key: 'establishments', value: dashboard.metrics.schools, byComuna: countsBy('schools') },
      { key: 'stops', value: dashboard.metrics.stops, byComuna: countsBy('stops') },
    ],
    comunaKm: communes.map((item) => {
      const comparison = distanceByComuna.get(item.code);
      return {
        code: item.code,
        name: item.name,
        comparableRoutes: comparison?.routes ?? 0,
        originalKm: roundKm(comparison?.originalKm ?? 0),
        optimizedKm: roundKm(comparison?.optimizedKm ?? 0),
      };
    }),
  };
}
