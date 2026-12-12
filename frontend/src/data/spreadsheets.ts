import type { ComunaCode } from '../types/dashboard';
import type { MapCoordinate, StudentCountMode, StudentLevelDraft } from '../types/routes';

export type WorkbookIssue = { sheet: string | null; row: number; message: string };
export type ImportRouteStatus = 'new' | 'changed' | 'unchanged';
export type ImportRoute = { code: string; status: ImportRouteStatus; changes: string[] };
/** Result of checking (preview) or applying a routes workbook. */
export type WorkbookImport = {
  valid: boolean;
  issues: WorkbookIssue[];
  /** When every issue belongs to a route: those routes, so the rest can be imported. */
  error_routes?: string[];
  routes: ImportRoute[];
  /** Routes left out: changed in the app after the file was downloaded, or omitted for errors. */
  skipped: { code: string; kind: 'stale' | 'errors'; reason: string }[];
  /** Routes without a calculated optimal order once the file is applied. */
  pending: string[];
  created_points: number;
  created_schools: number;
  /** Catalog points the file adds, so a typo in coordinates shows up before saving. */
  created_stops: { name: string; latitude: number; longitude: number; school: boolean }[];
  /** False when the file has no Control sheet, so changes made in the app cannot be detected. */
  has_control: boolean;
  undo_available: boolean;
};
/** Routes the user chose to import anyway (forced) or to leave out (omitted). */
export type ImportChoices = { forced: string[]; omitted: string[] };
export type ImportedStop = {
  stopId: string;
  name: string;
  coordinate: MapCoordinate;
  assignedSchoolIds: string[];
  studentsBySchool: Record<string, number | null>;
  studentLevelsBySchool: Record<string, StudentLevelDraft[]>;
  /** The point was new and has just been added to the catalog. */
  created: boolean;
};
export type ImportedStops = {
  stops: ImportedStop[];
  catalog_changes: { created_points: number; created_schools: number; reused_points: number };
};

/** "Paradas, fila 12" style location of an issue, or '' when it concerns the whole file. */
export const issueLocation = ({ sheet, row }: WorkbookIssue) =>
  row > 0 ? (sheet ? `${sheet}, fila ${row}` : `Fila ${row}`) : (sheet ?? '');

async function upload<T>(path: string, file: File, fields: Record<string, string> = {}): Promise<T> {
  const data = new FormData();
  data.append('file', file);
  Object.entries(fields).forEach(([key, value]) => data.append(key, value));
  const response = await fetch(path, { method: 'POST', body: data });
  const result = (await response.json().catch(() => null)) as
    ({ error?: string; issues?: WorkbookIssue[] } & Record<string, unknown>) | null;
  if (!response.ok) {
    const issues = (result?.issues ?? [])
      .map((issue) => [issueLocation(issue), issue.message].filter(Boolean).join(': '))
      .join('\n');
    throw new Error(result?.error ?? (issues || `No se pudo procesar el archivo (${response.status}).`));
  }
  if (result === null) throw new Error('El backend devolvió una respuesta vacía.');
  return result as T;
}

const choiceFields = ({ forced, omitted }: ImportChoices) => ({
  forzar: forced.join(','),
  omitir: omitted.join(','),
});
export const previewRouteWorkbook = (file: File, choices: ImportChoices) =>
  upload<WorkbookImport>('/api/imports/routes/preview', file, choiceFields(choices));
export const applyRouteWorkbook = (file: File, choices: ImportChoices) =>
  upload<WorkbookImport>('/api/imports/routes/apply', file, choiceFields(choices));
export async function undoLastImport(): Promise<string[]> {
  const response = await fetch('/api/imports/undo', { method: 'POST' });
  const result = (await response.json().catch(() => null)) as { error?: string; routes?: string[] } | null;
  if (!response.ok) throw new Error(result?.error ?? `No se pudo deshacer (${response.status}).`);
  return result?.routes ?? [];
}
export const importStopsWorkbook = (
  file: File,
  comuna: ComunaCode,
  studentMode: StudentCountMode,
  schools: { schoolId: string; name: string }[],
) =>
  upload<ImportedStops>('/api/routes/import-stops', file, {
    comuna,
    student_mode: studentMode,
    schools: JSON.stringify(schools),
  });

const routeQuery = (comuna?: string, routeCode?: string) => {
  const query = new URLSearchParams();
  if (comuna) query.set('comuna', comuna);
  if (routeCode) query.set('codigo', routeCode);
  return query.toString() ? `?${query}` : '';
};
/** Readable report: summary, each route's stops in driving order, schedules. */
export const downloadRouteReport = (comuna?: string, routeCode?: string) =>
  download(
    `/api/exports/report.xlsx${routeQuery(comuna, routeCode)}`,
    routeCode ? `ruta-${routeCode}.xlsx` : 'rutas.xlsx',
  );
/** Editable planilla in the format Importaciones reads back. */
export const downloadRouteWorkbook = (comuna?: string) =>
  download(`/api/exports/routes.xlsx${routeQuery(comuna)}`, 'planilla-rutas.xlsx');
export const downloadBlankWorkbook = () =>
  download('/api/exports/routes.xlsx?vacia=1', 'planilla-rutas.xlsx');

async function download(path: string, fallbackName: string): Promise<void> {
  const response = await fetch(path);
  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(result?.error ?? `No se pudo descargar el Excel (${response.status}).`);
  }
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plainName = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  const filename = encodedName ? decodeURIComponent(encodedName) : (plainName ?? fallbackName);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
