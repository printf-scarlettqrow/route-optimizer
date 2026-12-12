import type { ReactNode } from 'react';
import styles from './HomePage.module.css';

export const chartColumns = (count: number) => `repeat(${Math.max(count, 1)}, minmax(0, 1fr))`;

export function DistanceLegend({ label }: { label: string }) {
  return (
    <div className={styles.distanceLegend} aria-label={label}>
      <span>
        <i className={`${styles.distanceSwatch} ${styles.distanceSwatchOriginal}`} aria-hidden="true" />
        Original
      </span>
      <span>
        <i className={`${styles.distanceSwatch} ${styles.distanceSwatchOptimized}`} aria-hidden="true" />
        Optimizada
      </span>
    </div>
  );
}

type Series = { height: number; label: ReactNode };

function DistanceSeries({ height, label, barClass, delay }: Series & { barClass: string; delay: string }) {
  return (
    <div className={styles.distanceSeries}>
      <span className={styles.distanceValue} style={{ bottom: `calc(${height}% + 4px)` }}>
        {label}
      </span>
      <span
        className={`${styles.distanceBar} ${barClass}`}
        style={{ height: `${height}%`, animationDelay: delay }}
      />
    </div>
  );
}

export function DistancePair({
  original,
  optimized,
  index,
}: {
  original: Series;
  optimized: Series;
  index: number;
}) {
  const delay = `${index * 30}ms`;
  return (
    <div className={styles.communeChartPlot}>
      <div className={styles.distancePair} aria-hidden="true">
        <DistanceSeries {...original} barClass={styles.originalDistanceBar} delay={delay} />
        <DistanceSeries {...optimized} barClass={styles.optimizedDistanceBar} delay={delay} />
      </div>
    </div>
  );
}
