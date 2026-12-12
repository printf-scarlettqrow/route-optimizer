import type { ApiRoute } from '../../../types/routes';
import styles from './RouteComparisons.module.css';

type Props = { route: ApiRoute; routes: ApiRoute[]; comunaLabel: string };
type HistogramBin = { start: number; end: number; count: number; selected: boolean };
type ComparisonCardProps = {
  id: string;
  title: string;
  routeCode: string;
  comunaLabel: string;
  current: number | null;
  peers: number[];
  step: number;
  unit: 'km' | '%';
};

const format = (value: number) => value.toLocaleString('es-CL', { maximumFractionDigits: 1 });

function makeBins(values: number[], step: number, selected: number | null): HistogramBin[] {
  if (!values.length) return [];
  const start = Math.floor(Math.min(...values) / step) * step;
  const end = (Math.floor(Math.max(...values) / step) + 1) * step;
  const bins = Array.from({ length: (end - start) / step }, (_, index) => ({
    start: start + index * step,
    end: start + (index + 1) * step,
    count: 0,
    selected: false,
  }));
  for (const value of values) {
    const index = Math.min(bins.length - 1, Math.max(0, Math.floor((value - start) / step)));
    bins[index].count += 1;
  }
  if (selected !== null) {
    const index = Math.min(bins.length - 1, Math.max(0, Math.floor((selected - start) / step)));
    bins[index].selected = true;
  }
  return bins;
}

/** One saving measure: this route's figure, where it ranks in the commune, and the distribution. */
function ComparisonCard({
  id,
  title,
  routeCode,
  comunaLabel,
  current,
  peers,
  step,
  unit,
}: ComparisonCardProps) {
  const values = current === null ? peers : [...peers, current];
  const bins = makeBins(values, step, current);
  const maximumCount = Math.max(1, ...bins.map((bin) => bin.count));
  const withUnit = (value: number) => (unit === 'km' ? `${format(value)} km` : `${format(value)}%`);
  const rangeOf = (bin: HistogramBin) => `${format(bin.start)}–${format(bin.end)}`;
  const beaten = current === null ? 0 : peers.filter((value) => value < current).length;
  const chartDescription = bins
    .map((bin) => `${rangeOf(bin)} ${unit}: ${bin.count} ${bin.count === 1 ? 'ruta' : 'rutas'}`)
    .join('. ');

  return (
    <article className={styles.card} aria-labelledby={id}>
      <h4 id={id}>{title}</h4>
      {current === null ? (
        <p className={styles.empty}>Esta ruta no tiene distancias para comparar.</p>
      ) : (
        <div className={styles.result}>
          <strong>{withUnit(Math.abs(current))}</strong>
          <span>{current >= 0 ? 'menos' : 'más'} que con el orden ingresado</span>
        </div>
      )}
      {current !== null && peers.length > 0 && (
        <p className={styles.rank}>
          Ahorra más que <b>{beaten}</b> de las {peers.length} otras rutas de {comunaLabel}.
        </p>
      )}
      {bins.length > 0 && (
        <ol
          className={styles.histogram}
          style={{ gridTemplateColumns: `repeat(${bins.length}, minmax(0, 1fr))` }}
          role="img"
          aria-label={`${title}, rutas de ${comunaLabel}. ${chartDescription}. ${routeCode} está en el tramo resaltado.`}
        >
          {bins.map((bin) => (
            <li key={bin.start} data-selected={bin.selected || undefined}>
              <span className={styles.marker}>{bin.selected ? routeCode : ''}</span>
              <span className={styles.count}>{bin.count}</span>
              <span className={styles.plot}>
                <span className={styles.bar} style={{ height: `${(bin.count / maximumCount) * 100}%` }} />
              </span>
              <span className={styles.range}>{rangeOf(bin)}</span>
            </li>
          ))}
        </ol>
      )}
      {bins.length > 0 && (
        <p className={styles.axis}>
          Rutas por tramo de {unit === 'km' ? 'kilómetros ahorrados' : 'porcentaje ahorrado'}
        </p>
      )}
    </article>
  );
}

export default function RouteComparisons({ route, routes, comunaLabel }: Props) {
  const peers = routes.filter((item) => item.id !== route.id && item.comuna === route.comuna);
  const savedKm = (item: ApiRoute) =>
    item.originalKm !== null && item.optimalKm !== null ? item.originalKm - item.optimalKm : null;
  const savedPercent = (item: ApiRoute) =>
    item.originalKm !== null && item.originalKm > 0 && item.optimalKm !== null
      ? ((item.originalKm - item.optimalKm) / item.originalKm) * 100
      : null;
  const known = (values: (number | null)[]) => values.filter((value): value is number => value !== null);

  return (
    <section className={styles.cards} aria-label={`Comparación de ${route.code} con rutas de ${comunaLabel}`}>
      <ComparisonCard
        id="route-saved-km-title"
        title="Kilómetros ahorrados"
        routeCode={route.code}
        comunaLabel={comunaLabel}
        current={savedKm(route)}
        peers={known(peers.map(savedKm))}
        step={5}
        unit="km"
      />
      <ComparisonCard
        id="route-saved-percent-title"
        title="Porcentaje de ahorro"
        routeCode={route.code}
        comunaLabel={comunaLabel}
        current={savedPercent(route)}
        peers={known(peers.map(savedPercent))}
        step={10}
        unit="%"
      />
    </section>
  );
}
