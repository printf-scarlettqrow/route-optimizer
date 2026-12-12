import HelpTour from '../../../components/layout/HelpTour';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import type {
  SchoolCatalogRecord,
  StudentCategory,
  StudentCategoryInputs,
  StudentCountMode,
} from '../../../types/routes';
import { studentsStepGuideSteps } from '../guideSteps';
import styles from './RouteWizard.module.css';
import {
  emptyStudentCategoryInputs,
  studentCategoryFields,
  sumStudentCategoryInputs,
} from '../studentCounts';

type Props = {
  studentCountMode: StudentCountMode;
  onSelectMode: (mode: StudentCountMode) => void;
  schools: SchoolCatalogRecord[];
  studentCategoryInputs: StudentCategoryInputs;
  schoolStudentCategoryInputs: Record<string, StudentCategoryInputs>;
  onInputChange: (key: StudentCategory, value: string) => void;
  onSchoolInputChange: (schoolId: string, key: StudentCategory, value: string) => void;
};

const modes = [
  {
    mode: 'total',
    title: 'Totales por nivel',
    text: 'Rápido: registra cuántos estudiantes lleva la ruta.',
  },
  {
    mode: 'by_stop',
    title: 'Por parada',
    text: 'Muestra cuántos van a bordo en cada tramo y la ocupación máxima del bus.',
  },
] as const;

// Bars only need a best-effort number while the user types; validation happens on continue.
const countOf = (value: string) => (Number.isSafeInteger(Number(value)) ? Math.max(0, Number(value)) : 0);

export default function StudentsStep({
  studentCountMode,
  onSelectMode,
  schools,
  studentCategoryInputs,
  schoolStudentCategoryInputs,
  onInputChange,
  onSchoolInputChange,
}: Props) {
  const twoSchools = schools.length === 2;
  const schoolInputs = (schoolId: string) =>
    schoolStudentCategoryInputs[schoolId] ?? emptyStudentCategoryInputs;
  const schoolSubtotals = schools.map((school) => sumStudentCategoryInputs(schoolInputs(school.id)));
  const routeTotal = twoSchools
    ? schoolSubtotals.every((subtotal) => subtotal !== null)
      ? schoolSubtotals.reduce<number>((sum, subtotal) => sum + (subtotal ?? 0), 0)
      : null
    : sumStudentCategoryInputs(studentCategoryInputs);
  const levelCounts = studentCategoryFields.map(({ key, label }) => ({
    key,
    label,
    count: twoSchools
      ? schools.reduce((sum, school) => sum + countOf(schoolInputs(school.id)[key]), 0)
      : countOf(studentCategoryInputs[key]),
  }));
  const levelMax = Math.max(1, ...levelCounts.map(({ count }) => count));

  return (
    <div className={styles.schoolsLayout}>
      <div className={styles.schoolsForm}>
        <fieldset className={styles.formBlock} id="route-student-count-mode">
          <legend className={styles.titleRow}>
            Registro de estudiantes
            <HelpTour
              steps={studentsStepGuideSteps(studentCountMode, twoSchools)}
              label="Ayuda para registrar estudiantes"
            />
          </legend>
          <div className={styles.modeTiles}>
            {modes.map(({ mode, title, text }) => (
              <label key={mode} className={styles.modeTile}>
                <input
                  type="radio"
                  name="student-count-mode"
                  value={mode}
                  checked={studentCountMode === mode}
                  onChange={() => onSelectMode(mode)}
                />
                <strong>{title}</strong>
                <small>{text}</small>
              </label>
            ))}
          </div>
        </fieldset>

        {studentCountMode === 'total' && (
          <div className={styles.formBlock} id="route-student-categories">
            <h3>{twoSchools ? 'Estudiantes por colegio' : 'Estudiantes por nivel'}</h3>
            {twoSchools ? (
              schools.map((school, index) => (
                <SchoolCategoryGroup
                  key={school.id}
                  school={school}
                  index={index}
                  inputs={schoolInputs(school.id)}
                  onChange={(key, value) => onSchoolInputChange(school.id, key, value)}
                />
              ))
            ) : (
              <CategoryInputs
                idPrefix="route-students"
                inputs={studentCategoryInputs}
                onChange={onInputChange}
              />
            )}
            <p className={styles.hint}>Los campos vacíos cuentan como 0.</p>
          </div>
        )}
      </div>

      <aside className={styles.summaryPanel} id="route-student-summary" aria-live="polite">
        {studentCountMode === 'total' ? (
          <>
            <p className={styles.summaryLabel}>Total de la ruta</p>
            <p className={styles.summaryFigure}>
              {routeTotal === null ? '—' : routeTotal.toLocaleString('es-CL')}
              <span>estudiantes</span>
            </p>
            <ul className={styles.levelBars}>
              {levelCounts.map(({ key, label, count }) => (
                <li key={key} data-empty={count === 0 || undefined}>
                  <span>{label}</span>
                  <span className={styles.levelTrack} aria-hidden="true">
                    <i style={{ width: `${(count / levelMax) * 100}%` }} />
                  </span>
                  <strong>{count.toLocaleString('es-CL')}</strong>
                </li>
              ))}
            </ul>
            {twoSchools && (
              <ul className={styles.summarySchools}>
                {schools.map((school, index) => (
                  <li key={school.id} data-second={index === 1 || undefined}>
                    <span className={styles.slotMarker} aria-hidden="true">
                      {index + 1}
                    </span>
                    <span>{school.name}</span>
                    <strong>
                      {schoolSubtotals[index] === null
                        ? '—'
                        : schoolSubtotals[index]?.toLocaleString('es-CL')}
                    </strong>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <p className={styles.summaryLabel}>Con el detalle por parada</p>
            <ol className={styles.summarySteps}>
              <li>
                En <b>Paradas</b> indicas cuántos estudiantes suben en cada una, por nivel
                {twoSchools ? ' y por colegio' : ''}.
              </li>
              <li>
                En <b>Ruta</b> verás cuántos van a bordo en cada tramo y la ocupación máxima del bus.
              </li>
            </ol>
          </>
        )}
      </aside>
    </div>
  );
}

type CategoryInputsProps = {
  idPrefix: string;
  inputs: StudentCategoryInputs;
  onChange: (key: StudentCategory, value: string) => void;
};

function CategoryInputs({ idPrefix, inputs, onChange }: CategoryInputsProps) {
  return (
    <div className={styles.categoryGrid}>
      {studentCategoryFields.map(({ key, label }) => (
        <div className={styles.categoryField} key={key}>
          <Label htmlFor={`${idPrefix}-${key}`}>{label}</Label>
          <Input
            id={`${idPrefix}-${key}`}
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            placeholder="0"
            value={inputs[key]}
            onChange={(event) => onChange(key, event.currentTarget.value)}
          />
        </div>
      ))}
    </div>
  );
}

type SchoolCategoryGroupProps = {
  school: SchoolCatalogRecord;
  index: number;
  inputs: StudentCategoryInputs;
  onChange: (key: StudentCategory, value: string) => void;
};

function SchoolCategoryGroup({ school, index, inputs, onChange }: SchoolCategoryGroupProps) {
  return (
    <section
      className={styles.schoolGroup}
      data-second={index === 1 || undefined}
      aria-labelledby={`route-school-category-title-${school.id}`}
    >
      <h4 id={`route-school-category-title-${school.id}`}>
        <span className={styles.slotMarker} aria-hidden="true">
          {index + 1}
        </span>
        {school.name}
      </h4>
      <CategoryInputs idPrefix={`route-school-students-${school.id}`} inputs={inputs} onChange={onChange} />
    </section>
  );
}
