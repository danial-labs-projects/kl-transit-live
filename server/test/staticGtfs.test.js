import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveRoute, routeShapes } from '../src/staticGtfs.js';
import { rapidKlIndex, feederIndex, ktmbIndex } from './fixtures.js';

test('Rapid KL routes resolve by route_id and keep their colour', () => {
  const route = resolveRoute(rapidKlIndex(), 'U3000');
  assert.deepEqual(route, { id: 'U3000', short: '300', long: 'Terminal Maluri ~ Lebuh Ampang', color: '#006CFF' });
});

test('MRT feeder routes resolve by code even with a direction suffix', () => {
  const index = feederIndex();
  assert.equal(resolveRoute(index, 'T117 Outbound').id, '30000143');
  assert.equal(resolveRoute(index, 'T117').id, '30000143');
});

test('a route with only a code is described by its most common headsign', () => {
  const route = resolveRoute(feederIndex(), 'T117');
  assert.equal(route.short, 'T117');
  assert.equal(route.long, 'MRT Kwasa Damansara');
});

test('KTMB vehicles resolve through their trip_id', () => {
  assert.equal(resolveRoute(ktmbIndex(), '', '9225').short, 'ETS');
});

test('unknown routes and a missing index return null', () => {
  assert.equal(resolveRoute(rapidKlIndex(), 'NOPE', 'nope'), null);
  assert.equal(resolveRoute(undefined, 'U3000'), null);
});

test('shapes come back sorted by sequence and rounded to 5 decimals', () => {
  const shapes = routeShapes(rapidKlIndex(), 'U3000');
  assert.equal(shapes.length, 2);
  assert.deepEqual(shapes[0], [[3.12, 101.71], [3.13, 101.72]]);
});

test('a route without shapes returns an empty list', () => {
  assert.deepEqual(routeShapes(rapidKlIndex(), 'B1000'), []);
});
