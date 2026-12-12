import type { RouteDistanceComparison } from './savings';
import { groupRouteComparisons } from './savings';
import styles from './KpiAhorroKm.module.css';

const formatKm = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });

export default function Sparkline({ comparisons }: { comparisons: RouteDistanceComparison[] }) {
  const groups = groupRouteComparisons(comparisons);
  if (groups.length < 2) return null;

  let originalMin = Infinity;
  let originalMax = -Infinity;
  let optimizedMin = Infinity;
  let optimizedMax = -Infinity;
  for (const group of groups) {
    originalMin = Math.min(originalMin, group.originalKm);
    originalMax = Math.max(originalMax, group.originalKm);
    optimizedMin = Math.min(optimizedMin, group.optimalKm);
    optimizedMax = Math.max(optimizedMax, group.optimalKm);
  }

  const min = Math.min(originalMin, optimizedMin);
  const max = Math.max(originalMax, optimizedMax);
  const y = (value: number) => (max === min ? 32 : 60 - ((value - min) / (max - min)) * 56);
  const points = groups.map((group, index) => ({
    x: 4 + (index / (groups.length - 1)) * 272,
    originalY: y(group.originalKm),
    optimizedY: y(group.optimalKm),
  }));
  const pathFor = (key: 'originalY' | 'optimizedY') =>
    points
      .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(2)},${point[key].toFixed(2)}`)
      .join(' ');
  const ariaLabel = `Kilómetros promedio por grupo de rutas comparables, ordenadas por distancia original creciente. Original: de ${formatKm.format(originalMin)} a ${formatKm.format(originalMax)} km; optimizada: de ${formatKm.format(optimizedMin)} a ${formatKm.format(optimizedMax)} km.`;

  return (
    <svg className={styles.sparkline} viewBox="0 0 280 64" role="img" aria-label={ariaLabel}>
      <path
        className={`${styles.sparklinePath} ${styles.originalPath}`}
        d={pathFor('originalY')}
        pathLength="1"
      />
      <path
        className={`${styles.sparklinePath} ${styles.optimizedPath}`}
        d={pathFor('optimizedY')}
        pathLength="1"
      />
    </svg>
  );
}
