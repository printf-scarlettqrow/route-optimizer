import assert from 'node:assert/strict';
import test from 'node:test';
import { columnsFromWaypoints } from './occupancy.ts';

const stop = (id, studentsBySchool) => ({
  routeWaypointId: id,
  name: `Parada ${id}`,
  isSchool: false,
  schoolId: null,
  assignedSchoolIds: Object.keys(studentsBySchool),
  studentsBySchool,
});
const school = (id, schoolId) => ({
  routeWaypointId: id,
  name: `Colegio ${schoolId}`,
  isSchool: true,
  schoolId,
  assignedSchoolIds: [],
  studentsBySchool: {},
});

test('students board at stops and get off at their own school, per school', () => {
  const columns = columnsFromWaypoints(
    [stop(1, { 11: 3 }), stop(2, { 11: 2, 12: 4 }), school(3, 11), school(4, 12)],
    ['11', '12'],
  );
  assert.deepEqual(
    columns.map((column) => [column.label, column.school, column.counts, column.total, column.dropoff]),
    [
      ['1', null, [3, 0], 3, 0],
      ['2', null, [5, 4], 9, 0],
      ['1', 0, [0, 4], 4, 5],
      ['2', 1, [0, 0], 0, 4],
    ],
  );
});

test('a missing count leaves that school unknown until its students get off', () => {
  const columns = columnsFromWaypoints([stop(1, { 11: null }), stop(2, { 11: 2 }), school(3, 11)], ['11']);
  assert.deepEqual(
    columns.map((column) => column.total),
    [null, null, 0],
  );
});
