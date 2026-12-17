// Two cache backends with the same small interface: get, set, close.
// Redis is used in production. The memory cache keeps local development
// and tests free of extra services.

export function createMemoryCache() {
  const store = new Map();
  return {
    kind: 'memory',
    async get(key) {
      const entry = store.get(key);
      if (!entry) return null;
      if (entry.expires && entry.expires < Date.now()) { store.delete(key); return null; }
      return entry.value;
    },
    async set(key, value, ttlSeconds) {
      store.set(key, { value, expires: ttlSeconds ? Date.now() + ttlSeconds * 1000 : 0 });
    },
    async close() { store.clear(); },
  };
}

export async function createRedisCache(url) {
  const { createClient } = await import('redis');
  const client = createClient({ url });
  client.on('error', (err) => console.error('[redis]', err.message));
  await client.connect();
  return {
    kind: 'redis',
    async get(key) {
      const raw = await client.get(key);
      return raw ? JSON.parse(raw) : null;
    },
    async set(key, value, ttlSeconds) {
      const json = JSON.stringify(value);
      if (ttlSeconds) await client.set(key, json, { EX: ttlSeconds });
      else await client.set(key, json);
    },
    async close() { await client.quit(); },
  };
}

export async function createCache(redisUrl) {
  return redisUrl ? createRedisCache(redisUrl) : createMemoryCache();
}
