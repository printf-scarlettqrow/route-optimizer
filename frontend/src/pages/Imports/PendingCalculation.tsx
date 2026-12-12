import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calculator } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { calculateRoute } from '../../data/routes';
import { errorMessage } from '../../data/errorMessage';
import { plural } from './ImportReview';
import styles from './ImportsPage.module.css';

type Failure = { code: string; message: string };

/** Calculates the imported routes that have no optimal order yet, one after another. */
export default function PendingCalculation({
  codes,
  autoStart = false,
  onRunningChange,
}: {
  codes: string[];
  /** Start right away, so imported routes never stay without their optimized km by accident. */
  autoStart?: boolean;
  onRunningChange?: (running: boolean) => void;
}) {
  const [current, setCurrent] = useState<number | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const [failures, setFailures] = useState<Failure[]>([]);
  const started = useRef(false);
  const remaining = codes.filter(
    (code) => !done.includes(code) && !failures.some((failure) => failure.code === code),
  );
  const running = current !== null;
  const finished = done.length + failures.length;

  const calculate = async (queue: string[]) => {
    setFailures([]);
    onRunningChange?.(true);
    for (const [index, code] of queue.entries()) {
      setCurrent(index);
      try {
        await calculateRoute(code);
        setDone((items) => [...items, code]);
      } catch (reason) {
        setFailures((items) => [...items, { code, message: errorMessage(reason, 'No se pudo calcular.') }]);
      }
    }
    setCurrent(null);
    onRunningChange?.(false);
  };

  useEffect(() => {
    // Runs once on mount; the ref keeps React's development double effect from starting two runs.
    if (!autoStart || started.current) return;
    started.current = true;
    void calculate(codes);
  }, []);

  return (
    <section className={styles.pending} id="import-pending" aria-labelledby="pending-title">
      <div className={styles.pendingHead}>
        <div>
          <h3 id="pending-title">
            {remaining.length
              ? `${plural(remaining.length, 'ruta', 'rutas')} por calcular`
              : 'Rutas calculadas'}
          </h3>
          <p>
            {running
              ? `Calculando ${codes[finished] ?? ''}: ${finished + 1} de ${codes.length}.`
              : remaining.length
                ? remaining.join(', ')
                : `${plural(done.length, 'ruta quedó', 'rutas quedaron')} con su orden optimizado.`}
          </p>
        </div>
        {remaining.length > 0 && (
          <Button type="button" disabled={running} onClick={() => void calculate(remaining)}>
            <Calculator data-icon="inline-start" />
            {running ? 'Calculando…' : failures.length ? 'Reintentar' : 'Calcular rutas'}
          </Button>
        )}
      </div>
      {(running || finished > 0) && (
        <progress
          className={styles.progress}
          value={finished}
          max={codes.length}
          aria-label="Rutas calculadas"
        />
      )}
      {failures.length > 0 && (
        <ul className={styles.issues}>
          {failures.map((failure) => (
            <li key={failure.code}>
              <strong>{failure.code}: </strong>
              {failure.message}
            </li>
          ))}
        </ul>
      )}
      {!running && done.length > 0 && (
        <p className={styles.muted}>
          Revísalas en <Link to="/rutas">Rutas</Link>.
        </p>
      )}
    </section>
  );
}
