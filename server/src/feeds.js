// The live feeds published on data.gov.my.
// Rapid KL rail (LRT, MRT, monorail) has no real-time feed yet, so it is not listed.
const REALTIME = 'https://api.data.gov.my/gtfs-realtime/vehicle-position';
const STATIC = 'https://api.data.gov.my/gtfs-static';

export const FEEDS = [
  {
    id: 'rapid-bus-kl',
    name: 'Rapid KL bus',
    mode: 'bus',
    color: '#3b82f6',
    realtimeUrl: `${REALTIME}/prasarana/?category=rapid-bus-kl`,
    staticUrl: `${STATIC}/prasarana/?category=rapid-bus-kl`,
  },
  {
    id: 'mrt-feeder',
    name: 'MRT feeder bus',
    mode: 'bus',
    color: '#22c55e',
    realtimeUrl: `${REALTIME}/prasarana/?category=rapid-bus-mrtfeeder`,
    staticUrl: `${STATIC}/prasarana/?category=rapid-bus-mrtfeeder`,
  },
  {
    id: 'ktmb',
    name: 'KTMB train',
    mode: 'rail',
    color: '#f59e0b',
    // Every KTMB train reports bearing 0 and speed 90, so those values are placeholders.
    reportsMotion: false,
    realtimeUrl: `${REALTIME}/ktmb/`,
    staticUrl: `${STATIC}/ktmb/`,
  },
];

export const feedById = (id) => FEEDS.find((f) => f.id === id);
