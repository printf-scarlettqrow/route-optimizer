import type { DashboardData } from '../../types/dashboard';
import type { ApiRoute } from '../../types/routes';

export type CommuneSummary = DashboardData['comunaKm'][number] & { routes: number };

export const metricByKey = (dashboard: DashboardData, key: string) =>
  dashboard.metrics.find((item) => item.key === key);

export const sumStudents = (routes: ApiRoute[]) =>
  routes.reduce((sum, route) => sum + (route.totalStudents ?? 0), 0);

export const hasStudentTotals = (routes: ApiRoute[]) => routes.some((route) => route.totalStudents !== null);

export function summarizeDashboard(dashboard: DashboardData) {
  const { routes } = dashboard;
  const routeMetric = metricByKey(dashboard, 'routes');
  const communes: CommuneSummary[] = dashboard.comunaKm
    .map((item) => ({ ...item, routes: routeMetric?.byComuna[item.code] ?? 0 }))
    .sort((a, b) => b.routes - a.routes);
  return {
    routeCount: routeMetric?.value ?? 0,
    schools: metricByKey(dashboard, 'establishments')?.value ?? 0,
    stops: metricByKey(dashboard, 'stops')?.value ?? 0,
    students: sumStudents(routes),
    studentsKnown: hasStudentTotals(routes),
    newRoutes: routes.filter((route) => route.origin === 'nueva').length,
    communes,
  };
}
