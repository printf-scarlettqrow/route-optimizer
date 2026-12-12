import type { ReactNode } from 'react';
import ErrorNotice from '../components/ErrorNotice';
import styles from './RouteWizard.module.css';
import WizardFooter from './WizardFooter';

type Props = {
  stopSetupStep: 1 | 2;
  error: string;
  nextDisabled: boolean;
  onBack: () => void;
  onNext: () => void;
  children: ReactNode;
};

/** Frame shared by the Estudiantes (step 2) and Paradas (step 3) screens: their content, errors and footer. */
export default function StopSetupCard({
  stopSetupStep,
  error,
  nextDisabled,
  onBack,
  onNext,
  children,
}: Props) {
  const studentsStep = stopSetupStep === 1;
  return (
    <section
      key={stopSetupStep}
      className={`${styles.step} ${styles.stepWide}`}
      aria-label={studentsStep ? 'Estudiantes del recorrido' : 'Paradas del recorrido'}
    >
      <div className={styles.stepBody}>
        {children}
        {error && (
          <ErrorNotice
            className={styles.validationError}
            title="Faltan datos de estudiantes"
            message={error}
          />
        )}
      </div>
      <WizardFooter
        backLabel={studentsStep ? 'Volver a colegios' : 'Volver a estudiantes'}
        onBack={onBack}
        nextLabel={studentsStep ? 'Continuar a paradas' : 'Continuar a ruta'}
        nextDisabled={nextDisabled}
        onNext={onNext}
      />
    </section>
  );
}
