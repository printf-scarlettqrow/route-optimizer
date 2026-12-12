import { chartColumns, DistancePair } from './DistanceBars';
import { formatNumber } from './format';
import type { DistanceBin } from './histogram';
import styles from './HomePage.module.css';

export default function DistanceHistogramChart({ bins }: { bins: DistanceBin[] }) {
  if (!bins.length)
    return <p className={styles.chartEmpty}>No hay distancias comparables para esta comuna.</p>;
  const max = Math.max(1, ...bins.map((bin) => Math.max(bin.original, bin.optimized))) * 1.12;
  return (
    <div
      className={`${styles.communeRoutesChart} ${styles.barsVisible}`}
      role="group"
      aria-label="Histograma de rutas por intervalo de distancia"
      style={{ gridTemplateColumns: chartColumns(bins.length) }}
    >
      {bins.map((bin, index) => (
        <div
          className={styles.communeChartStage}
          key={bin.start}
          role="img"
          aria-label={`${formatNumber(bin.start)} a ${formatNumber(bin.end)} km: ${formatNumber(bin.original)} rutas originales y ${formatNumber(bin.optimized)} optimizadas.`}
        >
          <div className={styles.communeChartStageHead}>
            <span>
              {formatNumber(bin.start)}–{formatNumber(bin.end)} km
            </span>
          </div>
          <DistancePair
            index={index}
            original={{ height: (bin.original / max) * 100, label: formatNumber(bin.original) }}
            optimized={{ height: (bin.optimized / max) * 100, label: formatNumber(bin.optimized) }}
          />
        </div>
      ))}
    </div>
  );
}
