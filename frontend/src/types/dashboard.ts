import type { ApiRoute } from './routes';

export type ComunaCode = string;
export interface DashboardMetric {
  key: string;
  value: number | null;
  byComuna: Record<string, number>;
}
export interface DashboardData {
  routes: ApiRoute[];
  comunaOptions: string[];
  metrics: DashboardMetric[];
  comunaKm: {
    name: string;
    code: string;
    comparableRoutes: number;
    originalKm: number;
    optimizedKm: number;
  }[];
}
