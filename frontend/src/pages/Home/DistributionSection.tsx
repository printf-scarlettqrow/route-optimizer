import { useEffect, useRef, useState } from 'react';
import CommuneDistanceChart from './CommuneDistanceChart';
import CommuneRoutesChart from './CommuneRoutesChart';
import { DistanceLegend } from './DistanceBars';
import { prefersReducedMotion } from './format';
import type { CommuneSummary } from './dashboardSummary';
import styles from './HomePage.module.css';

function useRevealOnScroll() {
  const routesChartRef = useRef<HTMLElement>(null);
  const distanceChartRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState({ routes: false, distance: false });

  useEffect(() => {
    const routesChart = routesChartRef.current;
    const distanceChart = distanceChartRef.current;
    if (!routesChart || !distanceChart) return;
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
      setVisible({ routes: true, distance: true });
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const key = entry.target === routesChart ? 'routes' : 'distance';
          setVisible((current) => (current[key] ? current : { ...current, [key]: true }));
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.2 },
    );
    observer.observe(routesChart);
    observer.observe(distanceChart);
    return () => observer.disconnect();
  }, []);

  return { routesChartRef, distanceChartRef, visible };
}

export default function DistributionSection({ communes }: { communes: CommuneSummary[] }) {
  const { routesChartRef, distanceChartRef, visible } = useRevealOnScroll();
  const distanceCommunes = communes.filter((item) => item.comparableRoutes > 0);
  const cardClass = (isVisible: boolean) => `${styles.chartCard} ${isVisible ? styles.barsVisible : ''}`;

  return (
    <section className={styles.section} aria-labelledby="distribution-title">
      <div className={styles.sectionHeading}>
        <h2 id="distribution-title">Distribución por comuna</h2>
      </div>
      <div className={`${styles.chartGrid} ${styles.overviewChartGrid}`} id="dashboard-distribution-charts">
        <article ref={routesChartRef} className={cardClass(visible.routes)}>
          <div className={styles.chartTitle}>
            <div>
              <h3>Rutas por comuna</h3>
              <p>Cantidad total de recorridos asignados a cada sector.</p>
            </div>
          </div>
          <CommuneRoutesChart communes={communes} />
        </article>
        <article ref={distanceChartRef} className={cardClass(visible.distance)}>
          <div className={`${styles.chartTitle} ${styles.distanceChartTitle}`}>
            <div>
              <h3>Distancia por comuna</h3>
              <p className={styles.distanceChartDescription}>Kilómetros ahorrados tras rediseño de rutas.</p>
            </div>
            {distanceCommunes.length > 0 && <DistanceLegend label="Series del gráfico" />}
          </div>
          <CommuneDistanceChart communes={distanceCommunes} />
        </article>
      </div>
    </section>
  );
}
