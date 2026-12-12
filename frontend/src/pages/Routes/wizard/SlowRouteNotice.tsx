import { Clock3 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import styles from './RouteWizard.module.css';

type Props = { stopCount: number; onDiscard: () => void };

/** Non-blocking notice shown while a route with many stops is being optimized. */
export default function SlowRouteNotice({ stopCount, onDiscard }: Props) {
  return (
    <section
      className={styles.slowNotice}
      role="region"
      aria-live="assertive"
      aria-atomic="true"
      aria-labelledby="slow-route-title"
      aria-describedby="slow-route-description"
    >
      <Clock3 aria-hidden="true" />
      <div>
        <strong id="slow-route-title">Optimizando ruta</strong>
        <p id="slow-route-description">
          El cálculo sigue en curso para {stopCount} paradas. Si prefieres salir, puedes descartar la ruta.
        </p>
      </div>
      <Button className={styles.discardButton} variant="outline" onClick={onDiscard}>
        Descartar ruta
      </Button>
    </section>
  );
}
