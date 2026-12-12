import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldWarnForSlowRoute } from './slowRouteWarning.ts';

test('warns from 15 stops unless the current route has already been acknowledged', () => {
  assert.equal(shouldWarnForSlowRoute(14, false), false);
  assert.equal(shouldWarnForSlowRoute(15, false), true);
  assert.equal(shouldWarnForSlowRoute(16, false), true);
  assert.equal(shouldWarnForSlowRoute(15, true), false);
});
