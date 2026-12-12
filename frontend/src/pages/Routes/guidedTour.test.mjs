import assert from 'node:assert/strict';
import test from 'node:test';
import { tourSteps } from './guidedTour.ts';

const stop = (longitude, studentsBySchool) => ({
  latitude: 0,
  longitude,
  isSchool: false,
  schoolId: null,
  assignedSchoolIds: Object.keys(studentsBySchool),
  studentsBySchool,
});
const school = (longitude, schoolId) => ({
  latitude: 0,
  longitude,
  isSchool: true,
  schoolId,
  assignedSchoolIds: [],
  studentsBySchool: {},
});

// A straight line along the equator with one vertex every 0.01°.
const line = Array.from({ length: 41 }, (_, i) => [i / 100, 0]);
const waypoints = [stop(0, { 11: 3 }), stop(0.1, { 11: 2, 12: 4 }), school(0.3, 11), school(0.4, 12)];

test('legs follow the road line and add up to the stored distance', () => {
  const steps = tourSteps(waypoints, line, 20, true);
  assert.deepEqual(
    steps.map((step) => step.splitAt),
    [0, 10, 30, 40],
  );
  assert.equal(steps[0].legKm, null);
  assert.deepEqual(
    steps.slice(1).map((step) => Number(step.legKm.toFixed(6))),
    [5, 10, 5],
  );
  assert.equal(Number(steps[3].cumulativeKm.toFixed(6)), 20);
});

test('students board at stops and get off at their own school', () => {
  const steps = tourSteps(waypoints, line, 20, true);
  assert.deepEqual(
    steps.map((step) => [step.studentsHere, step.onBoard]),
    [
      [3, 3],
      [6, 9],
      [5, 4],
      [4, 0],
    ],
  );
});

test('without a road line or per-stop counts the numbers stay missing', () => {
  const steps = tourSteps(waypoints, null, 20, false);
  assert.ok(
    steps.every((step) => step.legKm === null && step.cumulativeKm === null && step.splitAt === null),
  );
  assert.ok(steps.every((step) => step.studentsHere === null && step.onBoard === null));
});
