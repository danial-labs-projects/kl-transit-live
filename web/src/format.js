export function ago(ms, now = Date.now()) {
  if (!ms) return 'never';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const heading = (deg) => (deg === null || deg === undefined ? null : COMPASS[Math.round(deg / 45) % 8]);

// Feed names arrive in ALL CAPS for some operators. Tidy them, keeping acronyms.
const ACRONYMS = new Set(['MRT', 'LRT', 'BRT', 'KTM', 'ETS', 'KL', 'KLCC', 'PPR', 'UITM', 'UKM', 'UM', 'KLIA', 'LRT3', 'MRT3', 'SOGO', 'IOI', 'TBS', 'KPJ', 'PJ', 'USJ', 'SS', 'TTDI', 'KWSP', 'JKR', 'PKNS', 'NSK']);
export function tidy(name) {
  if (!name || name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/[a-z0-9]+/g, (w) => {
    const up = w.toUpperCase();
    if (ACRONYMS.has(up) || /\d/.test(w)) return up;
    return w[0].toUpperCase() + w.slice(1);
  });
}

export const number = (n) => new Intl.NumberFormat('en-MY').format(n);

export function matches(v, query) {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  return [v.routeShort, v.routeLong, v.plate, v.label].some((x) => x && x.toLowerCase().includes(q));
}

// Group vehicles into routes, busiest first.
export function groupRoutes(vehicles, feedsById) {
  const map = new Map();
  for (const v of vehicles) {
    const key = `${v.feed}|${v.routeId ?? v.routeShort ?? '?'}`;
    if (!map.has(key)) {
      map.set(key, {
        key, feed: v.feed, routeId: v.routeId, short: v.routeShort || '?', long: v.routeLong,
        color: v.routeColor || feedsById[v.feed]?.color, count: 0,
      });
    }
    map.get(key).count++;
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.short.localeCompare(b.short, undefined, { numeric: true }));
}
