import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import type { TourStep } from '../guidedTour';
import { formatClock } from '../routeDisplay';
import styles from './RouteDetail.module.css';
import { waypointName } from './routeDetailModel';
import type { RouteDetailModel } from './routeDetailModel';

type Props = {
  model: RouteDetailModel;
  steps: TourStep[];
  index: number;
  onMove: (index: number) => void;
  onExit: () => void;
};

const km = (value: number) => `${value.toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`;
const students = (count: number) => `${count} ${count === 1 ? 'estudiante' : 'estudiantes'}`;

/** One point at a time: what happens there, how far it is and who is on board. */
export default function RouteGuide({ model, steps, index, onMove, onExit }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const waypoint = model.waypoints[index];
  const step = steps[index];
  const last = model.waypoints.length - 1;
  const schoolIndex = waypoint.isSchool ? model.schoolIds.indexOf(String(waypoint.schoolId)) : -1;
  const next = index < last ? model.waypoints[index + 1] : null;
  const previous = index > 0 ? model.waypoints[index - 1] : null;

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable], .leaflet-container')) return;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        if (index < last) onMove(index + 1);
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        if (index > 0) onMove(index - 1);
      } else if (event.key === 'Escape') {
        onExit();
      } else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, last, onMove, onExit]);

  const facts: [string, string][] = [];
  const arrival = model.arrivals?.[index];
  if (arrival !== undefined) facts.push(['Hora estimada', formatClock(arrival)]);
  if (step.legKm !== null && previous)
    facts.push(['Tramo', `${km(step.legKm)} desde ${waypointName(previous, index - 1)}`]);
  if (step.cumulativeKm !== null && model.distanceKm !== null)
    facts.push(['Recorrido', `${km(step.cumulativeKm)} de ${km(model.distanceKm)}`]);
  if (step.studentsHere !== null)
    facts.push([waypoint.isSchool ? 'Bajan' : 'Suben', students(step.studentsHere)]);
  if (step.onBoard !== null) facts.push(['A bordo', students(step.onBoard)]);

  return (
    <section className={styles.guide} aria-labelledby="guide-title">
      <header className={styles.guideHeader}>
        <span className={styles.guideCount}>
          {waypoint.isSchool ? 'Colegio' : 'Parada'} {index + 1} de {last + 1}
        </span>
        <button
          type="button"
          className={styles.guideExit}
          onClick={onExit}
          aria-label="Salir de parada por parada"
        >
          <X aria-hidden="true" />
        </button>
      </header>
      <ol className={styles.guideTrack} aria-label="Avance del recorrido">
        {model.waypoints.map((item, i) => (
          <li key={`${item.routeWaypointId}-${i}`}>
            <button
              type="button"
              data-state={i < index ? 'done' : i === index ? 'current' : undefined}
              data-school={item.isSchool ? 'true' : undefined}
              aria-current={i === index ? 'step' : undefined}
              aria-label={`Ir a ${waypointName(item, i)}`}
              onClick={() => onMove(i)}
            />
          </li>
        ))}
      </ol>

      <div aria-live="polite" aria-atomic="true">
        <div key={index} className={styles.guideBody}>
          <h3 id="guide-title" ref={headingRef} tabIndex={-1} className={styles.guideName}>
            {schoolIndex >= 0 && (
              <span className={styles.guideSchoolMark} data-school={schoolIndex + 1} aria-hidden="true" />
            )}
            {waypointName(waypoint, index)}
          </h3>
          <p className={styles.guideRole}>
            {waypoint.isSchool
              ? index === last
                ? 'Fin del recorrido.'
                : 'Llegada al colegio; el recorrido sigue.'
              : waypoint.assignedSchoolIds.length
                ? `Recoge estudiantes para ${waypoint.assignedSchoolIds
                    .map((schoolId) => model.schoolNames[schoolId] ?? 'un colegio')
                    .join(' y ')}.`
                : index === 0
                  ? 'Inicio del recorrido.'
                  : 'Punto de paso.'}
          </p>
          {facts.length > 0 && (
            <dl className={styles.guideFacts}>
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>

      <footer className={styles.guideFooter}>
        {next && (
          <p className={styles.guideNext}>
            Sigue: <strong>{waypointName(next, index + 1)}</strong>
          </p>
        )}
        <div className={styles.guideNav}>
          <button
            type="button"
            className={styles.bandButton}
            disabled={index === 0}
            onClick={() => onMove(index - 1)}
          >
            <ArrowLeft aria-hidden="true" />
            Anterior
          </button>
          {index < last ? (
            <button
              type="button"
              className={`${styles.bandButton} ${styles.bandPrimary}`}
              onClick={() => onMove(index + 1)}
            >
              Siguiente
              <ArrowRight aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className={`${styles.bandButton} ${styles.bandPrimary}`} onClick={onExit}>
              Terminar
            </button>
          )}
        </div>
        <p className={styles.guideHint}>También con las flechas del teclado.</p>
      </footer>
    </section>
  );
}
