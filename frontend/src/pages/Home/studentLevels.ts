import type { StudentCategoryCounts } from '../../types/routes';

const levels = [
  'parvulos',
  'media',
  'basica',
  'laboral',
] as const satisfies readonly (keyof StudentCategoryCounts)[];

type RouteLevelData = {
  studentCategories?: Partial<Record<keyof StudentCategoryCounts, number | null>> | null;
};

export function summarizeStudentLevels(routes: RouteLevelData[]) {
  const totals: StudentCategoryCounts = { parvulos: 0, media: 0, basica: 0, laboral: 0 };
  let categorizedRoutes = 0;
  let incompleteRoutes = 0;

  for (const route of routes) {
    const categories = route.studentCategories;
    if (
      !categories ||
      levels.some((level) => typeof categories[level] !== 'number' || !Number.isFinite(categories[level]))
    ) {
      incompleteRoutes += 1;
      continue;
    }
    for (const level of levels) totals[level] += categories[level]!;
    categorizedRoutes += 1;
  }

  return {
    totals,
    total: levels.reduce((sum, level) => sum + totals[level], 0),
    categorizedRoutes,
    incompleteRoutes,
  };
}
