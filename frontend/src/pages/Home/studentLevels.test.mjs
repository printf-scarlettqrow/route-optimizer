import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeStudentLevels } from './studentLevels.ts';

test('sums complete route level counts and excludes incomplete routes', () => {
  const summary = summarizeStudentLevels([
    { studentCategories: { parvulos: 2, media: 5, basica: 12, laboral: 0 } },
    { studentCategories: { parvulos: 1, media: 3, basica: 7, laboral: 2 } },
    { studentCategories: { parvulos: 0, media: null, basica: 10, laboral: 0 } },
  ]);

  assert.deepEqual(summary, {
    totals: { parvulos: 3, media: 8, basica: 19, laboral: 2 },
    total: 32,
    categorizedRoutes: 2,
    incompleteRoutes: 1,
  });
});

test('reports empty data without inventing category counts', () => {
  assert.deepEqual(summarizeStudentLevels([{ studentCategories: null }]), {
    totals: { parvulos: 0, media: 0, basica: 0, laboral: 0 },
    total: 0,
    categorizedRoutes: 0,
    incompleteRoutes: 1,
  });
});
