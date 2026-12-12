import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { chartColumns, DistancePair } from './DistanceBars';
import { formatKm, formatNumber } from './format';
import type { CommuneSummary } from './dashboardSummary';
import styles from './HomePage.module.css';

function describeVariation(variation: number | null) {
  if (variation === null) {
    return { label: 'sin base de comparación', icon: Minus, className: styles.distanceDeltaNeutral };
  }
  if (variation > 0) {
    return {
      label: `reducción del ${formatNumber(variation)}%`,
      icon: ArrowDown,
      className: styles.distanceDeltaSaving,
    };
  }
  if (variation < 0) {
    return {
      label: `aumento del ${formatNumber(Math.abs(variation))}%`,
      icon: ArrowUp,
      className: styles.distanceDeltaIncrease,
    };
  }
  return { label: 'sin variación', icon: Minus, className: styles.distanceDeltaNeutral };
}

export default function CommuneDistanceChart({ communes }: { communes: CommuneSummary[] }) {
  if (!communes.length) return <p className={styles.chartEmpty}>No hay distancias comparables por comuna.</p>;
  const max = Math.max(1, ...communes.map((item) => Math.max(item.originalKm, item.optimizedKm))) * 1.12;
  return (
    <div
      className={styles.communeRoutesChart}
      role="group"
      aria-label="Comparación de distancia por comuna"
      style={{ gridTemplateColumns: chartColumns(communes.length) }}
    >
      {communes.map((item, index) => {
        const variation =
          item.originalKm > 0 ? ((item.originalKm - item.optimizedKm) / item.originalKm) * 100 : null;
        const { label, icon: DeltaIcon, className } = describeVariation(variation);
        return (
          <div
            className={styles.communeChartStage}
            key={item.code}
            role="img"
            aria-label={`${item.name}: original ${formatKm(item.originalKm)}, optimizada ${formatKm(item.optimizedKm)}, ${label}.`}
          >
            <div className={styles.communeChartStageHead}>
              <span>{item.name}</span>
              <div className={`${styles.distanceDelta} ${className}`} aria-hidden="true">
                {variation !== null && <DeltaIcon size={12} strokeWidth={2.3} />}
                {variation === null ? 'Sin base' : `${formatNumber(Math.abs(variation))}%`}
              </div>
            </div>
            <DistancePair
              index={index}
              original={{ height: (item.originalKm / max) * 100, label: formatKm(item.originalKm) }}
              optimized={{ height: (item.optimizedKm / max) * 100, label: formatKm(item.optimizedKm) }}
            />
          </div>
        );
      })}
    </div>
  );
}
