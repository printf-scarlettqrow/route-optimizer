import { Button } from '../../../components/ui/button';
import styles from './RouteList.module.css';

type Props = { onContinue: () => void; onDiscard: () => void };

export default function DraftNotice({ onContinue, onDiscard }: Props) {
  return (
    <div className={styles.draftNotice} role="status" aria-labelledby="route-draft-title">
      <div className={styles.draftCopy}>
        <strong id="route-draft-title">Ruta sin terminar</strong>
        <p>Tu borrador está guardado en este navegador. Puedes continuar donde quedaste.</p>
      </div>
      <div className={styles.draftActions}>
        <Button variant="ghost" size="lg" className={styles.tertiaryButton} onClick={onDiscard}>
          Descartar
        </Button>
        <Button variant="outline" size="lg" className={styles.secondaryButton} onClick={onContinue}>
          Continuar borrador
        </Button>
      </div>
    </div>
  );
}
