import { normalizeFeed } from './normalize.js';

export const VEHICLE_TTL_SECONDS = 180;
export const META_TTL_SECONDS = 24 * 60 * 60;

// One poller for the whole app. However many people have the map open,
// each feed is fetched from data.gov.my once per interval and everyone
// reads the cached result.
export function createPoller({ feeds, cache, decode, routeIndexes, intervalMs = 30_000, fetchImpl = fetch, log = console, now = Date.now }) {
  const stats = { upstreamCalls: 0, upstreamErrors: 0, rateLimited: 0, startedAt: Date.now() };
  // data.gov.my rate-limits its API. After a 429 a feed rests before it is asked again.
  const restUntil = new Map();
  let timer = null;
  let running = false;

  async function pollFeed(feed) {
    if ((restUntil.get(feed.id) ?? 0) > now()) return;
    const started = Date.now();
    stats.upstreamCalls++;
    try {
      const res = await fetchImpl(feed.realtimeUrl, { signal: AbortSignal.timeout(10_000) });
      if (res.status === 429) {
        stats.rateLimited++;
        const retryAfter = Number(res.headers?.get?.('retry-after'));
        restUntil.set(feed.id, now() + (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60) * 1000);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const message = decode(new Uint8Array(await res.arrayBuffer()));
      const { vehicles, feedTimestamp } = normalizeFeed(feed, message, routeIndexes.get(feed.id), Math.floor(Date.now() / 1000));
      await cache.set(`vehicles:${feed.id}`, vehicles, VEHICLE_TTL_SECONDS);
      await cache.set(`meta:${feed.id}`, {
        ok: true, count: vehicles.length, feedTimestamp, fetchedAt: Date.now(), tookMs: Date.now() - started,
      }, META_TTL_SECONDS);
    } catch (err) {
      stats.upstreamErrors++;
      // Keep the last good vehicles (they expire on their own) and record the failure.
      const previous = (await cache.get(`meta:${feed.id}`)) || {};
      await cache.set(`meta:${feed.id}`, { ...previous, ok: false, error: err.message, failedAt: Date.now() }, META_TTL_SECONDS);
      log.warn?.(`[poller] ${feed.id}: ${err.message}`);
    }
  }

  const pollAll = () => Promise.all(feeds.map(pollFeed));

  // setTimeout after each round, so a slow upstream never causes overlapping polls.
  async function loop() {
    if (!running) return;
    await pollAll();
    if (running) timer = setTimeout(loop, intervalMs);
  }

  return {
    stats,
    pollAll,
    start() { if (!running) { running = true; loop(); } },
    stop() { running = false; clearTimeout(timer); },
  };
}
