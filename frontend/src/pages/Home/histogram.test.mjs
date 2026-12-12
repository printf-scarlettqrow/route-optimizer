import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDistanceHistogram } from './histogram.ts';

test('extends 10 km histogram bins through the longest original and optimized routes', () => {
  const histogram = makeDistanceHistogram([
    { originalKm: 8, optimalKm: 5 },
    { originalKm: 50, optimalKm: 51 },
    { originalKm: 71, optimalKm: 80 },
    { originalKm: null, optimalKm: 20 },
  ]);

  assert.equal(histogram.maxRange, 80);
  assert.deepEqual(histogram.bins.at(-1), { start: 70, end: 80, original: 1, optimized: 1 });
  assert.equal(
    histogram.bins.reduce((sum, bin) => sum + bin.original, 0),
    3,
  );
  assert.equal(
    histogram.bins.reduce((sum, bin) => sum + bin.optimized, 0),
    3,
  );
});

test('keeps a 50 km minimum range and clamps a route on the upper boundary into final bin', () => {
  const histogram = makeDistanceHistogram([{ originalKm: 50, optimalKm: 40 }]);

  assert.equal(histogram.maxRange, 50);
  assert.deepEqual(histogram.bins.at(-1), { start: 40, end: 50, original: 1, optimized: 1 });
  assert.equal(histogram.bins[4].optimized, 1);
});
