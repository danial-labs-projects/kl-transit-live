# KL Transit Live

[![CI](https://github.com/danial-labs-projects/kl-transit-live/actions/workflows/ci.yml/badge.svg)](https://github.com/danial-labs-projects/kl-transit-live/actions/workflows/ci.yml)

**Live demo: [transit.daniallabs.com](https://transit.daniallabs.com)**

A live map of every Rapid KL bus, MRT feeder bus and KTMB train that is reporting its position in the Klang Valley, built on the open GTFS-Realtime feeds from [data.gov.my](https://data.gov.my).

![The map showing about 200 live buses and trains across Kuala Lumpur](docs/overview.jpg)

Pick a route to see its full path and every bus on it, with speed and the time of its last report. Each route has its own link (`?route=rapid-bus-kl/U5900`), so you can send someone the bus they are waiting for.

![Route 590 selected: its path is drawn on the map and its five buses are listed](docs/route.jpg)

## How it works

```mermaid
flowchart LR
    G[data.gov.my<br/>GTFS-Realtime] -- "every 30 s, one call per feed" --> P[Poller<br/>Node.js]
    S[data.gov.my<br/>static GTFS] -- "once a day" --> P
    P -- "normalised vehicles" --> R[(Redis)]
    R --> A[Express API]
    A -- "/api/vehicles" --> B1[Browser]
    A --> B2[Browser]
    A --> B3[Browser]
```

- **One poller, any number of visitors.** A single loop fetches each feed once every 30 seconds and writes the result to Redis. The API only ever reads from Redis, so a thousand open maps still cost one upstream call per feed. The footer shows the live count: map refreshes served compared with calls made to data.gov.my.
- **Static data fills in the names.** The real-time feeds carry only codes. On start-up, and once a day after that, the server downloads each operator's static GTFS zip and builds lookup tables for route names, colours and route shapes.
- **Stale data fails soft.** If a feed errors, the last good positions stay up until they expire, and the panel says which operator is not responding. A `429` makes that feed rest for the `Retry-After` time instead of retrying straight away.
- **Smooth movement.** Markers are updated in place and glide to their new position with a CSS transition, which is switched off while zooming.

## Things the data taught me

Before writing the app I decoded the raw feeds and checked them by hand. A few things in them did not match the spec:

| What I found | What the app does |
| --- | --- |
| Rapid KL rail (LRT, MRT, monorail) has no real-time feed. The endpoint returns 404. | Shows buses and KTMB trains only, and says so on the page. |
| Speeds are in km/h even though the spec says m/s. The fastest buses report about 55, which in m/s would be 200 km/h. | Treats the value as km/h. |
| All three feeds identify routes in different ways. Rapid KL sends the `route_id`, the MRT feeder feed sends the route code with "Inbound" or "Outbound" added, and KTMB sends only a `trip_id`. | `resolveRoute` tries each in turn. 100% of live vehicles get a route name. |
| Every KTMB train reports bearing 0 and speed 90. | Marks KTMB as not reporting motion, so no fake heading or speed is shown. |
| Some positions arrive as 0,0, and some vehicles stop updating without leaving the feed. | Drops positions outside Malaysia and vehicles that have been silent for 15 minutes. |
| The API rate-limits callers and answers `429`. | Polls every 30 seconds, which still matches how often the feeds change, and backs off on `429`. |

## Tech

| Part | Choice |
| --- | --- |
| Frontend | React 19, Vite, Leaflet, OpenStreetMap tiles darkened with a CSS filter |
| API | Node.js, Express 5 |
| Cache | Redis 7 (an in-memory cache is used when `REDIS_URL` is not set) |
| Feed decoding | `gtfs-realtime-bindings` (protobuf), `fflate` for the static zips |
| Tests | Node's built-in test runner, 31 tests |
| CI | GitHub Actions: tests, frontend build, Docker build |
| Deploy | Docker Compose on my own VPS through Coolify |

## Run it

### Without Docker

Needs Node.js 20 or newer. Redis is optional.

```bash
# API on http://localhost:3000
cd server && npm install && npm run dev

# Frontend on http://localhost:5173, in a second terminal
cd web && npm install && npm run dev
```

### With Docker

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml up --build
```

Then open http://localhost:3000.

### Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | Port the API listens on |
| `REDIS_URL` | not set | Use Redis instead of the in-memory cache |
| `POLL_INTERVAL_MS` | `30000` | How often each feed is fetched |

## API

| Endpoint | Returns |
| --- | --- |
| `GET /api/vehicles` | Every live vehicle, plus the status of each feed |
| `GET /api/routes/:feed/:routeId/shape` | The path of a route, as lists of `[lat, lon]` |
| `GET /api/stats` | Map refreshes served and upstream calls made since start-up |
| `GET /api/health` | `200` once at least one feed has loaded, otherwise `503` |

## Tests

```bash
cd server && npm test
```

The tests cover CSV parsing, route matching for all three feed formats, the data clean-up rules above, rate-limit back-off, and the promise that API traffic never reaches data.gov.my.

## Project layout

```
server/
  src/feeds.js        the three live feeds
  src/poller.js       fetch, decode, normalise, cache
  src/normalize.js    feed entity to vehicle, with the clean-up rules
  src/staticGtfs.js   route names and shapes from the static zips
  src/cache.js        Redis and in-memory caches
  src/app.js          Express API, also serves the built frontend
  test/               node:test suites
web/
  src/App.jsx         panel, filters, route and vehicle views
  src/MapView.jsx     Leaflet map and markers
```

## Credits

Live and static data: [data.gov.my](https://data.gov.my) GTFS feeds from Prasarana and KTMB. Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

Built by Danial Hafiz at [DANIAL LABS](https://daniallabs.com).

## License

MIT
