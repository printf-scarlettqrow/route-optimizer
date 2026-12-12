import { ArrowLeft, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import styles from './RouteWizard.module.css';

type Props = {
  editing: boolean;
  busy: boolean;
  canDiscard: boolean;
  onBack: () => void;
  onDiscard: () => void;
};

export default function WizardNavigation({ editing, busy, canDiscard, onBack, onDiscard }: Props) {
  return (
    <div className={styles.nav}>
      <Button className={styles.back} variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft data-icon="inline-start" />
        {editing ? 'Volver a ruta' : 'Volver a rutas'}
      </Button>
      {!editing && canDiscard && (
        <Button className={styles.discardButton} variant="outline" onClick={onDiscard} disabled={busy}>
          <Trash2 data-icon="inline-start" />
          Descartar ruta
        </Button>
      )}
    </div>
  );
}
