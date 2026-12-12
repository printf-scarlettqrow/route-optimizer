import { comunaName, getCommunes } from '@/data/catalog';
import type { Establishment, Stop } from '@/data/catalog';

export type CatalogKind = 'establishments' | 'stops';
export type CatalogRecord =
  | Pick<Establishment, 'id' | 'name' | 'comuna' | 'lat' | 'lng' | 'routeCodes'>
  | Pick<Stop, 'id' | 'name' | 'comuna' | 'lat' | 'lng' | 'routeCodes'>;
export type CatalogFormValues = { name: string; comuna: string; lat: string; lng: string };
export type CatalogFilters = {
  query: string;
  commune: string;
  route: string;
  unnamed: boolean;
  /** Only records with another of the same kind closer than NEARBY_METERS. */
  nearby: boolean;
};
export type CatalogSortKey = 'name' | 'commune' | 'routes';

export const emptyFormValues: CatalogFormValues = { name: '', comuna: '', lat: '', lng: '' };
export const allFilters: CatalogFilters = {
  query: '',
  commune: 'all',
  route: 'all',
  unnamed: false,
  nearby: false,
};
export const sortLabels: Record<CatalogSortKey, string> = {
  name: 'Orden alfabético',
  commune: 'Por comuna',
  routes: 'Más recorridos',
};

const createDraftKey = (kind: CatalogKind) => `uoh-${kind}-create-draft`;

export function readCreateDraft(kind: CatalogKind): CatalogFormValues | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(createDraftKey(kind)) ?? 'null');
    if (typeof value !== 'object' || value === null) return null;
    const draft = value as Record<string, unknown>;
    if (
      typeof draft.name !== 'string' ||
      typeof draft.comuna !== 'string' ||
      typeof draft.lat !== 'string' ||
      typeof draft.lng !== 'string' ||
      (draft.comuna !== '' && !getCommunes().some(([code]) => code === draft.comuna))
    )
      return null;
    return { name: draft.name, comuna: draft.comuna, lat: draft.lat, lng: draft.lng };
  } catch {
    return null;
  }
}

export function saveCreateDraft(kind: CatalogKind, values: CatalogFormValues) {
  try {
    localStorage.setItem(createDraftKey(kind), JSON.stringify(values));
  } catch {}
}

export function removeCreateDraft(kind: CatalogKind) {
  try {
    localStorage.removeItem(createDraftKey(kind));
  } catch {}
}

export function formValuesFrom(item: CatalogRecord): CatalogFormValues {
  return {
    name: item.name,
    comuna: item.comuna ?? '',
    lat: item.lat === null ? '' : String(item.lat),
    lng: item.lng === null ? '' : String(item.lng),
  };
}

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es-CL')
    .trim();

export function communesFor(item: CatalogRecord) {
  return item.comuna ? [item.comuna] : [];
}

export const routeHref = (code: string) => `/rutas?ruta=${encodeURIComponent(code)}`;

const cleanName = (item: CatalogRecord) =>
  item.name
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();

/** Stops imported with only their coordinates (or nothing) as a name. */
export function isUnnamed(item: CatalogRecord, kind: CatalogKind) {
  if (kind !== 'stops') return false;
  const name = cleanName(item);
  const decimalCoordinates = /^[-+]?\d+(?:\.\d+)?\s*,\s*[-+]?\d+(?:\.\d+)?$/.test(name);
  const dmsCoordinates = /^\d+°.*[NS]\s+\d+°.*[EW]$/i.test(name);
  return !name || decimalCoordinates || dmsCoordinates;
}

export function displayName(item: CatalogRecord, kind: CatalogKind) {
  return isUnnamed(item, kind) ? `Parada #${item.id}` : cleanName(item);
}

export function hasActiveFilters(filters: CatalogFilters) {
  return (
    Boolean(filters.query.trim()) ||
    filters.commune !== 'all' ||
    filters.route !== 'all' ||
    filters.unnamed ||
    filters.nearby
  );
}

export function filterRecords(
  items: CatalogRecord[],
  filters: CatalogFilters,
  kind: CatalogKind,
  nearbyIds: ReadonlySet<number> = new Set(),
) {
  const query = normalize(filters.query);
  return items.filter((item) => {
    const communes = communesFor(item);
    const searchText = normalize(
      [
        item.name,
        displayName(item, kind),
        String(item.id),
        item.routeCodes.join(' '),
        communes.map(comunaName).join(' '),
        item.lat,
        item.lng,
      ].join(' '),
    );
    return (
      (!query || searchText.includes(query)) &&
      (filters.commune === 'all' ||
        (filters.commune === 'unassigned' ? communes.length === 0 : communes.includes(filters.commune))) &&
      (filters.route === 'all' || item.routeCodes.includes(filters.route)) &&
      (!filters.unnamed || isUnnamed(item, kind)) &&
      (!filters.nearby || nearbyIds.has(item.id))
    );
  });
}

export function sortRecords(items: CatalogRecord[], key: CatalogSortKey, kind: CatalogKind) {
  const byName = (a: CatalogRecord, b: CatalogRecord) =>
    displayName(a, kind).localeCompare(displayName(b, kind), 'es-CL', { numeric: true, sensitivity: 'base' });
  const compare: Record<CatalogSortKey, (a: CatalogRecord, b: CatalogRecord) => number> = {
    name: byName,
    commune: (a, b) => comunaName(a.comuna).localeCompare(comunaName(b.comuna), 'es-CL') || byName(a, b),
    routes: (a, b) => b.routeCodes.length - a.routeCodes.length || byName(a, b),
  };
  return [...items].sort(compare[key]);
}

export type LocatedRecord = CatalogRecord & { lat: number; lng: number };
export const hasCoordinates = (item: CatalogRecord): item is LocatedRecord =>
  typeof item.lat === 'number' && typeof item.lng === 'number';
