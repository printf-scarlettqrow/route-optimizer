import assert from 'node:assert/strict';
import test from 'node:test';
import { routeStopsForEditing } from './catalog.ts';

const waypoint = (routeWaypointId, assignedSchoolIds) => ({
  id: 7,
  routeWaypointId,
  originalOrder: routeWaypointId,
  currentOrder: routeWaypointId,
  optimalOrder: routeWaypointId,
  latitude: -34.7,
  longitude: -71,
  name: 'Parada compartida',
  comuna: 'rancagua',
  isSchool: false,
  schoolId: null,
  assignedSchoolIds,
  studentsBySchool: { 11: 5, 12: 8 },
  studentCategoriesBySchool: { 11: null, 12: null },
});

test('route editing merges repeated visits into one stop and preserves school assignments', () => {
  const stops = routeStopsForEditing([
    waypoint(1, ['11']),
    { ...waypoint(3, []), id: 12, isSchool: true, schoolId: 12 },
    waypoint(2, ['12']),
  ]);

  assert.equal(stops.length, 1);
  assert.deepEqual(stops[0].assignedSchoolIds, ['11', '12']);
  assert.deepEqual(stops[0].studentsBySchool, { 11: 5, 12: 8 });
  assert.equal(stops[0].id, 7);
});
