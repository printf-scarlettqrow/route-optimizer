import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { comunaName } from '@/data/catalog';
import { sortLabels, type CatalogFilters, type CatalogSortKey } from './catalogRecords';
import styles from './CatalogBrowser.module.css';

type Props = {
  plural: string;
  filters: CatalogFilters;
  sort: CatalogSortKey;
  communeOptions: string[];
  hasUnassigned: boolean;
  hasUnnamed: boolean;
  /** Records with another one closer than NEARBY_METERS. */
  nearbyCount: number;
  routeOptions: string[];
  onChange: (filters: CatalogFilters) => void;
  onSortChange: (sort: CatalogSortKey) => void;
};

export default function CatalogToolbar({
  plural,
  filters,
  sort,
  communeOptions,
  hasUnassigned,
  hasUnnamed,
  nearbyCount,
  routeOptions,
  onChange,
  onSortChange,
}: Props) {
  return (
    <div className={styles.toolbar} role="search" aria-label={`Buscar y filtrar ${plural}`}>
      <span className={styles.searchControl}>
        <Search aria-hidden="true" />
        <Input
          type="search"
          id="catalog-search"
          placeholder="Buscar por nombre, comuna o recorrido"
          aria-label={`Buscar ${plural} por nombre, comuna o código de ruta`}
          value={filters.query}
          onChange={(event) => onChange({ ...filters, query: event.target.value })}
        />
      </span>
      <div className={styles.filterRow}>
        <select
          id="catalog-commune-filter"
          aria-label="Filtrar por comuna"
          value={filters.commune}
          onChange={(event) => onChange({ ...filters, commune: event.target.value })}
        >
          <option value="all">Todas las comunas</option>
          {communeOptions.map((code) => (
            <option key={code} value={code}>
              {comunaName(code)}
            </option>
          ))}
          {hasUnassigned && <option value="unassigned">Sin comuna asociada</option>}
        </select>
        <select
          id="catalog-route-filter"
          aria-label="Filtrar por recorrido"
          value={filters.route}
          onChange={(event) => onChange({ ...filters, route: event.target.value })}
        >
          <option value="all">Todos los recorridos</option>
          {routeOptions.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </div>
      <div className={styles.filterRow}>
        <select
          aria-label="Ordenar"
          value={sort}
          onChange={(event) => onSortChange(event.target.value as CatalogSortKey)}
        >
          {Object.entries(sortLabels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        {hasUnnamed && (
          <label className={styles.toggleFilter}>
            <input
              type="checkbox"
              checked={filters.unnamed}
              onChange={(event) => onChange({ ...filters, unnamed: event.target.checked })}
            />
            Solo sin nombre
          </label>
        )}
        {nearbyCount > 0 && (
          <label className={styles.toggleFilter}>
            <input
              type="checkbox"
              checked={filters.nearby}
              onChange={(event) => onChange({ ...filters, nearby: event.target.checked })}
            />
            {plural === 'paradas' ? 'Muy cercanas' : 'Muy cercanos'} ({nearbyCount})
          </label>
        )}
      </div>
    </div>
  );
}
