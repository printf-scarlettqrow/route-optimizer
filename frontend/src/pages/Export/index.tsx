import { useState } from 'react';
import { AlertCircle, CheckCircle2, Download } from 'lucide-react';
import PageIntro from '../../components/layout/PageIntro';
import HelpTour from '../../components/layout/HelpTour';
import CommuneRouteSelect, { routesIn } from '../../components/CommuneRouteSelect';
import { Button } from '../../components/ui/button';
import { comunaName } from '../../data/catalog';
import { downloadRouteReport } from '../../data/spreadsheets';
import { errorMessage } from '../../data/errorMessage';
import { useHistoricalRoutes } from '../Routes/useHistoricalRoutes';
import styles from './ExportPage.module.css';

const exportGuideSteps = [
  {
    element: '#export-commune-filter',
    popover: { title: 'Elige las rutas', description: 'Todas las comunas, o solo las rutas de una.' },
  },
  {
    element: '#export-preview',
    popover: {
      title: 'Lo que vas a descargar',
      description: 'La hoja Resumen del reporte, con los datos de este momento.',
    },
  },
  {
    element: '#export-download',
    popover: {
      title: 'Descarga',
      description: 'Para cambiar rutas en Excel, usa la planilla de Importaciones.',
    },
  },
];

const sheets: [string, string][] = [
  ['Resumen', 'Una fila por ruta y el total.'],
  ['Recorridos', 'Las paradas de cada ruta en el orden optimizado, con los km de cada tramo.'],
  ['Horarios', 'Entrada y salida de cada colegio.'],
];

const previewRows = 8;
const km = (value: number) => value.toLocaleString('es-CL', { maximumFractionDigits: 1 });
const percent = (value: number) => `${Math.round(value * 100)} %`;

export default function ExportPage() {
  const { routes, loading } = useHistoricalRoutes();
  const [commune, setCommune] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [downloaded, setDownloaded] = useState(false);
  const selected = routesIn(routes, commune).sort((a, b) => a.code.localeCompare(b.code));
  const empty = !loading && selected.length === 0;
  const calculated = selected.filter((route) => route.originalKm !== null && route.optimalKm !== null);
  const originalKm = calculated.reduce((sum, route) => sum + (route.originalKm ?? 0), 0);
  const optimalKm = calculated.reduce((sum, route) => sum + (route.optimalKm ?? 0), 0);
  const pending = selected.length - calculated.length;
  const place = commune ? comunaName(commune) : 'Todas las comunas';

  const download = async () => {
    setBusy(true);
    setError('');
    setDownloaded(false);
    try {
      await downloadRouteReport(commune || undefined);
      setDownloaded(true);
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudo descargar el reporte.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className={styles.page}>
      <PageIntro description="Descarga un reporte en Excel para leer, imprimir o compartir." action={null} />

      <div className={styles.layout}>
        <section className={styles.controls} aria-labelledby="export-title">
          <div className={styles.titleWithHelp}>
            <h2 id="export-title">Reporte de rutas</h2>
            <HelpTour steps={exportGuideSteps} label="Ayuda para exportar" />
          </div>
          <label className={styles.filter} htmlFor="export-commune-filter">
            <span>Comuna</span>
            <CommuneRouteSelect
              id="export-commune-filter"
              value={commune}
              routes={routes}
              loading={loading}
              onChange={(code) => {
                setCommune(code);
                setDownloaded(false);
              }}
            />
          </label>
          <Button
            id="export-download"
            className={styles.downloadButton}
            type="button"
            disabled={busy || empty || loading}
            onClick={() => void download()}
          >
            <Download data-icon="inline-start" />
            {busy ? 'Preparando…' : 'Descargar reporte'}
          </Button>
          {error && (
            <p className={styles.error} role="alert">
              <AlertCircle aria-hidden="true" />
              {error}
            </p>
          )}
          {downloaded && (
            <p className={styles.success} role="status">
              <CheckCircle2 aria-hidden="true" />
              Reporte descargado.
            </p>
          )}
          <div className={styles.sheets}>
            <h3>Trae 3 hojas</h3>
            <dl>
              {sheets.map(([name, description]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{description}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className={styles.preview} id="export-preview" aria-labelledby="export-preview-title">
          <header className={styles.previewHead}>
            <h3 id="export-preview-title">
              {place}
              {!loading && `: ${selected.length} ${selected.length === 1 ? 'ruta' : 'rutas'}`}
            </h3>
            {!loading && calculated.length > 0 && (
              <p>
                {km(originalKm)} km en el orden ingresado, <strong>{km(optimalKm)} km optimizados</strong> (
                {percent((originalKm - optimalKm) / originalKm)} menos)
                {pending > 0 && `. ${pending} por calcular, fuera del total`}.
              </p>
            )}
          </header>
          {loading ? (
            <p className={styles.muted} role="status">
              Cargando rutas…
            </p>
          ) : empty ? (
            <p className={styles.muted}>No hay rutas en esta selección.</p>
          ) : (
            <>
              <div className={styles.tableScroll}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Ruta</th>
                      <th scope="col" className={styles.optional}>
                        Comuna
                      </th>
                      <th scope="col" className={`${styles.number} ${styles.optional}`}>
                        Paradas
                      </th>
                      <th scope="col" className={`${styles.number} ${styles.optional}`}>
                        Estudiantes
                      </th>
                      <th scope="col" className={styles.number}>
                        Km ingresado
                      </th>
                      <th scope="col" className={styles.number}>
                        Km optimizado
                      </th>
                      <th scope="col" className={styles.number}>
                        Ahorro
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected.slice(0, previewRows).map((route) => (
                      <tr key={route.code}>
                        <th scope="row">{route.code}</th>
                        <td className={styles.optional}>{comunaName(route.comuna)}</td>
                        <td className={`${styles.number} ${styles.optional}`}>{route.nonSchoolStopCount}</td>
                        <td className={`${styles.number} ${styles.optional}`}>
                          {route.totalStudents ?? '—'}
                        </td>
                        <td className={styles.number}>
                          {route.originalKm === null ? '—' : km(route.originalKm)}
                        </td>
                        <td className={styles.number}>
                          {route.optimalKm === null ? 'Por calcular' : km(route.optimalKm)}
                        </td>
                        <td className={styles.number}>
                          {route.optimalKm === null || !route.originalKm
                            ? '—'
                            : percent((route.originalKm - route.optimalKm) / route.originalKm)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {selected.length > previewRows && (
                <p className={styles.muted}>Y {selected.length - previewRows} rutas más en el archivo.</p>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
