import assert from 'node:assert/strict';
import test from 'node:test';
import { distanceMeters, formatDistance, parseCoordinates } from './coordinates.ts';

test('reads plain decimal coordinates', () => {
  assert.deepEqual(parseCoordinates(' -34.61667, -71.11667 '), { lat: -34.61667, lng: -71.11667 });
  assert.deepEqual(parseCoordinates('-34.6 -71.1'), { lat: -34.6, lng: -71.1 });
});

test('prefers the place pin over the viewport centre in a Google Maps link', () => {
  const link =
    'https://www.google.com/maps/place/Rancagua/@-34.17,-70.74,15z/data=!3m1!4b1!4m6!3m5!3d-34.1708!4d-70.7444';
  assert.deepEqual(parseCoordinates(link), { lat: -34.1708, lng: -70.7444 });
  assert.deepEqual(parseCoordinates('https://www.google.com/maps/@-34.70,-71.05,15z'), {
    lat: -34.7,
    lng: -71.05,
  });
});

test('reads encoded query links', () => {
  assert.deepEqual(parseCoordinates('https://maps.google.com/?q=-34.6%2C-71.1'), { lat: -34.6, lng: -71.1 });
});

test('rejects text and out-of-range values', () => {
  assert.equal(parseCoordinates('Rancagua'), null);
  assert.equal(parseCoordinates('-134.6, -71.1'), null);
  assert.equal(parseCoordinates('https://maps.app.goo.gl/abc123'), null);
});

test('measures short distances between nearby stops', () => {
  // 0.001° of latitude is about 111 m anywhere.
  const meters = distanceMeters({ lat: -34.7, lng: -71 }, { lat: -34.701, lng: -71 });
  assert.ok(Math.abs(meters - 111.2) < 0.5, `got ${meters}`);
  assert.equal(formatDistance(meters), '111 m');
  assert.equal(formatDistance(12_345), '12,3 km');
});
