import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Download } from 'lucide-react';
import PageIntro from '../../components/layout/PageIntro';
import HelpTour from '../../components/layout/HelpTour';
import { Button } from '../../components/ui/button';
import { useCommunes } from '../../data/catalog';
import { useHistoricalRoutes } from '../Routes/useHistoricalRoutes';
import { downloadRouteReport, downloadRouteWorkbook } from '../../data/spreadsheets';
import { errorMessage } from '../../data/errorMessage';
import styles from './ExportPage.module.css';

const exportGuideSteps = [
  {
    element: '#export-commune-filter',
    popover: {
      title: 'Elige las rutas',
      description: 'Todas las comunas, o solo las rutas de una.',
    },
  },
  {
    element: '#export-format',
    popover: {
      title: 'Elige para qué',
      description:
        'El <b>reporte</b> es para leer, imprimir o compartir. La <b>planilla para editar</b> es para cambiar datos y subirlos en Importaciones.',
    },
  },
  {
    element: '#export-download',
    popover: {
      title: 'Descarga',
      description: 'El archivo trae los datos de este momento.',
    },
  },
];

type ExportFormat = 'report' | 'planilla';

const formats: Record<
  ExportFormat,
  { title: string; summary: string; sheetsTitle: string; sheets: [string, string][] }
> = {
  report: {
    title: 'Reporte',
    summary: 'Para leer, imprimir o compartir.',
    sheetsTitle: 'Hojas del reporte',
    sheets: [
      ['Resumen', 'Una fila por ruta con colegios, estudiantes por nivel, km y ahorro, más el total.'],
      [
        'Recorridos',
        'Cada ruta con sus paradas en el orden optimizado, los km de cada tramo y un enlace a Google Maps.',
      ],
      ['Horarios', 'Entrada y salida de cada colegio, de lunes a jueves y viernes.'],
    ],
  },
  planilla: {
    title: 'Planilla para editar',
    summary: 'Para cambiar datos y subirlos en Importaciones.',
    sheetsTitle: 'Hojas de la planilla',
    sheets: [
      ['Rutas', 'Una fila por ruta. Las columnas azules se pueden editar.'],
      ['Paradas', 'Una fila por parada y colegio, en el orden ingresado, con coordenadas.'],
      ['Horarios', 'Una fila por colegio con sus horas.'],
      ['Instrucciones', 'Cómo editar el archivo y volver a subirlo.'],
    ],
  },
};

export default function ExportPage() {
  const communes = useCommunes();
  const { routes, loading } = useHistoricalRoutes();
  const [commune, setCommune] = useState('');
  const [format, setFormat] = useState<ExportFormat>('report');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [downloaded, setDownloaded] = useState(false);
  const chosen = formats[format];
  const countIn = (code: string) => routes.filter((route) => !code || route.comuna === code).length;
  const routeCount = (code: string) => {
    if (loading) return '';
    const count = countIn(code);
    return count ? ` (${count} ${count === 1 ? 'ruta' : 'rutas'})` : ' (sin rutas)';
  };
  const empty = !loading && countIn(commune) === 0;

  const exportWorkbook = async () => {
    setBusy(true);
    setError('');
    setDownloaded(false);
    try {
      await (format === 'report' ? downloadRouteReport : downloadRouteWorkbook)(commune || undefined);
      setDownloaded(true);
    } catch (reason) {
      setError(errorMessage(reason, 'No se pudo descargar el archivo.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className={styles.page}>
      <PageIntro description="Descarga las rutas en Excel." action={null} />

      <section className={styles.panel} aria-labelledby="export-title">
        <div className={styles.titleWithHelp}>
          <h2 id="export-title">Excel de rutas</h2>
          <HelpTour steps={exportGuideSteps} label="Ayuda para exportar" />
        </div>

        <div className={styles.exportLayout}>
          <section className={styles.exportScope} aria-label="Qué descargar">
            <label className={styles.filter}>
              <span>Comuna</span>
              <select
                id="export-commune-filter"
                value={commune}
                onChange={(event) => {
                  setCommune(event.target.value);
                  setDownloaded(false);
                }}
              >
                <option value="">Todas las comunas{routeCount('')}</option>
                {communes.map(([code, name]) => (
                  <option key={code} value={code} disabled={!loading && countIn(code) === 0}>
                    {name}
                    {routeCount(code)}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className={styles.formats} id="export-format">
              <legend>Formato</legend>
              {(Object.keys(formats) as ExportFormat[]).map((key) => (
                <label key={key} className={styles.format}>
                  <input
                    type="radio"
                    name="export-format"
                    value={key}
                    checked={format === key}
                    onChange={() => {
                      setFormat(key);
                      setDownloaded(false);
                    }}
                  />
                  <span>
                    <strong>{formats[key].title}</strong>
                    <small>{formats[key].summary}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            <Button
              id="export-download"
              className={styles.downloadButton}
              type="button"
              disabled={busy || empty}
              onClick={() => void exportWorkbook()}
            >
              <Download data-icon="inline-start" />
              {busy ? 'Preparando…' : `Descargar ${chosen.title.toLowerCase()}`}
            </Button>
            {empty && (
              <p className={styles.muted} role="status">
                No hay rutas para descargar todavía.
              </p>
            )}
            {error && (
              <p className={styles.error} role="alert">
                <AlertCircle aria-hidden="true" />
                {error}
              </p>
            )}
            {downloaded && (
              <p className={styles.success} role="status">
                <CheckCircle2 aria-hidden="true" />
                {format === 'report' ? (
                  'Reporte descargado.'
                ) : (
                  <span>
                    Planilla descargada. Cuando la edites, súbela en{' '}
                    <Link to="/importaciones">Importaciones</Link>.
                  </span>
                )}
              </p>
            )}
          </section>

          <section className={styles.sheetSection} aria-labelledby="export-sheets-title">
            <h3 id="export-sheets-title">{chosen.sheetsTitle}</h3>
            <ul className={styles.sheetList}>
              {chosen.sheets.map(([name, description]) => (
                <li key={name}>
                  <strong>{name}</strong>
                  <p>{description}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </section>
    </main>
  );
}
