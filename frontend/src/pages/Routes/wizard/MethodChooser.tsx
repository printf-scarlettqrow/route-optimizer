import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, FileSpreadsheet, MapPin } from 'lucide-react';
import HelpTour from '../../../components/layout/HelpTour';
import { Button } from '../../../components/ui/button';
import { routeMethodGuideSteps } from '../guideSteps';
import styles from './RouteWizard.module.css';
import { wizardStepLabels } from './WizardStepper';

type Props = { onBack: () => void; onCreateManually: () => void };

export default function MethodChooser({ onBack, onCreateManually }: Props) {
  return (
    <>
      <div className={styles.nav}>
        <Button className={styles.back} variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft data-icon="inline-start" />
          Volver a rutas
        </Button>
      </div>
      <section className={styles.method}>
        <header className={styles.methodIntro}>
          <div className={styles.titleRow}>
            <h2>Crear o importar</h2>
            <HelpTour steps={routeMethodGuideSteps} label="Ayuda para crear rutas" />
          </div>
          <p>Crea rutas manualmente o actualiza las existentes en Importaciones.</p>
          <ol className={styles.methodFlow} aria-label="Etapas de la creación manual">
            {wizardStepLabels.map((label, index) => (
              <li key={label}>
                <span aria-hidden="true">{index + 1}.</span>
                {label}
              </li>
            ))}
          </ol>
        </header>
        <div className={styles.methodOptions} aria-label="Acciones de rutas">
          <button
            id="route-manual-option"
            type="button"
            className={styles.methodOption}
            onClick={onCreateManually}
          >
            <MapPin aria-hidden="true" />
            <span className={styles.methodText}>
              <strong>Crear manualmente</strong>
              <span>Selecciona colegios, registra estudiantes y organiza las paradas.</span>
            </span>
            <ArrowRight aria-hidden="true" />
          </button>
          <Link id="route-import-option" className={styles.methodOption} to="/importaciones">
            <FileSpreadsheet aria-hidden="true" />
            <span className={styles.methodText}>
              <strong>Importar desde Excel</strong>
              <span>Crea una ruta nueva o actualiza las existentes.</span>
            </span>
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </section>
    </>
  );
}
