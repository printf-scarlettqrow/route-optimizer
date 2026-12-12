import { AlertCircle, AlertTriangle, ExternalLink } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { issueLocation } from '../../data/spreadsheets';
import type { ImportRoute, WorkbookImport } from '../../data/spreadsheets';
import styles from './ImportsPage.module.css';

const visibleIssues = 12;
const visibleRoutes = 12;

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "3 rutas nuevas, 12 con cambios y 45 sin cambios" from the non-empty parts. */
export function joinParts(parts: string[]) {
  const shown = parts.filter(Boolean);
  return shown.length > 1
    ? `${shown.slice(0, -1).join(', ')} y ${shown[shown.length - 1]}`
    : (shown[0] ?? '');
}

type Props = {
  review: WorkbookImport;
  busy: boolean;
  onApply: () => void;
  /** Import a route the old-file check left out, replacing what changed in the app. */
  onForce: (code: string) => void;
  /** Check the file again leaving these routes out. */
  onOmit: (codes: string[]) => void;
};

function ChangeRows({ routes }: { routes: ImportRoute[] }) {
  return routes.map((route) => (
    <tr key={route.code}>
      <th scope="row">{route.code}</th>
      <td>{route.status === 'new' ? 'Ruta nueva' : route.changes.join(', ')}</td>
    </tr>
  ));
}

export default function ImportReview({ review, busy, onApply, onForce, onOmit }: Props) {
  if (!review.valid) {
    const hidden = review.issues.length - visibleIssues;
    const errorRoutes = review.error_routes ?? [];
    return (
      <section className={styles.review} aria-labelledby="review-title" aria-live="polite">
        <div className={styles.reviewHeading}>
          <AlertCircle className={styles.negativeIcon} aria-hidden="true" />
          <div>
            <h3 id="review-title">Hay datos que corregir</h3>
            <p>
              {errorRoutes.length
                ? `Los errores son de ${plural(errorRoutes.length, 'ruta', 'rutas')}: ${errorRoutes.join(', ')}. No se guardó nada.`
                : 'Corrige el Excel y vuelve a seleccionarlo. No se guardó nada.'}
            </p>
          </div>
        </div>
        <ul className={styles.issues}>
          {review.issues.slice(0, visibleIssues).map((issue, index) => (
            <li key={`${issue.sheet}-${issue.row}-${index}`}>
              {issueLocation(issue) && <strong>{issueLocation(issue)}: </strong>}
              {issue.message}
            </li>
          ))}
        </ul>
        {hidden > 0 && <p className={styles.muted}>Y {plural(hidden, 'problema más', 'problemas más')}.</p>}
        {errorRoutes.length > 0 && (
          <div className={styles.confirmRow}>
            <p className={styles.muted}>
              Puedes corregir {errorRoutes.length === 1 ? 'esa ruta' : 'esas rutas'} y volver a subir el
              archivo, o importar el resto ahora y dejar{errorRoutes.length === 1 ? 'la' : 'las'} para
              después.
            </p>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOmit(errorRoutes)}>
              Importar sin {errorRoutes.length === 1 ? errorRoutes[0] : `estas ${errorRoutes.length} rutas`}
            </Button>
          </div>
        )}
      </section>
    );
  }

  const created = review.routes.filter((route) => route.status === 'new');
  const changed = review.routes.filter((route) => route.status === 'changed');
  const unchanged = review.routes.length - created.length - changed.length;
  const toApply = [...created, ...changed];
  const reordered = changed.filter((route) => route.changes.includes('Orden de paradas')).length;
  const stale = review.skipped.filter((route) => route.kind === 'stale');
  const omitted = review.skipped.filter((route) => route.kind === 'errors');
  const updatesExisting = review.routes.some((route) => route.status !== 'new') || stale.length > 0;

  return (
    <section className={styles.review} aria-labelledby="review-title" aria-live="polite">
      <div className={styles.reviewHeading}>
        <div>
          <h3 id="review-title">{toApply.length ? 'Cambios encontrados' : 'El archivo no trae cambios'}</h3>
          <p>
            {joinParts([
              created.length ? plural(created.length, 'ruta nueva', 'rutas nuevas') : '',
              changed.length ? plural(changed.length, 'ruta con cambios', 'rutas con cambios') : '',
              unchanged ? plural(unchanged, 'ruta sin cambios', 'rutas sin cambios') : '',
            ]) || 'Ninguna ruta para importar'}
            .
          </p>
        </div>
      </div>

      {toApply.length > 0 && (
        <table className={styles.changes} id="import-changes">
          <thead>
            <tr>
              <th scope="col">Ruta</th>
              <th scope="col">Qué cambia</th>
            </tr>
          </thead>
          <tbody>
            <ChangeRows routes={toApply.slice(0, visibleRoutes)} />
          </tbody>
        </table>
      )}
      {toApply.length > visibleRoutes && (
        <details className={styles.moreRoutes}>
          <summary>Ver las otras {toApply.length - visibleRoutes} rutas</summary>
          <table className={styles.changes}>
            <tbody>
              <ChangeRows routes={toApply.slice(visibleRoutes)} />
            </tbody>
          </table>
        </details>
      )}

      {review.created_stops.length > 0 && (
        <details className={styles.moreRoutes} id="import-new-stops">
          <summary>
            Se agregarán al catálogo{' '}
            {joinParts([
              review.created_points ? plural(review.created_points, 'parada nueva', 'paradas nuevas') : '',
              review.created_schools
                ? plural(review.created_schools, 'colegio nuevo', 'colegios nuevos')
                : '',
            ])}
            . Revisa que no sean un error de coordenadas.
          </summary>
          <table className={`${styles.changes} ${styles.stopsTable}`}>
            <tbody>
              {review.created_stops.map((stop) => (
                <tr key={`${stop.latitude},${stop.longitude}`}>
                  <th scope="row">{stop.name}</th>
                  <td>
                    <a
                      className={styles.mapLink}
                      href={`https://www.google.com/maps?q=${stop.latitude},${stop.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {stop.latitude.toFixed(5)}, {stop.longitude.toFixed(5)}
                      <ExternalLink aria-hidden="true" />
                    </a>
                    {stop.school && <span className={styles.muted}> Colegio</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      {stale.length > 0 && (
        <div className={styles.warning} id="import-skipped">
          <AlertTriangle aria-hidden="true" />
          <div>
            <p>
              <strong>
                {plural(stale.length, 'ruta cambió', 'rutas cambiaron')} en la app después de descargar este
                archivo.
              </strong>{' '}
              Para no perder esos cambios, no se importan. Si prefieres lo que dice tu archivo, usa tu
              versión: reemplaza lo que se cambió en la app.
            </p>
            <ul className={styles.staleList}>
              {stale.map((route) => (
                <li key={route.code}>
                  <strong>{route.code}</strong>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => onForce(route.code)}
                  >
                    Usar mi versión
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {omitted.length > 0 && (
        <p className={styles.muted}>
          Quedan fuera por errores: {omitted.map((route) => route.code).join(', ')}. Corrige{' '}
          {omitted.length === 1 ? 'esa ruta' : 'esas rutas'} y vuelve a subir el archivo cuando quieras.
        </p>
      )}

      {!review.has_control && updatesExisting && (
        <div className={styles.warning}>
          <AlertTriangle aria-hidden="true" />
          <p>
            Este archivo no tiene la hoja Control, así que no se puede saber si alguna ruta cambió en la app
            después de descargarlo. Si dudas, descarga una planilla nueva en Exportar.
          </p>
        </div>
      )}

      {toApply.length > 0 && (
        <div className={styles.confirmRow}>
          <ul className={styles.notes}>
            {reordered > 0 && (
              <li>
                En {plural(reordered, 'ruta', 'rutas')} cambia el orden de paradas; su km optimizado se
                calculará de nuevo.
              </li>
            )}
            {review.pending.length > 0 && (
              <li>
                Al guardar se{' '}
                {review.pending.length === 1
                  ? 'calculará 1 ruta'
                  : `calcularán ${review.pending.length} rutas`}{' '}
                automáticamente.
              </li>
            )}
            <li>Podrás deshacer la importación justo después.</li>
          </ul>
          <Button type="button" disabled={busy} onClick={onApply}>
            {busy ? 'Guardando…' : 'Guardar cambios'}
          </Button>
        </div>
      )}
    </section>
  );
}
