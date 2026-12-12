import type { ReactNode } from 'react';
import { Check, MapPin } from 'lucide-react';
import styles from './RouteWizard.module.css';

export const wizardStepLabels = ['Colegios', 'Estudiantes', 'Paradas', 'Ruta'];

type Props = {
  editing: boolean;
  routeCode: string;
  comunaLabel: string;
  /** Lets step 1 change the commune; other steps only show it. */
  comunaControl?: ReactNode;
  currentStep: number;
};

/** Route identity on the left, the four wizard steps on the right. */
export default function WizardStepper({
  editing,
  routeCode,
  comunaLabel,
  comunaControl,
  currentStep,
}: Props) {
  return (
    <header className={styles.wizardHeader}>
      <div className={styles.wizardIdentity}>
        <small>{editing ? 'Editando ruta' : 'Nueva ruta'}</small>
        <strong>{routeCode}</strong>
        <span id="route-comuna" className={styles.wizardComuna}>
          <MapPin aria-hidden="true" />
          {comunaControl ?? <b>{comunaLabel}</b>}
        </span>
      </div>
      <ol
        id="route-wizard-steps"
        className={styles.stepper}
        aria-label={`Progreso de ${editing ? 'edición' : 'creación'} de ruta`}
      >
        {wizardStepLabels.map((label, index) => {
          const number = index + 1;
          const complete = number < currentStep;
          return (
            <li
              key={label}
              aria-current={number === currentStep ? 'step' : undefined}
              data-complete={complete || undefined}
            >
              <span className={styles.stepMarker}>
                {complete ? <Check aria-label="Completado" /> : number}
              </span>
              {label}
            </li>
          );
        })}
      </ol>
    </header>
  );
}
