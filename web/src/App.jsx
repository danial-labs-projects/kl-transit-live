import { useCallback, useEffect, useMemo, useState } from 'react';
import MapView from './MapView.jsx';
import { useLiveData, useNow } from './useLiveData.js';
import { ago, groupRoutes, heading, matches, number, tidy } from './format.js';

const REPO_URL = 'https://github.com/danial-labs-projects/kl-transit-live';
const QUIET_BELOW = 15;

const Icon = ({ d, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const SEARCH = 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4';
const BACK = 'M15 18l-6-6 6-6';
const CLOSE = 'M6 6l12 12M18 6L6 18';

export default function App() {
  const { data, stats, error } = useLiveData();
  const now = useNow();
  const [feedFilter, setFeedFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [route, setRoute] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [shapes, setShapes] = useState(null);
  const [fit, setFit] = useState(null);
  const [pendingFit, setPendingFit] = useState(false);

  const feeds = data?.feeds ?? [];
  const feedsById = useMemo(() => Object.fromEntries(feeds.map((f) => [f.id, f])), [feeds]);
  const colorOf = useCallback((v) => feedsById[v.feed]?.color ?? '#8b5cf6', [feedsById]);

  const filtered = useMemo(
    () => (data?.vehicles ?? []).filter((v) => (feedFilter === 'all' || v.feed === feedFilter) && matches(v, query)),
    [data, feedFilter, query],
  );
  const routes = useMemo(() => groupRoutes(filtered, feedsById), [filtered, feedsById]);
  const onRoute = useMemo(
    () => (route ? (data?.vehicles ?? []).filter((v) => v.feed === route.feed && v.routeId === route.routeId) : []),
    [data, route],
  );
  const mapVehicles = route ? Array.from(new Map([...filtered, ...onRoute].map((v) => [v.id, v])).values()) : filtered;
  const selected = selectedId ? data?.vehicles.find((v) => v.id === selectedId) : null;

  // Load the outline of the chosen route.
  useEffect(() => {
    setShapes(null);
    if (!route?.routeId) return;
    const ctrl = new AbortController();
    fetch(`/api/routes/${route.feed}/${encodeURIComponent(route.routeId)}/shape`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => setShapes(body?.shapes ?? []))
      .catch(() => {});
    return () => ctrl.abort();
  }, [route]);

  // Once the outline arrives, zoom to it if the route was picked from the list.
  useEffect(() => {
    if (!pendingFit || shapes === null) return;
    const points = shapes.length ? shapes.flat() : onRoute.map((v) => [v.lat, v.lon]);
    setFit({ points });
    setPendingFit(false);
  }, [pendingFit, shapes, onRoute]);

  const pickRoute = useCallback((r) => {
    setRoute({ feed: r.feed, routeId: r.routeId, short: r.short, long: r.long });
    setSelectedId(null);
    setPendingFit(true);
  }, []);

  // Shareable links: ?route=<feed>/<routeId> opens that route.
  const [linkChecked, setLinkChecked] = useState(false);
  useEffect(() => {
    if (linkChecked || !data) return;
    setLinkChecked(true);
    const wanted = new URLSearchParams(window.location.search).get('route');
    if (!wanted) return;
    const [feed, ...rest] = wanted.split('/');
    const routeId = rest.join('/');
    const v = data.vehicles.find((x) => x.feed === feed && x.routeId === routeId);
    pickRoute({ feed, routeId, short: v?.routeShort ?? routeId, long: v?.routeLong ?? '' });
  }, [data, linkChecked, pickRoute]);

  useEffect(() => {
    if (!linkChecked) return;
    const url = new URL(window.location.href);
    if (route?.routeId) url.searchParams.set('route', `${route.feed}/${route.routeId}`);
    else url.searchParams.delete('route');
    window.history.replaceState(null, '', url);
  }, [route, linkChecked]);

  const selectVehicle = useCallback((id, zoom = false) => {
    setSelectedId(id);
    if (!id) { setRoute(null); return; }
    const v = data?.vehicles.find((x) => x.id === id);
    if (!v) return;
    setRoute((r) => (r && r.feed === v.feed && r.routeId === v.routeId ? r : { feed: v.feed, routeId: v.routeId, short: v.routeShort, long: v.routeLong }));
    if (zoom) setFit({ points: [[v.lat, v.lon]] });
  }, [data]);

  const clearRoute = () => { setRoute(null); setSelectedId(null); };

  const lastFetch = Math.max(0, ...feeds.map((f) => f.fetchedAt ?? 0));
  const total = data?.vehicles.length ?? 0;
  const failing = feeds.filter((f) => !f.ok && f.count > 0);
  const routeColor = route ? feedsById[route.feed]?.color : null;
  const klHour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kuala_Lumpur' }).format(now));
  const quiet = data && !error && total < QUIET_BELOW && feeds.every((f) => f.ok);
  const overnight = klHour < 6;

  return (
    <div className="app">
      <aside className="panel">
        <header className="brand">
          <span className="logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="3" width="14" height="14" rx="3" /><path d="M5 10h14M8.5 21l1.5-4M15.5 21L14 17" /></svg>
          </span>
          <div>
            <h1>KL Transit Live</h1>
            <p>Buses and trains moving across the Klang Valley, right now.</p>
          </div>
        </header>

        <div className="live" role="status">
          {error && !data ? (
            <span className="bad">Can't reach the server. Retrying…</span>
          ) : data ? (
            <>
              <span className="dot" aria-hidden="true" />
              <b>{number(total)}</b> {total === 1 ? 'vehicle' : 'vehicles'} live
              <span className="sep">·</span>
              <span>updated {ago(lastFetch, now)}</span>
            </>
          ) : (
            <span>Loading live positions…</span>
          )}
        </div>

        <div className="seg" role="group" aria-label="Filter by operator">
          <button type="button" aria-pressed={feedFilter === 'all'} onClick={() => setFeedFilter('all')}>
            All <small>{number(total)}</small>
          </button>
          {feeds.map((f) => (
            <button key={f.id} type="button" aria-pressed={feedFilter === f.id} onClick={() => setFeedFilter(f.id)} style={{ '--c': f.color }}>
              <i aria-hidden="true" />{f.name.replace(' bus', '').replace(' train', '')} <small>{f.count}</small>
            </button>
          ))}
        </div>

        <label className="search">
          <Icon d={SEARCH} />
          <span className="sr-only">Search routes or plates</span>
          <input type="search" placeholder="Search a route, place or plate" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>

        {failing.length > 0 && (
          <p className="warn">{failing.map((f) => f.name).join(', ')} is not responding. Showing the last known positions.</p>
        )}

        <div className="scroll">
          {route ? (
            <section className="route-view" aria-label={`Route ${route.short}`}>
              <button type="button" className="back" onClick={clearRoute}><Icon d={BACK} />All routes</button>
              <div className="route-card" style={{ '--c': routeColor }}>
                <span className="badge">{route.short}</span>
                <div>
                  <h2>{tidy(route.long) || route.short}</h2>
                  <p>{feedsById[route.feed]?.name} · {onRoute.length} live now</p>
                </div>
              </div>

              {selected && (
                <div className="vehicle-card">
                  <div className="vc-head">
                    <b>{selected.label}</b>
                    <button type="button" className="icon-btn" aria-label="Close vehicle details" onClick={() => setSelectedId(null)}><Icon d={CLOSE} /></button>
                  </div>
                  <dl>
                    <div><dt>Speed</dt><dd>{selected.speedKmh === null ? 'Not reported' : `${selected.speedKmh} km/h`}</dd></div>
                    <div><dt>Heading</dt><dd>{heading(selected.bearing) ?? 'Not reported'}</dd></div>
                    {selected.direction && <div><dt>Direction</dt><dd>{selected.direction}</dd></div>}
                    <div><dt>Last report</dt><dd>{ago(selected.timestamp * 1000, now)}</dd></div>
                  </dl>
                </div>
              )}

              <ul className="list">
                {onRoute.map((v) => (
                  <li key={v.id}>
                    <button type="button" className={v.id === selectedId ? 'on' : ''} onClick={() => selectVehicle(v.id, true)}>
                      <span className="plate">{v.label}</span>
                      <span className="meta">{v.speedKmh === null ? '' : v.speedKmh === 0 ? 'Stopped · ' : `${v.speedKmh} km/h · `}{ago(v.timestamp * 1000, now)}</span>
                    </button>
                  </li>
                ))}
                {onRoute.length === 0 && <li className="empty">No vehicles on this route are reporting right now.</li>}
              </ul>
            </section>
          ) : (
            <section aria-label="Routes with live vehicles">
              <h2 className="list-title">{routes.length} {routes.length === 1 ? 'route' : 'routes'} running</h2>
              <ul className="list">
                {routes.map((r) => (
                  <li key={r.key}>
                    <button type="button" onClick={() => pickRoute(r)} style={{ '--c': feedsById[r.feed]?.color }}>
                      <span className="badge">{r.short}</span>
                      <span className="name">{tidy(r.long) || feedsById[r.feed]?.name}</span>
                      <span className="count" aria-label={`${r.count} live`}>{r.count}</span>
                    </button>
                  </li>
                ))}
                {data && routes.length === 0 && <li className="empty">Nothing matches “{query}”.</li>}
              </ul>
            </section>
          )}
        </div>

        <footer className="foot">
          {stats && (
            <p className="cache">
              <b>{number(stats.apiRequests)}</b> map {stats.apiRequests === 1 ? 'refresh' : 'refreshes'} served from <b>{number(stats.upstreamCalls)}</b> calls to data.gov.my, thanks to the {stats.cache === 'redis' ? 'Redis' : 'server'} cache.
            </p>
          )}
          <p>Data: GTFS-Realtime from <a href="https://data.gov.my" target="_blank" rel="noreferrer">data.gov.my</a>. Rapid KL LRT and MRT trains have no public live feed yet.</p>
          <p><a href={REPO_URL} target="_blank" rel="noreferrer">Source on GitHub</a> · Built by <a href="https://daniallabs.com" target="_blank" rel="noreferrer">DANIAL LABS</a></p>
        </footer>
      </aside>

      <main className="stage">
        <MapView
          vehicles={mapVehicles}
          colorOf={colorOf}
          selectedId={selectedId}
          dimOthersOf={route}
          onSelect={selectVehicle}
          shapes={shapes}
          shapeColor={routeColor}
          fit={fit}
        />
        {quiet && (
          <div className="quiet" role="status">
            <b>{overnight ? 'The network is asleep' : 'Very few vehicles reporting'}</b>
            <span>
              {overnight
                ? 'Buses and trains are off the road overnight. Service resumes around 6am Malaysia time, and this map fills up on its own.'
                : 'The live feeds are up but almost nothing is reporting a position. Check back in a few minutes.'}
            </span>
          </div>
        )}
        <div className="legend" aria-hidden="true">
          {feeds.map((f) => <span key={f.id}><i style={{ background: f.color }} />{f.name}</span>)}
        </div>
      </main>
    </div>
  );
}
