import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import styles from './RouteWizard.module.css';

type Props = {
  backLabel?: string;
  nextLabel: string;
  onBack?: () => void;
  onNext: () => void;
  nextDisabled?: boolean;
};

export default function WizardFooter({ backLabel, nextLabel, onBack, onNext, nextDisabled = false }: Props) {
  return (
    <footer className={styles.footer}>
      {onBack ? (
        <Button className={styles.button} variant="ghost" onClick={onBack}>
          <ArrowLeft data-icon="inline-start" />
          {backLabel}
        </Button>
      ) : (
        <span />
      )}
      <Button className={styles.button} disabled={nextDisabled} onClick={onNext}>
        {nextLabel}
        <ArrowRight data-icon="inline-end" />
      </Button>
    </footer>
  );
}
