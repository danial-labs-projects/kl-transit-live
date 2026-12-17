import { resolveRoute } from './staticGtfs.js';

// Loose box around Malaysia. Anything outside it is a bad GPS fix.
const BOUNDS = { minLat: 0.5, maxLat: 7.6, minLon: 99.5, maxLon: 119.5 };
// A vehicle that has not reported for this long is treated as gone.
export const MAX_AGE_SECONDS = 15 * 60;

const toNumber = (v) => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  if (typeof v.toNumber === 'function') return v.toNumber();
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const inBounds = (lat, lon) =>
  Number.isFinite(lat) && Number.isFinite(lon) &&
  lat >= BOUNDS.minLat && lat <= BOUNDS.maxLat && lon >= BOUNDS.minLon && lon <= BOUNDS.maxLon;

// Turn a decoded GTFS-Realtime FeedMessage into a flat list of vehicles.
// nowSeconds is passed in so the function stays pure and easy to test.
export function normalizeFeed(feed, message, routeIndex, nowSeconds) {
  const feedTimestamp = toNumber(message?.header?.timestamp);
  const vehicles = [];
  const motion = feed.reportsMotion !== false;
  const seen = new Set();

  for (const entity of message?.entity ?? []) {
    const v = entity.vehicle;
    const pos = v?.position;
    if (!pos) continue;

    const lat = pos.latitude;
    const lon = pos.longitude;
    if (!inBounds(lat, lon)) continue;

    const timestamp = toNumber(v.timestamp) ?? feedTimestamp;
    if (timestamp && nowSeconds - timestamp > MAX_AGE_SECONDS) continue;

    const key = v.vehicle?.id || v.vehicle?.licensePlate || entity.id;
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const rawRouteId = v.trip?.routeId || '';
    const route = resolveRoute(routeIndex, rawRouteId, v.trip?.tripId);
    const direction = /outbound/i.test(rawRouteId) ? 'Outbound' : /inbound/i.test(rawRouteId) ? 'Inbound' : null;

    vehicles.push({
      id: `${feed.id}:${key}`,
      feed: feed.id,
      label: v.vehicle?.label || v.vehicle?.licensePlate || key,
      plate: v.vehicle?.licensePlate || null,
      routeId: route?.id ?? (rawRouteId || null),
      routeShort: route?.short ?? (rawRouteId.replace(/\s+(inbound|outbound)$/i, '') || null),
      routeLong: route?.long || null,
      routeColor: route?.color || null,
      direction,
      lat: Math.round(lat * 1e5) / 1e5,
      lon: Math.round(lon * 1e5) / 1e5,
      bearing: motion && Number.isFinite(pos.bearing) ? Math.round(pos.bearing) % 360 : null,
      // The spec says metres per second, but these feeds send km/h:
      // the fastest buses report about 55, which would be 200 km/h in m/s.
      speedKmh: motion && Number.isFinite(pos.speed) ? Math.round(pos.speed) : null,
      timestamp,
    });
  }

  return { vehicles, feedTimestamp };
}
