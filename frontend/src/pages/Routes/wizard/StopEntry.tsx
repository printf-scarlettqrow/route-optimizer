import { AlertTriangle, ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { Input } from '../../../components/ui/input';
import type { SchoolCatalogRecord, StudentCategory } from '../../../types/routes';
import styles from './RouteWizard.module.css';
import { effectiveSchoolIds } from '../stopDraft';
import type { StopDraft } from '../stopDraft';
import { isStudentCountText, studentCategoryFields } from '../studentCounts';

type Props = {
  stop: StopDraft;
  number: number;
  isFirst: boolean;
  isLast: boolean;
  schools: SchoolCatalogRecord[];
  showStudents: boolean;
  active: boolean;
  onActivate: () => void;
  attemptedPreview: boolean;
  onSetSchool: (school: SchoolCatalogRecord, checked: boolean) => void;
  onSetLevelCount: (schoolId: string, level: StudentCategory, count: string) => void;
  onMove: (offset: -1 | 1) => void;
  onDelete: (trigger: HTMLButtonElement) => void;
  /** Shown when another route stop is almost at the same place. */
  warning?: string;
};

export default function StopEntry({
  stop,
  number,
  isFirst,
  isLast,
  schools,
  showStudents,
  active,
  onActivate,
  attemptedPreview,
  onSetSchool,
  onSetLevelCount,
  onMove,
  onDelete,
  warning,
}: Props) {
  const assignedSchoolIds = effectiveSchoolIds(
    stop.assignedSchoolIds,
    schools.map(({ id }) => id),
  );
  return (
    <li
      id={`route-stop-${stop.id}`}
      className={`${styles.stop} ${active ? styles.stopActive : ''}`}
      aria-current={active ? 'true' : undefined}
      onPointerDownCapture={onActivate}
      onFocusCapture={onActivate}
    >
      <header className={styles.stopHeader}>
        <span className={styles.stopNumber}>{number}</span>
        <strong className={styles.stopName}>{stop.name}</strong>
        {schools.length === 2 && (
          <div className={styles.schoolToggles} role="group" aria-label={`Colegios de ${stop.name}`}>
            {schools.map((school, index) => {
              const assigned = stop.assignedSchoolIds.includes(school.id);
              return (
                <button
                  key={school.id}
                  type="button"
                  className={styles.schoolToggle}
                  data-second={index === 1 || undefined}
                  aria-pressed={assigned}
                  aria-label={`${assigned ? 'Quitar' : 'Asignar'} ${school.name}`}
                  title={school.name}
                  onClick={() => onSetSchool(school, !assigned)}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
        )}
        <div className={styles.stopActions}>
          <button
            type="button"
            className={styles.stopIconButton}
            aria-label={`Subir ${stop.name}`}
            disabled={isFirst}
            onClick={() => onMove(-1)}
          >
            <ChevronUp aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.stopIconButton}
            aria-label={`Bajar ${stop.name}`}
            disabled={isLast}
            onClick={() => onMove(1)}
          >
            <ChevronDown aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${styles.stopIconButton} ${styles.stopDelete}`}
            aria-label={`Eliminar parada ${stop.name}`}
            onClick={(event) => onDelete(event.currentTarget)}
          >
            <Trash2 aria-hidden="true" />
          </button>
        </div>
      </header>
      {warning && (
        <p className={styles.stopWarning}>
          <AlertTriangle aria-hidden="true" />
          {warning}: ¿es la misma parada?
        </p>
      )}
      {showStudents && (
        <div className={styles.stopBody}>
          {!assignedSchoolIds.length ? (
            <p className={styles.hint}>Asigna esta parada a un colegio para registrar estudiantes.</p>
          ) : (
            schools
              .filter((school) => assignedSchoolIds.includes(school.id))
              .map((school) => (
                <StopStudentGrid
                  key={school.id}
                  stop={stop}
                  school={school}
                  index={schools.indexOf(school)}
                  labelled={schools.length === 2}
                  attemptedPreview={attemptedPreview}
                  onChange={(level, count) => onSetLevelCount(school.id, level, count)}
                />
              ))
          )}
        </div>
      )}
    </li>
  );
}

type StopStudentGridProps = {
  stop: StopDraft;
  school: SchoolCatalogRecord;
  index: number;
  labelled: boolean;
  attemptedPreview: boolean;
  onChange: (level: StudentCategory, count: string) => void;
};

/** Students boarding at this stop for one school, one field per level as in step 2. */
function StopStudentGrid({
  stop,
  school,
  index,
  labelled,
  attemptedPreview,
  onChange,
}: StopStudentGridProps) {
  const rows = stop.studentLevelsBySchool[school.id] ?? [];
  const valueOf = (level: StudentCategory) => rows.find((row) => row.level === level)?.count ?? '';
  const legacy = rows.find((row) => row.level === 'unclassified');
  const missing = attemptedPreview && !rows.length;
  return (
    <fieldset className={styles.stopStudents} data-second={index === 1 || undefined}>
      <legend className={labelled ? styles.stopStudentsLegend : 'sr-only'}>
        {labelled && (
          <span className={styles.slotMarker} aria-hidden="true">
            {index + 1}
          </span>
        )}
        <span className="sr-only">Estudiantes que suben para </span>
        {school.name}
      </legend>
      <div className={styles.stopLevelGrid}>
        {studentCategoryFields.map(({ key, label }) => {
          const value = valueOf(key);
          const id = `stop-${stop.id}-${school.id}-${key}`;
          return (
            <label key={key} htmlFor={id}>
              <span>{label}</span>
              <Input
                id={id}
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                placeholder="0"
                aria-invalid={(attemptedPreview && value !== '' && !isStudentCountText(value)) || missing}
                value={value}
                onChange={(event) => onChange(key, event.currentTarget.value)}
              />
            </label>
          );
        })}
      </div>
      {legacy && (
        <p className={styles.hint}>
          Dato histórico sin nivel: {legacy.count} estudiantes. Al ingresar niveles se reemplaza.
        </p>
      )}
      {missing && <p className={styles.fieldError}>Ingresa al menos un nivel; usa 0 si no sube nadie.</p>}
    </fieldset>
  );
}
