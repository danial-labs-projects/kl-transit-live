import path from 'node:path';
import { fileURLToPath } from 'node:url';
import GtfsRealtimeBindings from 'gtfs-realtime-bindings';
import { FEEDS } from './feeds.js';
import { createCache } from './cache.js';
import { createPoller } from './poller.js';
import { loadStaticIndex } from './staticGtfs.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 3000;
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS) || 30_000;
const STATIC_REFRESH_MS = 24 * 60 * 60 * 1000;
const webDir = process.env.WEB_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');

const { FeedMessage } = GtfsRealtimeBindings.transit_realtime;
const decode = (bytes) => FeedMessage.decode(bytes);

const cache = await createCache(process.env.REDIS_URL);
const routeIndexes = new Map();

async function loadStatic() {
  await Promise.all(FEEDS.map(async (feed) => {
    try {
      routeIndexes.set(feed.id, await loadStaticIndex(feed));
      console.log(`[static] ${feed.id}: ${routeIndexes.get(feed.id).routes.size} routes`);
    } catch (err) {
      // Vehicles still show without static data, just with raw route codes.
      console.warn(`[static] ${feed.id}: ${err.message}`);
    }
  }));
}

const poller = createPoller({ feeds: FEEDS, cache, decode, routeIndexes, intervalMs: POLL_INTERVAL_MS });
const app = createApp({ feeds: FEEDS, cache, routeIndexes, pollerStats: poller.stats, webDir });

const server = app.listen(PORT, () => {
  console.log(`KL Transit Live on http://localhost:${PORT} (cache: ${cache.kind}, polling every ${POLL_INTERVAL_MS / 1000}s)`);
});

await loadStatic();
poller.start();
setInterval(loadStatic, STATIC_REFRESH_MS).unref();

const shutdown = async () => {
  poller.stop();
  server.close();
  await cache.close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
