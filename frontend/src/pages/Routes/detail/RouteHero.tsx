import type { ReactNode } from 'react';
import { ArrowLeft, MapPin, Repeat, School, UserRound, Waypoints } from 'lucide-react';
import { comunaName } from '../../../data/catalog';
import { twoSchoolApproaches } from '../../../data/routes';
import type { ApiRoute } from '../../../types/routes';
import styles from './RouteDetail.module.css';
import { distanceComparison } from './routeDetailModel';

type Props = { route: ApiRoute; schoolCount: number; actions: ReactNode; onBack: () => void };

// The band is read at a glance, so one decimal; the itinerary keeps the exact figure.
const km = (value: number | null) =>
  value === null ? '—' : value.toLocaleString('es-CL', { maximumFractionDigits: 1 });

/** The route header: code, context and actions on top, the four figures below. */
export default function RouteHero({ route, schoolCount, actions, onBack }: Props) {
  const comparison = distanceComparison(route);
  const approach = schoolCount === 2 && route.approach ? twoSchoolApproaches[route.approach] : undefined;
  const context = [
    { icon: MapPin, text: comunaName(route.comuna) },
    { icon: School, text: `${schoolCount} ${schoolCount === 1 ? 'colegio' : 'colegios'}` },
    approach ? { icon: Waypoints, text: approach.label, title: approach.description } : null,
    route.permiteDosVueltas ? { icon: Repeat, text: 'Dos vueltas' } : null,
    route.requiresAuxiliary ? { icon: UserRound, text: 'Con auxiliar' } : null,
  ].filter((item) => item !== null);
  const savingText =
    comparison.percent === null
      ? '—'
      : `${comparison.percent < 0 ? '+' : ''}${Math.abs(comparison.percent).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%`;

  return (
    <header className={styles.band}>
      <div className={styles.identity}>
        <button type="button" className={styles.back} onClick={onBack}>
          <ArrowLeft aria-hidden="true" />
          Todas las rutas
        </button>
        <h2 className={styles.code}>{route.code}</h2>
        <ul className={styles.context} aria-label="Datos del recorrido">
          {context.map(({ icon: Icon, text, title }) => (
            <li key={text} title={title}>
              <Icon aria-hidden="true" />
              {text}
            </li>
          ))}
        </ul>
      </div>
      <dl className={styles.figures}>
        <div>
          <dt>Distancia optimizada</dt>
          <dd>
            {km(route.optimalKm)}
            {route.optimalKm !== null && <span>km</span>}
          </dd>
        </div>
        <div>
          <dt>Orden ingresado</dt>
          <dd>
            {km(route.originalKm)}
            {route.originalKm !== null && <span>km</span>}
          </dd>
        </div>
        <div
          aria-label={
            comparison.percent === null ? comparison.label : `${comparison.value} ${comparison.label}`
          }
        >
          <dt>{comparison.percent !== null && comparison.percent < 0 ? 'Distancia extra' : 'Ahorro'}</dt>
          <dd>{savingText}</dd>
        </div>
        <div>
          <dt>Estudiantes</dt>
          <dd>{route.totalStudents === null ? '—' : route.totalStudents.toLocaleString('es-CL')}</dd>
        </div>
      </dl>
      <div className={styles.actions}>{actions}</div>
    </header>
  );
}
