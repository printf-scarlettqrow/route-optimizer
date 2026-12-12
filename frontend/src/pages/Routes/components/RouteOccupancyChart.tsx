import { useEffect, useRef, useState } from 'react';
import type { OccupancyColumn } from '../occupancy';
import styles from './RouteOccupancyChart.module.css';

type Props = {
  columns: OccupancyColumn[];
  schoolNames: string[];
  /** Stop-by-stop view: the point the bus is at; later points fade. */
  current?: number | null;
  onSelect?: (index: number) => void;
  className?: string;
};

/** School names come with their address; the chart only needs the name. */
const shortName = (name: string) => name.split(/ - |,/)[0].trim();

export default function RouteOccupancyChart({
  columns,
  schoolNames,
  current = null,
  onSelect,
  className,
}: Props) {
  const maxLoad = Math.max(1, ...columns.map((column) => (column.total ?? 0) + column.dropoff));
  const [hovered, setHovered] = useState<number | null>(null);
  const active = hovered ?? current;
  const currentRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Keep the bus's point in sight when the chart is wider than its frame.
    currentRef.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [current]);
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
    <section
      className={className ? `${styles.chartSection} ${className}` : styles.chartSection}
      id="route-occupancy-chart"
      aria-labelledby="boarding-title"
    >
      <header className={styles.header}>
        <h3 id="boarding-title">Estudiantes a bordo</h3>
        <ul className={styles.legend} aria-label="Leyenda">
          <li>
            <i className={styles.lineSwatch} aria-hidden="true" />
            Total a bordo
          </li>
          {schoolNames.length > 1 &&
            schoolNames.map((name, index) => (
              <li key={name}>
                <i className={styles.marker} data-school={index} aria-hidden="true">
                  {index + 1}
                </i>
                {shortName(name)}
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
                    ref={current === columnIndex ? currentRef : undefined}
                    className={styles.column}
                    data-active={active === columnIndex || undefined}
                    data-current={current === columnIndex || undefined}
                    data-ahead={current !== null && columnIndex > current ? true : undefined}
                    title={column.name}
                    aria-label={description}
                    aria-current={current === columnIndex ? 'step' : undefined}
                    tabIndex={0}
                    onMouseEnter={() => setHovered(columnIndex)}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={() => setHovered(columnIndex)}
                    onBlur={() => setHovered(null)}
                    onClick={onSelect ? () => onSelect(columnIndex) : undefined}
                    onKeyDown={
                      onSelect
                        ? (event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              onSelect(columnIndex);
                            }
                          }
                        : undefined
                    }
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
