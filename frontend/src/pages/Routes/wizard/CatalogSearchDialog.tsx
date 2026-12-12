import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { MapPin, Plus } from 'lucide-react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '../../../components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog';
import { comunaName } from '../../../data/catalog';
import { getRoadDistanceMatrix, listSchools, listStops } from '../../../data/routes';
import type { ComunaCode } from '../../../types/dashboard';
import type { SchoolCatalogRecord, StopCatalogRecord } from '../../../types/routes';
import ErrorNotice from '../components/ErrorNotice';
import { formatKm } from '../routeDisplay';
import styles from './RouteWizard.module.css';
import type { StopDraft } from '../stopDraft';
import type { CatalogSearchKind } from './useCatalogSearch';

type CatalogItem = SchoolCatalogRecord | StopCatalogRecord;
type RoadDistances = Record<string, Record<string, number | null>>;

function useCatalogResults(kind: CatalogSearchKind | null, comuna: ComunaCode, query: string) {
  const [results, setResults] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!kind) return;
    let active = true;
    const search = kind === 'school' ? listSchools : listStops;
    setLoading(true);
    setError('');
    void search(comuna, query)
      .then((items) => {
        if (active) setResults(items);
      })
      .catch(() => {
        if (active) {
          setResults([]);
          setError('No se pudo cargar la lista. Inténtalo nuevamente.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [kind, comuna, query]);
  return { results, loading, error };
}

/** Road distance from each candidate stop to each school, fetched in matrix batches of at most 100 points. */
function useCandidateRoadDistances(enabled: boolean, results: CatalogItem[], schools: SchoolCatalogRecord[]) {
  const [distances, setDistances] = useState<RoadDistances>({});
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled || !results.length || !schools.length) {
      setDistances({});
      setLoading(false);
      setFailed(false);
      return;
    }
    let active = true;
    const stopsForDistance = results.filter((item): item is StopCatalogRecord => !('paradaId' in item));
    const schoolParadaIds = schools.map(({ paradaId }) => paradaId);
    const loaded: RoadDistances = {};
    setDistances({});
    setFailed(false);
    setLoading(stopsForDistance.length > 0);
    const loadRoadDistances = async () => {
      const batchSize = 100 - schoolParadaIds.length;
      try {
        for (let offset = 0; offset < stopsForDistance.length; offset += batchSize) {
          const batch = stopsForDistance.slice(offset, offset + batchSize);
          const ids = [...new Set([...batch.map(({ id }) => Number(id)), ...schoolParadaIds])];
          const { parada_ids: idsReturned, matrix_km: matrix } = await getRoadDistanceMatrix(ids);
          if (!active) return;
          const indexById = new Map<number, number>(idsReturned.map((id, index) => [id, index]));
          for (const stop of batch) {
            const row = indexById.get(Number(stop.id));
            if (row === undefined) throw new Error('No se encontró la distancia vial de la parada.');
            loaded[stop.id] = Object.fromEntries(
              schools.map((school) => {
                const column = indexById.get(school.paradaId);
                if (column === undefined) throw new Error('No se encontró la distancia vial al colegio.');
                return [school.id, matrix[row][column] ?? null];
              }),
            );
          }
          setDistances((current) => ({ ...current, ...loaded }));
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    const timer = window.setTimeout(() => void loadRoadDistances(), 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [enabled, results, schools]);
  return { distances, loading, failed };
}

type Props = {
  kind: CatalogSearchKind | null;
  query: string;
  onQueryChange: (query: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  comuna: ComunaCode;
  schools: SchoolCatalogRecord[];
  stops: StopDraft[];
  onSelect: (item: CatalogItem) => void;
  onClose: () => void;
  /** Stop search only: creates a new catalog stop, named after the query. */
  onCreateStop?: (name: string) => void;
};

export default function CatalogSearchDialog({
  kind,
  query,
  onQueryChange,
  searchRef,
  comuna,
  schools,
  stops,
  onSelect,
  onClose,
  onCreateStop,
}: Props) {
  const catalog = useCatalogResults(kind, comuna, query);
  const road = useCandidateRoadDistances(kind === 'stop' && !catalog.loading, catalog.results, schools);
  const availableResults =
    kind === 'stop'
      ? catalog.results.filter((item) => !stops.some((stop) => stop.id === item.id))
      : catalog.results;
  const searchLabel = kind === 'school' ? 'Buscar colegio o dirección' : 'Buscar parada o dirección';
  const noMatches = 'No encontramos coincidencias. Prueba otro nombre o dirección.';

  return (
    <Dialog
      open={kind !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className={styles.searchDialog} data-picker="school-selection">
        <DialogHeader>
          <DialogTitle>{kind === 'school' ? 'Selecciona un colegio' : 'Selecciona una parada'}</DialogTitle>
          <DialogDescription>
            Elige {kind === 'school' ? 'un colegio' : 'una parada'} de {comunaName(comuna)}. Busca por nombre
            o dirección.
          </DialogDescription>
        </DialogHeader>
        <Command shouldFilter={false} className={styles.command}>
          <CommandInput
            className={styles.commandInput}
            ref={searchRef}
            value={query}
            onValueChange={onQueryChange}
            placeholder={searchLabel}
            aria-label={searchLabel}
          />
          {!catalog.loading && !catalog.error && (
            <p className={styles.resultCount} aria-live="polite">
              {availableResults.length} {availableResults.length === 1 ? 'resultado' : 'resultados'}
              {query.trim() ? ' para tu búsqueda' : ` en ${comunaName(comuna)}`}
            </p>
          )}
          <CommandList className={styles.commandList} aria-busy={catalog.loading || road.loading}>
            <CommandEmpty>
              {catalog.loading ? (
                <span role="status">Cargando opciones…</span>
              ) : catalog.error ? null : !availableResults.length &&
                kind === 'stop' &&
                catalog.results.length ? (
                'Ya agregaste todas las paradas que coinciden.'
              ) : (
                noMatches
              )}
            </CommandEmpty>
            {catalog.error ? (
              <CommandGroup>
                <ErrorNotice title="No se pudieron cargar las opciones" message={catalog.error} />
              </CommandGroup>
            ) : (
              <CommandGroup>
                {availableResults.map((item) => (
                  <CommandItem
                    className={styles.commandItem}
                    key={item.id}
                    value={item.id}
                    onSelect={() => onSelect(item)}
                  >
                    <MapPin className={styles.resultIcon} aria-hidden="true" />
                    <div className={styles.resultText}>
                      <strong>{item.name}</strong>
                      {!!item.address && <small>{item.address}</small>}
                      {kind === 'stop' && (
                        <div className={styles.resultDistances}>
                          {schools.map((school) => (
                            <SchoolDistance
                              key={school.id}
                              schoolName={school.name}
                              distance={road.distances[item.id]?.[school.id]}
                              loading={catalog.loading || road.loading}
                            />
                          ))}
                          <small>
                            {road.failed ? 'Distancia por calles no disponible' : 'Distancia por calles'}
                          </small>
                        </div>
                      )}
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
        {kind === 'stop' && onCreateStop && !catalog.loading && (
          <button type="button" className={styles.searchCreate} onClick={() => onCreateStop(query.trim())}>
            <Plus aria-hidden="true" />
            {query.trim() ? `¿No está? Crear «${query.trim()}» como parada nueva` : 'Crear parada nueva'}
          </button>
        )}
      </DialogContent>
    </Dialog>
  );
}

type SchoolDistanceProps = { schoolName: string; distance: number | null | undefined; loading: boolean };

function SchoolDistance({ schoolName, distance, loading }: SchoolDistanceProps) {
  const label =
    typeof distance === 'number'
      ? `${formatKm(distance)} km`
      : distance === null
        ? 'Sin ruta'
        : loading
          ? 'Calculando…'
          : 'No disponible';
  const description = `${schoolName}: ${label} por calles`;
  return (
    <span className={styles.distance} aria-label={description} title={description}>
      <span>{schoolName.split(',')[0].trim()}</span>
      <strong>{label}</strong>
    </span>
  );
}
