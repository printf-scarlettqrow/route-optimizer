import HelpTour from '../../components/layout/HelpTour';
import type { DashboardData } from '../../types/dashboard';
import DistanceHistogramChart from './DistanceHistogramChart';
import { DistanceLegend } from './DistanceBars';
import KpiAhorroKm, { type KpiAhorroKmProps } from './KpiAhorroKm';
import MetricCard from './MetricCard';
import StudentLevelsChart from './StudentLevelsChart';
import { hasStudentTotals, metricByKey, sumStudents } from './dashboardSummary';
import { formatNumber } from './format';
import { makeDistanceHistogram } from './histogram';
import { communeDashboardGuideSteps } from './homeGuides';
import { summarizeRouteSavings } from './savings';
import styles from './HomePage.module.css';

type Props = {
  dashboard: DashboardData;
  comuna: string;
  communeName: string;
  globalSavings: KpiAhorroKmProps;
};

export default function CommuneDetail({ dashboard, comuna, communeName, globalSavings }: Props) {
  const routes = dashboard.routes.filter((route) => route.comuna === comuna);
  const savings = summarizeRouteSavings(routes);
  const histogramBins = makeDistanceHistogram(routes).bins;
  const metric = (key: string) => metricByKey(dashboard, key)?.byComuna[comuna] ?? 0;

  const students = sumStudents(routes);
  const studentsKnown = hasStudentTotals(routes);
  const totalStudents = sumStudents(dashboard.routes);
  const studentShare = studentsKnown && totalStudents > 0 ? (students / totalStudents) * 100 : null;
  const totalSavedKm = globalSavings.kmOriginal - globalSavings.kmOptimizado;
  const savingsShare =
    totalSavedKm > 0 && savings.comparaciones.length > 0
      ? ((savings.kmOriginal - savings.kmOptimizado) / totalSavedKm) * 100
      : null;

  return (
    <>
      <section className={styles.section} aria-labelledby="comuna-title">
        <div className={styles.sectionHeading}>
          <div className={styles.titleWithHelp}>
            <h2 id="comuna-title">{communeName}</h2>
            <HelpTour steps={communeDashboardGuideSteps} label="Ayuda del detalle por comuna" />
          </div>
          {savingsShare !== null && (
            <div
              className={styles.savingsShare}
              aria-label={`Participación del ahorro total: ${formatNumber(savingsShare)} por ciento`}
            >
              <span>Participación del ahorro total</span>
              <strong>{formatNumber(savingsShare)} %</strong>
            </div>
          )}
        </div>
        <div className={styles.localKpiLayout} id="dashboard-commune-kpis">
          <div className={styles.smallKpiGrid}>
            <MetricCard label="Rutas" value={metric('routes')} note="Pasan por esta comuna" />
            <MetricCard
              label="Establecimientos"
              value={metric('establishments')}
              note="Destinos de esta comuna"
            />
            <MetricCard label="Paradas" value={metric('stops')} note="Paradas dentro de la comuna" />
            <MetricCard
              label="Estudiantes"
              value={studentsKnown ? students : null}
              note={
                studentShare === null
                  ? 'Sin total de estudiantes disponible'
                  : `${formatNumber(studentShare)}% del total registrado`
              }
            />
          </div>
          <KpiAhorroKm {...savings} titleId="commune-savings-title" />
        </div>
      </section>

      <section className={styles.section} aria-labelledby="charts-title">
        <div className={styles.sectionHeading}>
          <h2 id="charts-title">Distancias y niveles estudiantiles</h2>
        </div>
        <div className={styles.chartGrid}>
          <article className={styles.chartCard} id="dashboard-distance-histogram">
            <div className={`${styles.chartTitle} ${styles.distanceChartTitle}`}>
              <div>
                <h3>Distribución de distancias</h3>
                <p>Comparativa de rutas por rangos de distancia</p>
              </div>
              {histogramBins.length > 0 && <DistanceLegend label="Series del histograma" />}
            </div>
            <DistanceHistogramChart bins={histogramBins} />
          </article>
          <article className={styles.chartCard} id="dashboard-student-levels">
            <div className={styles.chartTitle}>
              <div>
                <h3>Estudiantes por nivel</h3>
                <p>Conteo por nivel registrado en {communeName}.</p>
              </div>
            </div>
            <StudentLevelsChart
              routes={routes}
              ariaCommuneName={dashboard.comunaKm.find((item) => item.code === comuna)?.name ?? comuna}
            />
          </article>
        </div>
      </section>
    </>
  );
}
