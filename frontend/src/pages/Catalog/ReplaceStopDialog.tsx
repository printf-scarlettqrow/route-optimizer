import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { comunaName } from '@/data/catalog';
import { allFilters, displayName, filterRecords, hasCoordinates, type CatalogRecord } from './catalogRecords';
import { distanceMeters, formatDistance } from './coordinates';
import styles from './CatalogBrowser.module.css';

type Props = {
  stop: CatalogRecord;
  stops: CatalogRecord[];
  saving: boolean;
  error: string;
  onClose: () => void;
  onReplace: (replacementId: number, deleteOriginal: boolean) => void;
};

const shownCandidates = 40;

export default function ReplaceStopDialog({ stop, stops, saving, error, onClose, onReplace }: Props) {
  const [query, setQuery] = useState('');
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [deleteOriginal, setDeleteOriginal] = useState(true);
  const title = displayName(stop, 'stops');
  const routeList = stop.routeCodes.join(', ');

  // Same commune only (the server refuses others); nearest first, since duplicates sit close by.
  const candidates = useMemo(() => {
    const sameCommune = stops.filter((item) => item.id !== stop.id && item.comuna === stop.comuna);
    const matching = filterRecords(sameCommune, { ...allFilters, query }, 'stops');
    const origin = hasCoordinates(stop) ? stop : null;
    return matching
      .map((item) => ({
        item,
        meters: origin && hasCoordinates(item) ? distanceMeters(origin, item) : Number.POSITIVE_INFINITY,
      }))
      .sort((a, b) => a.meters - b.meters)
      .slice(0, shownCandidates);
  }, [stops, stop, query]);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent className={`${styles.formDialog} sm:max-w-[520px]`}>
        <DialogHeader>
          <DialogTitle>Reemplazar parada</DialogTitle>
          <DialogDescription>
            La parada que elijas ocupará el lugar de «{title}» en {routeList}. Esos recorridos quedarán por
            recalcular.
          </DialogDescription>
        </DialogHeader>
        <form
          className={styles.catalogForm}
          onSubmit={(event) => {
            event.preventDefault();
            if (chosenId !== null) onReplace(chosenId, deleteOriginal);
          }}
        >
          <span className={styles.searchControl}>
            <Search aria-hidden="true" />
            <Input
              type="search"
              autoFocus
              placeholder={`Buscar en ${comunaName(stop.comuna)}`}
              aria-label="Buscar parada de reemplazo"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </span>
          <div className={styles.replaceOptions} role="radiogroup" aria-label="Parada de reemplazo">
            {candidates.length ? (
              candidates.map(({ item, meters }) => (
                <label key={item.id} className={styles.replaceOption}>
                  <input
                    type="radio"
                    name="replacement"
                    checked={chosenId === item.id}
                    onChange={() => setChosenId(item.id)}
                  />
                  <span>
                    <span className={styles.listName}>{displayName(item, 'stops')}</span>
                    <span className={styles.listMeta}>
                      {Number.isFinite(meters) ? `a ${formatDistance(meters)}` : 'Sin ubicación'}
                      {' · '}
                      {item.routeCodes.length === 1 ? '1 recorrido' : `${item.routeCodes.length} recorridos`}
                    </span>
                  </span>
                </label>
              ))
            ) : (
              <p className={styles.listEmpty}>Ninguna parada de {comunaName(stop.comuna)} coincide.</p>
            )}
          </div>
          <label className={`${styles.toggleFilter} ${styles.wrapLabel}`}>
            <input
              type="checkbox"
              checked={deleteOriginal}
              onChange={(event) => setDeleteOriginal(event.target.checked)}
            />
            Eliminar «{title}» del catálogo después
          </label>
          {error && (
            <p className={styles.mutationError} role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving || chosenId === null}>
              {saving ? 'Reemplazando…' : 'Reemplazar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
