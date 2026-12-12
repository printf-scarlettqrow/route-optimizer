import { Suspense, useState } from 'react';
import { Info, Plus, X } from 'lucide-react';
import HelpTour from '../../../components/layout/HelpTour';
import type { SchoolCatalogRecord } from '../../../types/routes';
import { RouteMap } from '../lazyComponents';
import { schoolsStepGuideSteps } from '../guideSteps';
import styles from './RouteWizard.module.css';
import WizardFooter from './WizardFooter';

type RouteOption = 'permiteDosVueltas' | 'requiereAuxiliar';

type Props = {
  schools: SchoolCatalogRecord[];
  onAddSchool: (trigger: HTMLButtonElement) => void;
  onRemoveSchool: (school: SchoolCatalogRecord) => void;
  options: Record<RouteOption, boolean>;
  onOptionChange: (option: RouteOption, value: boolean) => void;
  onContinue: () => void;
};

const modes = [
  { target: 1, title: 'Un colegio', text: 'Busca el orden más corto hasta el colegio.' },
  { target: 2, title: 'Dos colegios', text: 'Compara tres estrategias de reparto.' },
] as const;

export default function SchoolsStep({
  schools,
  onAddSchool,
  onRemoveSchool,
  options,
  onOptionChange,
  onContinue,
}: Props) {
  const [schoolTarget, setSchoolTarget] = useState<1 | 2>(schools.length === 2 ? 2 : 1);
  const chooseTarget = (target: 1 | 2) => {
    setSchoolTarget(target);
    if (target === 1 && schools.length === 2) onRemoveSchool(schools[1]);
  };
  const slots = Array.from({ length: schoolTarget }, (_, index) => schools[index] ?? null);

  return (
    <section className={`${styles.step} ${styles.stepWide}`} aria-label="Colegios del recorrido">
      <div className={styles.schoolsLayout}>
        <div className={styles.schoolsForm}>
          <fieldset className={styles.formBlock} id="route-school-mode">
            <legend className={styles.titleRow}>
              Destino
              <HelpTour steps={schoolsStepGuideSteps} label="Ayuda para agregar ruta" />
            </legend>
            <div className={styles.modeTiles}>
              {modes.map(({ target, title, text }) => (
                <label key={target} className={styles.modeTile}>
                  <input
                    type="radio"
                    name="school-target"
                    checked={schoolTarget === target}
                    onChange={() => chooseTarget(target)}
                  />
                  <strong>{title}</strong>
                  <small>{text}</small>
                </label>
              ))}
            </div>
          </fieldset>

          <div className={styles.formBlock}>
            <h3 id="route-schools-title">{schoolTarget === 1 ? 'Colegio' : 'Colegios'}</h3>
            <ul id="route-school-slots" className={styles.schoolSlots}>
              {slots.map((school, index) => (
                <li key={school?.id ?? `slot-${index}`} data-second={index === 1 || undefined}>
                  <span className={styles.slotMarker} aria-hidden="true">
                    {index + 1}
                  </span>
                  {school ? (
                    <>
                      <span className={styles.slotText}>
                        <strong>{school.name}</strong>
                        <small>{school.address}</small>
                      </span>
                      <button
                        type="button"
                        className={styles.slotRemove}
                        aria-label={`Quitar ${school.name}`}
                        onClick={() => onRemoveSchool(school)}
                      >
                        <X aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={styles.slotAdd}
                      disabled={index > schools.length}
                      onClick={(event) => onAddSchool(event.currentTarget)}
                    >
                      <Plus aria-hidden="true" />
                      {index === 0 ? 'Elegir colegio' : 'Elegir segundo colegio'}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div id="route-options" className={styles.formBlock}>
            <div className={styles.blockHead}>
              <h3 id="route-options-title">Condiciones</h3>
              <span className={styles.blockNote}>
                <Info aria-hidden="true" />
                Informativas, no afectan el cálculo
              </span>
            </div>
            <div className={styles.checkRows}>
              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={options.permiteDosVueltas}
                  onChange={(event) => onOptionChange('permiteDosVueltas', event.target.checked)}
                />
                Permite dos vueltas
              </label>
              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={options.requiereAuxiliar}
                  onChange={(event) => onOptionChange('requiereAuxiliar', event.target.checked)}
                />
                Requiere auxiliar
              </label>
            </div>
          </div>
        </div>

        <div id="route-schools-map" className={styles.schoolsMap}>
          <Suspense fallback={<div className={styles.mapPending} role="status" />}>
            <RouteMap
              className={styles.mapFill}
              points={schools.map((school, index) => ({
                visit: {
                  type: 'school',
                  schoolId: school.id,
                  name: school.name,
                  coordinate: school.coordinate,
                },
                sequence: index + 1,
                schoolIndex: index,
              }))}
              schoolIds={schools.map((school) => school.id)}
            />
          </Suspense>
        </div>
      </div>
      <WizardFooter
        nextLabel="Continuar a estudiantes"
        nextDisabled={schools.length < schoolTarget}
        onNext={onContinue}
      />
    </section>
  );
}
