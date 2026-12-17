import { useEffect, useRef } from 'react';
import L from 'leaflet';

const KL = [3.139, 101.6869];
const LABEL_ZOOM = 14;

function iconHtml() {
  return '<span class="veh-dir"><i></i></span><span class="veh-dot"></span><span class="veh-label"></span>';
}

// Update the marker's element in place instead of calling setIcon,
// so the CSS transition can glide it to its new position.
function paint(marker, v, color, selected, dimmed) {
  const el = marker.getElement();
  if (!el) return;
  el.style.setProperty('--c', color);
  el.classList.toggle('has-dir', v.bearing !== null);
  el.classList.toggle('is-selected', selected);
  el.classList.toggle('is-dim', dimmed);
  el.classList.toggle('is-rail', v.feed === 'ktmb');
  if (v.bearing !== null) el.querySelector('.veh-dir').style.transform = `rotate(${v.bearing}deg)`;
  el.querySelector('.veh-label').textContent = v.routeShort || v.label;
  el.title = `${v.routeShort || v.label}${v.routeLong ? ` · ${v.routeLong}` : ''}`;
  marker.setZIndexOffset(selected ? 1000 : 0);
}

export default function MapView({ vehicles, colorOf, selectedId, dimOthersOf, onSelect, shapes, shapeColor, fit }) {
  const box = useRef(null);
  const map = useRef(null);
  const markers = useRef(new Map());
  const shapeLayer = useRef(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Create the map once.
  useEffect(() => {
    const m = L.map(box.current, { zoomControl: false, preferCanvas: false, minZoom: 7 }).setView(KL, 12);
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    // Standard OpenStreetMap tiles, darkened with a CSS filter (see .tiles-dark).
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'tiles-dark',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);

    const container = m.getContainer();
    const setZoomClass = () => container.classList.toggle('show-labels', m.getZoom() >= LABEL_ZOOM);
    // Markers glide between positions, but must jump instantly while zooming.
    m.on('zoomstart', () => container.classList.add('no-glide'));
    m.on('zoomend', () => { setZoomClass(); requestAnimationFrame(() => requestAnimationFrame(() => container.classList.remove('no-glide'))); });
    m.on('click', () => onSelectRef.current(null));
    setZoomClass();
    map.current = m;

    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; markers.current.clear(); };
  }, []);

  // Sync markers with the latest vehicles.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set();
    for (const v of vehicles) {
      seen.add(v.id);
      let marker = markers.current.get(v.id);
      if (marker) {
        marker.setLatLng([v.lat, v.lon]);
      } else {
        marker = L.marker([v.lat, v.lon], {
          icon: L.divIcon({ className: 'veh', html: iconHtml(), iconSize: [18, 18], iconAnchor: [9, 9] }),
          keyboard: false,
          riseOnHover: true,
        }).addTo(m);
        marker.on('click', (e) => { L.DomEvent.stopPropagation(e); onSelectRef.current(marker.vehicleId); });
        markers.current.set(v.id, marker);
      }
      marker.vehicleId = v.id;
      const dimmed = Boolean(dimOthersOf) && !(v.feed === dimOthersOf.feed && v.routeId === dimOthersOf.routeId);
      paint(marker, v, colorOf(v), v.id === selectedId, dimmed);
    }
    for (const [id, marker] of markers.current) {
      if (!seen.has(id)) { marker.remove(); markers.current.delete(id); }
    }
  }, [vehicles, selectedId, dimOthersOf, colorOf]);

  // Draw the selected route.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    shapeLayer.current?.remove();
    shapeLayer.current = null;
    if (shapes?.length) {
      shapeLayer.current = L.layerGroup([
        L.polyline(shapes, { color: '#07060b', weight: 8, opacity: 0.7, interactive: false }),
        L.polyline(shapes, { color: shapeColor, weight: 4, opacity: 0.95, interactive: false }),
      ]).addTo(m);
    }
  }, [shapes, shapeColor]);

  // Zoom when the app asks for it (picking a route or vehicle from the list).
  useEffect(() => {
    const m = map.current;
    if (!m || !fit?.points?.length) return;
    if (fit.points.length === 1) m.flyTo(fit.points[0], Math.max(m.getZoom(), 15), { duration: 0.8 });
    else m.flyToBounds(fit.points, { padding: [48, 48], maxZoom: 15, duration: 0.8 });
  }, [fit]);

  return <div ref={box} className="map" role="application" aria-label="Live map of buses and trains" />;
}
