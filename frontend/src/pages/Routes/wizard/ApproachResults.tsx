import type { RouteApproachResult, RoutePreviewResponse } from '../../../types/routes';
import { formatKm } from '../routeDisplay';
import styles from './RouteWizard.module.css';

/** Approaches tied for the shortest distance, as displayed (rounded) to the user. */
function shortestApproachIds(approaches: RouteApproachResult[]) {
  const solved = approaches.filter(
    (candidate) =>
      candidate.solution && candidate.distanceKm !== null && Number.isFinite(candidate.distanceKm),
  );
  if (!solved.length) return new Set<string>();
  const shortest = formatKm(Math.min(...solved.map((candidate) => candidate.distanceKm!)));
  return new Set(
    solved
      .filter((candidate) => formatKm(candidate.distanceKm!) === shortest)
      .map((candidate) => candidate.id),
  );
}

type Props = {
  preview: RoutePreviewResponse;
  /** Distance of the stops in the order they were entered, drawn as the reference bar. */
  enteredKm: number | null;
  solving: boolean;
  onSelect: (candidate: RouteApproachResult) => void;
};

/** One bar per approach, scaled to the longest; clicking a bar picks the approach to save. */
export default function ApproachResults({ preview, enteredKm, solving, onSelect }: Props) {
  const bestApproachIds = shortestApproachIds(preview.approaches);
  const longest = Math.max(
    1e-9,
    enteredKm ?? 0,
    ...preview.approaches.map((candidate) => candidate.distanceKm ?? 0),
  );
  const width = (km: number) => `${Math.max(2, (km / longest) * 100)}%`;
  return (
    <section id="route-approach-results" aria-labelledby="approach-results-title">
      <h3 id="approach-results-title" className={styles.resultTitle}>
        Estrategias con dos colegios
      </h3>
      <ul className={styles.approachBars} role="group" aria-label="Elegir la estrategia que se guardará">
        {preview.approaches.map((candidate) => {
          const selected = !!candidate.solution && preview.selectedApproach === candidate.id;
          return (
            <li key={candidate.id}>
              <button
                type="button"
                className={styles.approachBar}
                aria-pressed={selected}
                disabled={solving || !candidate.solution}
                title={candidate.description}
                onClick={() => onSelect(candidate)}
              >
                <span className={styles.approachName}>
                  <strong>{candidate.label}</strong>
                  {bestApproachIds.has(candidate.id) ? (
                    <em>Menor distancia</em>
                  ) : candidate.solution ? (
                    <small>{candidate.description}</small>
                  ) : (
                    <small className={styles.approachError}>
                      {candidate.error ?? 'Sin ruta válida con esta estrategia'}
                    </small>
                  )}
                </span>
                <span className={styles.approachTrack} aria-hidden="true">
                  {candidate.distanceKm !== null && <i style={{ width: width(candidate.distanceKm) }} />}
                </span>
                <span className={styles.approachKm}>
                  {candidate.distanceKm === null ? '—' : formatKm(Math.round(candidate.distanceKm * 10) / 10)}
                  <small>km</small>
                </span>
              </button>
            </li>
          );
        })}
        {enteredKm !== null && (
          <li>
            <div className={`${styles.approachBar} ${styles.approachReference}`}>
              <span className={styles.approachName}>
                <strong>Orden ingresado</strong>
                <small>Referencia: las paradas como las ordenaste</small>
              </span>
              <span className={styles.approachTrack} aria-hidden="true">
                <i style={{ width: width(enteredKm) }} />
              </span>
              <span className={styles.approachKm}>
                {formatKm(Math.round(enteredKm * 10) / 10)}
                <small>km</small>
              </span>
            </div>
          </li>
        )}
      </ul>
    </section>
  );
}
