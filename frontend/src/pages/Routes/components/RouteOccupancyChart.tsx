import { useMemo, useState } from 'react';
import type { CreateRouteDraft, RouteSolution } from '../../../types/routes';
import styles from './RouteOccupancyChart.module.css';

type Props = { solution: RouteSolution; draft: CreateRouteDraft };

type Column = {
  key: string;
  /** Stop number, or the school's marker number. */
  label: string;
  school: number | null;
  name: string;
  /** On board after the visit, per school; null when a count is unknown. */
  counts: (number | null)[];
  total: number | null;
  /** Students who got off here (schools only). */
  dropoff: number;
};

/** School names come with their address; the chart only needs the name. */
const shortName = (name: string) => name.split(/ - |,/)[0].trim();

export default function RouteOccupancyChart({ solution, draft }: Props) {
  const columns = useMemo<Column[]>(() => {
    let stopNumber = 0;
    return solution.orderedVisits.flatMap<Column>((visit, index) => {
      const load = solution.visitLoads[index];
      const counts = draft.schools.map((school) => load?.occupancyBySchool[school.schoolId] ?? null);
      const total = counts.some((value) => value === null)
        ? null
        : counts.reduce<number>((sum, value) => sum + (value ?? 0), 0);
      if (visit.type === 'school') {
        const school = draft.schools.findIndex((item) => item.schoolId === visit.schoolId);
        if (school < 0) return [];
        return [
          {
            key: `school-${index}`,
            label: String(school + 1),
            school,
            name: visit.name,
            counts,
            total,
            dropoff: load?.alighted ?? 0,
          },
        ];
      }
      stopNumber += 1;
      return [
        {
          key: `stop-${index}`,
          label: String(stopNumber),
          school: null,
          name: visit.name,
          counts,
          total,
          dropoff: 0,
        },
      ];
    });
  }, [solution, draft]);
  const maxLoad = Math.max(1, ...columns.map((column) => (column.total ?? 0) + column.dropoff));
  const [active, setActive] = useState<number | null>(null);
  // Smooth line through each column's total; x in column units of 100, y in % of the plot.
  const points = columns.map((column, index) => ({
    x: index * 100 + 50,
    y: column.total === null ? null : (1 - column.total / maxLoad) * 100,
  }));
  const linePath = points.reduce((path, point, index) => {
    if (point.y === null) return path;
    const previous = points[index - 1];
    if (!path || previous?.y == null) return `${path} M${point.x},${point.y}`;
    return `${path} C${previous.x + 50},${previous.y} ${point.x - 50},${point.y} ${point.x},${point.y}`;
  }, '');
  const continuous = points.every((point) => point.y !== null);
  const areaPath =
    continuous && points.length > 1 ? `${linePath} L${points[points.length - 1].x},100 L50,100 Z` : '';
  const activePoint = active === null ? null : points[active];

  return (
    <section className={styles.chartSection} id="route-occupancy-chart" aria-labelledby="boarding-title">
      <header className={styles.header}>
        <h3 id="boarding-title">Estudiantes a bordo</h3>
        <ul className={styles.legend} aria-label="Leyenda">
          <li>
            <i className={styles.lineSwatch} aria-hidden="true" />
            Total a bordo
          </li>
          {draft.schools.length > 1 &&
            draft.schools.map((school, index) => (
              <li key={school.schoolId}>
                <i className={styles.marker} data-school={index} aria-hidden="true">
                  {index + 1}
                </i>
                {shortName(school.name)}
              </li>
            ))}
        </ul>
      </header>
      {columns.length ? (
        <div className={styles.scroller}>
          <div className={styles.canvas} style={{ minWidth: `${columns.length * 56}px` }}>
            {areaPath && (
              <svg
                className={styles.trend}
                viewBox={`0 0 ${columns.length * 100} 100`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path className={styles.area} d={areaPath} />
              </svg>
            )}
            <ol
              className={styles.columns}
              style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
            >
              {columns.map((column, columnIndex) => {
                const description =
                  column.school === null
                    ? `Parada ${column.label}, ${column.name}: ${column.total ?? 'sin dato'} a bordo`
                    : `Colegio ${column.label}, ${column.name}: bajan ${column.dropoff}, quedan ${column.total ?? 'sin dato'}`;
                return (
                  <li
                    key={column.key}
                    className={styles.column}
                    data-active={active === columnIndex || undefined}
                    title={column.name}
                    aria-label={description}
                    tabIndex={0}
                    onMouseEnter={() => setActive(columnIndex)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(columnIndex)}
                    onBlur={() => setActive(null)}
                  >
                    <div className={styles.plot} aria-hidden="true">
                      <div
                        className={styles.bar}
                        style={{ height: `${(((column.total ?? 0) + column.dropoff) / maxLoad) * 100}%` }}
                      >
                        <span className={styles.value}>
                          {column.school === null ? (column.total ?? '—') : <>−{column.dropoff}</>}
                        </span>
                        {column.dropoff > 0 && (
                          <span
                            className={styles.dropped}
                            data-school={column.school}
                            style={{ flexGrow: column.dropoff }}
                          />
                        )}
                        {/* Column flows top-down, so reverse to keep school 1 on the baseline. */}
                        {[...column.counts.entries()]
                          .reverse()
                          .map(([index, value]) =>
                            value ? (
                              <span
                                key={index}
                                className={styles.segment}
                                data-school={index}
                                style={{ flexGrow: value }}
                              />
                            ) : null,
                          )}
                      </div>
                    </div>
                    <span className={styles.axisLabel}>
                      {column.school === null ? (
                        column.label
                      ) : (
                        <i className={styles.marker} data-school={column.school}>
                          {column.label}
                        </i>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
            <svg
              className={styles.trend}
              viewBox={`0 0 ${columns.length * 100} 100`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path className={styles.line} d={linePath} vectorEffect="non-scaling-stroke" />
            </svg>
            {activePoint?.y != null && (
              <span
                className={styles.dot}
                style={{
                  left: `${(activePoint.x / (columns.length * 100)) * 100}%`,
                  top: `calc(28px + ${activePoint.y / 100} * var(--plot-height))`,
                }}
                aria-hidden="true"
              />
            )}
          </div>
        </div>
      ) : (
        <p className={styles.empty}>Este recorrido no tiene paradas ni colegios para mostrar.</p>
      )}
    </section>
  );
}
