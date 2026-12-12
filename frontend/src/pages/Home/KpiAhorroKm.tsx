import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import styles from './KpiAhorroKm.module.css';
import Sparkline from './Sparkline';
import type { RouteDistanceComparison } from './savings';

export type KpiAhorroKmProps = {
  kmOriginal: number;
  kmOptimizado: number;
  rutasComparables: number;
  comparaciones: RouteDistanceComparison[];
  loading?: boolean;
  titleId?: string;
};

const kmFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 });
const percentFormat = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function Skeleton() {
  return (
    <section className={styles.card} aria-labelledby="savings-title" aria-busy="true">
      <h2 className={styles.label} id="savings-title">
        Distancia ahorrada
      </h2>
      <div className={`${styles.mainRow} ${styles.skeletonRow}`} aria-hidden="true">
        <div className={styles.skeletonValue} />
        <div className={styles.skeletonSparkline} />
      </div>
      <div className={styles.divider} />
      <div className={styles.subMetrics} aria-hidden="true">
        <div>
          <span className={styles.subLabel}>Km según orden ingresado</span>
          <span className={styles.skeletonMetric} />
        </div>
        <div>
          <span className={styles.subLabel}>Km optimizado</span>
          <span className={styles.skeletonMetric} />
        </div>
      </div>
    </section>
  );
}

export default function KpiAhorroKm({
  kmOriginal,
  kmOptimizado,
  rutasComparables,
  comparaciones,
  loading = false,
  titleId = 'savings-title',
}: KpiAhorroKmProps) {
  const ahorro = kmOriginal - kmOptimizado;
  const porcentaje = kmOriginal > 0 ? (ahorro / kmOriginal) * 100 : 0;
  const [reducedMotion, setReducedMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const counted = useRef(false);
  const [displayAhorro, setDisplayAhorro] = useState(0);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (loading || rutasComparables === 0) return;
    if (counted.current || reducedMotion) {
      setDisplayAhorro(ahorro);
      counted.current = true;
      return;
    }
    let start: number | undefined;
    let frame = 0;
    const animate = (time: number) => {
      start ??= time;
      const progress = Math.min((time - start) / 500, 1);
      setDisplayAhorro(ahorro * progress);
      if (progress < 1) frame = requestAnimationFrame(animate);
      else counted.current = true;
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [ahorro, loading, reducedMotion, rutasComparables]);

  if (loading) return <Skeleton />;

  const hasComparableRoutes = rutasComparables > 0;
  const positiveSaving = ahorro > 0;
  const neutralSaving = ahorro <= 0;
  const deltaText =
    ahorro > 0
      ? `${percentFormat.format(porcentaje)} % menos vs. licitación`
      : ahorro < 0
        ? `${percentFormat.format(Math.abs(porcentaje))} % más vs. licitación`
        : `${percentFormat.format(0)} % vs. licitación`;
  const Icon = positiveSaving ? ArrowDown : ArrowUp;

  return (
    <section className={styles.card} aria-labelledby={titleId} aria-busy="false">
      <h2 className={styles.label} id={titleId}>
        Distancia ahorrada
      </h2>
      <div className={styles.mainRow}>
        <div className={styles.primaryBlock}>
          <p className={styles.primaryValue}>
            <span>{hasComparableRoutes ? kmFormat.format(displayAhorro) : '—'}</span>
            {hasComparableRoutes && <span className={styles.unit}>km</span>}
          </p>
          {hasComparableRoutes && (
            <p className={`${styles.delta} ${positiveSaving ? styles.positive : styles.neutral}`}>
              <Icon aria-hidden="true" />
              <span>{deltaText}</span>
            </p>
          )}
        </div>
        {comparaciones.length >= 2 && (
          <div className={styles.sparklineWrap}>
            <Sparkline comparisons={comparaciones} />
            <div className={styles.sparklineLegend} aria-hidden="true">
              <span>
                <i className={`${styles.seriesKey} ${styles.originalKey}`} />
                Original
              </span>
              <span>
                <i className={`${styles.seriesKey} ${styles.optimizedKey}`} />
                Optimizada
              </span>
            </div>
          </div>
        )}
      </div>
      <div className={styles.divider} />
      <div className={styles.subMetrics}>
        <div>
          <span className={styles.subLabel}>Km según orden ingresado</span>
          <strong>{hasComparableRoutes ? `${kmFormat.format(kmOriginal)} km` : '—'}</strong>
        </div>
        <div>
          <span className={styles.subLabel}>Km optimizado</span>
          <strong>{hasComparableRoutes ? `${kmFormat.format(kmOptimizado)} km` : '—'}</strong>
        </div>
      </div>
      {neutralSaving && hasComparableRoutes && (
        <span className={styles.srOnly}>Sin reducción de distancia</span>
      )}
    </section>
  );
}
