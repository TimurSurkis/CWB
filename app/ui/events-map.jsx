'use client';

import { useEffect, useRef, useState } from 'react';

const center = [20.6286, 50.8661];
const groupRadius = 50;

function metersBetween(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const lat = (a.lat + b.lat) / 2 * rad;
  const x = dLng * Math.cos(lat);
  return Math.hypot(x, dLat) * 6371000;
}

function groupPoints(events) {
  const groups = [];
  for (const event of events) {
    if (!Number.isFinite(event.lng) || !Number.isFinite(event.lat)) continue;
    const group = groups.find(item => metersBetween(item, event) <= groupRadius);
    if (group) group.events.push(event);
    else groups.push({ lng: event.lng, lat: event.lat, events: [event] });
  }
  return groups;
}

function applyPin(pin, group) {
  const grouped = group.events.length > 1;
  pin.classList.toggle('map-pin--group', grouped);
  pin.textContent = grouped ? String(group.events.length) : '';
  if (grouped) pin.setAttribute('aria-label', `Wydarzenia w tym miejscu: ${group.events.length}`);
  else pin.removeAttribute('aria-label');
}

function popupContent(group) {
  const card = document.createElement('div');
  card.className = 'map-popup';
  for (const event of group.events) {
    const entry = document.createElement('div');
    entry.className = 'map-popup__item';
    const when = document.createElement('span');
    when.textContent = event.timeLabel;
    const link = document.createElement('a');
    link.href = `/wydarzenia/${event.id}`;
    link.textContent = event.title;
    entry.append(when, link);
    card.append(entry);
  }
  return card;
}

export default function EventsMap({ events }) {
  const container = useRef(null);
  const mapState = useRef(null);
  const items = useRef(events);
  const [status, setStatus] = useState('loading');
  items.current = events;

  function draw({ fit = false } = {}) {
    const state = mapState.current;
    if (!state) return;
    const groups = groupPoints(items.current);
    const seen = new Set();

    for (const group of groups) {
      const key = `${group.lng.toFixed(6)}:${group.lat.toFixed(6)}`;
      seen.add(key);
      const signature = group.events.map(event => event.id).join('|');
      const current = state.markers.get(key);
      if (current && current.signature === signature) continue;
      if (current) {
        current.marker.remove();
        state.markers.delete(key);
      }
      const pin = document.createElement('span');
      pin.className = 'map-pin';
      applyPin(pin, group);
      const marker = new state.Marker({ element: pin })
        .setLngLat([group.lng, group.lat])
        .addTo(state.map);
      marker.setPopup(new state.Popup({ offset: 20, closeButton: false }).setDOMContent(popupContent(group)));
      state.markers.set(key, { marker, signature });
    }

    for (const [key, item] of state.markers) {
      if (seen.has(key)) continue;
      item.marker.remove();
      state.markers.delete(key);
    }

    if (!fit) return;
    if (groups.length === 1) {
      state.map.easeTo({ center: [groups[0].lng, groups[0].lat], zoom: 14 });
    } else if (groups.length > 1) {
      const bounds = new state.LngLatBounds();
      for (const group of groups) bounds.extend([group.lng, group.lat]);
      state.map.fitBounds(bounds, { padding: 56, maxZoom: 15 });
    }
  }

  useEffect(() => {
    let active = true;
    let map;
    const timer = setTimeout(() => {
      if (active) setStatus(current => (current === 'loading' ? 'error' : current));
    }, 12000);
    import('maplibre-gl').then(({ Map: MapLibreMap, Marker, Popup, LngLatBounds, NavigationControl }) => {
      if (!active) return;
      map = new MapLibreMap({
        container: container.current,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        center,
        zoom: 12,
        cooperativeGestures: true,
        attributionControl: { compact: true },
      });
      map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
      map.once('load', () => {
        if (!active) return;
        setStatus('ready');
        draw({ fit: true });
      });
      map.on('error', () => {
        if (active) setStatus(current => (current === 'loading' ? 'error' : current));
      });
      mapState.current = { map, Marker, Popup, LngLatBounds, markers: new Map() };
      draw();
    }).catch(() => { if (active) setStatus('error'); });
    return () => {
      active = false;
      clearTimeout(timer);
      if (map && mapState.current?.map === map) {
        mapState.current.markers.forEach(item => item.marker.remove());
        mapState.current = null;
      }
      map?.remove();
    };
  }, []);

  useEffect(() => { draw(); }, [events]);

  return (
    <div className="events-map-wrap">
      <div className="events-map" ref={container} aria-label="Mapa wydarzeń" />
      {status === 'error' && <p className="events-map-error" role="status">Mapa jest chwilowo niedostępna. Skorzystaj z listy wydarzeń.</p>}
    </div>
  );
}
