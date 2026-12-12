import assert from 'node:assert/strict';
import test from 'node:test';
import { pageItems } from './pagination.ts';

test('lists every page when there are few', () => {
  assert.deepEqual(pageItems(1, 1), [1]);
  assert.deepEqual(pageItems(4, 7), [1, 2, 3, 4, 5, 6, 7]);
});

test('keeps first, last and the current neighbourhood, with gaps', () => {
  assert.deepEqual(pageItems(1, 10), [1, 2, 3, 4, 'gap', 10]);
  assert.deepEqual(pageItems(5, 10), [1, 'gap', 4, 5, 6, 'gap', 10]);
  assert.deepEqual(pageItems(10, 10), [1, 'gap', 7, 8, 9, 10]);
});
