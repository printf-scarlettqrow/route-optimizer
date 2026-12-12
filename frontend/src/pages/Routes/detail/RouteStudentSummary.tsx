import type { ApiRoute } from '../../../types/routes';
import { studentCategoryFields } from '../studentCounts';
import styles from './RouteDetail.module.css';

type Props = { route: ApiRoute; schoolIds: string[]; schoolNames: Record<string, string> };

/** Students by level (as proportional bars) and by school. */
export default function RouteStudentSummary({ route, schoolIds, schoolNames }: Props) {
  const levelTotal = studentCategoryFields.reduce((sum, { key }) => sum + route.studentCategories[key], 0);
  return (
    <div className={styles.students}>
      <section aria-labelledby="students-levels-title">
        <h4 id="students-levels-title">Por nivel</h4>
        <ul className={styles.levels}>
          {studentCategoryFields.map(({ key, label }) => {
            const count = route.studentCategories[key];
            return (
              <li key={key} data-empty={count === 0 || undefined}>
                <span>{label}</span>
                <span className={styles.levelBar} aria-hidden="true">
                  <i style={{ width: levelTotal ? `${(count / levelTotal) * 100}%` : 0 }} />
                </span>
                <strong>{count.toLocaleString('es-CL')}</strong>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="students-schools-title">
        <h4 id="students-schools-title">Por establecimiento</h4>
        <ul className={styles.schoolCounts}>
          {schoolIds.map((schoolId, index) => {
            const students = route.schoolStudentCounts?.[schoolId];
            return (
              <li key={schoolId}>
                <i className={index === 1 ? styles.schoolTwoDot : styles.schoolOneDot} aria-hidden="true" />
                <span>{schoolNames[schoolId] ?? 'Establecimiento'}</span>
                <strong>{students == null ? 'Sin desglose' : students.toLocaleString('es-CL')}</strong>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
