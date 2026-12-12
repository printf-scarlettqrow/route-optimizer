import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { comunaName } from '../../data/catalog';
import { getDashboard } from '../../data/dashboard';
import type { DashboardData } from '../../types/dashboard';
import CommuneDetail from './CommuneDetail';
import DistributionSection from './DistributionSection';
import GlobalSummary, { GlobalSummarySkeleton } from './GlobalSummary';
import { summarizeDashboard } from './dashboardSummary';
import { summarizeRouteSavings } from './savings';
import { errorMessage } from '../../data/errorMessage';
import styles from './HomePage.module.css';

function useDashboard() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');
  const { key: locationKey } = useLocation();

  useEffect(() => {
    let active = true;
    getDashboard()
      .then((result) => {
        if (active) {
          setError('');
          setDashboard(result);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(errorMessage(reason, 'No se pudo cargar el panel.'));
      });
    return () => {
      active = false;
    };
  }, [locationKey]);

  return { dashboard, error };
}

export default function HomePage() {
  const { dashboard, error } = useDashboard();
  const [comuna, setComuna] = useState('');
  const summary = useMemo(() => dashboard && summarizeDashboard(dashboard), [dashboard]);
  const savings = useMemo(() => summarizeRouteSavings(dashboard?.routes ?? []), [dashboard]);

  if (error)
    return (
      <div className={styles.state} role="alert">
        <h1>No se pudo cargar el panel</h1>
        <p>{error}</p>
      </div>
    );
  if (!dashboard || !summary)
    return (
      <main className={styles.home}>
        <GlobalSummarySkeleton />
        <div className={styles.state} role="status">
          Cargando indicadores de operación…
        </div>
      </main>
    );

  const selectedName = dashboard.comunaKm.find((item) => item.code === comuna)?.name;

  return (
    <main className={styles.home}>
      <GlobalSummary summary={summary} savings={savings} />
      <DistributionSection communes={summary.communes} />

      <section className={styles.filterSection} aria-labelledby="filter-title">
        <div>
          <h2 id="filter-title">Detalle por comuna</h2>
          <p>Elige una comuna para consultar cobertura, estudiantes y optimización.</p>
        </div>
        <label className={styles.selectLabel}>
          <span>Comuna</span>
          <select
            id="dashboard-commune-filter"
            aria-label="Seleccionar comuna"
            value={comuna}
            onChange={(event) => setComuna(event.target.value)}
          >
            <option value="">Selecciona una comuna</option>
            {dashboard.comunaOptions.map((code) => (
              <option key={code} value={code}>
                {comunaName(code)}
              </option>
            ))}
          </select>
        </label>
      </section>

      {comuna && (
        <CommuneDetail
          dashboard={dashboard}
          comuna={comuna}
          communeName={selectedName ?? comunaName(comuna)}
          globalSavings={savings}
        />
      )}
    </main>
  );
}
