import { unzipSync, strFromU8 } from 'fflate';
import { parseCsvObjects } from './csv.js';

const round5 = (n) => Math.round(n * 1e5) / 1e5;

// Build lookup tables from the static GTFS files of one feed.
export function buildRouteIndex({ routesTxt, tripsTxt = '', shapesTxt = '' }) {
  const routes = new Map();
  const byLongName = new Map();
  for (const r of parseCsvObjects(routesTxt)) {
    const short = r.route_short_name;
    const long = r.route_long_name;
    const route = {
      id: r.route_id,
      short: short || long || r.route_id,
      long: short ? long : '',
      color: /^[0-9a-f]{6}$/i.test(r.route_color || '') ? `#${r.route_color}` : null,
    };
    routes.set(route.id, route);
    if (long) byLongName.set(long, route);
  }

  const tripToRoute = new Map();
  const shapeIdsByRoute = new Map();
  const headsigns = new Map();
  for (const t of parseCsvObjects(tripsTxt)) {
    tripToRoute.set(t.trip_id, t.route_id);
    if (t.shape_id) {
      if (!shapeIdsByRoute.has(t.route_id)) shapeIdsByRoute.set(t.route_id, new Set());
      shapeIdsByRoute.get(t.route_id).add(t.shape_id);
    }
    if (t.trip_headsign) {
      const counts = headsigns.get(t.route_id) || new Map();
      counts.set(t.trip_headsign, (counts.get(t.trip_headsign) || 0) + 1);
      headsigns.set(t.route_id, counts);
    }
  }

  // Routes with only a code (the MRT feeder feed) get their most common headsign as a description.
  for (const route of routes.values()) {
    const counts = headsigns.get(route.id);
    if (!route.long && counts) {
      route.long = [...counts].sort((a, b) => b[1] - a[1])[0][0];
    }
  }

  const points = new Map();
  for (const p of parseCsvObjects(shapesTxt)) {
    const lat = Number(p.shape_pt_lat);
    const lon = Number(p.shape_pt_lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (!points.has(p.shape_id)) points.set(p.shape_id, []);
    points.get(p.shape_id).push([Number(p.shape_pt_sequence), round5(lat), round5(lon)]);
  }
  const shapes = new Map();
  for (const [id, list] of points) {
    shapes.set(id, list.sort((a, b) => a[0] - b[0]).map(([, lat, lon]) => [lat, lon]));
  }

  return { routes, byLongName, tripToRoute, shapeIdsByRoute, shapes };
}

// Match a vehicle to a static route. Feeds are inconsistent:
// Rapid KL sends the route_id, the MRT feeder feed sends the route code plus
// "Inbound"/"Outbound", and KTMB sends only a trip_id.
export function resolveRoute(index, routeId, tripId) {
  if (!index) return null;
  if (routeId) {
    if (index.routes.has(routeId)) return index.routes.get(routeId);
    const code = routeId.replace(/\s+(inbound|outbound)$/i, '').trim();
    if (index.byLongName.has(code)) return index.byLongName.get(code);
    if (index.routes.has(code)) return index.routes.get(code);
  }
  if (tripId && index.tripToRoute.has(tripId)) {
    return index.routes.get(index.tripToRoute.get(tripId)) || null;
  }
  return null;
}

export function routeShapes(index, routeId) {
  if (!index) return [];
  const ids = index.shapeIdsByRoute.get(routeId);
  if (!ids) return [];
  return [...ids].map((id) => index.shapes.get(id)).filter((s) => s && s.length > 1);
}

// Download one feed's static GTFS zip and index it.
export async function loadStaticIndex(feed, fetchImpl = fetch) {
  const res = await fetchImpl(feed.staticUrl, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`static GTFS for ${feed.id}: HTTP ${res.status}`);
  const wanted = new Set(['routes.txt', 'trips.txt', 'shapes.txt']);
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()), { filter: (f) => wanted.has(f.name) });
  const text = (name) => (files[name] ? strFromU8(files[name]) : '');
  return buildRouteIndex({ routesTxt: text('routes.txt'), tripsTxt: text('trips.txt'), shapesTxt: text('shapes.txt') });
}
