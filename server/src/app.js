import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { routeShapes } from './staticGtfs.js';

// The HTTP API only ever reads from the cache. It never calls data.gov.my.
export function createApp({ feeds, cache, routeIndexes, pollerStats, webDir }) {
  const app = express();
  const counters = { apiRequests: 0 };
  app.disable('x-powered-by');

  app.get('/api/health', async (_req, res) => {
    const metas = await Promise.all(feeds.map((f) => cache.get(`meta:${f.id}`)));
    const ok = metas.some((m) => m?.ok);
    res.status(ok ? 200 : 503).json({ ok, cache: cache.kind });
  });

  app.get('/api/vehicles', async (_req, res, next) => {
    try {
      counters.apiRequests++;
      const results = await Promise.all(feeds.map(async (f) => ({
        feed: f,
        meta: (await cache.get(`meta:${f.id}`)) || { ok: false, count: 0 },
        vehicles: (await cache.get(`vehicles:${f.id}`)) || [],
      })));
      res.set('Cache-Control', 'public, max-age=5');
      res.json({
        generatedAt: Date.now(),
        feeds: results.map(({ feed, meta, vehicles }) => ({
          id: feed.id, name: feed.name, mode: feed.mode, color: feed.color,
          count: vehicles.length, ok: Boolean(meta.ok), fetchedAt: meta.fetchedAt ?? null,
          feedTimestamp: meta.feedTimestamp ?? null, error: meta.ok ? null : meta.error ?? null,
        })),
        vehicles: results.flatMap((r) => r.vehicles),
      });
    } catch (err) { next(err); }
  });

  app.get('/api/routes/:feed/:routeId/shape', (req, res) => {
    const index = routeIndexes.get(req.params.feed);
    const shapes = routeShapes(index, req.params.routeId);
    if (!shapes.length) return res.status(404).json({ error: 'No shape for this route' });
    res.set('Cache-Control', 'public, max-age=86400');
    res.json({ routeId: req.params.routeId, shapes });
  });

  // How much traffic the cache absorbed: map refreshes served vs calls made upstream.
  app.get('/api/stats', (_req, res) => {
    res.json({ apiRequests: counters.apiRequests, upstreamCalls: pollerStats.upstreamCalls, since: pollerStats.startedAt, cache: cache.kind });
  });

  if (webDir && fs.existsSync(path.join(webDir, 'index.html'))) {
    app.use(express.static(webDir, { maxAge: '1h', index: false }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(webDir, 'index.html')));
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error('[api]', err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}
