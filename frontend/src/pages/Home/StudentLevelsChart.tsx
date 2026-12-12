import ReactEChartsCore from 'echarts-for-react/esm/core';
import { PieChart } from 'echarts/charts';
import { TooltipComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import type { ApiRoute, StudentCategoryCounts } from '../../types/routes';
import { formatNumber, prefersReducedMotion } from './format';
import { summarizeStudentLevels } from './studentLevels';
import styles from './HomePage.module.css';

echarts.use([PieChart, TooltipComponent, CanvasRenderer]);

// UOH blue ladder (tokens --uoh-300/400/500/700): ECharts paints on canvas, so the hex values are repeated here.
const studentLevelLabels = [
  { key: 'parvulos', label: 'Párvulos', color: '#8dbbe3' },
  { key: 'media', label: 'Media', color: '#4f98d6' },
  { key: 'basica', label: 'Básica', color: '#0075c9' },
  { key: 'laboral', label: 'Laboral', color: '#00548f' },
] as const satisfies readonly { key: keyof StudentCategoryCounts; label: string; color: string }[];

type LevelEntry = { label: string; value: number; color: string };

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

function dataNotes(routes: ApiRoute[], levelTotal: number, incompleteRoutes: number) {
  const declaredTotal = routes.reduce((sum, route) => sum + (route.totalStudents ?? 0), 0);
  const routesWithoutTotal = routes.filter((route) => route.totalStudents === null).length;
  const notes: string[] = [];
  if (incompleteRoutes) {
    const routesText = plural(incompleteRoutes, 'ruta sin niveles completos', 'rutas sin niveles completos');
    notes.push(`Desglose parcial: ${formatNumber(incompleteRoutes)} ${routesText}.`);
  }
  if (routesWithoutTotal) {
    notes.push(
      `Total general sin declarar en ${formatNumber(routesWithoutTotal)} ${plural(routesWithoutTotal, 'ruta', 'rutas')}; ` +
        `los niveles suman ${formatNumber(levelTotal)} frente a ${formatNumber(declaredTotal)} declarados.`,
    );
  } else if (levelTotal !== declaredTotal) {
    notes.push(
      `Los niveles suman ${formatNumber(levelTotal)}, distinto del total declarado (${formatNumber(declaredTotal)}).`,
    );
  }
  return notes;
}

function chartOption(entries: LevelEntry[]) {
  const reduceMotion = prefersReducedMotion();
  return {
    animation: !reduceMotion,
    animationDuration: 720,
    animationDurationUpdate: reduceMotion ? 0 : 220,
    animationEasing: 'cubicOut',
    animationEasingUpdate: 'cubicInOut',
    stateAnimation: { duration: reduceMotion ? 0 : 220, easing: 'cubicInOut' },
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: '#1a1f24',
      borderWidth: 0,
      borderRadius: 10,
      padding: [10, 12],
      textStyle: { color: '#fff' },
      formatter: (item: { name: string; value: number; percent: number }) =>
        `${item.name}: ${formatNumber(item.value)} estudiantes (${formatNumber(item.percent)}%)`,
    },
    series: [
      {
        type: 'pie',
        radius: ['64%', '84%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        label: { show: false },
        labelLine: { show: false },
        itemStyle: { borderColor: '#fff', borderWidth: 3, borderRadius: 5 },
        emphasis: { scale: false },
        data: entries.map(({ label, value, color }) => ({ name: label, value, itemStyle: { color } })),
      },
    ],
  };
}

type Props = { routes: ApiRoute[]; ariaCommuneName: string };

export default function StudentLevelsChart({ routes, ariaCommuneName }: Props) {
  const { totals, total, incompleteRoutes } = summarizeStudentLevels(routes);
  if (total <= 0) {
    return (
      <p className={styles.chartEmpty}>
        {incompleteRoutes
          ? 'No hay datos completos por nivel para esta comuna.'
          : 'Esta comuna no registra estudiantes por nivel.'}
      </p>
    );
  }
  const entries = studentLevelLabels.map((item) => ({
    ...item,
    value: totals[item.key],
    percent: (totals[item.key] / total) * 100,
  }));
  const summary = entries.map(({ label, value }) => `${label}, ${formatNumber(value)}`).join('; ');
  return (
    <>
      <div className={styles.studentLevelChart}>
        <div
          className={styles.studentLevelDonut}
          role="img"
          aria-label={`Estudiantes por nivel en ${ariaCommuneName}: ${summary}.`}
        >
          <ReactEChartsCore
            echarts={echarts}
            option={chartOption(entries)}
            notMerge
            lazyUpdate
            style={{ height: 260 }}
          />
          <div className={styles.studentLevelCenter} aria-hidden="true">
            <strong>{formatNumber(total)}</strong>
            <span>con nivel registrado</span>
          </div>
        </div>
        <ul className={styles.studentLevelList} aria-label="Cantidad y porcentaje de estudiantes por nivel">
          {entries.map((item) => (
            <li className={styles.studentLevelItem} key={item.key}>
              <span
                className={styles.studentLevelSwatch}
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <span>{item.label}</span>
              <span className={styles.studentLevelValue}>
                <strong>{formatNumber(item.value)}</strong>
                <small>{formatNumber(item.percent)}%</small>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {dataNotes(routes, total, incompleteRoutes).map((note) => (
        <p className={styles.studentLevelDataNote} role="status" key={note}>
          {note}
        </p>
      ))}
    </>
  );
}
