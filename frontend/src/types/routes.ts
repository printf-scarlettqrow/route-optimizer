import type { ComunaCode } from './dashboard';

export interface MapCoordinate {
  latitude: number;
  longitude: number;
}

export interface SchoolCatalogRecord {
  id: string;
  comuna: ComunaCode;
  name: string;
  address: string;
  paradaId: number;
  coordinate: MapCoordinate;
}

export interface StopCatalogRecord {
  id: string;
  comuna: ComunaCode;
  name: string;
  address: string;
  coordinate: MapCoordinate;
}

export interface SelectedSchool {
  schoolId: string;
  paradaId: number;
  name: string;
  coordinate: MapCoordinate;
}

export interface SelectedStop {
  stopId: string;
  name: string;
  coordinate: MapCoordinate;
  assignedSchoolIds: string[];
  /** null means unknown; zero means no students. */
  studentsBySchool: Record<string, number | null>;
  studentLevelsBySchool: Record<string, StudentLevelDraft[]>;
}

export const studentCategoryKeys = ['basica', 'media', 'parvulos', 'laboral'] as const;
export type StudentCategory = (typeof studentCategoryKeys)[number];
export type StudentCountMode = 'total' | 'by_stop';
export type StudentCategoryCounts = Record<StudentCategory, number>;
export type StudentCategoryInputs = Record<StudentCategory, string>;
export type StudentLevelDraft = {
  level: StudentCategory | 'unclassified' | '';
  count: string;
};
export interface CreateRouteDraft {
  comuna: ComunaCode;
  schools: SelectedSchool[];
  stops: SelectedStop[];
  studentCountMode: StudentCountMode;
  totalStudents: number | null;
  studentCategories: StudentCategoryCounts;
  permiteDosVueltas: boolean;
  requiereAuxiliar: boolean;
  allowSchoolPickups?: boolean;
  schoolStudentCategories?: Record<string, StudentCategoryCounts>;
}

export type RouteVisit =
  | { type: 'stop'; stopId: string; name: string; coordinate: MapCoordinate; schoolsAssigned?: string[] }
  | { type: 'school'; schoolId: string; name: string; coordinate: MapCoordinate };

/** GeoJSON-style positions are [longitude, latitude]. */
export type RouteGeometry = [longitude: number, latitude: number][];

export interface RouteLeg {
  from: RouteVisit;
  to: RouteVisit;
  distanceKm: number;
}

export interface VisitLoad {
  visit: RouteVisit;
  occupancy: number | null;
  boarded: number | null;
  alighted: number | null;
  occupancyBySchool: Record<string, number | null>;
}

export interface RouteSolution {
  orderedVisits: RouteVisit[];
  legs: RouteLeg[];
  geometry: RouteGeometry;
  visitLoads: VisitLoad[];
  distanceKm: number;
  maxOccupancy: number | null;
}

export interface ApiRouteWaypoint {
  id: number;
  routeWaypointId: number;
  originalOrder: number | null;
  currentOrder: number | null;
  optimalOrder: number | null;
  latitude: number;
  longitude: number;
  name: string | null;
  comuna: string | null;
  isSchool: boolean;
  schoolId: number | null;
  assignedSchoolIds: string[];
  studentsBySchool: Record<string, number | null>;
  studentCategoriesBySchool: Record<string, StudentCategoryCounts | null>;
}

export interface ApiRoute {
  id: number;
  code: string;
  comuna: string;
  origin: 'licitacion' | 'nueva' | null;
  solver: { status: number | null; solved: boolean; version: string | null };
  declaredKm: number | null;
  originalKm: number | null;
  originalMinutes: number | null;
  optimalKm: number | null;
  optimalMinutes: number | null;
  originalGeometry: RouteGeometry | null;
  optimalGeometry: RouteGeometry | null;
  /** Two-school strategy behind the optimized order (CF, F, Seq1, Seq2); only on route detail. */
  approach?: string | null;
  /** Estimated minute of the day at each stop of each order; only on route detail. */
  arrivals?: { original: number[] | null; optimized: number[] | null };
  /** Entry minute (Monday to Thursday) per school id; only on route detail. */
  schoolEntryMinutes?: Record<string, number | null>;
  waypoints: ApiRouteWaypoint[];
  waypointCount: number;
  nonSchoolStopCount: number;
  schoolCount: number;
  totalStudents: number | null;
  schoolStudentCounts?: Record<string, number | null>;
  schoolStudentCategories?: Record<string, StudentCategoryCounts | null>;
  studentCategories: StudentCategoryCounts;
  studentCountMode: StudentCountMode;
  permiteDosVueltas?: boolean;
  requiresAuxiliary: boolean;
  waypointNames: string[];
  matrix: unknown;
  matrixHash: string | null;
}

export interface RouteApproachResult {
  id: string;
  label: string;
  description: string;
  enfoque: string;
  fingerprint: string | null;
  status: string;
  distanceKm: number | null;
  solution: RouteSolution | null;
  error: string | null;
}

export interface RoutePreviewResponse {
  matrixKm: number[][];
  matrixInputHash: string | null;
  enfoque: string;
  selectedApproach: string | null;
  approaches: RouteApproachResult[];
  solution: RouteSolution | null;
}
