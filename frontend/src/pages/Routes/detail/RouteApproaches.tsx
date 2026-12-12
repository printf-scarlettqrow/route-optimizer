import { useEffect, useState } from 'react';
import { getRouteApproaches, twoSchoolApproaches, type SavedRouteApproach } from '../../../data/routes';
import type { ApiRoute } from '../../../types/routes';
import { formatKm } from '../routeDisplay';
import wizardStyles from '../wizard/RouteWizard.module.css';
import styles from './RouteDetail.module.css';

const roundedKm = (km: number) => formatKm(Math.round(km * 10) / 10);

/** The three two-school strategies for this route, side by side with the entered order. */
export default function RouteApproaches({ route }: { route: ApiRoute }) {
  const [approaches, setApproaches] = useState<SavedRouteApproach[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    setApproaches(null);
    setError('');
    getRouteApproaches(route.code)
      .then((items) => current && setApproaches(items))
      .catch((reason: Error) => current && setError(reason.message));
    return () => {
      current = false;
    };
  }, [route.code, route.optimalKm]);

  const solved = (approaches ?? []).filter((item) => item.distanceKm !== null);
  const shortest = solved.length ? roundedKm(Math.min(...solved.map((item) => item.distanceKm!))) : null;
  const longest = Math.max(1e-9, route.originalKm ?? 0, ...solved.map((item) => item.distanceKm!));
  const width = (km: number) => `${Math.max(2, (km / longest) * 100)}%`;
  // Seq1 and Seq2 share a label: the saved one counts as the sequential strategy in use.
  const inUse = (enfoque: string) =>
    route.approach === enfoque || (route.approach?.startsWith('Seq') && enfoque.startsWith('Seq'));

  return (
    <section className={styles.approaches} aria-labelledby="route-approaches-title">
      <h3 id="route-approaches-title">Estrategias con dos colegios</h3>
      {error ? (
        <p className={styles.notice} role="alert">
          {error}
        </p>
      ) : !approaches ? (
        <p className={styles.notice} role="status">
          Calculando las tres estrategias…
        </p>
      ) : (
        <ul className={wizardStyles.approachBars}>
          {approaches.map((item) => {
            const info = twoSchoolApproaches[item.enfoque];
            const used = inUse(item.enfoque);
            const best = item.distanceKm !== null && roundedKm(item.distanceKm) === shortest;
            return (
              <li key={item.enfoque}>
                <div className={wizardStyles.approachBar} aria-current={used || undefined}>
                  <span className={wizardStyles.approachName}>
                    <strong>{info?.label ?? item.enfoque}</strong>
                    {used ? (
                      <em>{best ? 'En uso, la más corta' : 'En uso'}</em>
                    ) : item.distanceKm === null ? (
                      <small className={wizardStyles.approachError}>
                        {item.error ?? 'Sin ruta válida con esta estrategia'}
                      </small>
                    ) : best ? (
                      <em>Menor distancia</em>
                    ) : (
                      <small>{info?.description}</small>
                    )}
                  </span>
                  <span className={wizardStyles.approachTrack} aria-hidden="true">
                    {item.distanceKm !== null && <i style={{ width: width(item.distanceKm) }} />}
                  </span>
                  <span className={wizardStyles.approachKm}>
                    {item.distanceKm === null ? '—' : roundedKm(item.distanceKm)}
                    <small>km</small>
                  </span>
                </div>
              </li>
            );
          })}
          {route.originalKm !== null && (
            <li>
              <div className={`${wizardStyles.approachBar} ${wizardStyles.approachReference}`}>
                <span className={wizardStyles.approachName}>
                  <strong>Orden ingresado</strong>
                  <small>Referencia: las paradas en el orden en que se ingresaron</small>
                </span>
                <span className={wizardStyles.approachTrack} aria-hidden="true">
                  <i style={{ width: width(route.originalKm) }} />
                </span>
                <span className={wizardStyles.approachKm}>
                  {roundedKm(route.originalKm)}
                  <small>km</small>
                </span>
              </div>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
