import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryCache } from '../src/cache.js';
import { createPoller } from '../src/poller.js';
import { createApp } from '../src/app.js';
import { FEEDS } from '../src/feeds.js';
import { rapidKlIndex, vehicle, message } from './fixtures.js';

const now = () => Math.floor(Date.now() / 1000);
const quiet = { warn() {} };

// A fake upstream: the "bytes" are just a key into a table of decoded messages.
function fakeUpstream(byUrl) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const entry = byUrl[url];
    if (entry instanceof Error) throw entry;
    if (!entry) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode(url).buffer };
  };
  const decode = (bytes) => byUrl[new TextDecoder().decode(bytes)];
  return { calls, fetchImpl, decode };
}

function setup(byUrl) {
  const cache = createMemoryCache();
  const routeIndexes = new Map([['rapid-bus-kl', rapidKlIndex()]]);
  const upstream = fakeUpstream(byUrl);
  const poller = createPoller({ feeds: FEEDS, cache, routeIndexes, decode: upstream.decode, fetchImpl: upstream.fetchImpl, log: quiet });
  const app = createApp({ feeds: FEEDS, cache, routeIndexes, pollerStats: poller.stats });
  return { cache, poller, app, upstream };
}

async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { return await fn(base); } finally { server.close(); }
}

test('one poll fetches each feed once and caches the vehicles', async () => {
  const { cache, poller, upstream } = setup({
    [FEEDS[0].realtimeUrl]: message([vehicle({ routeId: 'U3000', ts: now() })], now()),
    [FEEDS[1].realtimeUrl]: message([], now()),
    [FEEDS[2].realtimeUrl]: message([], now()),
  });
  await poller.pollAll();
  assert.equal(upstream.calls.length, 3);
  const cached = await cache.get('vehicles:rapid-bus-kl');
  assert.equal(cached[0].routeShort, '300');
  assert.equal((await cache.get('meta:rapid-bus-kl')).count, 1);
});

test('many API requests never reach the upstream feed', async () => {
  const { poller, app, upstream } = setup({
    [FEEDS[0].realtimeUrl]: message([vehicle({ routeId: 'U3000', ts: now() })], now()),
    [FEEDS[1].realtimeUrl]: message([], now()),
    [FEEDS[2].realtimeUrl]: message([], now()),
  });
  await poller.pollAll();
  await withServer(app, async (base) => {
    for (let i = 0; i < 25; i++) await (await fetch(`${base}/api/vehicles`)).json();
    const stats = await (await fetch(`${base}/api/stats`)).json();
    assert.equal(stats.apiRequests, 25);
    assert.equal(stats.upstreamCalls, 3);
  });
  assert.equal(upstream.calls.length, 3);
});

test('a failed poll keeps the last good vehicles and reports the error', async () => {
  const byUrl = {
    [FEEDS[0].realtimeUrl]: message([vehicle({ routeId: 'U3000', ts: now() })], now()),
    [FEEDS[1].realtimeUrl]: message([], now()),
    [FEEDS[2].realtimeUrl]: message([], now()),
  };
  const { poller, app } = setup(byUrl);
  await poller.pollAll();
  byUrl[FEEDS[0].realtimeUrl] = new Error('timeout');
  await poller.pollAll();

  await withServer(app, async (base) => {
    const body = await (await fetch(`${base}/api/vehicles`)).json();
    const rapid = body.feeds.find((f) => f.id === 'rapid-bus-kl');
    assert.equal(rapid.ok, false);
    assert.equal(rapid.error, 'timeout');
    assert.equal(rapid.count, 1);
    assert.equal(body.vehicles.length, 1);
  });
  assert.equal(poller.stats.upstreamErrors, 1);
});

test('/api/vehicles lists every feed, even ones that have never loaded', async () => {
  const { app } = setup({});
  await withServer(app, async (base) => {
    const res = await fetch(`${base}/api/vehicles`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.feeds.map((f) => f.id), ['rapid-bus-kl', 'mrt-feeder', 'ktmb']);
    assert.ok(body.feeds.every((f) => f.ok === false && f.count === 0));
    assert.deepEqual(body.vehicles, []);
  });
});

test('/api/health is 503 until a feed has loaded, then 200', async () => {
  const { poller, app } = setup({ [FEEDS[0].realtimeUrl]: message([], now()) });
  await withServer(app, async (base) => {
    assert.equal((await fetch(`${base}/api/health`)).status, 503);
    await poller.pollAll();
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
  });
});

test('route shapes are served from the static index, with 404 for unknown routes', async () => {
  const { app } = setup({});
  await withServer(app, async (base) => {
    const ok = await fetch(`${base}/api/routes/rapid-bus-kl/U3000/shape`);
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).shapes.length, 2);
    assert.equal((await fetch(`${base}/api/routes/rapid-bus-kl/NOPE/shape`)).status, 404);
    assert.equal((await fetch(`${base}/api/routes/ktmb/ETS_1/shape`)).status, 404);
  });
});

test('unknown API paths return JSON 404', async () => {
  const { app } = setup({});
  await withServer(app, async (base) => {
    const res = await fetch(`${base}/api/nope`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Not found' });
  });
});

test('a 429 makes the feed rest for Retry-After seconds before it is asked again', async () => {
  const cache = createMemoryCache();
  let clock = 1_000_000;
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return { ok: false, status: 429, headers: new Headers({ 'retry-after': '90' }), arrayBuffer: async () => new ArrayBuffer(0) };
  };
  const poller = createPoller({ feeds: [FEEDS[0]], cache, routeIndexes: new Map(), decode: () => ({}), fetchImpl, log: quiet, now: () => clock });
  await poller.pollAll();
  clock += 60_000;
  await poller.pollAll();
  assert.equal(calls, 1, 'still resting after 60 s');
  clock += 31_000;
  await poller.pollAll();
  assert.equal(calls, 2, 'asked again after 90 s');
  assert.equal(poller.stats.rateLimited, 2);
  assert.equal((await cache.get('meta:rapid-bus-kl')).error, 'HTTP 429');
});
