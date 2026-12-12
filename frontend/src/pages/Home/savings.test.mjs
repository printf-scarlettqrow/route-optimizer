import assert from 'node:assert/strict';
import test from 'node:test';
import { groupRouteComparisons, summarizeRouteSavings } from './savings.ts';

test('includes all routes with both distances and sorts their comparisons', () => {
  const summary = summarizeRouteSavings([
    { origin: 'licitacion', originalKm: 100, optimalKm: 40 },
    { origin: 'licitacion', originalKm: 80, optimalKm: 50 },
    { origin: 'licitacion', originalKm: 40, optimalKm: 50 },
    { origin: 'nueva', originalKm: 900, optimalKm: 100 },
    { origin: 'licitacion', originalKm: null, optimalKm: 10 },
    { origin: 'nueva', originalKm: 10, optimalKm: null },
  ]);

  assert.deepEqual(summary, {
    kmOriginal: 1120,
    kmOptimizado: 240,
    rutasComparables: 4,
    comparaciones: [
      { originalKm: 40, optimalKm: 50 },
      { originalKm: 80, optimalKm: 50 },
      { originalKm: 100, optimalKm: 40 },
      { originalKm: 900, optimalKm: 100 },
    ],
  });
});

test('averages sorted route pairs into equal-count groups', () => {
  const groups = groupRouteComparisons(
    Array.from({ length: 20 }, (_, index) => ({
      originalKm: (index + 1) * 10,
      optimalKm: (index + 1) * 8,
    })),
  );

  assert.equal(groups.length, 10);
  assert.deepEqual(groups[0], { originalKm: 15, optimalKm: 12 });
  assert.deepEqual(groups[9], { originalKm: 195, optimalKm: 156 });
});

test('returns no comparison groups without routes that have both distances', () => {
  const summary = summarizeRouteSavings([
    { origin: 'nueva', originalKm: null, optimalKm: 80 },
    { origin: 'licitacion', originalKm: null, optimalKm: 80 },
    { origin: 'licitacion', originalKm: 100, optimalKm: null },
  ]);

  assert.deepEqual(summary, {
    kmOriginal: 0,
    kmOptimizado: 0,
    rutasComparables: 0,
    comparaciones: [],
  });
  assert.deepEqual(groupRouteComparisons(summary.comparaciones), []);
});
