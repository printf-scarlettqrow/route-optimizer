import HelpTour from '../../components/layout/HelpTour';
import KpiAhorroKm, { type KpiAhorroKmProps } from './KpiAhorroKm';
import MetricCard from './MetricCard';
import { formatNumber } from './format';
import { dashboardGuideSteps } from './homeGuides';
import type { summarizeDashboard } from './dashboardSummary';
import styles from './HomePage.module.css';

type Props = { summary: ReturnType<typeof summarizeDashboard>; savings: KpiAhorroKmProps };

export function GlobalSummarySkeleton() {
  return (
    <section className={styles.section} aria-labelledby="global-title">
      <div className={styles.sectionHeading}>
        <h2 id="global-title">Resumen general</h2>
      </div>
      <div className={styles.globalKpiLayout}>
        <KpiAhorroKm kmOriginal={0} kmOptimizado={0} rutasComparables={0} comparaciones={[]} loading />
        <div className={styles.smallKpiGrid} aria-hidden="true">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className={`${styles.metric} ${styles.metricSmall} ${styles.metricSkeleton}`} />
          ))}
        </div>
      </div>
    </section>
  );
}

export default function GlobalSummary({ summary, savings }: Props) {
  return (
    <section className={styles.section} aria-labelledby="global-title">
      <div className={styles.sectionHeading}>
        <div className={styles.titleWithHelp}>
          <h2 id="global-title">Resumen general</h2>
          <HelpTour steps={dashboardGuideSteps} label="Ayuda del dashboard" />
        </div>
      </div>
      <div className={styles.globalKpiLayout} id="dashboard-global-kpis">
        <KpiAhorroKm {...savings} />
        <div className={styles.smallKpiGrid}>
          <MetricCard
            label="Rutas operadas"
            value={summary.routeCount}
            note={`${formatNumber(summary.newRoutes)} ${summary.newRoutes === 1 ? 'ruta nueva registrada' : 'rutas nuevas registradas'}`}
          />
          <MetricCard label="Establecimientos" value={summary.schools} note="Integrados en el sistema" />
          <MetricCard label="Paradas" value={summary.stops} note="Informadas en el sistema" />
          <MetricCard
            label="Estudiantes atendidos"
            value={summary.studentsKnown ? summary.students : null}
            note="Estudiantes totales declarados"
          />
        </div>
      </div>
    </section>
  );
}
