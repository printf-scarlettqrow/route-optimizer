import { useEffect, useRef, type KeyboardEvent } from 'react';
import { comunaName } from '@/data/catalog';
import {
  communesFor,
  displayName,
  hasCoordinates,
  type CatalogKind,
  type CatalogRecord,
} from './catalogRecords';
import styles from './CatalogBrowser.module.css';

type Props = {
  kind: CatalogKind;
  items: CatalogRecord[];
  selectedId: number | null;
  onSelect: (id: number) => void;
};

export default function CatalogList({ kind, items, selectedId, onSelect }: Props) {
  const list = useRef<HTMLUListElement>(null);

  // A point picked on the map brings its row into view.
  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>(`[data-id="${selectedId}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  const moveSelection = (event: KeyboardEvent<HTMLUListElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || !items.length) return;
    event.preventDefault();
    const current = items.findIndex((item) => item.id === selectedId);
    const next = items[Math.min(items.length - 1, Math.max(0, current + step))];
    onSelect(next.id);
    list.current?.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus();
  };

  return (
    <ul ref={list} className={styles.list} aria-label="Resultados" onKeyDown={moveSelection}>
      {items.map((item, index) => {
        const communes = communesFor(item);
        const routeCount = item.routeCodes.length;
        return (
          <li key={item.id}>
            <button
              type="button"
              className={styles.listItem}
              data-id={item.id}
              id={index === 0 ? 'catalog-first-record-details' : undefined}
              aria-current={item.id === selectedId || undefined}
              onClick={() => onSelect(item.id)}
            >
              <span className={styles.listName}>{displayName(item, kind)}</span>
              <span className={styles.listMeta}>
                {communes.length ? communes.map(comunaName).join(' · ') : 'Sin comuna'}
                <span aria-hidden="true"> · </span>
                {routeCount === 0
                  ? 'Sin recorridos'
                  : routeCount === 1
                    ? '1 recorrido'
                    : `${routeCount} recorridos`}
                {!hasCoordinates(item) && <span className={styles.listWarning}> · Sin ubicación</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
