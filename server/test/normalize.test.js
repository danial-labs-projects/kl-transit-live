import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFeed, MAX_AGE_SECONDS } from '../src/normalize.js';
import { FEEDS } from '../src/feeds.js';
import { rapidKlIndex, feederIndex, NOW, vehicle, message } from './fixtures.js';

const rapid = FEEDS[0];
const feeder = FEEDS[1];

test('turns a feed entity into a flat vehicle with route details', () => {
  const { vehicles, feedTimestamp } = normalizeFeed(rapid, message([vehicle({ routeId: 'U3000' })]), rapidKlIndex(), NOW);
  assert.equal(feedTimestamp, NOW);
  assert.deepEqual(vehicles[0], {
    id: 'rapid-bus-kl:WVJ8227',
    feed: 'rapid-bus-kl',
    label: 'WVJ8227',
    plate: 'WVJ8227',
    routeId: 'U3000',
    routeShort: '300',
    routeLong: 'Terminal Maluri ~ Lebuh Ampang',
    routeColor: '#006CFF',
    direction: null,
    lat: 3.1998,
    lon: 101.7591,
    bearing: 171,
    speedKmh: 37,
    timestamp: NOW - 20,
  });
});

test('reads the direction from the MRT feeder route code', () => {
  const { vehicles } = normalizeFeed(feeder, message([vehicle({ routeId: 'T117 Inbound' })]), feederIndex(), NOW);
  assert.equal(vehicles[0].direction, 'Inbound');
  assert.equal(vehicles[0].routeShort, 'T117');
});

test('keeps vehicles on unknown routes, showing the raw code', () => {
  const { vehicles } = normalizeFeed(feeder, message([vehicle({ routeId: 'T999 Outbound' })]), feederIndex(), NOW);
  assert.equal(vehicles[0].routeShort, 'T999');
  assert.equal(vehicles[0].routeLong, null);
});

test('drops positions outside Malaysia and at 0,0', () => {
  const { vehicles } = normalizeFeed(rapid, message([
    vehicle({ id: 'A', lat: 0, lon: 0 }),
    vehicle({ id: 'B', lat: 51.5, lon: -0.12 }),
    vehicle({ id: 'C' }),
  ]), rapidKlIndex(), NOW);
  assert.deepEqual(vehicles.map((v) => v.plate), ['C']);
});

test('drops vehicles that stopped reporting more than 15 minutes ago', () => {
  const { vehicles } = normalizeFeed(rapid, message([
    vehicle({ id: 'OLD', ts: NOW - MAX_AGE_SECONDS - 1 }),
    vehicle({ id: 'NEW', ts: NOW - 60 }),
  ]), rapidKlIndex(), NOW);
  assert.deepEqual(vehicles.map((v) => v.plate), ['NEW']);
});

test('keeps only the first report when a vehicle appears twice', () => {
  const { vehicles } = normalizeFeed(rapid, message([vehicle({ lat: 3.1 }), vehicle({ lat: 3.2 })]), rapidKlIndex(), NOW);
  assert.equal(vehicles.length, 1);
  assert.equal(vehicles[0].lat, 3.1);
});

test('accepts protobuf Long timestamps', () => {
  const long = { toNumber: () => NOW };
  const { feedTimestamp } = normalizeFeed(rapid, message([], long), rapidKlIndex(), NOW);
  assert.equal(feedTimestamp, NOW);
});

test('normalises bearing to 0-359 and leaves missing values as null', () => {
  const { vehicles } = normalizeFeed(rapid, message([
    vehicle({ id: 'A', bearing: 360 }),
    vehicle({ id: 'B', bearing: null, speed: null }),
  ]), rapidKlIndex(), NOW);
  assert.equal(vehicles[0].bearing, 0);
  assert.equal(vehicles[1].bearing, null);
  assert.equal(vehicles[1].speedKmh, null);
});

test('an empty or missing message gives no vehicles', () => {
  assert.deepEqual(normalizeFeed(rapid, {}, rapidKlIndex(), NOW), { vehicles: [], feedTimestamp: null });
});

test('ignores bearing and speed from feeds that only send placeholders', () => {
  const ktmb = FEEDS.find((f) => f.id === 'ktmb');
  const { vehicles } = normalizeFeed(ktmb, message([vehicle({ bearing: 0, speed: 90 })]), undefined, NOW);
  assert.equal(vehicles[0].bearing, null);
  assert.equal(vehicles[0].speedKmh, null);
});
