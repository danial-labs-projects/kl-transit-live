import { useEffect, useRef, useState } from 'react';

const REFRESH_MS = 15_000;

// Polls the API while the tab is visible. The server answers from its cache,
// so this never reaches data.gov.my directly.
export function useLiveData() {
  const [data, setData] = useState(null);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(null);
  const timer = useRef(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      clearTimeout(timer.current);
      try {
        const [vRes, sRes] = await Promise.all([fetch('/api/vehicles'), fetch('/api/stats')]);
        if (!vRes.ok) throw new Error(`HTTP ${vRes.status}`);
        const vehicles = await vRes.json();
        const s = sRes.ok ? await sRes.json() : null;
        if (!cancelled) { setData(vehicles); setStats(s); setError(null); }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
      if (!cancelled && document.visibilityState === 'visible') {
        timer.current = setTimeout(load, REFRESH_MS);
      }
    }

    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return { data, stats, error };
}

// A clock that ticks once a second, for "updated 8s ago" labels.
export function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}
