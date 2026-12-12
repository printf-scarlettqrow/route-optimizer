import { chartColumns } from './DistanceBars';
import { formatNumber } from './format';
import type { CommuneSummary } from './dashboardSummary';
import styles from './HomePage.module.css';

export default function CommuneRoutesChart({ communes }: { communes: CommuneSummary[] }) {
  if (!communes.length) return <p className={styles.chartEmpty}>No hay comunas con rutas registradas.</p>;
  const max = Math.max(10, Math.ceil(Math.max(0, ...communes.map((item) => item.routes)) / 10) * 10);
  return (
    <div
      className={styles.communeRoutesChart}
      role="group"
      aria-label="Cantidad de rutas por comuna"
      style={{ gridTemplateColumns: chartColumns(communes.length) }}
    >
      {communes.map((item, index) => (
        <div
          className={styles.communeChartStage}
          key={item.name}
          role="group"
          aria-label={`${item.name}: ${formatNumber(item.routes)} rutas`}
        >
          <div className={styles.communeChartStageHead}>
            <span>{item.name}</span>
            <strong>{formatNumber(item.routes)}</strong>
          </div>
          <div className={styles.communeChartPlot}>
            <span
              className={styles.communeChartBar}
              style={{ height: `${(item.routes / max) * 100}%`, animationDelay: `${index * 30}ms` }}
              aria-hidden="true"
            />
          </div>
        </div>
      ))}
    </div>
  );
}
