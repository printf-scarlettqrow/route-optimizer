import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Copy, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { comunaName } from '@/data/catalog';
import {
  communesFor,
  displayName,
  hasCoordinates,
  routeHref,
  type CatalogKind,
  type CatalogRecord,
} from './catalogRecords';
import { formatDistance, type NearbyPoint } from './coordinates';
import styles from './CatalogBrowser.module.css';

type Props = {
  kind: CatalogKind;
  item: CatalogRecord;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** Stops only: swap this stop for another on every route that uses it. */
  onReplace?: () => void;
  /** Records of the same kind closer than NEARBY_METERS, nearest first. */
  nearby: NearbyPoint<CatalogRecord>[];
  onSelectNearby: (id: number) => void;
};

export default function CatalogRecordCard({
  kind,
  item,
  collapsed,
  onToggleCollapsed,
  onEdit,
  onDelete,
  onReplace,
  nearby,
  onSelectNearby,
}: Props) {
  const [copied, setCopied] = useState(false);
  const title = displayName(item, kind);
  const pronoun = kind === 'stops' ? 'la' : 'lo';
  const communes = communesFor(item);
  const routeCount = item.routeCodes.length;
  const located = hasCoordinates(item);
  const coordinates = located ? `${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}` : null;

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copyCoordinates = () => {
    if (!coordinates) return;
    void navigator.clipboard?.writeText(coordinates).then(() => setCopied(true));
  };

  return (
    <article
      className={styles.recordCard}
      data-collapsed={collapsed || undefined}
      aria-labelledby="catalog-card-title"
    >
      <header className={styles.cardHeader}>
        <div>
          <h2 id="catalog-card-title">{title}</h2>
          <p className={styles.cardMeta}>
            {communes.length ? communes.map(comunaName).join(' · ') : 'Sin comuna asociada'}
          </p>
        </div>
        <button
          type="button"
          className={styles.iconButton}
          aria-expanded={!collapsed}
          aria-controls="catalog-card-body"
          aria-label={collapsed ? 'Mostrar ficha' : 'Minimizar ficha'}
          title={collapsed ? 'Mostrar ficha' : 'Minimizar ficha'}
          onClick={onToggleCollapsed}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      </header>

      {!collapsed && (
        <div id="catalog-card-body" className={styles.cardBody}>
          {coordinates ? (
            <div className={styles.cardCoordinates}>
              <span>{coordinates}</span>
              <button
                type="button"
                className={styles.iconButton}
                aria-label={copied ? 'Coordenadas copiadas' : 'Copiar coordenadas'}
                title={copied ? 'Copiadas' : 'Copiar coordenadas'}
                onClick={copyCoordinates}
              >
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              </button>
            </div>
          ) : (
            <p className={styles.cardWarning}>
              Sin coordenadas: no aparece en el mapa. Usa Editar para ubicar{pronoun}.
            </p>
          )}

          {nearby.length > 0 && (
            <div className={styles.cardNearby} role="note">
              <p>
                {kind === 'stops' ? 'Muy cerca de otra parada' : 'Muy cerca de otro establecimiento'}. Si es
                el mismo lugar,{' '}
                {routeCount === 0
                  ? `elimína${pronoun}`
                  : onReplace
                    ? 'usa Reemplazar'
                    : 'corrige la ubicación'}
                .
              </p>
              <ul>
                {nearby.map((point) => (
                  <li key={point.item.id}>
                    <button type="button" onClick={() => onSelectNearby(point.item.id)}>
                      {displayName(point.item, kind)}
                    </button>
                    <span>{formatDistance(point.meters)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className={styles.cardRoutes}>
            <h3>{routeCount === 1 ? '1 recorrido' : `${routeCount} recorridos`}</h3>
            {routeCount ? (
              <p>
                {item.routeCodes.map((code, index) => (
                  <Fragment key={code}>
                    {index > 0 && ' '}
                    <Link to={routeHref(code)} className={styles.routeChip}>
                      {code}
                    </Link>
                  </Fragment>
                ))}
              </p>
            ) : (
              <p className={styles.muted}>Aún no forma parte de ningún recorrido.</p>
            )}
          </div>

          <footer className={styles.cardActions}>
            <Button type="button" onClick={onEdit}>
              Editar
            </Button>
            {located && (
              <Button
                variant="outline"
                nativeButton={false}
                render={
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}`}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                Google Maps
                <ExternalLink aria-hidden="true" />
              </Button>
            )}
            {routeCount === 0 ? (
              <Button
                type="button"
                variant="ghost"
                className="ml-auto text-[var(--negative)] hover:bg-[var(--negative-tint)]"
                onClick={onDelete}
              >
                Eliminar
              </Button>
            ) : (
              onReplace && (
                <Button type="button" variant="ghost" className="ml-auto" onClick={onReplace}>
                  Reemplazar…
                </Button>
              )
            )}
          </footer>
        </div>
      )}
    </article>
  );
}
